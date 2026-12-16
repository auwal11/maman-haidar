# Security

Do not commit secrets or real payment instructions. Keep the Supabase service-role key on the API server only. The browser uses an anonymous Supabase key solely for Auth sign-in. Exact CORS origins, request schemas, Helmet headers and public rate limits are configured in Fastify.

Guest tracking checks both a secure order reference and HMAC phone digest, uses generic errors, and is rate-limited. Phone ciphertext uses AES-256-GCM; lookup and encryption keys are different settings. Logs redact common request contact fields and do not log customer numbers.

RLS is enabled on business tables with no broad public policies. Admin API routes validate the Supabase access token and active profile. Public sign-up is not included. The audit table rejects update/delete. Wallet and bank snapshots are per-order historical records. Never reveal a SELL wallet until the per-order approval exists. Never equate receipt upload with payment verification.

Before production: add role-specific authorization (owner/admin/accountant/support), MFA enforcement, audit of every sensitive mutation, atomic transaction RPCs, secure uploads and signed downloads, CORS/abuse review, secret rotation, production migration review, backups, vulnerability scanning, and end-to-end security tests. The current admin UI is a live overview and sign-in surface, not a complete administrative operations suite.
