# MAMAN HAIDAR

Mobile-first digital asset OTC platform. The supplied HTML in `design-reference/` is retained as a visual reference only; it is not copied into the Vercel frontend build and its preview/sample-data behavior is not production code.

## Current scaffold

- `frontend/` — React, Vite, TypeScript, same-origin `/api/*` proxy and responsive branded shell.
- `backend/` — Express, TypeScript, Zod configuration, Postgres/Drizzle foundation, and SQL schema.
- `render.yaml` — Render web service blueprint for `maman-haidar-api`.
- Neon is the selected PostgreSQL provider. The connected project currently has the application schema staged in `backend/db/schema.sql`; no fake operational data is seeded.

## Environment variables

### Backend (local `.env` and Render)

- `DATABASE_URL` — Neon Postgres pooled connection string (provided by the connected Neon integration in v0; set as a secret in Render).
- `ADMIN_JWT_SECRET` — generate a unique random secret of at least 32 bytes; never commit it.
- `FRONTEND_ORIGIN` — exact production Vercel origin, for example `https://<your-project>.vercel.app` (no wildcard or trailing slash).
- `WHATSAPP_SUPPORT_NUMBER` — optional E.164 number such as `+2348012345678`; omit to hide public support.
- `PORT` — Render supplies this automatically; use `4000` locally.
- `INITIAL_ADMIN_EMAIL` and `INITIAL_ADMIN_PASSWORD` — only for the one-time admin bootstrap; remove them from deployment environment after creating the admin.

Copy `backend/.env.example` to `backend/.env` for local development. Never commit real secrets.

### Frontend

- `VITE_API_URL=/api` — same-origin requests in production.
- `VITE_API_PROXY_TARGET=http://localhost:4000` — local Vite-to-Express proxy target.

Vercel rewrites `/api/*` to the Render URL declared in `frontend/vercel.json`; update the destination if Render assigns a different service hostname. Set Vercel's project root directory to `frontend/`, and Render uses the repository's root `render.yaml`.

## Local development

1. Install frontend dependencies in `frontend/` and backend dependencies in `backend/` with `npm install`.
2. Set the backend variables above in `backend/.env`; use the Neon `DATABASE_URL` from the project integration.
3. Start the API from `backend/` with `npm run dev` and the UI from `frontend/` with `npm run dev`. Vite forwards `/api/*` to port 4000, so browser requests stay same-origin.
4. Apply `backend/db/schema.sql` to the connected PostgreSQL database before using data-backed routes. The database contains no sample orders, tokens/rates, wallets, or bank accounts.

## Deployment outline

1. **Neon:** use the connected Neon project and its pooled `DATABASE_URL`; apply the SQL schema. Its Free plan is non-expiring but has compute/storage/egress limits and may suspend compute when limits are reached, so it is not an uptime or backup SLA.
2. **Render:** create the service from `render.yaml`; configure `DATABASE_URL`, `ADMIN_JWT_SECRET`, `FRONTEND_ORIGIN`, and optionally `WHATSAPP_SUPPORT_NUMBER`. Render free web services may sleep and have cold starts.
3. **Vercel:** import the repository, set root directory to `frontend/`, set `VITE_API_URL=/api`, and deploy. The Vercel rewrite proxies API requests to the same Render backend and keeps browser cookies first-party. Update the rewrite hostname if Render's URL differs.
4. Bootstrap the first admin exactly once with `INITIAL_ADMIN_EMAIL` and `INITIAL_ADMIN_PASSWORD`, then remove those values from Render. No admin account is seeded automatically.
