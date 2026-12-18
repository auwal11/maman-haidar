# Architecture

The pnpm workspace separates `apps/web` (Next.js App Router UI), `apps/api` (Fastify REST API), `packages/shared` (Zod contracts and order state machines), and `supabase/migrations` (PostgreSQL/RLS). The public site provides guest order request and tracking routes. Next proxies local `/api/v1` calls to Fastify; hosted web builds use `NEXT_PUBLIC_API_BASE_URL`.

The API mediates order operations with server-side Supabase access. The browser never receives service-role credentials or reads sensitive database tables. The web application uses the anon key only to sign an invited administrator in; API authorization validates JWT and an active `admin_profiles` row. Contact numbers are encrypted at rest and matched by HMAC digest. Responses are allowlisted and tracking requires two factors of information (reference plus matching WhatsApp number).

SELL instructions belong to a specific order snapshot and remain null in public responses until an admin approval is present. BUY pricing is intended to be order-specific; only the public SELL rate endpoint returns published SELL rates. No globally visible wallets or bank accounts are exposed. Verification remains manual.

The landing hero uses an actual React Three Fiber/Three.js canvas with lazy loading and `prefers-reduced-motion` support. Visual identity uses emerald, alabaster and copper, with an original MH monogram. Detailed product and design requirements are captured in the root `requirements.md` and `architecture.md`.


## Additive order workflow update
The current order flow is quote-gated for both BUY and SELL. Guests provide asset, quantity and WhatsApp; network confirmation is performed per order after an administrator coordinates it. BUY destination wallet details are not collected or shown before the customer accepts the private quote. A BUY payment account is explicitly attached by an authenticated admin only after quote acceptance and supported network confirmation; its order snapshot is the only bank data shown to the matching customer. SELL wallet instructions have their own explicit approval gate.

Private tables remain API-only, with enabled RLS and no public/anon/authenticated grants. The client does not access Supabase Realtime; dashboard and order chat use authenticated API polling for fresh records and unread counts. An `AFTER INSERT` trigger writes the admin notification atomically with each order. Database changes are additive migrations, without production values seeded. Validate migrations safely in non-production first; apply and deploy only after compatibility and backup review, and do not perform those production actions without explicit operational authorization.
