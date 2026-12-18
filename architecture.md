# Architecture & Design — MAMAN HAIDAR

## Product and technical architecture
MAMAN HAIDAR is a guest-first digital-asset OTC request and coordination platform. Customers create BUY or SELL requests and track them using both an unpredictable order reference and the originating WhatsApp number. Administrators coordinate manually; the product does not represent WhatsApp clicks, uploaded payment receipts, or blockchain references as verification.

The repository is a pnpm monorepo: `apps/web` (Next.js App Router, React, TypeScript, Tailwind-compatible CSS, Framer Motion, Three.js/React Three Fiber), `apps/api` (Fastify, TypeScript, Zod, Supabase server client), `packages/shared` (validation and state transitions), and `supabase/migrations` (PostgreSQL schema and RLS). The web client calls only the versioned API. Supabase privileged keys stay in the API environment. Financial and order state changes are server-authorized. Public order responses are allowlisted and must not include customer PII or unapproved deposit details.

Production integrations require an operator-configured Supabase project, strong PII encryption and lookup keys, configured business WhatsApp number, and a reviewed admin bootstrap. Missing integrations are surfaced as unavailable; no fake transaction or financial data is seeded. Infrastructure provisioned by the project host is not a substitute for the external Supabase project selected in the brief.

## Design direction
Three alternatives considered: (1) Modernist private-banking editorial, chosen; (2) dark institutional trading terminal; (3) tropical contemporary commerce. The chosen direction uses generous alabaster space, sharply composed editorial typography, restrained copper rules, and deep emerald as an anchor—not generic coin iconography.

- **Design Movement:** Modernist private-banking editorial, softened by warm Nigerian material cues.
- **Core Principles:** Quiet confidence; explicit transaction language; functional transparency; mobile-first clarity.
- **Color Philosophy:** Emerald signals deliberate stewardship, warm alabaster avoids cold exchange-template aesthetics, copper marks action and confirmation, slate carries high-contrast content.
- **Layout Paradigm:** Editorial split composition with offset typography and an atmospheric orbital 3D object; long-form sections use alternating open space and contained bands rather than repeated centered cards.
- **Signature Elements:** Custom MH interlocking monogram; thin copper orbit/linework; numbered process markers.
- **Interaction Philosophy:** Actions state exactly what they do; BUY and SELL remain distinct; progressive disclosure keeps risk-sensitive details hidden until authorized.
- **Animation:** Restrained low-frequency float and rotation, cursor parallax only on capable desktop, reduced-motion static treatment, no flashing or abrupt color shifts. 3D is lazy-loaded and has a CSS fallback.
- **Typography System:** Plus Jakarta Sans for display; Inter for body; JetBrains Mono for order references and numeric identifiers.
- **Brand Essence:** A guided, manually coordinated digital-asset OTC desk for customers who want clear transaction steps. Personality: composed, precise, discreet.
- **Brand Voice:** Calm, concrete, non-promissory. Examples: “Move your digital assets with confidence.” “Wait for order-specific instructions before sending.”
- **Wordmark & Logo:** Original linked MH letterform in a fine rounded square, paired with the exact wordmark MAMAN HAIDAR; no coin or token graphic.
- **Signature Brand Color:** Emerald `#0F3D2E`.

### Published Rates page reference treatment
The `/market` experience follows the user's supplied Published Rates screen recording: a dark-navy title band, white content canvas, vivid-blue search/actions, high-contrast active filter pills, compact expandable asset rows, green “Available” and peach “Ask Before Sending” tags, a pale-blue rate-safety notice, and a clear BUY-quote / Track Order footer CTA. The layout collapses to touch-friendly single-column rows on small screens. Search, statuses, assets, networks, and rates come from the public API only; because the current schema has no launch-stage or stablecoin classification, filters use configured availability and rate state rather than fabricated categories. No prices or asset examples are hard-coded.

## Runtime and delivery
Local development starts the Fastify API on 3001 and Next.js on 3000; Next proxies `/api/v1` to the API. The API can be deployed separately and its public URL configured in the web app. Supabase migrations are explicit and are not run automatically against a production database on application startup. Hosting and integration setup are documented in `docs/`.


## Order chat, quotes and live refresh
Guest orders may be created before network confirmation. Network selection is an order-specific admin/customer coordination step; BUY requests do not expose or require destination-wallet data in this flow. BUY and SELL both use private, expiring order quotes/offers with customer accept/decline actions. Acceptance alone does not authorize payment or delivery: BUY bank instructions require a live accepted BUY quote and an administrator-confirmed supported network; the bank snapshot is attached explicitly by an authenticated administrator. SELL wallet instructions remain separately gated by explicit order-level approval.

Order, chat, quote and notification tables are private: RLS is enabled, browser roles have no table grants, and the web client talks only to authenticated API routes. No browser Supabase Realtime subscription is used. The admin dashboard and order chat poll the API for changes and unread counts; polling is the supported fallback. New-order notification rows are inserted atomically by a database trigger in the order INSERT transaction. New schema is delivered as additive migrations; no production configuration values are seeded and production migrations are not applied by app startup.
