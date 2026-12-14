/* Steve AI interface: additive home-card enhancement; existing navigation/data flows remain intact. */
(function () {
  "use strict";
  const history = [];
  let busy = false;
  const esc = (value) => String(value).replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
  function addMessage(role, text) {
    const log = document.getElementById("steveAiMessages");
    if (!log) return;
    const item = document.createElement("div");
    item.className = "steve-ai-message " + (role === "user" ? "is-user" : "is-assistant");
    item.textContent = text;
    log.appendChild(item);
    log.scrollTop = log.scrollHeight;
  }
  function openPanel() {
    const panel = document.getElementById("steveAiPanel");
    if (panel) { panel.hidden = false; document.getElementById("steveAiInput")?.focus(); }
  }
  function closePanel() {
    const panel = document.getElementById("steveAiPanel");
    if (panel) panel.hidden = true;
  }
  async function send() {
    const input = document.getElementById("steveAiInput");
    const sendButton = document.getElementById("steveAiSend");
    const message = input?.value.trim();
    if (!message || busy) return;
    busy = true; sendButton.disabled = true; input.value = "";
    addMessage("user", message);
    const log = document.getElementById("steveAiMessages");
    const pending = document.createElement("div");
    pending.className = "steve-ai-message is-assistant"; pending.textContent = "Steve is thinking…"; log.appendChild(pending);
    try {
      const result = await window.StevePythonAPI.chat(message, history, "general");
      pending.remove();
      addMessage("assistant", result.reply);
      history.push({role:"user",content:message},{role:"assistant",content:result.reply});
      while (history.length > 12) history.shift();
    } catch (error) {
      pending.remove();
      addMessage("assistant", error.message || "Steve AI is temporarily unavailable.");
    } finally {
      busy = false; sendButton.disabled = false; input.focus();
    }
  }
  function mount() {
    const nav = document.querySelector(".nav-scroll");
    if (nav && !document.getElementById("openSteveAiNav")) {
      const navButton = document.createElement("button");
      navButton.id = "openSteveAiNav";
      navButton.className = "nav-button";
      navButton.type = "button";
      navButton.innerHTML = '<span aria-hidden="true">✦</span><span>AI Assistant</span>';
      navButton.addEventListener("click", openPanel);
      nav.appendChild(navButton);
    }
    const card = document.querySelector(".sc-ai-card");
    if (card) {
      const button = card.querySelector(".sc-ai-button");
      if (button) { button.disabled = false; button.removeAttribute("aria-disabled"); button.textContent = "Ask Steve AI →"; button.addEventListener("click", openPanel); }
      card.querySelector(".sc-pill")?.replaceChildren(document.createTextNode("AI ASSISTANT"));
      const desc = card.querySelector("p");
      if (desc) desc.textContent = "Plan projects, organize tasks, improve your work and get practical suggestions with Steve AI.";
    }
    if (document.getElementById("steveAiPanel")) return;
    const panel = document.createElement("section");
    panel.id = "steveAiPanel"; panel.className = "steve-ai-panel"; panel.hidden = true;
    panel.innerHTML = '<header><div><span class="steve-ai-status-dot"></span><strong>Steve AI Assistant</strong><small>Your intelligent project companion</small></div><button type="button" id="steveAiClose" aria-label="Close Steve AI">×</button></header><div id="steveAiMessages" class="steve-ai-messages" aria-live="polite"><div class="steve-ai-message is-assistant">Hello! I’m Steve AI. I can help you plan projects, break work into tasks, draft content, understand code and think through your next steps. What are we working on?</div></div><form id="steveAiForm"><textarea id="steveAiInput" rows="2" maxlength="4000" placeholder="Ask Steve AI anything about your work…" required></textarea><button id="steveAiSend" type="submit">Send ↑</button></form><p class="steve-ai-footnote">AI responses can be inaccurate. Review important work before using it.</p>';
    document.body.appendChild(panel);
    document.getElementById("steveAiClose").addEventListener("click", closePanel);
    document.getElementById("steveAiForm").addEventListener("submit", event => { event.preventDefault(); send(); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount); else mount();
})();
