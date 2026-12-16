# Deployment

## Web — Vercel

Set the root directory to `apps/web` and use the repository's pnpm version. Build command: `pnpm --filter @maman/shared build && pnpm --filter @maman/web build`. Set `NEXT_PUBLIC_API_BASE_URL` to the Fastify public API base ending in `/api/v1`; set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` only for admin sign-in. Do not add the Supabase service role, PII encryption or lookup secret to web variables.

## API — Render

Use root directory `apps/api` or a monorepo root build context. Build from the repository root: `pnpm install --frozen-lockfile && pnpm --filter @maman/shared build && pnpm --filter @maman/api build`. Start: `pnpm --filter @maman/api start`. Health path: `/health`. Provide `PORT`, `WEB_ORIGIN`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `PII_ENCRYPTION_KEY`, `PII_LOOKUP_HMAC_KEY`, and `LOG_LEVEL` as protected environment variables. Add the deployed frontend origin to the exact CORS allowlist.

## Supabase

Create distinct development and production projects. Review and apply SQL migrations manually. Configure Auth invitation-only access, disable public signups, bootstrap an administrator, validate table RLS and private storage behavior, and set appropriate backups before customer traffic.

This repository has not been deployed to Vercel, Render, or Supabase. Production environment values and live business settings are intentionally absent.
