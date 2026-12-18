# Product requirements — MAMAN HAIDAR

## Identity and experience
- Exact brand spelling: MAMAN HAIDAR. English is the initial language, with Hausa-ready structure.
- Premium, responsive, accessible fintech aesthetic; the main brand uses emerald `#0F3D2E`, alabaster `#F7F6F2` and copper `#C86D3B`, while `/market` follows the user’s reference video with navy, white, bright blue, green availability tags and peach caution tags. Use Plus Jakarta Sans, Inter and JetBrains Mono.
- Landing page offers distinct BUY and SELL actions, supported assets, configured public SELL rates only, process explanation, tracking, FAQs and contact. Rates are empty/unavailable until explicitly configured; never publish a global BUY price.
- 3D hero is genuine WebGL, lazy-loaded, restrained and reduced-motion aware, with a static fallback.
- Market Rates includes API-backed search, expandable asset details, published-rate information, a private BUY-quote CTA and order tracking. Filters must reflect configured asset/rate state; do not invent launch-stage or stablecoin classifications absent from the data model.

## Transaction safety
- Guest BUY and SELL requests require an enabled asset, quantity and WhatsApp contact. Network confirmation is coordinated per order after submission; BUY does not collect destination-wallet data before quote acceptance.
- Order IDs use secure randomness. Tracking requires both order ID and WhatsApp number and returns generic failures.
- SELL: no wallet address is visible at creation or before explicit per-order admin confirmation; snapshot the approved wallet and terms.
- BUY and SELL: quotes/offers are order-specific, expiring and accepted/declined by the customer. A quote acceptance is a gate, not proof of payment or crypto delivery. For BUY, the admin confirms a supported network, then explicitly attaches a bank snapshot only after a live quote is accepted. Receipt upload never confirms payment. Admin must independently verify funds before crypto processing.
- Manual coordination and verification only. No false claims of automatic WhatsApp, bank, payment or blockchain verification.
- BUY and SELL have separate server-validated state machines. Important actions are audited. Internal notes and unnecessary PII stay private.
- Do not invent wallets, bank data, live rates, transactions, prices, licensing, statistics or trust claims.

## Operations and security
- Admin access uses Supabase Auth and server-side role authorization; no public registration. Admin views use actual records only.
- Supabase PostgreSQL, private evidence storage, RLS, Zod validation, rate limits, secure CORS, secrets, and append-only audit data. Browser clients do not access private order tables or Supabase Realtime; authenticated API polling is the fallback/live-refresh mechanism.
- Encrypt customer contact values at rest where configured and use a keyed lookup hash; never log full phone numbers.
- Configurable assets, networks, rates, wallets, bank account, FAQs and business contact; sensitive operational details are never public.
- Keep production credentials external to version control. Unconfigured features must be clearly unavailable. Schema changes are additive migrations only; do not seed production financial/configuration values. Validate migrations in a non-production environment first, then review compatibility and backups before production application/deployment.
- Publish to `main` only when the connected canonical repository and normal push access allow it; never force-push.
