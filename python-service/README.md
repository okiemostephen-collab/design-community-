# Steve Connect — Python services

This folder contains the separately hosted FastAPI service for Steve Connect. It is an additive backend: the existing HTML/CSS/JavaScript interface, Supabase database, Supabase Auth, and Edge Functions remain in place.

## First foundation

- `GET /health` — public service health check.
- `GET /v1/me` — verifies the caller's existing Supabase access token through Supabase Auth and returns the authenticated user's basic identity.
- No service-role key is used by this starter service. Never place a Supabase secret or service-role key in browser code or commit it to Git.
- CORS is restricted to the configured Steve Connect web origin.

## Run locally

1. Use Python 3.11 or newer.
2. Create and activate a virtual environment.
3. Install dependencies: `pip install -r requirements.txt`.
4. Copy `.env.example` to `.env` and set the Supabase publishable key for the connected Steve Connect project.
5. Start the API from this directory: `uvicorn app.main:app --reload`.
6. Check `http://127.0.0.1:8000/health` and the interactive API docs at `http://127.0.0.1:8000/docs`.
7. Run tests with `pytest`.

## Browser integration contract

The browser bridge in `js/steve-python-api.js` obtains the current access token from the existing Supabase client and sends it to `GET /v1/me` as an `Authorization: Bearer` header. The bridge is loaded without changing the dashboard UI. It remains dormant while `window.STEVE_PYTHON_API_URL` is empty. After deploying the API, set that value to its verified HTTPS base URL in `js/config.js`. The Python API must never receive a password or refresh token. The browser must continue using Supabase directly for existing database features until a feature is deliberately migrated behind a tested API contract.

## Hosting note

GitHub Pages serves static files; it does not execute Python. This API therefore needs a separate Python-capable host. Set `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, and `ALLOWED_ORIGINS` as host environment variables. Configure the final public API URL in the existing frontend only after deployment and smoke tests succeed.

## Brand and UI constraint

The API has no independent user interface. Its functionality will appear inside the existing Steve Connect screens, preserving the approved SC monogram, Electric Blue `#087BFF`, Deep Navy `#080F2B`, Royal Violet `#8B35F5`, Cyan `#16D9F5`, and current page layout.
