const supabaseUrl = window.SUPABASE_URL;
const supabaseKey = window.SUPABASE_ANON_KEY;

const statusText = document.getElementById("connectionStatus");
const authSection = document.getElementById("authSection");
const pendingSection = document.getElementById("pendingSection");
const dashboardSection = document.getElementById("dashboardSection");
const authForm = document.getElementById("authForm");
const authMessage = document.getElementById("authMessage");

let supabaseClient = null;
let currentUser = null;
let currentProfile = null;
let authMode = "login";

function showMessage(element, message, isError = false) {
  element.textContent = message;
  element.style.color = isError ? "#c0392b" : "#16845b";
}

function showScreen(screen) {
  authSection.hidden = screen !== "auth";
  pendingSection.hidden = screen !== "pending";
  dashboardSection.hidden = screen !== "dashboard";
}

function setAuthMode(mode) {
  authMode = mode;

  const isRegister = mode === "register";

  document.getElementById("loginTab").classList.toggle("active", !isRegister);
  document.getElementById("registerTab").classList.toggle("active", isRegister);

  document.getElementById("authHeading").textContent =
    isRegister ? "Create your account" : "Welcome back";

  document.getElementById("authDescription").textContent =
    isRegister
      ? "Register to join the creative community."
      : "Sign in to continue to your community.";

  document.getElementById("nameLabel").hidden = !isRegister;
  document.getElementById("fullName").hidden = !isRegister;
  document.getElementById("fullName").required = isRegister;

  document.getElementById("password").autocomplete =
    isRegister ? "new-password" : "current-password";

  document.getElementById("submitButton").textContent =
    isRegister ? "Create account" : "Sign in";

  showMessage(authMessage, "");
}

async function loadProfile(user) {
  const { data, error } = await supabaseClient
    .from("profiles")
    .select("id, full_name, role, approval_status")
    .eq("id", user.id)
    .single();

  if (error) {
    throw new Error("Could not load your profile: " + error.message);
  }

  return data;
}

function showDashboard(user, profile) {
  currentUser = user;
  currentProfile = profile;

  document.getElementById("userName").textContent =
    profile.full_name || user.email;

  document.getElementById("profileName").textContent =
    profile.full_name || "Not provided";

  document.getElementById("profileEmail").textContent = user.email;
  document.getElementById("profileRole").textContent = profile.role;
  document.getElementById("profileApproval").textContent =
    profile.approval_status;

  document.getElementById("projectForm").hidden =
    profile.role !== "designer" && profile.role !== "admin";

  const adminNav = document.getElementById("adminNav");
  const isAdmin = String(profile.role || "").trim().toLowerCase() === "admin";

  document.body.classList.toggle("is-admin", isAdmin);

  if (adminNav) {
    adminNav.hidden = false;
    adminNav.removeAttribute("hidden");
    adminNav.setAttribute("aria-hidden", String(!isAdmin));
  }

  showScreen("dashboard");
  switchView("community");
  loadProjects();
}

async function checkUser(user) {
  try {
    const profile = await loadProfile(user);

    if (profile.approval_status !== "approved") {
      currentUser = user;
      currentProfile = profile;
      showScreen("pending");
      return;
    }

    showDashboard(user, profile);
  } catch (error) {
    showScreen("auth");
    showMessage(authMessage, error.message, true);
  }
}

async function handleAuthSubmit(event) {
  event.preventDefault();

  if (!supabaseClient) {
    showMessage(authMessage, "Supabase is not configured yet.", true);
    return;
  }

  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value;
  const fullName = document.getElementById("fullName").value.trim();
  const submitButton = document.getElementById("submitButton");

  submitButton.disabled = true;
  showMessage(authMessage, "Please wait...");

  try {
    if (authMode === "register") {
      if (!fullName) {
        throw new Error("Please enter your full name.");
      }

      const { data, error } = await supabaseClient.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: window.location.origin + window.location.pathname,
          data: {
            full_name: fullName
          }
        }
      });

      if (error) throw error;

      if (data.session) {
        await checkUser(data.user);
      } else {
        showMessage(
          authMessage,
          "Account created. Check your email to confirm your address, then sign in. Your account will need administrator approval."
        );
      }
    } else {
      const { data, error } = await supabaseClient.auth.signInWithPassword({
        email,
        password
      });

      if (error) throw error;

      await checkUser(data.user);
    }
  } catch (error) {
    showMessage(authMessage, error.message, true);
  } finally {
    submitButton.disabled = false;
  }
}

async function signOut() {
  if (!supabaseClient) return;

  const { error } = await supabaseClient.auth.signOut();

  if (error) {
    alert("Could not sign out: " + error.message);
    return;
  }

  currentUser = null;
  currentProfile = null;
  authForm.reset();
  setAuthMode("login");
  showScreen("auth");
}

function switchView(viewName) {
  if (viewName === "admin" && (!currentProfile || currentProfile.role !== "admin")) {
    viewName = "community";
  }

  document.querySelectorAll(".view").forEach((view) => {
    view.hidden = view.id !== viewName + "View";
  });

  document.querySelectorAll(".nav-button").forEach((button) => {
    button.classList.toggle("active", button.dataset.view === viewName);
  });

  if (viewName === "admin") {
    loadAdminMembers();
  }
}

async function loadProjects() {
  const projectList = document.getElementById("projectList");
  const projectMessage = document.getElementById("projectMessage");

  projectList.innerHTML = "";
  showMessage(projectMessage, "Loading projects...");

  const { data, error } = await supabaseClient
    .from("projects")
    .select("id, title, description, created_at")
    .order("created_at", { ascending: false });

  if (error) {
    showMessage(projectMessage, error.message, true);
    return;
  }

  showMessage(
    projectMessage,
    data.length ? "" : "No projects have been created yet."
  );

  data.forEach((project) => {
    const card = document.createElement("article");
    card.className = "item-card";

    const heading = document.createElement("h3");
    heading.textContent = project.title;

    const description = document.createElement("p");
    description.textContent =
      project.description || "No description provided.";

    card.append(heading, description);
    projectList.appendChild(card);
  });
}


async function loadAdminMembers() {
  const list = document.getElementById("adminMemberList");
  const message = document.getElementById("adminMessage");
  const total = document.getElementById("adminTotal");
  const pending = document.getElementById("adminPending");
  const approved = document.getElementById("adminApproved");

  if (!list || !currentProfile || currentProfile.role !== "admin") return;

  list.innerHTML = "";
  showMessage(message, "Loading member accounts...");

  const { data, error } = await supabaseClient
    .from("profiles")
    .select("id, full_name, role, approval_status, created_at")
    .order("created_at", { ascending: false });

  if (error) {
    showMessage(message, "Could not load members: " + error.message, true);
    return;
  }

  total.textContent = data.length;
  pending.textContent = data.filter((member) => member.approval_status === "pending").length;
  approved.textContent = data.filter((member) => member.approval_status === "approved").length;

  if (!data.length) {
    showMessage(message, "No member accounts found.");
    return;
  }

  showMessage(message, "");

  data.forEach((member) => {
    const card = document.createElement("article");
    card.className = "admin-member-card";

    const details = document.createElement("div");
    details.className = "admin-member-details";

    const name = document.createElement("strong");
    name.textContent = member.full_name || "Unnamed member";

    const meta = document.createElement("p");
    meta.textContent = `Role: ${member.role} · Status: ${member.approval_status}`;

    const id = document.createElement("small");
    id.textContent = "Member ID: " + member.id;

    details.append(name, meta, id);

    const controls = document.createElement("div");
    controls.className = "admin-member-controls";

    const roleSelect = document.createElement("select");
    roleSelect.setAttribute("aria-label", "Member role");
    ["member", "designer", "client"].forEach((role) => {
      const option = document.createElement("option");
      option.value = role;
      option.textContent = role.charAt(0).toUpperCase() + role.slice(1);
      option.selected = role === member.role;
      roleSelect.appendChild(option);
    });

    const statusSelect = document.createElement("select");
    statusSelect.setAttribute("aria-label", "Approval status");
    ["pending", "approved", "rejected"].forEach((status) => {
      const option = document.createElement("option");
      option.value = status;
      option.textContent = status.charAt(0).toUpperCase() + status.slice(1);
      option.selected = status === member.approval_status;
      statusSelect.appendChild(option);
    });

    const save = document.createElement("button");
    save.type = "button";
    save.className = "primary-button admin-save-button";
    save.textContent = "Save changes";
    save.disabled = member.id === currentUser.id;

    save.addEventListener("click", async () => {
      save.disabled = true;
      save.textContent = "Saving...";

      const { error: updateError } = await supabaseClient
        .from("profiles")
        .update({
          role: roleSelect.value,
          approval_status: statusSelect.value
        })
        .eq("id", member.id);

      if (updateError) {
        showMessage(message, "Update failed: " + updateError.message, true);
        save.disabled = false;
        save.textContent = "Save changes";
        return;
      }

      showMessage(message, "Member account updated.");
      await loadAdminMembers();
    });

    controls.append(roleSelect, statusSelect, save);
    card.append(details, controls);
    list.appendChild(card);
  });

  const selfNote = document.createElement("p");
  selfNote.className = "muted admin-note";
  selfNote.textContent = "Your own administrator account is protected from changes in this panel.";
  list.appendChild(selfNote);
}

async function createProject(event) {
  event.preventDefault();

  if (!currentUser || !currentProfile) return;

  if (
    currentProfile.role !== "designer" &&
    currentProfile.role !== "admin"
  ) {
    showMessage(
      document.getElementById("projectMessage"),
      "Only approved designers can create projects.",
      true
    );
    return;
  }

  const title = document.getElementById("projectTitle").value.trim();
  const description = document
    .getElementById("projectDescription")
    .value.trim();

  if (!title) return;

  const { error } = await supabaseClient.from("projects").insert({
    title,
    description,
    owner_id: currentUser.id
  });

  if (error) {
    showMessage(
      document.getElementById("projectMessage"),
      error.message,
      true
    );
    return;
  }

  document.getElementById("projectForm").reset();
  showMessage(
    document.getElementById("projectMessage"),
    "Project created successfully."
  );

  await loadProjects();
}

function startApp() {
  if (
    !supabaseUrl ||
    !supabaseKey ||
    supabaseUrl.includes("YOUR_") ||
    supabaseKey.includes("YOUR_")
  ) {
    statusText.textContent = "Supabase setup required";
    showMessage(
      authMessage,
      "Add your Supabase project URL and publishable/anon key in js/config.js.",
      true
    );
    return;
  }

  if (!window.supabase) {
    statusText.textContent = "Supabase library unavailable";
    showMessage(
      authMessage,
      "Could not load the Supabase library. Check your internet connection.",
      true
    );
    return;
  }

  supabaseClient = window.supabase.createClient(
    supabaseUrl,
    supabaseKey
  );

  statusText.textContent = "Connected to Supabase";

  supabaseClient.auth.getSession().then(({ data, error }) => {
    if (error) {
      showMessage(authMessage, error.message, true);
      return;
    }

    if (data.session) {
      checkUser(data.session.user);
    }
  });

  supabaseClient.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT") {
      currentUser = null;
      currentProfile = null;
      showScreen("auth");
    }
  });
}

document.getElementById("loginTab").addEventListener("click", () => {
  setAuthMode("login");
});

document.getElementById("registerTab").addEventListener("click", () => {
  setAuthMode("register");
});

authForm.addEventListener("submit", handleAuthSubmit);

document.getElementById("pendingSignOut").addEventListener("click", signOut);
document.getElementById("signOutButton").addEventListener("click", signOut);

document.getElementById("projectForm").addEventListener(
  "submit",
  createProject
);

document.querySelectorAll(".nav-button").forEach((button) => {
  button.addEventListener("click", () => {
    switchView(button.dataset.view);
  });
});

setAuthMode("login");
showScreen("auth");
startApp();