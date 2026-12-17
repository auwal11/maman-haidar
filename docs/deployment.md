# Deployment

## Vercel — web and API services

The repository-root `vercel.json` defines two services: `web` (`apps/web`, Next.js) and `api` (`apps/api`, Fastify). Keep the Vercel project rooted at the repository root so it can read the workspace manifest and lockfile. The top-level rewrites send `/api/(.*)` to the API service and all remaining paths to the web service; the API is public under `/api`, while the web service handles the rest of the site.

The browser calls the same-origin `/api/v1/...` paths. Do not set `NEXT_PUBLIC_API_BASE_URL` for this Vercel deployment; `apiUrl()` already uses relative paths by default. The Next.js rewrite to `localhost:3001` is development-only. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` only if enabling administrator sign-in.

The API does not call the web service or another internal application service, so no Vercel service binding is currently required. The browser's requests are routed by the public top-level rewrite, not by a service binding. Configure these API environment variables as protected values: `PORT` (Vercel-provided when available), `WEB_ORIGIN` (the exact deployed site origin for CORS), `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `PII_ENCRYPTION_KEY`, `PII_LOOKUP_HMAC_KEY`, and `LOG_LEVEL`. Keep the service-role and PII secrets out of web-service variables. Configure `WHATSAPP_BUSINESS_NUMBER` on the API if needed.

## Alternative hosting for the API — Render

Use root directory `apps/api` or a monorepo root build context. Build from the repository root: `pnpm install --frozen-lockfile && pnpm --filter @maman/shared build && pnpm --filter @maman/api build`. Start: `pnpm --filter @maman/api start`. Health path: `/health`. Provide `PORT`, `WEB_ORIGIN`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `PII_ENCRYPTION_KEY`, `PII_LOOKUP_HMAC_KEY`, and `LOG_LEVEL` as protected environment variables. Add the deployed frontend origin to the exact CORS allowlist. If using a separate API host, set `NEXT_PUBLIC_API_BASE_URL` in the web build to that API's base URL ending in `/api/v1`.

## Supabase

Create distinct development and production projects. Review and apply SQL migrations manually. Configure Auth invitation-only access, disable public signups, bootstrap an administrator, validate table RLS and private storage behavior, and set appropriate backups before customer traffic.

This repository has not been deployed to Vercel, Render, or Supabase. Production environment values and live business settings are intentionally absent.
