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
