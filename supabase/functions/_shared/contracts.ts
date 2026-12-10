export type EmailAuthAction = "signup" | "resend";

export function isEmailAuthAction(value: unknown): value is EmailAuthAction {
  return value === "signup" || value === "resend";
}

export interface EmailAuthRequestBody {
  action?: unknown;
  email?: unknown;
  password?: unknown;
  fullName?: unknown;
}

export interface RateLimitAttempt {
  allowed: boolean;
  attempts_remaining?: number;
  cooldown_until?: string | null;
}

export function readEmailAuthRequest(
  value: unknown,
): EmailAuthRequestBody | null {
  if (
    typeof value !== "object" || value === null || Array.isArray(value)
  ) {
    return null;
  }
  return value as EmailAuthRequestBody;
}

export function readRateLimitAttempt(value: unknown): RateLimitAttempt {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Email protection returned an invalid response.");
  }

  const record = value as Record<string, unknown>;
  if (typeof record.allowed !== "boolean") {
    throw new Error("Email protection returned an invalid response.");
  }

  return {
    allowed: record.allowed,
    ...(typeof record.attempts_remaining === "number"
      ? { attempts_remaining: record.attempts_remaining }
      : {}),
    ...(typeof record.cooldown_until === "string" ||
        record.cooldown_until === null
      ? { cooldown_until: record.cooldown_until }
      : {}),
  };
}
