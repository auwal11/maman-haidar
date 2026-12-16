# Database

Supabase PostgreSQL is the target database. The initial additive migration is `supabase/migrations/202612160001_initial.sql`. Run it only against a new or reviewed development project; keep production migrations controlled and backed up.

The schema includes `admin_profiles`, `assets`, `networks`, `asset_networks`, `sell_rates`, `wallets`, `bank_accounts`, `orders`, `order_status_history`, `order_wallet_snapshots`, `order_bank_snapshots`, `buy_quotes`, receipt and transaction evidence references, payment/crypto verifications, payouts, order accounting, audit logs, site settings, FAQ items, and notification logs. Monetary values use PostgreSQL `numeric`, quantities use `numeric(30,12)`, and timestamps use `timestamptz`.

Order rows keep the initial published SELL rate snapshot. Wallet and bank snapshots are separate immutable historical records. Contact values are held as AES-GCM ciphertext and HMAC lookup digest; use separate 32-byte encryption and HMAC secrets. RLS is enabled on the listed business tables without public policies. The API uses only the service role. The audit log is append-only, and the order insert trigger records initial status history and an audit event.

The migration creates one private `order-evidence` storage bucket, but authorized upload and signed-download endpoints are not yet implemented. The customer app must not attempt direct table reads or upload evidence until such endpoints are reviewed and built.
