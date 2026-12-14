/* Steve Connect Python API bridge. Reuses the signed-in Supabase session. */
(function () {
  "use strict";
  const base = () => String(window.STEVE_PYTHON_API_URL || "").trim().replace(/\/$/, "");
  async function request(path, body) {
    if (!base()) throw new Error("Steve AI is not connected yet. The Python API URL must be configured.");
    const client = window.SteveConnectSupabaseClient;
    if (!client || !client.auth) throw new Error("Steve Connect authentication is not ready.");
    const { data, error } = await client.auth.getSession();
    if (error) throw error;
    const token = data && data.session && data.session.access_token;
    if (!token) throw new Error("Please sign in to Steve Connect again.");
    const response = await fetch(base() + path, {
      method: body ? "POST" : "GET",
      headers: { "Accept": "application/json", "Authorization": "Bearer " + token, ...(body ? {"Content-Type":"application/json"} : {}) },
      ...(body ? {body: JSON.stringify(body)} : {})
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.detail || "Steve AI could not complete the request.");
    return payload;
  }
  window.StevePythonAPI = Object.freeze({
    isConfigured: () => Boolean(base()),
    status: () => request("/v1/ai/status"),
    chat: (message, history, mode) => request("/v1/ai/chat", {message, history: history || [], mode: mode || "general"})
  });
})();
