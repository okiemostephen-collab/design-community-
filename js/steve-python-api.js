/* Steve Connect Python API bridge. Mock mode works without a hosted AI provider. */
(function () {
  "use strict";
  const base = () => String(window.STEVE_PYTHON_API_URL || "").trim().replace(/\/$/, "");
  async function request(path, body) {
    if (!base()) throw new Error("Python API is not configured.");
    const client = window.SteveConnectSupabaseClient;
    if (!client || !client.auth) throw new Error("Steve Connect authentication is not ready.");
    const {data,error}=await client.auth.getSession();
    if(error) throw error;
    const token=data?.session?.access_token;
    if(!token) throw new Error("Please sign in again.");
    const response=await fetch(base()+path,{
      method:body?"POST":"GET",
      headers:{"Accept":"application/json","Authorization":"Bearer "+token,...(body?{"Content-Type":"application/json"}:{})},
      ...(body?{body:JSON.stringify(body)}:{})
    });
    const payload=await response.json().catch(()=>({}));
    if(!response.ok) throw new Error(payload.detail||"Steve AI service is unavailable.");
    return payload;
  }
  window.StevePythonAPI=Object.freeze({
    isConfigured:()=>Boolean(base()),
    verifyCurrentSession:async()=>({configured:Boolean(base()),data:await request("/v1/me")}),
    status:()=>request("/v1/ai/status"),
    chat:(message,history=[],mode="general")=>request("/v1/ai/chat",{message,history,mode})
  });
})();
