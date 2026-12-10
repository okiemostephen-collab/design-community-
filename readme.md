# Design Community — Phase 1

A web-based creative community where designers and clients can connect and collaborate.

## Project structure

```text
design-community/
│
├── index.html
├── README.md
│
├── css/
│   └── styles.css
│
├── js/
│   ├── config.js
│   └── app.js
│
└── supabase/
    └── schema.sql

## Server-side email confirmation protection

The production Supabase project includes the `steve-email-auth` Edge Function. New-account signup and confirmation-email resend requests pass through this function.

- Three accepted requests per normalized email address are permitted.
- The third request starts a 15-minute cooldown enforced in Postgres.
- Failed Supabase Auth requests release their reserved attempt.
- Rate-limit records store a SHA-256 email hash rather than the raw email address.
- The rate-limit table is in the private schema, with RLS enabled and no browser-role access.
- The Edge Function uses a server-held secret key for rate-limit RPCs and a publishable key for Supabase Auth.
- The existing authentication UI shows remaining requests and a cooldown countdown.

Endpoint: `https://ovfkhwkpvlxlqigpvdwx.supabase.co/functions/v1/steve-email-auth`

Supabase's built-in email provider has a separate project-wide quota. This per-email cooldown does not override that quota. Configure custom SMTP in Supabase Authentication settings before production-scale email delivery.

Browser Origin/CORS checks are not a substitute for CAPTCHA or provider-level abuse controls. Enable Supabase Auth CAPTCHA (Turnstile or hCaptcha) before broad public registration.

## Steve Connect email confirmation protection

The production Supabase project uses the `steve-email-auth` Edge Function for account registration and confirmation-email resend requests.

- Three accepted email requests are allowed per normalized email address.
- The third accepted request starts a 15-minute cooldown enforced in PostgreSQL.
- A failed Supabase Auth request releases its reserved attempt.
- The rate-limit table stores a SHA-256 email hash, not the raw email address.
- The rate-limit table is in the private schema with RLS enabled and no browser-role access.
- The Edge Function uses a server-held secret for rate-limit RPCs and a publishable key for Supabase Auth.
- The existing registration and confirmation UI displays remaining attempts and the cooldown countdown.

**Function endpoint:** `https://ovfkhwkpvlxlqigpvdwx.supabase.co/functions/v1/steve-email-auth`

**Function source:** `supabase/functions/steve-email-auth/index.ts`

**Database migration record:** `supabase/migrations/20261208223424_scope_email_rate_limit_to_address.sql`

Supabase's built-in email provider has a separate project-wide sending quota. This per-email cooldown does not increase that quota. Configure custom SMTP in Supabase Authentication settings before production-scale delivery.

CORS origin checks are not a substitute for CAPTCHA or provider-level abuse protection. Enable Supabase Auth CAPTCHA (Turnstile or hCaptcha) before broad public registration.


## Steve Connect upgrade architecture

The existing HTML/CSS/JavaScript application remains the production interface during the gradual upgrade. Existing authentication, member approval, community announcements, projects, tasks, milestones, comments, file uploads, direct messages, profiles, admin tools, and notifications must continue working.

### Approved visual identity

Use the approved [Steve Connect Premium Identity](https://www.canva.com/design/DAHdKy2Hw2Y/XyLzTy5lQV8FwSRSe2dqPA/edit) as the brand source of truth:
- SC monogram: preserve the approved monogram; use the correct light/dark and monochrome variants for contrast.
- Core palette: Electric Blue `#087BFF`, Deep Navy `#080F2B`, Royal Violet `#8B35F5`, Cyan `#16D9F5`, and White `#FFFFFF`.
- Keep the approved Community, Projects, Messages, Profile, and Admin section-mark system consistent.
- Do not replace approved artwork with emoji or unrelated stock imagery. Use the approved exported assets when available.
- Keep the interface responsive, clear, image-led, and easy to navigate. Visual upgrades must not remove or hide existing functionality.

### Technology rollout

1. **TypeScript foundation (current phase):** shared request/response contracts for Edge Functions and a typed snapshot of the live database schema. The existing browser JavaScript remains in place while it is migrated in small, testable modules.
2. **SQL/PostgreSQL:** version-controlled schema and migrations, verified indexes, constraints, and least-privilege RLS policies. Do not weaken row security to silence advisor warnings.
3. **Deno + TypeScript:** typed Supabase Edge Functions for secure authentication, approvals, notifications, and integration workflows.
4. **Frontend completion:** gradually migrate feature modules to TypeScript while retaining the existing HTML/CSS presentation and all current user journeys.
5. **Python/FastAPI (final phase):** add the separately hosted intelligence, analytics, and automation service only after the frontend, database, and Edge Function foundations are stable.

### Verification

The GitHub Actions workflow checks the shared TypeScript contracts and the email-auth Edge Function. Run browser regression checks for sign-in, registration, approval, announcements, projects, messages, profile updates, admin actions, and notifications before merging any frontend or backend deployment.


## Authentication improvements

The sign-in panel includes an accessible show/hide password control and a password-recovery flow. The recovery link returns to the same GitHub Pages application, where a user can enter and confirm a new password. Configure the exact production site URL in Supabase Authentication's URL Configuration > Redirect URLs so password reset emails may safely return to the app.

The password visibility helper is authored in TypeScript and compiled to `js/typed/auth-ui.js`. The generated `supabase/database.types.ts` file is refreshed from the connected production schema. Python/FastAPI remains intentionally deferred until the frontend, database, and Edge Function foundations are stable.
