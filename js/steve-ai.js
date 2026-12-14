/* Steve AI dashboard interface — additive to the approved Steve Connect UI. */
(function () {
  "use strict";
  const modal = document.getElementById("steveAiModal");
  const form = document.getElementById("steveAiForm");
  const input = document.getElementById("steveAiInput");
  const send = document.getElementById("steveAiSend");
  const feed = document.getElementById("steveAiMessages");
  const status = document.getElementById("steveAiStatus");
  if (!modal || !form || !input || !feed) return;

  const history = [];
  let busy = false;

  function projectContext() {
    const title = document.getElementById("workspaceTitle");
    const description = document.getElementById("workspaceDescription");
    const taskBoard = document.getElementById("workspaceTasks");
    const projectVisible = title && title.textContent.trim() && title.textContent.trim() !== "Project";
    return {
      project_title: projectVisible ? title.textContent.trim().slice(0, 120) : null,
      project_description: projectVisible && description ? description.textContent.trim().slice(0, 1200) : null,
      task_summary: projectVisible && taskBoard ? taskBoard.innerText.trim().slice(0, 1200) : null
    };
  }

  function addMessage(role, text) {
    const item = document.createElement("article");
    item.className = "steve-ai-message " + (role === "assistant" ? "is-assistant" : "is-user");
    const label = document.createElement("strong");
    label.textContent = role === "assistant" ? "STEVE AI" : "YOU";
    const body = document.createElement("p");
    body.textContent = text;
    item.append(label, body);
    feed.appendChild(item);
    feed.scrollTop = feed.scrollHeight;
    return item;
  }

  function open() {
    modal.hidden = false;
    document.body.classList.add("steve-ai-open");
    window.setTimeout(() => input.focus(), 30);
  }
  function close() {
    modal.hidden = true;
    document.body.classList.remove("steve-ai-open");
  }

  document.querySelectorAll("#openSteveAiButton, [data-open-steve-ai]").forEach(button => {
    button.addEventListener("click", open);
  });
  document.getElementById("steveAiClose")?.addEventListener("click", close);
  modal.addEventListener("click", event => { if (event.target === modal) close(); });

  document.querySelectorAll("[data-steve-ai-prompt]").forEach(button => {
    button.addEventListener("click", () => {
      input.value = button.getAttribute("data-steve-ai-prompt") || "";
      input.focus();
    });
  });

  form.addEventListener("submit", async event => {
    event.preventDefault();
    const message = input.value.trim();
    if (!message || busy) return;
    if (!window.StevePythonAPI || !window.StevePythonAPI.isConfigured()) {
      status.textContent = "Steve AI is waiting for the Python API deployment to be connected.";
      return;
    }
    busy = true;
    send.disabled = true;
    status.textContent = "Steve AI is thinking…";
    addMessage("user", message);
    input.value = "";
    try {
      const result = await window.StevePythonAPI.chat({
        message,
        history: history.slice(-8),
        context: projectContext()
      });
      const answer = result.data.answer;
      history.push({ role: "user", content: message }, { role: "assistant", content: answer });
      addMessage("assistant", answer);
      status.textContent = "Ready to help";
    } catch (error) {
      addMessage("assistant", error.message || "Steve AI could not respond. Please try again.");
      status.textContent = "Connection issue";
    } finally {
      busy = false;
      send.disabled = false;
      input.focus();
    }
  });
})();
