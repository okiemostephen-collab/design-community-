import {
  isEmailAuthAction,
  readEmailAuthRequest,
  readRateLimitAttempt,
} from "../_shared/contracts.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;

function readKey(mapName: string, legacyName: string): string {
  const mapped = Deno.env.get(mapName);
  if (mapped) {
    try {
      const parsed = JSON.parse(mapped);
      if (parsed.default) return parsed.default;
    } catch (_) {}
  }
  const legacy = Deno.env.get(legacyName);
  if (legacy) return legacy;
  throw new Error("Required Supabase function key is not configured.");
}

const PUBLISHABLE_KEY = readKey("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_ANON_KEY");
const SECRET_KEY = readKey("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY");
const ALLOWED_ORIGINS = new Set([
  "https://okiemostephen-collab.github.io",
  "http://localhost:5500",
  "http://127.0.0.1:5500"
]);

function reply(body: unknown, status: number, origin: string) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Vary": "Origin"
    }
  });
}

async function callRateRpc(name: string, email: string) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "apikey": SECRET_KEY
  };
  // Legacy service_role keys are JWTs. New sb_secret keys belong in apikey only.
  if (SECRET_KEY.startsWith("eyJ")) headers["Authorization"] = `Bearer ${SECRET_KEY}`;
  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers,
    body: JSON.stringify({ p_email: email })
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error("Email protection is temporarily unavailable.");
  return readRateLimitAttempt(payload);
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin") || "";
  const corsOrigin = ALLOWED_ORIGINS.has(origin) ? origin : "null";

  if (req.method === "OPTIONS") {
    return new Response("ok", {
      headers: {
        "Access-Control-Allow-Origin": corsOrigin,
        "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Vary": "Origin"
      }
    });
  }
  if (req.method !== "POST") return reply({ error: "Method not allowed." }, 405, corsOrigin);
  if (!ALLOWED_ORIGINS.has(origin)) return reply({ error: "Origin not allowed." }, 403, corsOrigin);

  try {
    const declaredLength = Number(req.headers.get("content-length") || 0);
    if (declaredLength > 8192) return reply({ error: "Request is too large." }, 413, corsOrigin);
    const parsedBody = readEmailAuthRequest(await req.json());
    if (!parsedBody) return reply({ error: "Invalid request body." }, 400, corsOrigin);
    const body = parsedBody;
    const action = body.action;
    const email = String(body.email || "").trim().toLowerCase();

    // Match whitespace correctly; never accept literal backslash-s characters.
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 320) {
      return reply({ error: "Enter a valid email address." }, 400, corsOrigin);
    }
    if (!isEmailAuthAction(action)) {
      return reply({ error: "Unsupported email action." }, 400, corsOrigin);
    }
    if (action === "signup" && (typeof body.password !== "string" || body.password.length < 6 || body.password.length > 128)) {
      return reply({ error: "Password must contain between 6 and 128 characters." }, 400, corsOrigin);
    }
    if (action === "signup" && String(body.fullName || "").trim().length > 120) {
      return reply({ error: "Full name must be 120 characters or fewer." }, 400, corsOrigin);
    }

    const attempt = await callRateRpc("steve_email_rate_reserve", email);
    if (!attempt?.allowed) {
      return reply({
        error: "Too many email requests. Please wait before trying again.",
        attemptState: attempt
      }, 429, corsOrigin);
    }

    const redirectTo = "https://okiemostephen-collab.github.io/design-community-/";
    const endpoint = action === "signup"
      ? `${SUPABASE_URL}/auth/v1/signup?redirect_to=${encodeURIComponent(redirectTo)}`
      : `${SUPABASE_URL}/auth/v1/resend?redirect_to=${encodeURIComponent(redirectTo)}`;
    const authBody = action === "signup"
      ? {
          email,
          password: body.password,
          data: { full_name: String(body.fullName || "").trim().slice(0, 120) }
        }
      : { type: "signup", email };

    const authResponse = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "apikey": PUBLISHABLE_KEY
      },
      body: JSON.stringify(authBody)
    });
    const authPayload = await authResponse.json().catch(() => ({}));

    if (!authResponse.ok) {
      // Release only the reservation for a failed Auth request.
      // Preserve the provider's error if the release RPC itself is unavailable.
      try {
        await callRateRpc("steve_email_rate_release", email);
      } catch (_) {}
      const providerMessage = authPayload.msg || authPayload.message ||
        authPayload.error_description || authPayload.error ||
        "Supabase could not process the email request.";
      return reply({
        error: providerMessage,
        attemptState: {
          allowed: true,
          attempts_remaining: Math.min(3, Number(attempt.attempts_remaining || 0) + 1),
          cooldown_until: null
        }
      }, authResponse.status, corsOrigin);
    }

    return reply({ data: authPayload, attemptState: attempt }, 200, corsOrigin);
  } catch (error) {
    return reply({
      error: error instanceof Error ? error.message : "Unexpected server error."
    }, 500, corsOrigin);
  }
});
