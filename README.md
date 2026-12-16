# maman-haidar

MAMAN HAIDAR — A premium digital asset OTC exchange platform featuring a modern 3D animated landing page, customer BUY/SELL orders, private quotations, WhatsApp-assisted coordination, secure order tracking, wallet management, payment verification.

Premium, guest-first digital-asset OTC request and order-tracking platform. Customers request BUY quotes or SELL orders; administrators coordinate terms and verify transactions manually. The application never supplies a public BUY price, invents a wallet or bank detail, treats uploaded receipts as payment proof, or exposes SELL deposit instructions before per-order administrator approval.

## Current implementation

The repository is a pnpm TypeScript monorepo. `apps/web` contains the Next.js public experience, order request and tracking routes, plus a restricted Supabase Auth sign-in and live-record admin overview. The landing hero uses an actual lazy-loaded React Three Fiber scene with reduced-motion support. `apps/api` contains Fastify endpoints for public settings/assets/SELL rates, BUY and SELL requests, private tracking, SELL transaction references and server-checked admin status transitions. `packages/shared` contains Zod schemas and BUY/SELL state machines. `supabase/migrations` contains the initial PostgreSQL schema, private RLS defaults, append-only audit table, order history trigger, and private evidence bucket. `docs/` records the main design and workflow decisions.

This is an initial production-oriented implementation, not yet a completed exchange operations console. The full administrative asset/rate/wallet/bank manager, quote issuance and acceptance, receipt/evidence upload handling, accounting reports, end-to-end acceptance tests, and deployment of external services remain to be finished/configured. Those gaps are deliberate and must not be represented as working features. No actual business contacts, rates, wallets, bank accounts, or transaction records are seeded.

## Architecture and stack

- Next.js App Router, React and TypeScript (`apps/web`)
- Fastify REST API, Zod request validation and Supabase server client (`apps/api`)
- Supabase Auth for admin identity; PostgreSQL schema and RLS through migrations
- Shared Zod validation and server-side transaction status transitions (`packages/shared`)
- pnpm workspace

The web app talks to the versioned API under `/api/v1`. During local development, Next rewrites API calls to Fastify on port 3001. In a deployment, configure `NEXT_PUBLIC_API_BASE_URL` to the API base ending in `/api/v1`. The API never sends its service-role key to the browser.

## Requirements

Node.js 22 or later and pnpm 11.25.0. Copy `.env.example` values into local environment files, then configure valid credentials using a secret manager for any hosted environment. Do not commit `.env` files.

```sh
pnpm install
pnpm dev
```

The web app listens at `http://localhost:3000`; Fastify listens at `http://localhost:3001`. The API health check is `GET http://localhost:3001/health`.

## Supabase setup

Create an independent Supabase project. Apply `supabase/migrations/202612160001_initial.sql` using the Supabase CLI or SQL editor. The migration enables RLS on private business tables and creates the private `order-evidence` bucket. Customer-facing record access is mediated through the API; do not add broad public table policies or expose the service-role key.

Configure the API with `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `PII_ENCRYPTION_KEY` (32 random bytes encoded as 64 hex characters), and `PII_LOOKUP_HMAC_KEY` (a separate random secret). Configure the web app with `NEXT_PUBLIC_SUPABASE_URL` and the Supabase **anon** key for invited-admin sign-in only. The service role is server-only. Keep production and development projects separate.

No real asset networks, SELL rates, receiving wallets or bank account are included. An owner must add and verify these details using secured administrative tooling before corresponding order operations can be enabled. The current setup has no complete manager UI, so these records should not be inserted casually or assumed available.

## First administrator

Disable public sign-up in Supabase Auth. Create/invite the first administrator through the Supabase dashboard using the owner's verified email, then insert an `admin_profiles` row for the Auth user UUID through a controlled privileged setup. Set `active = true` only after checking the identity and role. Never seed a default password or add open admin registration. The current web sign-in UI checks the API for an active profile; MFA should be required for production use.

## Commands

```sh
pnpm typecheck
pnpm test
pnpm build
pnpm lint
```

Shared unit tests cover BUY/SELL transition rules and core request validation. The API test script exists but currently contains no test cases. Do not claim the complete SELL/BUY acceptance matrix, database migration, file upload, browser or external-service checks passed until those tests are added and run against an isolated test environment.

## Deployment outline

**Vercel:** deploy `apps/web`, install from the repository root with pnpm, set the app's public API base and public Supabase Auth URL/anon key. Never add service-role or PII secrets to `NEXT_PUBLIC_*` variables.

**Render:** deploy `apps/api` as a Node service with build command `pnpm install --frozen-lockfile && pnpm --filter @maman/shared build && pnpm --filter @maman/api build`; start command `pnpm --filter @maman/api start`; health check `/health`; configure `PORT`, `WEB_ORIGIN`, Supabase URL/service-role secret, PII keys, and log level in the protected environment.

**Supabase:** apply migrations deliberately to the selected project, verify RLS and the private bucket, and ensure backups and operational access are configured before production traffic.

No Vercel, Render, or Supabase deployment was performed as part of this code change.

## Security notes and limitations

Tracking requires both order reference and keyed phone digest and is rate-limited. Errors are generic. Full phone numbers are not logged; stored phone values are encrypted and hashed using distinct secrets. SELL wallet instructions are read only from an approved order snapshot. BUY bank data is read from an order snapshot in the accepted-payment portion of tracking. A SELL transaction reference submission does not itself verify receipt. Admin API routes check a Supabase JWT and active administrator profile. RLS is enabled; privileged service-role access must remain backend-only.

Before production, perform a security review of role permissions and transitions; add transactional database RPCs for multi-row financial operations; implement quote lifecycle, per-order wallet/bank approval, private uploads and signed downloads, accounting and audit review; add sensitive-field access policy and MFA; add idempotent guest creation/OTP option; validate real browser behavior, migration and CORS; and add end-to-end acceptance tests. No service is currently deployed or claimed as operational.
