let memberNotificationChannel = null;
function subscribeToMemberNotifications(){
  if(!currentUser||!supabaseClient)return;
  if(memberNotificationChannel)supabaseClient.removeChannel(memberNotificationChannel);
  memberNotificationChannel=supabaseClient.channel("member-notifications-"+currentUser.id)
    .on("postgres_changes",{event:"INSERT",schema:"public",table:"member_notifications",filter:"user_id=eq."+currentUser.id},payload=>{
      const n=payload.new||{};
      loadMemberNotifications();
      if("Notification" in window && Notification.permission==="granted"){
        try{new Notification(n.title||"Steve Connect",{body:n.message||"You have a new update."});}catch(_){}
      }
    }).subscribe();
}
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

function updateStevePythonStatus(state, label) {
  const node = document.getElementById("pythonServiceStatus");
  if (!node) return;
  node.dataset.state = state;
  node.textContent = "Python API · " + label;
}
async function verifyStevePythonSession() {
  if (!window.StevePythonAPI || !window.StevePythonAPI.isConfigured()) {
    updateStevePythonStatus("offline", "not configured");
    return;
  }
  updateStevePythonStatus("checking", "checking session");
  try {
    const result = await window.StevePythonAPI.verifyCurrentSession();
    if (!result.configured || !result.data?.id) throw new Error("Python identity verification returned no user.");
    updateStevePythonStatus("online", "connected");
  } catch (error) {
    updateStevePythonStatus("offline", "unavailable");
    console.warn("Steve Connect Python session check unavailable:", error.message);
  }
}

function showMessage(element, message, isError = false) {
  element.textContent = message;
  element.style.color = isError ? "#c0392b" : "#16845b";
}

function showScreen(screen) {
  authSection.hidden = screen !== "auth";
  pendingSection.hidden = screen !== "pending";
  dashboardSection.hidden = screen !== "dashboard";
  document.body.classList.toggle("dashboard-active", screen === "dashboard");
}

const EMAIL_SEND_LIMIT = 3;
const EMAIL_COOLDOWN_MS = 15 * 60 * 1000;
const EMAIL_ATTEMPT_PREFIX = "steve-connect-email-attempts-v1:";
let emailCooldownInterval = null;
let pendingConfirmationEmail = "";

function emailAttemptKey(email) {
  return EMAIL_ATTEMPT_PREFIX + encodeURIComponent(email.trim().toLowerCase());
}

function readEmailAttemptState(email) {
  try {
    const raw = localStorage.getItem(emailAttemptKey(email));
    const state = raw ? JSON.parse(raw) : { attempts: 0, cooldownUntil: 0 };
    if (state.cooldownUntil && Date.now() >= state.cooldownUntil) {
      localStorage.removeItem(emailAttemptKey(email));
      return { attempts: 0, cooldownUntil: 0 };
    }
    return state;
  } catch (_) {
    return { attempts: 0, cooldownUntil: 0 };
  }
}

function syncEmailAttemptState(email, serverState) {
  if (!email || !serverState) return;
  const attempts = Math.max(0, EMAIL_SEND_LIMIT - Number(serverState.attempts_remaining ?? EMAIL_SEND_LIMIT));
  const cooldownUntil = serverState.cooldown_until ? Date.parse(serverState.cooldown_until) : 0;
  try {
    localStorage.setItem(emailAttemptKey(email), JSON.stringify({
      attempts,
      cooldownUntil: Number.isFinite(cooldownUntil) ? cooldownUntil : 0
    }));
  } catch (_) {}
}

async function requestEmailAuth(action, email, password = "", fullName = "") {
  const response = await fetch(SUPABASE_URL + "/functions/v1/steve-email-auth", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "apikey": SUPABASE_ANON_KEY
    },
    body: JSON.stringify({
      action,
      email: email.trim().toLowerCase(),
      password,
      fullName,
      redirectTo: window.location.origin + window.location.pathname
    })
  });
  const payload = await response.json().catch(() => ({}));
  if (payload.attemptState) syncEmailAttemptState(email, payload.attemptState);
  if (!response.ok) {
    const error = new Error(payload.error || "Could not process the email request.");
    error.status = response.status;
    error.attemptState = payload.attemptState;
    throw error;
  }
  return payload;
}

function formatCooldown(ms) {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return minutes + "m " + String(seconds).padStart(2, "0") + "s";
}

function stopEmailCooldownTimer() {
  if (emailCooldownInterval) {
    clearInterval(emailCooldownInterval);
    emailCooldownInterval = null;
  }
}

function updateEmailConfirmationControls(email) {
  const button = document.getElementById("resendConfirmationButton");
  const note = document.getElementById("resendCooldownMessage");
  if (!button || !note) return;

  stopEmailCooldownTimer();
  const state = readEmailAttemptState(email);
  const remaining = Math.max(0, EMAIL_SEND_LIMIT - state.attempts);
  button.hidden = false;

  const render = () => {
    const latest = readEmailAttemptState(email);
    if (latest.cooldownUntil > Date.now()) {
      button.disabled = true;
      button.textContent = "Please wait before requesting again";
      note.hidden = false;
      note.textContent = "Email requests are paused for this address. You can try again in " +
        formatCooldown(latest.cooldownUntil - Date.now()) + ".";
      return;
    }
    if (latest.attempts >= EMAIL_SEND_LIMIT) {
      button.disabled = true;
      button.textContent = "Resend confirmation email";
      note.hidden = false;
      note.textContent = "Your 15-minute waiting period has ended. You can request another confirmation email now.";
      return;
    }
    button.disabled = false;
    button.textContent = "Resend confirmation email (" +
      Math.max(0, EMAIL_SEND_LIMIT - latest.attempts) + " left)";
    note.hidden = false;
    note.textContent = "You have " + Math.max(0, EMAIL_SEND_LIMIT - latest.attempts) +
      " email request(s) remaining before a 15-minute pause.";
  };

  render();
  if (state.cooldownUntil > Date.now()) {
    emailCooldownInterval = setInterval(() => {
      render();
      if (readEmailAttemptState(email).cooldownUntil <= Date.now()) {
        stopEmailCooldownTimer();
      }
    }, 1000);
  }
}

async function resendConfirmationEmail() {
  const email = pendingConfirmationEmail.trim().toLowerCase();
  const button = document.getElementById("resendConfirmationButton");
  if (!email || !supabaseClient || button.disabled) return;

  button.disabled = true;
  showMessage(authMessage, "Requesting a new confirmation email...");
  try {
    await requestEmailAuth("resend", email);
    showMessage(authMessage, "Confirmation email requested. Check your inbox and spam folder.");
  } catch (error) {
    const limited = error.status === 429 || /rate limit|too many requests/i.test(error.message || "");
    showMessage(authMessage, limited
      ? "Email requests are temporarily paused. Please wait for the countdown before trying again."
      : (error.message || "Could not request the confirmation email. Please try again."), true);
  } finally {
    updateEmailConfirmationControls(email);
  }
}

function setPasswordRecoveryMode(enabled) {
  const tabs = document.querySelector(".auth-panel .tabs");
  const recoveryForm = document.getElementById("passwordRecoveryForm");
  if (tabs) tabs.hidden = enabled;
  authForm.hidden = enabled;
  recoveryForm.hidden = !enabled;
  if (enabled) {
    showScreen("auth");
    document.getElementById("newPassword").value = "";
    document.getElementById("confirmNewPassword").value = "";
    showMessage(document.getElementById("passwordRecoveryMessage"), "");
    document.getElementById("newPassword").focus();
  }
}

async function sendPasswordReset() {
  if (!supabaseClient) {
    showMessage(authMessage, "Password recovery is unavailable until the connection is ready.", true);
    return;
  }

  const emailInput = document.getElementById("email");
  const email = emailInput.value.trim().toLowerCase();
  if (!email) {
    showMessage(authMessage, "Enter your email address first, then select Forgot password.", true);
    emailInput.focus();
    return;
  }
  if (!emailInput.checkValidity()) {
    emailInput.reportValidity();
    return;
  }

  const button = document.getElementById("forgotPasswordButton");
  button.disabled = true;
  showMessage(authMessage, "Sending password reset instructions...");
  try {
    const { error } = await supabaseClient.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin + window.location.pathname
    });
    if (error) throw error;
    showMessage(
      authMessage,
      "If an account uses this email, password reset instructions will arrive shortly. Check your inbox and spam folder."
    );
  } catch (error) {
    showMessage(
      authMessage,
      error.message || "Could not send password reset instructions. Please try again.",
      true
    );
  } finally {
    button.disabled = false;
  }
}

async function saveRecoveredPassword(event) {
  event.preventDefault();
  const password = document.getElementById("newPassword").value;
  const confirmation = document.getElementById("confirmNewPassword").value;
  const button = document.getElementById("saveNewPasswordButton");
  const message = document.getElementById("passwordRecoveryMessage");

  if (password.length < 6) {
    showMessage(message, "Your new password must contain at least 6 characters.", true);
    return;
  }
  if (password !== confirmation) {
    showMessage(message, "The two passwords do not match.", true);
    document.getElementById("confirmNewPassword").focus();
    return;
  }

  button.disabled = true;
  showMessage(message, "Updating your password...");
  try {
    const { data, error } = await supabaseClient.auth.updateUser({ password });
    if (error) throw error;
    document.getElementById("passwordRecoveryForm").reset();
    showMessage(message, "Password updated successfully. Opening your account...");
    if (data.user) await checkUser(data.user);
    else {
      setPasswordRecoveryMode(false);
      setAuthMode("login");
      showMessage(authMessage, "Password updated. You can now sign in with your new password.");
    }
  } catch (error) {
    showMessage(message, error.message || "Could not update your password. Request a new reset link and try again.", true);
  } finally {
    button.disabled = false;
  }
}

async function leavePasswordRecovery() {
  const { error } = await supabaseClient.auth.signOut();
  if (error) {
    showMessage(document.getElementById("passwordRecoveryMessage"), error.message, true);
    return;
  }
  setPasswordRecoveryMode(false);
  setAuthMode("login");
  showMessage(authMessage, "Enter your email and password to sign in.");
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
  document.getElementById("forgotPasswordButton").hidden = isRegister;

  document.getElementById("submitButton").textContent =
    isRegister ? "Create account" : "Sign in";

  showMessage(authMessage, "");
  const resendButton = document.getElementById("resendConfirmationButton");
  const cooldownNote = document.getElementById("resendCooldownMessage");
  if (resendButton) resendButton.hidden = true;
  if (cooldownNote) cooldownNote.hidden = true;
  stopEmailCooldownTimer();
}

async function loadProfile(user) {
  const { data, error } = await supabaseClient
    .from("profiles")
    .select("id, full_name, role, approval_status, avatar_url")
    .eq("id", user.id)
    .single();

  if (error) {
    throw new Error("Could not load your profile: " + error.message);
  }

  return data;
}

let currentProfileDetails = {};
async function loadProfileDetails(){
  if(!currentUser||!supabaseClient)return;
  const message=document.getElementById("profileDetailsMessage");
  const {data,error}=await supabaseClient.from("profile_details").select("headline,bio,location,website,skills").eq("user_id",currentUser.id).maybeSingle();
  if(error){showMessage(message,"Profile details could not load: "+error.message,true);return;}
  currentProfileDetails=data||{};
  document.getElementById("profileHeadline").value=currentProfileDetails.headline||"";
  document.getElementById("profileBio").value=currentProfileDetails.bio||"";
  document.getElementById("profileLocation").value=currentProfileDetails.location||"";
  document.getElementById("profileWebsite").value=currentProfileDetails.website||"";
  document.getElementById("profileSkills").value=(currentProfileDetails.skills||[]).join(", ");
  updateProfilePreview();
  showMessage(message,"");
}
function updateProfilePreview(){
  const headline=document.getElementById("profileHeadline").value.trim();
  const bio=document.getElementById("profileBio").value.trim();
  const location=document.getElementById("profileLocation").value.trim();
  const skills=document.getElementById("profileSkills").value.split(",").map(x=>x.trim()).filter(Boolean).slice(0,12);
  document.getElementById("profilePreviewName").textContent=currentProfile?.full_name||"Your name";
  document.getElementById("profilePreviewHeadline").textContent=headline||"Your headline will appear here.";
  document.getElementById("profilePreviewBio").textContent=bio||"Your introduction will appear here once you add it.";
  document.getElementById("profilePreviewLocation").textContent=location||"Location not added";
  const portfolio=document.getElementById("profilePreviewWebsite");
  const website=document.getElementById("profileWebsite").value.trim();
  if(portfolio){const safeWebsite=/^https:\/\//i.test(website);portfolio.hidden=!safeWebsite;if(safeWebsite)portfolio.href=website;else portfolio.removeAttribute("href");}
  const host=document.getElementById("profilePreviewSkills");host.replaceChildren();
  (skills.length?skills:["Add your skills"]).forEach(skill=>{const tag=document.createElement("span");tag.textContent=skill;host.append(tag);});
}
async function saveProfileDetails(event){
  event.preventDefault();if(!currentUser)return;
  const button=document.getElementById("saveProfileDetailsButton"),message=document.getElementById("profileDetailsMessage");
  const headline=document.getElementById("profileHeadline").value.trim(),bio=document.getElementById("profileBio").value.trim(),location=document.getElementById("profileLocation").value.trim(),website=document.getElementById("profileWebsite").value.trim();
  const skills=document.getElementById("profileSkills").value.split(",").map(x=>x.trim()).filter(Boolean).slice(0,12);
  if(website&&!/^https:\/\//i.test(website)){showMessage(message,"Use a full secure website address beginning with https://.",true);return;}
  button.disabled=true;showMessage(message,"Saving your profile...");
  const {error}=await supabaseClient.from("profile_details").upsert({user_id:currentUser.id,headline,bio,location,website,skills},{onConflict:"user_id"});
  button.disabled=false;
  if(error){showMessage(message,"Could not save profile: "+error.message,true);return;}
  currentProfileDetails={headline,bio,location,website,skills};updateProfilePreview();showMessage(message,"Your profile has been updated.");document.getElementById("profileEditForm").hidden=true;document.getElementById("profileEditToggle").setAttribute("aria-expanded","false");document.getElementById("profileEditToggle").textContent="Edit profile";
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
  renderAvatar(document.getElementById("profileAvatar"), profile.avatar_url);

  document.getElementById("projectForm").hidden =
    profile.approval_status !== "approved";

  const adminNav = document.getElementById("adminNav");
  const isAdmin = String(profile.role || "").trim().toLowerCase() === "admin";

  document.body.classList.toggle("is-admin", isAdmin);

  if (adminNav) {
    adminNav.hidden = false;
    adminNav.removeAttribute("hidden");
    adminNav.setAttribute("aria-hidden", String(!isAdmin));
  }

  showScreen("dashboard");
  const announcementForm=document.getElementById("announcementForm");
  if(announcementForm)announcementForm.hidden=!isAdmin;
  loadAnnouncements();
  loadMemberNotifications();
  restoreNotificationActivation();
  subscribeToMemberNotifications();
  const requestedView = window.location.hash.replace("#","");
  const initialView = ["home","community","projects","messages","profile","admin"].includes(requestedView) ? requestedView : "home";
  switchView(initialView);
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
    verifyStevePythonSession();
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
      if (!fullName) throw new Error("Please enter your full name.");

      const result = await requestEmailAuth("signup", email, password, fullName);
      const data = result.data || {};
      if (data.session && data.user) {
        await checkUser(data.user);
      } else {
        pendingConfirmationEmail = email.toLowerCase();
        showMessage(
          authMessage,
          "Account created. Check your email to confirm your address. If it does not arrive, you can request another confirmation email below."
        );
        updateEmailConfirmationControls(pendingConfirmationEmail);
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
    const limited = error.status === 429 || /rate limit|too many requests/i.test(error.message || "");
    const networkFailure = error instanceof TypeError ||
      /failed to fetch|networkerror|network request failed|load failed|fetch failed/i.test(error.message || "");
    showMessage(authMessage, limited
      ? "Email requests are temporarily paused or Supabase has reached its sending limit. Please try again later."
      : networkFailure
        ? "Steve Connect could not reach Supabase. Check your internet connection, switch between Wi-Fi and mobile data, then reload the page. Your account has not been changed."
        : (error.message || "Sign-in could not be completed. Please try again."), true);
    if (error.attemptState && authMode === "register") updateEmailConfirmationControls(email);
  } finally {
    submitButton.disabled = false;
  }
}

async function signOut() {
  if (!supabaseClient) return;

  if (messageChannel) {
    await supabaseClient.removeChannel(messageChannel);
    messageChannel = null;
  }
  activeChatUser = null;
  peopleCache = [];

  const { error } = await supabaseClient.auth.signOut();

  if (error) {
    alert("Could not sign out: " + error.message);
    return;
  }

  currentUser = null;
  currentProfile = null;
  document.body.classList.remove("is-admin");
  authForm.reset();
  setAuthMode("login");
  showScreen("auth");
}


async function loadHomeDashboard() {
  if (!supabaseClient || !currentUser) return;
  const name = currentProfile?.full_name || currentUser.email || "Member";
  const nameNode = document.getElementById("homeWelcomeName");
  if (nameNode) nameNode.textContent = name.split(" ")[0];
  const metrics = [
    ["profiles", "homeMemberCount", { approval_status: "approved" }],
    ["projects", "homeProjectCount", null],
    ["project_tasks", "homeTaskCount", null]
  ];
  await Promise.all(metrics.map(async ([table, id, filter]) => {
    const node = document.getElementById(id);
    if (!node) return;
    try {
      let query = supabaseClient.from(table).select("id", { count: "exact", head: true });
      if (filter) Object.entries(filter).forEach(([key, value]) => { query = query.eq(key, value); });
      const { count, error } = await query;
      node.textContent = error ? "—" : String(count ?? 0);
    } catch (_) { node.textContent = "—"; }
  }));
  const host = document.getElementById("homeFeaturedProjects");
  if (!host) return;
  host.replaceChildren();
  try {
    const { data, error } = await supabaseClient.from("projects")
      .select("id,title,description,created_at,owner_id")
      .order("created_at", { ascending: false }).limit(4);
    if (error) throw error;
    if (!data?.length) {
      const empty = document.createElement("p");
      empty.className = "muted";
      empty.textContent = "No projects have been shared yet. Start the first one.";
      host.append(empty);
      return;
    }
    const covers = [
      "https://images.unsplash.com/photo-1521737711867-e3b97375f902?auto=format&fit=crop&w=700&q=80",
      "https://images.unsplash.com/photo-1552664730-d307ca884978?auto=format&fit=crop&w=700&q=80",
      "https://images.unsplash.com/photo-1522071820081-009f0129c71c?auto=format&fit=crop&w=700&q=80",
      "https://images.unsplash.com/photo-1556761175-b413da4baf72?auto=format&fit=crop&w=700&q=80"
    ];
    data.forEach((project, index) => {
      const card = document.createElement("article");
      card.className = "sc-project-mini";
      const cover = document.createElement("div");
      cover.className = "sc-project-mini-image";
      cover.style.backgroundImage = "url('" + covers[index % covers.length] + "')";
      const body = document.createElement("div");
      body.className = "sc-project-mini-body";
      const title = document.createElement("h3");
      title.textContent = project.title || "Untitled project";
      const description = document.createElement("p");
      description.textContent = project.description || "A new community collaboration.";
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = "Explore projects →";
      button.addEventListener("click", () => switchView("projects"));
      body.append(title, description, button);
      card.append(cover, body);
      host.append(card);
    });
  } catch (_) {
    const note = document.createElement("p");
    note.className = "muted";
    note.textContent = "Project highlights are temporarily unavailable. Open Projects to try again.";
    host.append(note);
  }
}

function switchView(viewName, options = {}) {
  const allowedViews = ["home", "community", "projects", "messages", "profile", "ai", "admin"];
  if (!allowedViews.includes(viewName)) viewName = "community";
  if (viewName === "admin" && (!currentProfile || currentProfile.role !== "admin")) {
    viewName = "home";
  }
  document.querySelectorAll(".view").forEach((view) => {
    view.hidden = view.id !== viewName + "View";
  });
  document.querySelectorAll(".nav-button").forEach((button) => {
    const active = button.dataset.view === viewName;
    button.classList.toggle("active", active);
    if (active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  if (options.updateHistory !== false) {
    const nextUrl = new URL(window.location.href);
    nextUrl.hash = viewName;
    window.history.replaceState({ view: viewName }, "", nextUrl);
  }
  if (viewName !== "messages") document.querySelector(".message-layout")?.classList.remove("chat-open");
  if (viewName === "home") loadHomeDashboard();
  if (viewName === "admin") loadAdminMembers();
  if (viewName === "community") { loadAnnouncements(); loadMemberNotifications(); }
  if (viewName === "projects") {
    loadMyWork();
    loadProjectNotifications();
    const route = new URLSearchParams(window.location.search);
    const routeProjectId = route.get("project");
    const routeTaskId = route.get("task");
    loadProjects().then(async () => {
      if (!routeProjectId || !currentUser) return;
      const { data, error } = await supabaseClient.from("projects").select("id,title,description,owner_id").eq("id",routeProjectId).maybeSingle();
      if (error || !data) {
        showMessage(document.getElementById("projectMessage"),"That project link is unavailable or your account does not have access.",true);
        return;
      }
      await openProject(data,routeTaskId);
    });
  }
  if (viewName === "messages") { loadPeople(); loadConversations(); }
  else if (messageChannel) {
    supabaseClient.removeChannel(messageChannel);
    messageChannel = null;
    activeChatUser = null;
  }
  if (viewName === "profile") loadProfileDetails();
  const activeButton = document.querySelector('.nav-button[data-view="' + viewName + '"]');
  if (activeButton && activeButton.scrollIntoView) {
    activeButton.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" });
  }
}

let activeProjectId = null;
let activeProject = null;
let activeProjectMembers = [];
let activeWorkspaceTab = "overview";

function setWorkspaceTab(tabName) {
  const allowed = ["overview", "tasks", "team", "shared"];
  const next = allowed.includes(tabName) ? tabName : "overview";
  activeWorkspaceTab = next;
  document.querySelectorAll("[data-workspace-tab]").forEach(button => {
    const active = button.dataset.workspaceTab === next;
    button.classList.toggle("active", active);
    if (active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  document.querySelectorAll("[data-workspace-panel]").forEach(panel => {
    panel.hidden = panel.dataset.workspacePanel !== next;
  });
}

function makeProjectButton(label, className, handler) {
  const button=document.createElement("button");
  button.type="button";button.className=className;button.textContent=label;
  button.addEventListener("click",handler);return button;
}
function projectProgress(tasks) {
  return tasks.length ? Math.round(tasks.filter(t=>t.status==="done").length/tasks.length*100) : 0;
}
async function loadProjects() {
  const list=document.getElementById("projectList"),msg=document.getElementById("projectMessage");
  list.innerHTML="";showMessage(msg,"Loading projects...");
  const {data,error}=await supabaseClient.from("projects")
    .select("id,title,description,created_at,owner_id")
    .order("created_at",{ascending:false}).limit(100);
  if(error){showMessage(msg,error.message,true);return;}
  const {data:mine}=await supabaseClient.from("project_members").select("project_id").eq("user_id",currentUser.id);
  const memberIds=new Set((mine||[]).map(x=>x.project_id));
  showMessage(msg,data.length?"":"No projects yet. Create the first project and start building together.");
  for(const project of data){
    const card=document.createElement("article");card.className="project-card";
    const top=document.createElement("div");top.className="project-card-top";
    const title=document.createElement("h3");title.textContent=project.title;
    const tag=document.createElement("span");tag.className="project-tag";tag.textContent=project.owner_id===currentUser.id?"Owner":memberIds.has(project.id)?"Joined":"Open to join";
    top.append(title,tag);
    const desc=document.createElement("p");desc.textContent=project.description||"A new collaborative project.";
    card.dataset.searchText=(project.title+" "+(project.description||"")+" "+tag.textContent).toLowerCase();
    const actions=document.createElement("div");actions.className="project-card-actions";
    if(memberIds.has(project.id)||project.owner_id===currentUser.id){
      actions.append(makeProjectButton("Open workspace","primary-button",()=>openProject(project)));
    }else{
      actions.append(makeProjectButton("Join project","secondary-button",async()=>{
        const b=actions.querySelector("button");b.disabled=true;b.textContent="Joining…";
        const result=await supabaseClient.from("project_members").insert({project_id:project.id,user_id:currentUser.id,member_role:"member"});
        if(result.error&&result.error.code!=="23505"){showMessage(msg,"Could not join: "+result.error.message,true);b.disabled=false;b.textContent="Join project";return;}
        await loadProjects();
      }));
    }
    card.append(top,desc,actions);list.append(card);
  }
  filterProjectCards();
}
function filterProjectCards(){
  const input=document.getElementById("projectSearch");
  const host=document.getElementById("projectList");
  const count=document.getElementById("projectSearchCount");
  if(!host||!input)return;
  const term=input.value.trim().toLowerCase();
  let visible=0;
  host.querySelectorAll(".project-card").forEach(card=>{
    const match=!term||(card.dataset.searchText||"").includes(term);
    card.hidden=!match;
    if(match)visible++;
  });
  if(count)count.textContent=term?(visible+" matching project"+(visible===1?"":"s")):"Browse all projects";
}
let activeTaskFocus = null;
async function openProject(project, taskId = null){
  if(!project?.id||!currentUser)return;
  activeProjectId=project.id;activeProject=project;
  setWorkspaceTab(taskId?"tasks":"overview");
  document.getElementById("projectWorkspace").hidden=false;
  document.getElementById("projectBrowse").hidden=true;
  document.getElementById("workspaceTitle").textContent=project.title;
  document.getElementById("workspaceDescription").textContent=project.description||"Project workspace";
  const nextUrl=new URL(window.location.href);nextUrl.searchParams.set("project",project.id);
  if(taskId)nextUrl.searchParams.set("task",taskId);else nextUrl.searchParams.delete("task");
  nextUrl.hash="projects";window.history.replaceState({view:"projects",projectId:project.id,taskId}, "", nextUrl);
  await loadProjectWorkspace();
  if(taskId){
    const {data,error}=await supabaseClient.from("project_tasks").select("*").eq("id",taskId).eq("project_id",project.id).maybeSingle();
    if(error||!data){showMessage(document.getElementById("workspaceMessage"),"This task is unavailable or you do not have access to it.",true);return;}
    renderTaskFocus(data);
    setWorkspaceTab("tasks");
  }
}
function renderTaskFocus(task){
  activeTaskFocus=task;
  const panel=document.getElementById("workspaceTaskFocus");panel.hidden=false;
  document.getElementById("taskFocusTitle").textContent=task.title||"Task";
  document.getElementById("taskFocusDescription").textContent=task.description||"No task instructions have been added yet.";
  document.getElementById("taskFocusDue").textContent=task.due_date?"Due "+task.due_date:"No due date";
  const member=activeProjectMembers.find(m=>m.user_id===task.assignee_id);
  document.getElementById("taskFocusAssignee").textContent="Assigned to "+(member?.profiles?.full_name||"Unassigned");
  document.getElementById("taskFocusStatus").value=task.status||"todo";
  showMessage(document.getElementById("taskFocusMessage"),"");
  const canSubmit=task.assignee_id===currentUser?.id;
  document.getElementById("taskSubmissionForm").hidden=!canSubmit;
  loadTaskSubmissions(task.id);
}
async function loadTaskSubmissions(taskId){
  const host=document.getElementById("taskSubmissionHistory");
  if(!host)return;
  host.innerHTML="<p class='muted'>Loading submissions…</p>";
  const {data,error}=await supabaseClient.from("project_task_submissions")
    .select("id,task_id,submitted_by,submission_text,attachment_url,status,review_feedback,reviewed_by,reviewed_at,created_at")
    .eq("task_id",taskId).order("created_at",{ascending:false}).limit(30);
  host.replaceChildren();
  if(error){host.textContent="Could not load submissions: "+error.message;return;}
  if(!data?.length){host.innerHTML="<p class='muted'>No submissions yet. Your work and review history will appear here.</p>";return;}
  const authorIds=[...new Set(data.map(item=>item.submitted_by))];
  const {data:authors}=await supabaseClient.from("profiles").select("id,full_name").in("id",authorIds);
  const authorNames=new Map((authors||[]).map(profile=>[profile.id,profile.full_name]));
  const isReviewer=activeProject?.owner_id===currentUser?.id||activeTaskFocus?.created_by===currentUser?.id||currentProfile?.role==="admin";
  data.forEach(item=>{
    const card=document.createElement("article");card.className="sc-task-submission-card";
    const top=document.createElement("div");top.className="sc-task-submission-top";
    const author=document.createElement("strong");author.textContent=authorNames.get(item.submitted_by)||"Project member";
    const status=document.createElement("span");status.className="sc-submission-status "+item.status;status.textContent=({submitted:"Awaiting review",changes_requested:"Changes requested",approved:"Approved"})[item.status]||item.status;
    top.append(author,status);
    const body=document.createElement("p");body.textContent=item.submission_text;
    const time=document.createElement("small");time.textContent=new Date(item.created_at).toLocaleString();
    card.append(top,body);
    if(item.attachment_url){const link=document.createElement("a");link.href=item.attachment_url;link.target="_blank";link.rel="noopener noreferrer";link.textContent="Open deliverable ↗";card.append(link);}
    if(item.review_feedback){const feedback=document.createElement("p");feedback.className="sc-review-feedback";feedback.textContent="Reviewer feedback: "+item.review_feedback;card.append(feedback);}
    card.append(time);
    if(isReviewer&&item.status==="submitted"){
      const feedback=document.createElement("textarea");feedback.id="submission-feedback-"+item.id;feedback.rows=2;feedback.maxLength=2000;feedback.placeholder="Feedback for the member (optional for approval; explain requested changes).";
      const actions=document.createElement("div");actions.className="sc-submission-review-actions";
      actions.append(makeProjectButton("Approve work","primary-button",()=>reviewTaskSubmission(item.id,"approved")),makeProjectButton("Request changes","secondary-button",()=>reviewTaskSubmission(item.id,"changes_requested")));
      card.append(feedback,actions);
    }
    host.append(card);
  });
}
async function submitTaskWork(event){
  event.preventDefault();
  if(!activeTaskFocus||activeTaskFocus.assignee_id!==currentUser?.id)return;
  const text=document.getElementById("taskSubmissionText").value.trim();
  const url=document.getElementById("taskSubmissionUrl").value.trim();
  const button=document.getElementById("submitTaskWorkButton"),message=document.getElementById("taskSubmissionMessage");
  if(!text){showMessage(message,"Add a short summary before submitting.",true);return;}
  if(url&&!/^https:\/\//i.test(url)){showMessage(message,"Deliverable links must begin with https://.",true);return;}
  button.disabled=true;showMessage(message,"Submitting your work…");
  const {error}=await supabaseClient.from("project_task_submissions").insert({task_id:activeTaskFocus.id,submitted_by:currentUser.id,submission_text:text,attachment_url:url||null});
  button.disabled=false;
  if(error){showMessage(message,"Submission failed: "+error.message,true);return;}
  document.getElementById("taskSubmissionForm").reset();
  showMessage(message,"Your work has been submitted for review.");
  await loadTaskSubmissions(activeTaskFocus.id);
}
async function reviewTaskSubmission(submissionId,status){
  if(!activeTaskFocus)return;
  const feedback=document.getElementById("submission-feedback-"+submissionId)?.value.trim()||"";
  if(status==="changes_requested"&&!feedback){showMessage(document.getElementById("taskSubmissionMessage"),"Add feedback explaining what needs to change.",true);return;}
  const {error}=await supabaseClient.from("project_task_submissions").update({
    status,review_feedback:feedback,reviewed_by:currentUser.id,reviewed_at:new Date().toISOString()
  }).eq("id",submissionId);
  if(error){showMessage(document.getElementById("taskSubmissionMessage"),"Review could not be saved: "+error.message,true);return;}
  if(status==="approved"){
    await supabaseClient.from("project_tasks").update({status:"done"}).eq("id",activeTaskFocus.id);
    activeTaskFocus.status="done";
    document.getElementById("taskFocusStatus").value="done";
    await loadProjectWorkspace();
  }
  showMessage(document.getElementById("taskSubmissionMessage"),status==="approved"?"Work approved. The task is now marked complete.":"Revision requested. Feedback has been sent to the assignee.");
  await loadTaskSubmissions(activeTaskFocus.id);
}
async function saveTaskFocusStatus(){
  if(!activeTaskFocus)return;
  const button=document.getElementById("saveTaskFocusStatus"),status=document.getElementById("taskFocusStatus").value,msg=document.getElementById("taskFocusMessage");
  button.disabled=true;
  const {error}=await supabaseClient.from("project_tasks").update({status}).eq("id",activeTaskFocus.id);
  button.disabled=false;
  if(error){showMessage(msg,"Could not update this task: "+error.message,true);return;}
  activeTaskFocus.status=status;showMessage(msg,"Task progress saved.");
  await loadProjectWorkspace();
  renderTaskFocus(activeTaskFocus);
}
async function loadProjectWorkspace(){
  if(!activeProjectId)return;
  const [membersRes,tasksRes,milesRes]=await Promise.all([
    supabaseClient.from("project_members").select("user_id,member_role,profiles(id,full_name,avatar_url)").eq("project_id",activeProjectId),
    supabaseClient.from("project_tasks").select("*").eq("project_id",activeProjectId).order("created_at",{ascending:false}),
    supabaseClient.from("project_milestones").select("*").eq("project_id",activeProjectId).order("due_date",{ascending:true})
  ]);
  const msg=document.getElementById("workspaceMessage");
  const err=membersRes.error||tasksRes.error||milesRes.error;
  if(err){showMessage(msg,"Workspace could not load: "+err.message,true);return;}
  activeProjectMembers=membersRes.data||[];
  const tasks=tasksRes.data||[],milestones=milesRes.data||[];
  const done=tasks.filter(t=>t.status==="done").length;
  const percent=projectProgress(tasks);
  document.getElementById("workspaceProgress").textContent=percent+"%";
  document.getElementById("workspaceProgressBar").style.width=percent+"%";
  document.getElementById("workspaceTaskStats").textContent=done+" of "+tasks.length+" tasks completed";
  const memberSelect=document.getElementById("taskAssignee");
  memberSelect.innerHTML='<option value="">Unassigned</option>';
  activeProjectMembers.forEach(m=>{const o=document.createElement("option");o.value=m.user_id;o.textContent=m.profiles?.full_name||"Project member";memberSelect.append(o);});
  const milestoneSelect=document.getElementById("taskMilestone");
  milestoneSelect.innerHTML='<option value="">No milestone</option>';
  milestones.forEach(m=>{const o=document.createElement("option");o.value=m.id;o.textContent=m.title;milestoneSelect.append(o);});
  const taskList=document.getElementById("workspaceTasks");taskList.innerHTML="";
  ["todo","in_progress","done"].forEach(status=>{
    const group=document.createElement("section");group.className="task-column";
    const heading=document.createElement("h4");heading.textContent=({todo:"To do",in_progress:"In progress",done:"Completed"})[status];
    const count=document.createElement("span");count.className="task-count";count.textContent=tasks.filter(t=>t.status===status).length;heading.append(count);group.append(heading);
    tasks.filter(t=>t.status===status).forEach(task=>{
      const card=document.createElement("article");card.className="task-card";
      const assigned=activeProjectMembers.find(m=>m.user_id===task.assignee_id);
      card.dataset.taskSearch=(task.title+" "+(task.description||"")+" "+(assigned?.profiles?.full_name||"Unassigned")).toLowerCase();
      card.dataset.taskStatus=status;
      const title=document.createElement("strong");title.textContent=task.title;
      const desc=document.createElement("p");desc.textContent=task.description||"No additional details";
      const meta=document.createElement("small");meta.textContent=(assigned?.profiles?.full_name||"Unassigned")+(task.due_date?" · Due "+task.due_date:"");
      const controls=document.createElement("div");controls.className="task-card-actions";
      const statusSelect=document.createElement("select");statusSelect.setAttribute("aria-label","Task progress");
      [["todo","To do"],["in_progress","In progress"],["done","Completed"]].forEach(([v,l])=>{const o=document.createElement("option");o.value=v;o.textContent=l;o.selected=v===task.status;statusSelect.append(o);});
      statusSelect.addEventListener("change",async()=>{
        statusSelect.disabled=true;
        const update=await supabaseClient.from("project_tasks").update({status:statusSelect.value}).eq("id",task.id);
        if(update.error){showMessage(msg,"Progress update failed: "+update.error.message,true);statusSelect.value=task.status;}
        else await loadProjectWorkspace();
        statusSelect.disabled=false;
      });
      const openTask=makeProjectButton("View task","secondary-button",()=>{renderTaskFocus(task);setWorkspaceTab("tasks");});
      controls.append(statusSelect,openTask);card.append(title,desc,meta,controls);group.append(card);
    });
    taskList.append(group);
  });
  filterWorkspaceTasks();
  const mileList=document.getElementById("workspaceMilestones");mileList.innerHTML="";
  milestones.forEach(m=>{
    const row=document.createElement("article");row.className="milestone-card";
    const title=document.createElement("strong");title.textContent=m.title;
    const date=document.createElement("small");date.textContent=m.due_date?"Target: "+m.due_date:"No target date";
    const status=document.createElement("select");status.setAttribute("aria-label","Milestone status");
    [["upcoming","Upcoming"],["in_progress","In progress"],["completed","Completed"]].forEach(([v,l])=>{const o=document.createElement("option");o.value=v;o.textContent=l;o.selected=m.status===v;status.append(o);});
    status.addEventListener("change",async()=>{status.disabled=true;const res=await supabaseClient.from("project_milestones").update({status:status.value}).eq("id",m.id);if(res.error){showMessage(msg,res.error.message,true);status.value=m.status;}else await loadProjectWorkspace();status.disabled=false;});
    row.append(title,date,status);mileList.append(row);
  });
  document.getElementById("workspaceMemberCount").textContent=activeProjectMembers.length+" members";
  const teamHost=document.getElementById("workspaceTeamList");
  if(teamHost){
    teamHost.replaceChildren();
    if(!activeProjectMembers.length){
      const empty=document.createElement("p");empty.className="muted";empty.textContent="Your team will appear here when members join this project.";teamHost.append(empty);
    } else {
      activeProjectMembers.forEach(member=>{
        const card=document.createElement("article");card.className="workspace-team-card";
        const avatar=document.createElement("div");avatar.className="workspace-team-avatar";
        if(member.profiles?.avatar_url){const img=document.createElement("img");img.src=member.profiles.avatar_url;img.alt="";avatar.append(img);}
        else avatar.textContent=(member.profiles?.full_name||"M").trim().slice(0,1).toUpperCase();
        const details=document.createElement("div");details.className="workspace-team-details";
        const name=document.createElement("strong");name.textContent=member.profiles?.full_name||"Project member";
        const role=document.createElement("small");role.textContent=member.user_id===activeProject?.owner_id?"Project owner":(member.member_role||"Member").replace(/_/g," ");
        details.append(name,role);card.append(avatar,details);teamHost.append(card);
      });
    }
  }
  showMessage(msg,"Workspace updated.");
  await loadProjectExtras();
}
function showProjectGuide(topic){
  const title=document.getElementById("projectGuideAnswerTitle");
  const text=document.getElementById("projectGuideAnswerText");
  const action=document.getElementById("projectGuideAction");
  if(!title||!text||!action)return;
  const cards=[...document.querySelectorAll("#workspaceTasks .task-card")];
  const todo=cards.filter(card=>card.dataset.taskStatus==="todo").length;
  const active=cards.filter(card=>card.dataset.taskStatus==="in_progress").length;
  const done=cards.filter(card=>card.dataset.taskStatus==="done").length;
  const milestoneCount=document.querySelectorAll("#workspaceMilestones .milestone-card").length;
  const memberCount=activeProjectMembers.length;
  const answers={
    next:todo
      ?{title:"Your next step: choose a task",text:"There are "+todo+" task"+(todo===1?"":"s")+" waiting to start. Open Tasks, choose one, and change its status to In progress when you begin." ,target:"tasks",label:"Open Tasks"}
      :active
        ?{title:"Your next step: move work forward",text:"You have "+active+" task"+(active===1?"":"s")+" in progress. Check what is still needed, add a short update for your team, and mark each task complete when it is finished.",target:"tasks",label:"Review active tasks"}
        :cards.length&&done===cards.length
          ?{title:"Great progress — plan the next milestone",text:"Every current task is complete. Record the result, then create the next task or milestone if the project has more work to do.",target:"tasks",label:"Plan the next step"}
          :{title:"Start by creating your first task",text:"A task turns a project goal into one clear piece of work. Give it a short title, describe the expected result, and assign it if someone is responsible.",target:"tasks",label:"Create your first task"},
    tasks:{title:"Tasks are the small pieces of project work",text:"Create one task for each clear action. Add useful details, assign a teammate when needed, set a due date if there is one, then update its status: To do, In progress, or Completed.",target:"tasks",label:"Open the task board"},
    milestones:{title:"Milestones are important checkpoints",text:milestoneCount?"This project currently has "+milestoneCount+" milestone"+(milestoneCount===1?"":"s")+". Use milestones for major results or stages, not every small action. Give each one a clear success condition and target date.":"There are no milestones yet. Add one for a major checkpoint, such as completing research, approving a first draft, or launching the final result.",target:"tasks",label:"Add a milestone"},
    team:{title:"Good teamwork starts with clear ownership",text:memberCount+" member"+(memberCount===1?" is":"s are")+" currently listed in this project. Agree who owns each task, keep assignments realistic, and use the Team section to see who is involved.",target:"team",label:"Meet the team"},
    updates:{title:"Keep everyone informed in one place",text:"Post a short update when work starts, a decision is made, or something is finished. Mention what changed, what is needed next, and who needs to know.",target:"shared",label:"Share an update"}
  };
  const answer=answers[topic]||answers.next;
  title.textContent=answer.title;
  text.textContent=answer.text;
  action.textContent=answer.label+" →";
  action.dataset.guideTarget=answer.target;
  action.hidden=false;
}
function filterWorkspaceTasks(){
  const search=document.getElementById("taskBoardSearch");
  const status=document.getElementById("taskStatusFilter");
  const term=(search?.value||"").trim().toLowerCase();
  const selected=status?.value||"all";
  document.querySelectorAll("#workspaceTasks .task-card").forEach(card=>{
    const textMatch=!term||(card.dataset.taskSearch||"").includes(term);
    const statusMatch=selected==="all"||card.dataset.taskStatus===selected;
    card.hidden=!(textMatch&&statusMatch);
  });
  document.querySelectorAll("#workspaceTasks .task-column").forEach(column=>{
    const visible=[...column.querySelectorAll(".task-card")].filter(card=>!card.hidden).length;
    column.hidden=visible===0;
  });
}
function applyTaskTemplate(template){
  const templates={
    research:{title:"Research the topic",description:"Gather reliable information, note key findings and share useful sources with the team."},
    draft:{title:"Create the first draft",description:"Prepare an initial version, focus on the main ideas and share it for team feedback."},
    review:{title:"Review and improve",description:"Check the current work, identify improvements and leave clear feedback for the team."}
  };
  const selected=templates[template];
  if(!selected)return;
  document.getElementById("taskTitle").value=selected.title;
  document.getElementById("taskDescription").value=selected.description;
  document.getElementById("taskTitle").focus();
}
async function createProjectTask(event){
  event.preventDefault();const title=document.getElementById("taskTitle").value.trim();
  if(!title||!activeProjectId)return;
  const button=event.submitter;button.disabled=true;
  const {error}=await supabaseClient.from("project_tasks").insert({
    project_id:activeProjectId,title,description:document.getElementById("taskDescription").value.trim(),
    assignee_id:document.getElementById("taskAssignee").value||null,
    milestone_id:document.getElementById("taskMilestone").value||null,
    due_date:document.getElementById("taskDueDate").value||null,created_by:currentUser.id
  });
  button.disabled=false;
  if(error){showMessage(document.getElementById("workspaceMessage"),"Task could not be created: "+error.message,true);return;}
  event.target.reset();await loadProjectWorkspace();
}
async function createProjectMilestone(event){
  event.preventDefault();if(!activeProjectId)return;
  const button=event.submitter;button.disabled=true;
  const {error}=await supabaseClient.from("project_milestones").insert({
    project_id:activeProjectId,title:document.getElementById("milestoneTitle").value.trim(),
    description:document.getElementById("milestoneDescription").value.trim(),
    due_date:document.getElementById("milestoneDueDate").value||null,created_by:currentUser.id
  });
  button.disabled=false;
  if(error){showMessage(document.getElementById("workspaceMessage"),"Milestone could not be created: "+error.message,true);return;}
  event.target.reset();await loadProjectWorkspace();
}
async function inviteProjectMember(){
  const email=document.getElementById("inviteMemberEmail").value.trim().toLowerCase();
  const message=document.getElementById("workspaceMessage");
  if(!email)return;
  const {data,error}=await supabaseClient.from("profiles").select("id,full_name").eq("approval_status","approved");
  if(error){showMessage(message,error.message,true);return;}
  const match=(data||[]).find(p=>p.email?.toLowerCase()===email);
  if(!match){showMessage(message,"Use the member's account ID for now; email lookup is not available in the public profile table.",true);return;}
  const result=await supabaseClient.from("project_members").insert({project_id:activeProjectId,user_id:match.id,member_role:"member"});
  if(result.error){showMessage(message,result.error.message,true);return;}
  document.getElementById("inviteMemberEmail").value="";await loadProjectWorkspace();
}


async function loadMyWork(){
 const host=document.getElementById("myWorkList");if(!host||!currentUser)return;
 host.innerHTML="<p class='muted'>Loading your tasks…</p>";
 const {data:tasks,error}=await supabaseClient.from("project_tasks").select("*").eq("assignee_id",currentUser.id).order("due_date",{ascending:true}).limit(100);
 if(error){host.textContent="Could not load your tasks: "+error.message;return;}
 const ids=[...new Set((tasks||[]).map(t=>t.project_id))];
 const {data:projects}=ids.length?await supabaseClient.from("projects").select("id,title,description,owner_id").in("id",ids):{data:[]};
 const byId=new Map((projects||[]).map(p=>[p.id,p]));
 host.innerHTML="";
 const today=new Date().toISOString().slice(0,10);
 const overdue=(tasks||[]).filter(t=>t.status!=="done"&&t.due_date&&t.due_date<today).length;
 const pending=(tasks||[]).filter(t=>t.status!=="done").length;
 document.getElementById("myWorkStats").textContent=tasks.length+" assigned · "+pending+" active · "+overdue+" overdue";
 if(!tasks?.length){host.innerHTML="<p class='muted'>No tasks assigned to you yet. When a project team assigns work to you, it will appear here.</p>";return;}
 tasks.forEach(task=>{
  const card=document.createElement("article");card.className="my-task-card";
  const title=document.createElement("strong");title.textContent=task.title;
  const project=document.createElement("small");project.textContent=byId.get(task.project_id)?.title||"Project";
  const due=document.createElement("small");due.textContent=task.due_date?(task.due_date<today&&task.status!=="done"?"Overdue · ":"Due · ")+task.due_date:"No due date";
  const status=document.createElement("select");status.setAttribute("aria-label","Update your task progress");
  [["todo","To do"],["in_progress","In progress"],["done","Completed"]].forEach(([v,l])=>{const o=document.createElement("option");o.value=v;o.textContent=l;o.selected=v===task.status;status.append(o);});
  status.addEventListener("change",async()=>{status.disabled=true;const r=await supabaseClient.from("project_tasks").update({status:status.value}).eq("id",task.id);status.disabled=false;if(r.error){status.value=task.status;alert("Could not update task: "+r.error.message);return;}await loadMyWork();if(activeProjectId===task.project_id){await loadProjectWorkspace();await loadProjectExtras();}});
  const open=makeProjectButton("Open project","secondary-button",()=>{const p=byId.get(task.project_id);if(p)openProject(p,task.id);});
  card.append(title,project,due,status,open);host.append(card);
 });
}
async function loadProjectNotifications(){
 const host=document.getElementById("projectNotifications");if(!host||!currentUser)return;
 const {data,error}=await supabaseClient.from("project_notifications").select("id,message,created_at,read_at").eq("user_id",currentUser.id).order("created_at",{ascending:false}).limit(30);
 host.innerHTML="";
 if(error){host.textContent="Notifications unavailable: "+error.message;return;}
 if(!data?.length){host.innerHTML="<p class='muted'>No project notifications yet.</p>";return;}
 data.forEach(n=>{
  const row=document.createElement("article");row.className="project-notification"+(n.read_at?"":" unread");
  const message=document.createElement("span");message.textContent=n.message;
  const time=document.createElement("small");time.textContent=new Date(n.created_at).toLocaleString();
  row.append(message,time);
  if(!n.read_at){const b=makeProjectButton("Mark read","secondary-button",async()=>{b.disabled=true;const r=await supabaseClient.from("project_notifications").update({read_at:new Date().toISOString()}).eq("id",n.id);if(r.error){b.disabled=false;return;}loadProjectNotifications();});row.append(b);}
  host.append(row);
 });
}
async function loadProjectExtras(){
 if(!activeProjectId)return;
 const [comments,files,activity]=await Promise.all([
  supabaseClient.from("project_comments").select("id,user_id,content,created_at,profiles(full_name)").eq("project_id",activeProjectId).order("created_at",{ascending:false}).limit(50),
  supabaseClient.from("project_files").select("*").eq("project_id",activeProjectId).order("created_at",{ascending:false}).limit(50),
  supabaseClient.from("project_activity").select("id,summary,event_type,created_at,profiles(full_name)").eq("project_id",activeProjectId).order("created_at",{ascending:false}).limit(30)
 ]);
 const commentHost=document.getElementById("projectCommentList");commentHost.innerHTML="";
 if(comments.error){commentHost.textContent=comments.error.message;}else if(!comments.data.length){commentHost.innerHTML="<p class='muted'>No discussion yet. Start the conversation.</p>";}
 else comments.data.forEach(c=>{const row=document.createElement("article");row.className="project-comment";const who=document.createElement("strong");who.textContent=c.profiles?.full_name||"Project member";const body=document.createElement("p");body.textContent=c.content;const time=document.createElement("small");time.textContent=new Date(c.created_at).toLocaleString();row.append(who,body,time);commentHost.append(row);});
 const fileHost=document.getElementById("projectFileList");fileHost.innerHTML="";
 if(files.error){fileHost.textContent=files.error.message;}else if(!files.data.length){fileHost.innerHTML="<p class='muted'>No shared files yet.</p>";}
 else files.data.forEach(f=>{const row=document.createElement("article");row.className="project-file-row";const name=document.createElement("span");name.textContent=f.file_name;const size=document.createElement("small");size.textContent=(f.size_bytes/1024).toFixed(0)+" KB";const open=makeProjectButton("Open","secondary-button",async()=>{const r=await supabaseClient.storage.from("project-files").createSignedUrl(f.storage_path,60);if(r.error){alert(r.error.message);return;}window.open(r.data.signedUrl,"_blank","noopener");});row.append(name,size,open);fileHost.append(row);});
 const activityHost=document.getElementById("projectActivityList");activityHost.innerHTML="";
 if(activity.error){activityHost.textContent=activity.error.message;}else if(!activity.data.length){activityHost.innerHTML="<p class='muted'>Project activity will appear here.</p>";}
 else activity.data.forEach(a=>{const row=document.createElement("article");row.className="project-activity-row";const summary=document.createElement("span");summary.textContent=a.summary;const time=document.createElement("small");time.textContent=new Date(a.created_at).toLocaleString();row.append(summary,time);activityHost.append(row);});
}
async function addProjectComment(event){
 event.preventDefault();const input=document.getElementById("projectCommentInput"),content=input.value.trim();if(!content||!activeProjectId)return;
 const button=event.submitter;button.disabled=true;const {error}=await supabaseClient.from("project_comments").insert({project_id:activeProjectId,user_id:currentUser.id,content});button.disabled=false;
 if(error){showMessage(document.getElementById("workspaceMessage"),"Comment failed: "+error.message,true);return;}input.value="";await loadProjectExtras();
}
async function uploadProjectFile(event){
 event.preventDefault();const input=document.getElementById("projectFileInput"),file=input.files?.[0];if(!file||!activeProjectId)return;
 const allowed=["image/jpeg","image/png","image/webp","application/pdf","text/plain","application/zip","application/vnd.openxmlformats-officedocument.wordprocessingml.document","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","application/vnd.openxmlformats-officedocument.presentationml.presentation"];
 if(!allowed.includes(file.type)||file.size>20*1024*1024){showMessage(document.getElementById("workspaceMessage"),"Choose an allowed document or image up to 20 MB.",true);return;}
 const button=event.submitter;button.disabled=true;const safeName=file.name.replace(/[^a-zA-Z0-9._-]/g,"_");const path=activeProjectId+"/"+Date.now()+"-"+safeName;
 const upload=await supabaseClient.storage.from("project-files").upload(path,file,{upsert:false,contentType:file.type});
 if(upload.error){button.disabled=false;showMessage(document.getElementById("workspaceMessage"),"Upload failed: "+upload.error.message,true);return;}
 const record=await supabaseClient.from("project_files").insert({project_id:activeProjectId,uploaded_by:currentUser.id,file_name:file.name,storage_path:path,mime_type:file.type,size_bytes:file.size});
 button.disabled=false;
 if(record.error){await supabaseClient.storage.from("project-files").remove([path]);showMessage(document.getElementById("workspaceMessage"),"File record failed: "+record.error.message,true);return;}
 input.value="";await loadProjectExtras();
}


// Community announcements and account notifications
async function loadAnnouncements(){
  if(!supabaseClient)return;
  const feeds=["publicAnnouncementFeed","communityAnnouncementFeed"].map(id=>document.getElementById(id)).filter(Boolean);
  const {data,error}=await supabaseClient.from("community_announcements").select("id,title,body,is_pinned,created_at").eq("is_published",true).order("is_pinned",{ascending:false}).order("created_at",{ascending:false}).limit(30);
  feeds.forEach(feed=>{
    feed.replaceChildren();
    if(error){feed.textContent="Announcements are temporarily unavailable.";return;}
    if(!data||!data.length){feed.textContent="No announcements yet. Check back for updates.";return;}
    data.forEach(row=>{
      const card=document.createElement("article");card.className="announcement-card";
      const title=document.createElement("h3");title.textContent=row.title;
      const body=document.createElement("p");body.textContent=row.body;
      const date=document.createElement("small");date.textContent=(row.is_pinned?"Pinned · ":"")+new Date(row.created_at).toLocaleString();
      card.append(title,body,date);feed.append(card);
    });
  });
}
async function loadMemberNotifications(){
  const feed=document.getElementById("memberNotificationFeed"),count=document.getElementById("notificationCount");
  if(!feed||!currentUser||!supabaseClient)return;
  const {data,error}=await supabaseClient.from("member_notifications").select("id,title,message,read_at,created_at").eq("user_id",currentUser.id).order("created_at",{ascending:false}).limit(25);
  feed.replaceChildren();
  if(error){feed.textContent="Notifications could not be loaded.";return;}
  const unread=(data||[]).filter(x=>!x.read_at).length;if(count)count.textContent=unread+" new";
  if(!data||!data.length){feed.textContent="You have no notifications yet.";return;}
  data.forEach(row=>{
    const card=document.createElement("article");card.className="member-notification"+(row.read_at?"":" unread");
    const title=document.createElement("strong");title.textContent=row.title;
    const body=document.createElement("p");body.textContent=row.message;
    const date=document.createElement("small");date.textContent=new Date(row.created_at).toLocaleString();
    card.append(title,body,date);feed.append(card);
    if(!row.read_at){
      const readButton=document.createElement("button");readButton.type="button";readButton.className="notification-read-button";readButton.textContent="Mark as read";
      readButton.addEventListener("click",async()=>{
        const {error:readError}=await supabaseClient.from("member_notifications").update({read_at:new Date().toISOString()}).eq("id",row.id).eq("user_id",currentUser.id);
        if(!readError)loadMemberNotifications();
      });
      card.append(readButton);
    }
  });
}
async function publishAnnouncement(event){
  event.preventDefault();
  if(!currentProfile||currentProfile.role!=="admin")return;
  const msg=document.getElementById("announcementMessage"),btn=document.getElementById("publishAnnouncementButton");
  btn.disabled=true;
  const {error}=await supabaseClient.from("community_announcements").insert({
    title:document.getElementById("announcementTitleInput").value.trim(),
    body:document.getElementById("announcementBodyInput").value.trim(),
    is_pinned:document.getElementById("announcementPinnedInput").checked,
    created_by:currentUser.id
  });
  btn.disabled=false;
  if(error){showMessage(msg,"Could not publish: "+error.message,true);return;}
  event.target.reset();showMessage(msg,"Announcement published.");await loadAnnouncements();
}
function decodeVapidPublicKey(value){
  const padding="=".repeat((4-value.length%4)%4);
  const base64=(value+padding).replace(/-/g,"+").replace(/_/g,"/");
  const raw=atob(base64);
  return Uint8Array.from(raw,c=>c.charCodeAt(0));
}
async function enablePhoneAlerts(){
  const msg=document.getElementById("communityMessage");
  const button=document.getElementById("enablePhoneAlerts");
  if(!currentUser||!supabaseClient){showMessage(msg,"Sign in before enabling notifications.",true);return;}
  if(button.dataset.busy==="true")return;
  button.dataset.busy="true";button.disabled=true;button.textContent="Saving notification settings…";
  try{
    const email=(currentUser.email||"").trim().toLowerCase();
    if(!email)throw new Error("Your account email could not be found. Sign out and sign in again.");
    const {error:prefError}=await supabaseClient.from("notification_preferences").upsert({
      user_id:currentUser.id,email,email_enabled:true,updated_at:new Date().toISOString()
    },{onConflict:"user_id"});
    if(prefError)throw prefError;

    let pushReady=false;
    if("serviceWorker" in navigator && "PushManager" in window && "Notification" in window){
      const permission=Notification.permission==="granted"?"granted":await Notification.requestPermission();
      if(permission==="granted"){
        const configResponse=await fetch("./push-config.json",{cache:"no-store"});
        if(!configResponse.ok)throw new Error("Email alerts are saved, but phone push setup could not be loaded. Try again when connected.");
        const config=await configResponse.json();
        if(!config.publicKey)throw new Error("Email alerts are saved, but the push public key is missing.");
        const registration=await navigator.serviceWorker.register("./service-worker.js");
        await navigator.serviceWorker.ready;
        let subscription=await registration.pushManager.getSubscription();
        if(!subscription)subscription=await registration.pushManager.subscribe({
          userVisibleOnly:true,applicationServerKey:decodeVapidPublicKey(config.publicKey)
        });
        const json=subscription.toJSON();
        if(!json.endpoint||!json.keys?.p256dh||!json.keys?.auth)throw new Error("Email alerts are saved, but this device did not return a complete push subscription.");
        const {error:pushError}=await supabaseClient.from("push_subscriptions").upsert({
          user_id:currentUser.id,endpoint:json.endpoint,p256dh:json.keys.p256dh,auth:json.keys.auth,updated_at:new Date().toISOString()
        },{onConflict:"endpoint"});
        if(pushError)throw pushError;
        pushReady=true;
      }else{
        showMessage(msg,"Email notifications are saved. Phone notifications are still off because browser permission was not granted.");
      }
    }else{
      showMessage(msg,"Email notifications are saved. This browser does not support background push notifications.");
    }

    const {error:updateError}=await supabaseClient.from("notification_preferences").update({
      push_enabled:pushReady,push_enabled_at:pushReady?new Date().toISOString():null,updated_at:new Date().toISOString()
    }).eq("user_id",currentUser.id);
    if(updateError)throw updateError;
    if(pushReady){
      button.textContent="Notifications enabled";
      button.dataset.enabled="true";
      showMessage(msg,"Notifications enabled. Your email preference and this device are saved. You will not need to activate them again on this device.");
    }else{
      button.textContent="Email alerts saved · Finish phone setup";
      button.dataset.enabled="partial";
    }
  }catch(error){
    button.textContent="Finish notification setup";
    showMessage(msg,error.message||"Could not save notification settings. Please try again.",true);
  }finally{
    button.dataset.busy="false";
    button.disabled=button.dataset.enabled==="true";
  }
}
async function restoreNotificationActivation(){
  const button=document.getElementById("enablePhoneAlerts");
  if(!button||!currentUser||!supabaseClient)return;
  const {data,error}=await supabaseClient.from("notification_preferences")
    .select("email_enabled,push_enabled").eq("user_id",currentUser.id).maybeSingle();
  if(error||!data)return;
  if(data.email_enabled&&data.push_enabled){
    let hasDeviceSubscription=false;
    try{
      if("serviceWorker" in navigator&&"PushManager" in window){
        const registration=await navigator.serviceWorker.getRegistration("./");
        hasDeviceSubscription=!!(await registration?.pushManager.getSubscription());
      }
    }catch(_){}
    if(hasDeviceSubscription){
      button.textContent="Notifications enabled";
      button.dataset.enabled="true";
      button.disabled=true;
      return;
    }
  }
  if(data.email_enabled){
    button.textContent="Email alerts saved · Finish phone setup";
    button.dataset.enabled="partial";
  }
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
    .order("created_at", { ascending: false })
    .limit(200);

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

      if (member.approval_status !== "approved" && statusSelect.value === "approved") {
        try {
          const {data:sessionData}=await supabaseClient.auth.getSession();
          const response=await fetch(supabaseUrl+"/functions/v1/member-approval-notify",{
            method:"POST",headers:{"Content-Type":"application/json","apikey":supabaseKey,"Authorization":"Bearer "+sessionData.session.access_token},
            body:JSON.stringify({userId:member.id})
          });
          const delivery=await response.json().catch(()=>({}));
          if(!response.ok){
            showMessage(message,"Membership approved. Email: "+(delivery.email?.message||delivery.error||"not sent")+". Phone alert: "+(delivery.push?.message||"not confirmed")+".",true);
          }else{
            const emailStatus=delivery.email?.sent?"Email sent":"Email not sent";
            const pushStatus=delivery.push?.sent?("Phone alert sent to "+delivery.push.sent+" device(s)"):"Phone alert unavailable";
            showMessage(message,"Membership approved. "+emailStatus+". "+pushStatus+".");
          }
        } catch(err){console.warn("Approval email notification failed:",err);}
      }
      if (member.approval_status === "approved" || statusSelect.value !== "approved") {
        showMessage(message, "Member account updated.");
      }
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


const defaultAvatar = "data:image/svg+xml;charset=UTF-8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="50" fill="#e9edf8"/><circle cx="50" cy="37" r="18" fill="#aab5ce"/><path d="M17 94c3-22 16-33 33-33s30 11 33 33" fill="#aab5ce"/></svg>');
let activeChatUser = null, messageChannel = null, peopleCache = [];
function renderAvatar(img,url){if(img) img.src=url||defaultAvatar;}
async function uploadProfileAvatar(event){
 const file=event.target.files?.[0], msg=document.getElementById("avatarMessage"); if(!file||!currentUser)return;
 if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>5*1024*1024){showMessage(msg,"Choose a JPG, PNG or WEBP image no larger than 5 MB.",true);event.target.value="";return;}
 if(!["image/jpeg","image/png","image/webp"].includes(file.type)){showMessage(msg,"Choose a JPG, PNG or WEBP image.",true);event.target.value="";return;}
 if(file.size>5*1024*1024){showMessage(msg,"The image must be 5 MB or smaller.",true);event.target.value="";return;}
 showMessage(msg,"Uploading your picture...");
 const ext=file.type==="image/png"?"png":file.type==="image/webp"?"webp":"jpg", path=currentUser.id+"/profile."+ext;
 const {error:upErr}=await supabaseClient.storage.from("avatars").upload(path,file,{upsert:true,contentType:file.type,cacheControl:"3600"});
 if(upErr){showMessage(msg,"Upload failed: "+upErr.message,true);return;}
 const {data}=supabaseClient.storage.from("avatars").getPublicUrl(path), url=data.publicUrl+"?v="+Date.now();
 const {error}=await supabaseClient.from("profiles").update({avatar_url:url}).eq("id",currentUser.id);
 if(error){showMessage(msg,"Picture uploaded, but profile update failed: "+error.message,true);return;}
 currentProfile.avatar_url=url;renderAvatar(document.getElementById("profileAvatar"),url);showMessage(msg,"Profile picture updated.");event.target.value="";
}
async function loadPeople(){
 const box=document.getElementById("memberSearchResults");if(!box||!currentUser)return;box.textContent="Loading members...";
 const {data,error}=await supabaseClient.from("profiles").select("id,full_name,role,avatar_url").eq("approval_status","approved").neq("id",currentUser.id).order("full_name").limit(100);
 if(error){box.textContent="Could not load members: "+error.message;return;}peopleCache=data||[];renderPeople(peopleCache);
}
function renderPeople(people){
 const box=document.getElementById("memberSearchResults");if(!box)return;box.innerHTML="";
 if(!people.length){box.textContent="No matching members found.";return;}
 people.forEach(p=>{const b=document.createElement("button");b.type="button";b.className="person-row";const img=document.createElement("img");img.className="avatar-image small-avatar";renderAvatar(img,p.avatar_url);const span=document.createElement("span"),strong=document.createElement("strong"),small=document.createElement("small");strong.textContent=p.full_name||"Community member";small.textContent=p.role||"Member";span.append(strong,small);b.append(img,span);b.addEventListener("click",()=>openConversation(p));box.append(b);});
}
async function loadConversations(){
 const box=document.getElementById("conversationList");if(!box||!currentUser)return;
 const {data,error}=await supabaseClient.from("direct_messages").select("sender_id,recipient_id,content,created_at,read_at").or("sender_id.eq."+currentUser.id+",recipient_id.eq."+currentUser.id).order("created_at",{ascending:false}).limit(500);
 if(error){box.textContent="Could not load conversations: "+error.message;return;}
 const latest=new Map(),unread=new Map();
 (data||[]).forEach(m=>{
   const id=m.sender_id===currentUser.id?m.recipient_id:m.sender_id;
   if(!latest.has(id))latest.set(id,m);
   if(m.recipient_id===currentUser.id&&!m.read_at)unread.set(id,(unread.get(id)||0)+1);
 });
 const totalUnread=[...unread.values()].reduce((sum,n)=>sum+n,0);
 const inboxBadge=document.getElementById("messageUnreadCount");
 if(inboxBadge){inboxBadge.textContent=String(totalUnread);inboxBadge.hidden=!totalUnread;}
 const ids=[...latest.keys()];box.innerHTML="";
 if(!ids.length){box.textContent="Your conversations will appear here.";return;}
 const {data:users,error:userErr}=await supabaseClient.from("profiles").select("id,full_name,role,avatar_url").in("id",ids);
 if(userErr){box.textContent="Could not load conversation members.";return;}
 const byId=new Map((users||[]).map(p=>[p.id,p]));
 ids.forEach(id=>{
   const p=byId.get(id);if(!p)return;
   const b=document.createElement("button");b.type="button";b.className="person-row sc-conversation-row";
   const img=document.createElement("img");img.className="avatar-image small-avatar";renderAvatar(img,p.avatar_url);
   const span=document.createElement("span"),strong=document.createElement("strong"),small=document.createElement("small");
   strong.textContent=p.full_name||"Community member";
   const last=latest.get(id);small.textContent=(last.sender_id===currentUser.id?"You: ":"")+last.content.slice(0,55);
   span.append(strong,small);b.append(img,span);
   const count=unread.get(id)||0;
   if(count){const badge=document.createElement("span");badge.className="sc-unread-badge";badge.textContent=count>99?"99+":String(count);badge.setAttribute("aria-label",count+" unread messages");b.append(badge);}
   if(activeChatUser?.id===id)b.classList.add("active");
   b.addEventListener("click",()=>openConversation(p));box.append(b);
 });
}
async function markConversationRead(otherId){
 if(!currentUser||!otherId)return;
 const {error}=await supabaseClient.from("direct_messages").update({read_at:new Date().toISOString()})
   .eq("recipient_id",currentUser.id).eq("sender_id",otherId).is("read_at",null);
 if(error){console.warn("Could not mark messages as read:",error.message);return;}
}
async function openConversation(person){
 if(!currentUser||!person||person.id===currentUser.id)return;
 activeChatUser=person;document.querySelector(".message-layout")?.classList.add("chat-open");document.getElementById("chatEmpty").hidden=true;document.getElementById("chatActive").hidden=false;document.getElementById("chatName").textContent=person.full_name||"Community member";renderAvatar(document.getElementById("chatAvatar"),person.avatar_url);
 if(messageChannel){await supabaseClient.removeChannel(messageChannel);messageChannel=null;}
 await loadChatMessages();
 await markConversationRead(person.id);
 await loadConversations();
 const selectedId=person.id;
 messageChannel=supabaseClient.channel("dm-"+currentUser.id+"-"+selectedId)
  .on("postgres_changes",{event:"INSERT",schema:"public",table:"direct_messages"},async payload=>{
   const m=payload.new;
   if(activeChatUser?.id===selectedId&&((m.sender_id===currentUser.id&&m.recipient_id===selectedId)||(m.sender_id===selectedId&&m.recipient_id===currentUser.id))){
    appendChatMessage(m);
    if(m.recipient_id===currentUser.id)await markConversationRead(selectedId);
    await loadConversations();
   }
  })
  .on("postgres_changes",{event:"UPDATE",schema:"public",table:"direct_messages"},payload=>{
   const m=payload.new;
   if(m.sender_id===currentUser.id&&m.recipient_id===selectedId){
     const bubble=document.querySelector('[data-message-id="'+m.id+'"]');
     const status=bubble?.querySelector(".message-read-status");
     if(status)status.textContent=m.read_at?"Seen":"Sent";
   }
  }).subscribe();
}
async function loadChatMessages(){
 if(!activeChatUser||!currentUser)return;const area=document.getElementById("chatMessages");area.textContent="Loading messages...";
 const other=activeChatUser.id;
 const {data,error}=await supabaseClient.from("direct_messages").select("id,sender_id,recipient_id,content,created_at,read_at").or("and(sender_id.eq."+currentUser.id+",recipient_id.eq."+other+"),and(sender_id.eq."+other+",recipient_id.eq."+currentUser.id+")").order("created_at",{ascending:true}).limit(500);
 if(error){area.textContent="Could not load messages: "+error.message;return;}area.innerHTML="";(data||[]).forEach(appendChatMessage);area.scrollTop=area.scrollHeight;
}
function appendChatMessage(m){
 const area=document.getElementById("chatMessages");if(!area||!activeChatUser||area.querySelector('[data-message-id="'+m.id+'"]'))return;
 const b=document.createElement("div");b.className="chat-bubble"+(m.sender_id===currentUser.id?" mine":"");b.dataset.messageId=m.id;
 const body=document.createElement("div"),time=document.createElement("small");body.textContent=m.content;time.textContent=new Date(m.created_at).toLocaleString();b.append(body,time);
 if(m.sender_id===currentUser.id){const status=document.createElement("small");status.className="message-read-status";status.textContent=m.read_at?"Seen":"Sent";b.append(status);}
 area.append(b);area.scrollTop=area.scrollHeight;
}
async function sendDirectMessage(event){
 event.preventDefault();const input=document.getElementById("messageInput"),btn=document.getElementById("sendMessageButton"),content=input.value.trim();if(!content||!activeChatUser||!currentUser||btn.disabled)return;
 if(content.length>4000){showMessage(document.getElementById("messagesMessage"),"Messages must be 4,000 characters or fewer.",true);return;}
 btn.disabled=true;
 let error;
 try { ({error}=await supabaseClient.from("direct_messages").insert({sender_id:currentUser.id,recipient_id:activeChatUser.id,content})); }
 catch(err) { error=err; }
 finally { btn.disabled=false; }
 if(error){showMessage(document.getElementById("messagesMessage"),"Message not sent: "+error.message,true);return;}input.value="";await loadChatMessages();await loadConversations();
}
async function createProject(event) {
 event.preventDefault();if(!currentUser||!currentProfile||currentProfile.approval_status!=="approved")return;
 const title=document.getElementById("projectTitle").value.trim(),description=document.getElementById("projectDescription").value.trim();
 if(!title||title.length>100||description.length>1000)return;
 const button=document.querySelector("#projectForm button[type='submit']");if(button.disabled)return;button.disabled=true;
 const {error}=await supabaseClient.from("projects").insert({title,description,owner_id:currentUser.id});
 button.disabled=false;
 if(error){showMessage(document.getElementById("projectMessage"),error.message,true);return;}
 document.getElementById("projectForm").reset();showMessage(document.getElementById("projectMessage"),"Project created. Your workspace is ready.");await loadProjects();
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
  window.SteveConnectSupabaseClient = supabaseClient;

  statusText.textContent = "Checking Supabase connection…";

  supabaseClient.auth.getSession().then(({ data, error }) => {
    if (error) {
      statusText.textContent = "Supabase connection issue";
      showMessage(authMessage, error.message, true);
      return;
    }

    statusText.textContent = "Connected to Supabase";
    if (data.session) {
      checkUser(data.session.user);
    }
  }).catch(error => {
    statusText.textContent = "Supabase unavailable";
    showMessage(authMessage, "Steve Connect could not contact Supabase. Check your connection and reload the page.", true);
    console.warn("Steve Connect Supabase connection check failed:", error);
  });

  supabaseClient.auth.onAuthStateChange((event, session) => {
    if (event === "PASSWORD_RECOVERY") {
      setPasswordRecoveryMode(true);
      return;
    }
    if (event === "SIGNED_OUT") {
      currentUser = null;
      currentProfile = null;
      if(memberNotificationChannel){supabaseClient.removeChannel(memberNotificationChannel);memberNotificationChannel=null;}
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
document.getElementById("forgotPasswordButton").addEventListener("click", sendPasswordReset);
document.getElementById("passwordRecoveryForm").addEventListener("submit", saveRecoveredPassword);
document.getElementById("backToSignInButton").addEventListener("click", leavePasswordRecovery);
document.querySelectorAll("[data-toggle-password]").forEach(button => {
  button.addEventListener("click", () => window.SteveAuthUI.togglePasswordVisibility(button));
});
document.getElementById("resendConfirmationButton").addEventListener("click", resendConfirmationEmail);
document.getElementById("email").addEventListener("input", () => {
  const typedEmail = document.getElementById("email").value.trim().toLowerCase();
  if (pendingConfirmationEmail && typedEmail !== pendingConfirmationEmail) {
    document.getElementById("resendConfirmationButton").hidden = true;
    document.getElementById("resendCooldownMessage").hidden = true;
  } else if (pendingConfirmationEmail) {
    updateEmailConfirmationControls(pendingConfirmationEmail);
  }
});

document.getElementById("pendingSignOut").addEventListener("click", signOut);
document.getElementById("signOutButton").addEventListener("click", signOut);

document.querySelectorAll("[data-workspace-tab]").forEach(button => button.addEventListener("click", () => setWorkspaceTab(button.dataset.workspaceTab)));
document.querySelectorAll("[data-project-guide]").forEach(button=>button.addEventListener("click",()=>showProjectGuide(button.dataset.projectGuide)));
document.getElementById("projectGuideAction")?.addEventListener("click",event=>{
  const target=event.currentTarget.dataset.guideTarget;
  setWorkspaceTab(target==="team"||target==="shared"?target:"tasks");
  if(target==="tasks")document.getElementById("taskTitle")?.focus();
  if(target==="shared")document.getElementById("projectCommentInput")?.focus();
});
document.getElementById("projectSearch")?.addEventListener("input",filterProjectCards);
document.getElementById("taskBoardSearch")?.addEventListener("input",filterWorkspaceTasks);
document.getElementById("taskStatusFilter")?.addEventListener("change",filterWorkspaceTasks);
document.querySelectorAll("[data-task-template]").forEach(button=>button.addEventListener("click",()=>applyTaskTemplate(button.dataset.taskTemplate)));
document.querySelectorAll("[data-workspace-quick]").forEach(button=>button.addEventListener("click",()=>{
  const action=button.dataset.workspaceQuick;
  if(action==="task"){setWorkspaceTab("tasks");document.getElementById("taskTitle")?.focus();}
  if(action==="team"){setWorkspaceTab("team");}
  if(action==="update"){setWorkspaceTab("shared");document.getElementById("projectCommentInput")?.focus();}
}));
document.querySelectorAll("[data-project-action]").forEach(button => button.addEventListener("click", () => {
  const action=button.dataset.projectAction;
  const target=action==="create"?"projectForm":action==="my-work"?"myWorkList":"projectList";
  const element=document.getElementById(target);
  if(action==="create") document.getElementById("projectTitle")?.focus();
  if(element) element.scrollIntoView({behavior:"smooth",block:"center"});
}));
document.getElementById("projectForm").addEventListener("submit", createProject);
document.getElementById("announcementForm")?.addEventListener("submit", publishAnnouncement);
document.getElementById("enablePhoneAlerts")?.addEventListener("click", enablePhoneAlerts);
document.getElementById("taskForm").addEventListener("submit", createProjectTask);
document.getElementById("milestoneForm").addEventListener("submit", createProjectMilestone);
document.getElementById("projectCommentForm").addEventListener("submit",addProjectComment);
document.getElementById("projectFileForm").addEventListener("submit",uploadProjectFile);
document.getElementById("backToProjects").addEventListener("click",()=>{document.getElementById("projectWorkspace").hidden=true;document.getElementById("projectBrowse").hidden=false;activeProjectId=null;activeProject=null;activeTaskFocus=null;const u=new URL(window.location.href);u.searchParams.delete("project");u.searchParams.delete("task");u.hash="projects";window.history.replaceState({view:"projects"},"",u);loadProjects();});
document.getElementById("avatarInput").addEventListener("change", uploadProfileAvatar);
document.getElementById("profileEditForm").addEventListener("submit",saveProfileDetails);
 document.getElementById("profileEditToggle")?.addEventListener("click",()=>{
   const form=document.getElementById("profileEditForm");
   const open=form.hidden;
   form.hidden=!open;
   document.getElementById("profileEditToggle").setAttribute("aria-expanded",String(open));
   document.getElementById("profileEditToggle").textContent=open?"Close editor":"Edit profile";
   if(open)form.scrollIntoView({behavior:"smooth",block:"start"});
 });
 document.getElementById("cancelProfileEdit")?.addEventListener("click",()=>{
   const form=document.getElementById("profileEditForm");
   form.hidden=true;
   document.getElementById("profileEditToggle").setAttribute("aria-expanded","false");
   document.getElementById("profileEditToggle").textContent="Edit profile";
   loadProfileDetails();
 });
["profileHeadline","profileBio","profileLocation","profileWebsite","profileSkills"].forEach(id=>document.getElementById(id).addEventListener("input",updateProfilePreview));
document.getElementById("closeTaskFocus").addEventListener("click",()=>{document.getElementById("workspaceTaskFocus").hidden=true;activeTaskFocus=null;});
document.getElementById("saveTaskFocusStatus").addEventListener("click",saveTaskFocusStatus);
document.getElementById("taskSubmissionForm").addEventListener("submit",submitTaskWork);
document.getElementById("memberSearch").addEventListener("input", event => {
 const term=event.target.value.trim().toLowerCase();
 renderPeople(peopleCache.filter(p=>(p.full_name||"").toLowerCase().includes(term)));
});
document.getElementById("messageForm").addEventListener("submit", sendDirectMessage);
document.getElementById("backToConversations").addEventListener("click", () => {
  document.querySelector(".message-layout")?.classList.remove("chat-open");
});

document.querySelectorAll(".nav-button").forEach((button) => {
  button.addEventListener("click", () => {
    switchView(button.dataset.view);
  });
});

document.querySelectorAll("[data-go-view]").forEach((button) => {
  button.addEventListener("click", () => {
    switchView(button.dataset.goView);
    const navButton = document.querySelector('.nav-button[data-view="' + button.dataset.goView + '"]');
    if (navButton) navButton.focus({ preventScroll: true });
  });
});
window.addEventListener("hashchange", () => {
  const requestedView = window.location.hash.replace("#", "");
  if (requestedView) switchView(requestedView, { updateHistory: false });
});

setAuthMode("login");
showScreen("auth");
startApp();