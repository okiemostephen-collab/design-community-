/* Steve Connect guided demo assistant. No paid model or API key is needed for this mode. */
(function () {
  "use strict";
  const history = [];
  const $ = (id) => document.getElementById(id);
  const demoMode = () => String(window.STEVE_AI_MODE || "mock").toLowerCase() === "mock";
  const escapeText = (value) => String(value).replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
  function addMessage(role, text) {
    const host=$("steveAiMessages"); if(!host) return;
    const item=document.createElement("article");
    item.className="steve-ai-message "+(role==="user"?"user":"assistant");
    const title=document.createElement("strong"); title.textContent=role==="user"?"You":"Steve AI";
    const body=document.createElement("p"); body.textContent=text;
    item.append(title,body); host.appendChild(item); host.scrollTop=host.scrollHeight;
  }
  function localReply(message) {
    const q=message.toLowerCase();
    if(/\b(hello|hi|hey|good morning|good afternoon)\b/.test(q))
      return "Hello! What are you working on today? I can help you plan a project, organize tasks, draft an update or think through a coding problem. (Guided demo response.)";
    if(/project|roadmap|plan|milestone/.test(q))
      return "Let's structure the project in five steps:\n1. Define the outcome and who it serves.\n2. List the main deliverables.\n3. Break each deliverable into small, trackable tasks.\n4. Assign an owner, priority and realistic due date.\n5. Review progress and blockers regularly.\n\nTell me the project's goal and I can help you shape a more detailed outline. (Guided demo response.)";
    if(/task|todo|deadline|priority/.test(q))
      return "A clear task has one action, one owner, a priority and a due date. Keep large tasks broken into smaller steps, then move each through To do → In progress → In review → Completed. (Guided demo response.)";
    if(/message|communicat|team|collaborat/.test(q))
      return "For a useful team update, include: what has been completed, what is currently in progress, any blocker, and the next action with its owner. Keep project decisions in the relevant project discussion so teammates can find them. (Guided demo response.)";
    if(/write|draft|email|document|proposal|update/.test(q))
      return "I can help structure that. Start with the purpose, audience, three key points, supporting details and a clear next action. Tell me who will read it and the tone you want. (Guided demo response.)";
    if(/code|python|javascript|html|css|bug|error|api/.test(q))
      return "Let's troubleshoot systematically. Share the relevant code, the exact error message, what you expected to happen and what happened instead. We can isolate the issue one step at a time. (Guided demo response; live code reasoning is not enabled.)";
    if(/profile|bio|skill|portfolio/.test(q))
      return "A strong profile introduction explains what you do, the skills you bring, the kind of work you enjoy and how people can collaborate with you. Keep it specific and add examples of completed work. (Guided demo response.)";
    return "Thanks for explaining. I can help organize ideas, plan projects, structure tasks, draft content and explain technical concepts. What result would you like to achieve first? (Guided demo response; this is not live AI reasoning.)";
  }
  function setBusy(busy) {
    const button=$("steveAiSend"), input=$("steveAiInput");
    if(button) button.disabled=busy;
    if(input) input.disabled=busy;
  }
  async function sendMessage(text) {
    const message=String(text||"").trim();
    if(!message || $("steveAiSend")?.disabled) return;
    addMessage("user",message);
    history.push({role:"user",content:message});
    const input=$("steveAiInput"); if(input) input.value="";
    setBusy(true);
    const host=$("steveAiMessages");
    const pending=document.createElement("article"); pending.className="steve-ai-message assistant pending";
    pending.textContent="Steve is preparing a response…"; host.appendChild(pending); host.scrollTop=host.scrollHeight;
    try {
      let reply, live=false;
      if(!demoMode() && window.StevePythonAPI?.isConfigured()) {
        const result=await window.StevePythonAPI.chat(message,history.slice(-12),"general");
        reply=result.reply; live=result.mode==="live";
      } else {
        await new Promise(resolve=>setTimeout(resolve,450));
        reply=localReply(message);
      }
      pending.remove();
      const finalReply=live?reply:reply;
      addMessage("assistant",finalReply);
      history.push({role:"assistant",content:finalReply});
      while(history.length>12) history.shift();
      try { sessionStorage.setItem("steve-ai-demo-history",JSON.stringify(history)); } catch (_) {}
      const mode=$("steveAiMode"), label=$("steveAiConnectionLabel");
      if(mode) mode.textContent=live?"LIVE AI":"GUIDED DEMO MODE";
      if(label) label.textContent=live?"Live AI connected":"Guided demo · ready";
    } catch(error) {
      pending.remove();
      addMessage("assistant","I couldn't reach the live AI service: "+(error.message||"unknown error")+". Switch to guided demo mode or check the Python service connection.");
    } finally { setBusy(false); input?.focus(); }
  }
  function restoreHistory() {
    try {
      const saved=JSON.parse(sessionStorage.getItem("steve-ai-demo-history")||"[]");
      if(!Array.isArray(saved)) return;
      saved.slice(-12).forEach(item=>{
        if(item && ["user","assistant"].includes(item.role) && typeof item.content==="string") {
          history.push(item); addMessage(item.role,item.content);
        }
      });
    } catch (_) {}
  }
  function init() {
    const form=$("steveAiForm");
    if(!form || form.dataset.ready==="true") return;
    form.dataset.ready="true";
    form.addEventListener("submit",event=>{event.preventDefault();sendMessage($("steveAiInput")?.value);});
    document.querySelectorAll("[data-ai-prompt]").forEach(button=>button.addEventListener("click",()=>sendMessage(button.dataset.aiPrompt)));
    $("steveAiClear")?.addEventListener("click",()=>{
      history.length=0;
      const host=$("steveAiMessages");
      if(host) host.innerHTML='<article class="steve-ai-message assistant"><strong>Steve AI</strong><p>Chat cleared. What would you like to work on next?</p></article>';
      try{sessionStorage.removeItem("steve-ai-demo-history");}catch(_){}
    });
    const mode=$("steveAiMode"), label=$("steveAiConnectionLabel");
    if(mode) mode.textContent=demoMode()?"GUIDED DEMO MODE":(window.STEVE_PYTHON_API_URL?"PYTHON-POWERED MODE":"PYTHON MODE · NOT CONNECTED");
    if(label) label.textContent=demoMode()?"Guided demo · ready":(window.STEVE_PYTHON_API_URL?"Python API · ready to check":"Python API · deployment pending");
    restoreHistory();
  }
  if(document.readyState==="loading") document.addEventListener("DOMContentLoaded",init); else init();
})();
