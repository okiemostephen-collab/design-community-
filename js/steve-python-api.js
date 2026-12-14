/* Steve Connect — additive Python API bridge.
 * Reuses the existing Supabase session. Never stores credentials or creates a second login.
 */
(function () {
  "use strict";

  function getApiBaseUrl() {
    return String(window.STEVE_PYTHON_API_URL || "").trim().replace(/\/$/, "");
  }

  async function request(path, options = {}) {
    const baseUrl = getApiBaseUrl();
    if (!baseUrl) return { configured: false };

    const client = window.SteveConnectSupabaseClient;
    if (!client || !client.auth) {
      throw new Error("Steve Connect authentication is not ready.");
    }

    const { data, error } = await client.auth.getSession();
    if (error) throw error;
    const accessToken = data && data.session && data.session.access_token;
    if (!accessToken) throw new Error("Please sign in to Steve Connect again.");

    const response = await fetch(baseUrl + path, {
      method: options.method || "GET",
      headers: {
        "Accept": "application/json",
        "Authorization": "Bearer " + accessToken,
        ...(options.body ? { "Content-Type": "application/json" } : {})
      },
      ...(options.body ? { body: JSON.stringify(options.body) } : {})
    });

    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = payload.detail || payload.message || "The Steve Connect service could not complete the request.";
      throw new Error(message);
    }
    return { configured: true, data: payload };
  }

  window.StevePythonAPI = Object.freeze({
    isConfigured: () => Boolean(getApiBaseUrl()),
    verifyCurrentSession: () => request("/v1/me")
  });
})();
