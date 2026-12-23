BEGIN;

CREATE TABLE IF NOT EXISTS admins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT admins_email_normalized CHECK (email = lower(trim(email)))
);

CREATE TABLE IF NOT EXISTS admin_sessions (
  jti uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id uuid NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  symbol text NOT NULL UNIQUE,
  name text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  sell_rate_ngn numeric(20, 2),
  sell_rate_published boolean NOT NULL DEFAULT false,
  homepage_market boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT assets_symbol_normalized CHECK (symbol = upper(trim(symbol))),
  CONSTRAINT assets_rate_nonnegative CHECK (sell_rate_ngn IS NULL OR sell_rate_ngn > 0),
  CONSTRAINT assets_published_rate_required CHECK (NOT sell_rate_published OR sell_rate_ngn IS NOT NULL),
  CONSTRAINT assets_market_rate_required CHECK (NOT homepage_market OR (is_active AND sell_rate_published))
);

CREATE TABLE IF NOT EXISTS wallets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_symbol text NOT NULL,
  network text NOT NULL DEFAULT 'Sidra Chain',
  label text NOT NULL DEFAULT '',
  address text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT wallets_token_symbol_normalized CHECK (token_symbol = upper(btrim(token_symbol))),
  CONSTRAINT wallets_network_valid CHECK (length(btrim(network)) BETWEEN 2 AND 60),
  CONSTRAINT wallets_label_length CHECK (length(label) <= 100),
  CONSTRAINT wallets_address_valid CHECK (length(btrim(address)) BETWEEN 4 AND 500)
);

CREATE TABLE IF NOT EXISTS bank_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bank_name text NOT NULL,
  account_name text NOT NULL,
  account_number text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_code text NOT NULL UNIQUE,
  order_type text NOT NULL CHECK (order_type IN ('BUY', 'SELL')),
  token_symbol text NOT NULL,
  token_name_snapshot text NOT NULL,
  quantity numeric(28, 8) NOT NULL CHECK (quantity > 0),
  whatsapp_e164 text NOT NULL CHECK (whatsapp_e164 ~ E'^\\+[1-9][0-9]{7,14}$'),
  status text NOT NULL DEFAULT 'NEW' CHECK (status IN ('NEW', 'QUOTED', 'PRICE_AGREED', 'INSTRUCTIONS_ASSIGNED', 'INCOMING_VERIFIED', 'COMPLETED', 'CANCELLED')),
  sell_rate_snapshot_ngn numeric(20, 2),
  initial_estimated_total_ngn numeric(20, 2),
  agreed_unit_rate_ngn numeric(20, 2),
  agreed_total_ngn numeric(20, 2),
  assigned_wallet_id uuid REFERENCES wallets(id) ON DELETE SET NULL,
  assigned_wallet_label_snapshot text,
  assigned_wallet_address_snapshot text,
  assigned_bank_account_id uuid REFERENCES bank_accounts(id) ON DELETE SET NULL,
  assigned_bank_name_snapshot text,
  assigned_account_name_snapshot text,
  assigned_account_number_snapshot text,
  payout_bank_name text,
  payout_account_number text,
  payout_account_name text,
  cancellation_reason text,
  incoming_verified_at timestamptz,
  incoming_verified_by uuid REFERENCES admins(id) ON DELETE SET NULL,
  fulfillment_confirmed_at timestamptz,
  fulfillment_confirmed_by uuid REFERENCES admins(id) ON DELETE SET NULL,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT orders_sell_estimate_pair CHECK ((sell_rate_snapshot_ngn IS NULL) = (initial_estimated_total_ngn IS NULL)),
  CONSTRAINT orders_estimated_rate_positive CHECK (sell_rate_snapshot_ngn IS NULL OR sell_rate_snapshot_ngn > 0),
  CONSTRAINT orders_agreed_pair CHECK ((agreed_unit_rate_ngn IS NULL) = (agreed_total_ngn IS NULL)),
  CONSTRAINT orders_agreed_rate_positive CHECK (agreed_unit_rate_ngn IS NULL OR agreed_unit_rate_ngn > 0),
  CONSTRAINT orders_agreed_total_positive CHECK (agreed_total_ngn IS NULL OR agreed_total_ngn > 0),
  CONSTRAINT orders_agreed_status_requires_terms CHECK (
    status NOT IN ('PRICE_AGREED', 'INSTRUCTIONS_ASSIGNED', 'INCOMING_VERIFIED', 'COMPLETED')
    OR (agreed_unit_rate_ngn IS NOT NULL AND agreed_total_ngn IS NOT NULL)
  ),
  CONSTRAINT orders_instructions_require_snapshot CHECK (
    status NOT IN ('INSTRUCTIONS_ASSIGNED', 'INCOMING_VERIFIED', 'COMPLETED')
    OR (order_type = 'BUY' AND assigned_bank_name_snapshot IS NOT NULL AND assigned_account_name_snapshot IS NOT NULL AND assigned_account_number_snapshot IS NOT NULL)
    OR (order_type = 'SELL' AND assigned_wallet_label_snapshot IS NOT NULL AND assigned_wallet_address_snapshot IS NOT NULL)
  ),
  CONSTRAINT orders_wallet_snapshot_pair CHECK ((assigned_wallet_label_snapshot IS NULL) = (assigned_wallet_address_snapshot IS NULL)),
  CONSTRAINT orders_bank_snapshot_complete CHECK (
    (assigned_bank_name_snapshot IS NULL AND assigned_account_name_snapshot IS NULL AND assigned_account_number_snapshot IS NULL)
    OR (assigned_bank_name_snapshot IS NOT NULL AND assigned_account_name_snapshot IS NOT NULL AND assigned_account_number_snapshot IS NOT NULL)
  ),
  CONSTRAINT orders_payout_bank_complete CHECK (
    (payout_bank_name IS NULL AND payout_account_number IS NULL AND payout_account_name IS NULL)
    OR (payout_bank_name IS NOT NULL AND payout_account_number IS NOT NULL AND payout_account_name IS NOT NULL)
  ),
  CONSTRAINT orders_instruction_kind_exclusive CHECK (assigned_wallet_id IS NULL OR assigned_bank_account_id IS NULL),
  CONSTRAINT orders_completion_gates CHECK (
    status <> 'COMPLETED' OR (incoming_verified_at IS NOT NULL AND fulfillment_confirmed_at IS NOT NULL AND completed_at IS NOT NULL)
  ),
  CONSTRAINT orders_cancel_reason CHECK (status <> 'CANCELLED' OR (cancellation_reason IS NOT NULL AND length(trim(cancellation_reason)) > 0))
);

CREATE TABLE IF NOT EXISTS order_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  offered_by text NOT NULL CHECK (offered_by IN ('ADMIN', 'CUSTOMER')),
  unit_rate_ngn numeric(20, 2) NOT NULL CHECK (unit_rate_ngn > 0),
  total_ngn numeric(20, 2) NOT NULL CHECK (total_ngn > 0),
  note text,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'ACCEPTED', 'SUPERSEDED', 'REJECTED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  accepted_at timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS order_offers_one_pending_per_order
  ON order_offers(order_id) WHERE status = 'PENDING';

CREATE TABLE IF NOT EXISTS order_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  sender text NOT NULL CHECK (sender IN ('ADMIN', 'CUSTOMER', 'SYSTEM')),
  message_type text NOT NULL DEFAULT 'TEXT' CHECK (message_type IN ('TEXT', 'TRANSACTION_REFERENCE', 'SYSTEM', 'OFFICIAL_RECEIPT')),
  body text NOT NULL CHECK (length(trim(body)) BETWEEN 1 AND 4000),
  receipt_snapshot_json jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT order_messages_receipt_snapshot_check CHECK ((message_type = 'OFFICIAL_RECEIPT') = (receipt_snapshot_json IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS order_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  actor_type text NOT NULL CHECK (actor_type IN ('ADMIN', 'CUSTOMER', 'SYSTEM')),
  actor_admin_id uuid REFERENCES admins(id) ON DELETE SET NULL,
  event_type text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS order_financials (
  order_id uuid PRIMARY KEY REFERENCES orders(id) ON DELETE RESTRICT,
  completed_total_ngn numeric(20, 2) NOT NULL CHECK (completed_total_ngn >= 0),
  realized_profit_ngn numeric(20, 2) NOT NULL,
  recorded_by uuid REFERENCES admins(id) ON DELETE SET NULL,
  recorded_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app_settings (
  setting_key text PRIMARY KEY,
  setting_value text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS admin_push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  endpoint text NOT NULL UNIQUE,
  p256dh text NOT NULL,
  auth text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS orders_status_created_idx ON orders(status, created_at DESC);
CREATE INDEX IF NOT EXISTS orders_type_status_created_idx ON orders(order_type, status, created_at DESC);
CREATE INDEX IF NOT EXISTS orders_whatsapp_code_idx ON orders(whatsapp_e164, order_code);
CREATE INDEX IF NOT EXISTS order_messages_order_created_idx ON order_messages(order_id, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS order_messages_one_official_receipt_per_order_idx ON order_messages(order_id) WHERE message_type = 'OFFICIAL_RECEIPT';
CREATE OR REPLACE FUNCTION protect_official_receipt_snapshot() RETURNS trigger AS $$
BEGIN
  IF OLD.receipt_snapshot_json IS NOT NULL AND OLD.receipt_snapshot_json IS DISTINCT FROM NEW.receipt_snapshot_json THEN
    RAISE EXCEPTION 'Official receipt snapshots are immutable';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS order_messages_protect_receipt_snapshot ON order_messages;
CREATE TRIGGER order_messages_protect_receipt_snapshot BEFORE UPDATE ON order_messages FOR EACH ROW EXECUTE FUNCTION protect_official_receipt_snapshot();
CREATE INDEX IF NOT EXISTS order_events_order_created_idx ON order_events(order_id, created_at);
CREATE INDEX IF NOT EXISTS order_offers_order_created_idx ON order_offers(order_id, created_at DESC);
CREATE INDEX IF NOT EXISTS order_financials_recorded_idx ON order_financials(recorded_at DESC);

CREATE OR REPLACE FUNCTION protect_order_snapshots() RETURNS trigger AS $$
BEGIN
  IF OLD.sell_rate_snapshot_ngn IS DISTINCT FROM NEW.sell_rate_snapshot_ngn
    OR OLD.initial_estimated_total_ngn IS DISTINCT FROM NEW.initial_estimated_total_ngn THEN
    RAISE EXCEPTION 'Initial SELL estimate snapshots are immutable';
  END IF;

  IF OLD.agreed_unit_rate_ngn IS NOT NULL AND (
    OLD.agreed_unit_rate_ngn IS DISTINCT FROM NEW.agreed_unit_rate_ngn
    OR OLD.agreed_total_ngn IS DISTINCT FROM NEW.agreed_total_ngn
  ) THEN
    RAISE EXCEPTION 'Agreed order terms are immutable';
  END IF;

  IF OLD.assigned_wallet_label_snapshot IS NOT NULL AND (
    OLD.assigned_wallet_label_snapshot IS DISTINCT FROM NEW.assigned_wallet_label_snapshot
    OR OLD.assigned_wallet_address_snapshot IS DISTINCT FROM NEW.assigned_wallet_address_snapshot
  ) THEN
    RAISE EXCEPTION 'Assigned wallet snapshots are immutable';
  END IF;

  IF OLD.assigned_bank_name_snapshot IS NOT NULL AND (
    OLD.assigned_bank_name_snapshot IS DISTINCT FROM NEW.assigned_bank_name_snapshot
    OR OLD.assigned_account_name_snapshot IS DISTINCT FROM NEW.assigned_account_name_snapshot
    OR OLD.assigned_account_number_snapshot IS DISTINCT FROM NEW.assigned_account_number_snapshot
  ) THEN
    RAISE EXCEPTION 'Assigned bank snapshots are immutable';
  END IF;

  IF NEW.sell_rate_snapshot_ngn IS NOT NULL AND (
    NEW.initial_estimated_total_ngn IS NULL
    OR NEW.initial_estimated_total_ngn <> round(NEW.sell_rate_snapshot_ngn * NEW.quantity, 2)
  ) THEN
    RAISE EXCEPTION 'Initial estimated total must equal the server-calculated rate times quantity';
  END IF;

  IF NEW.agreed_unit_rate_ngn IS NOT NULL AND (
    NEW.agreed_total_ngn IS NULL
    OR NEW.agreed_total_ngn <> round(NEW.agreed_unit_rate_ngn * NEW.quantity, 2)
  ) THEN
    RAISE EXCEPTION 'Agreed total must equal the server-calculated unit rate times quantity';
  END IF;

  IF NEW.status = 'COMPLETED' AND (
    NEW.incoming_verified_at IS NULL OR NEW.fulfillment_confirmed_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Both incoming verification and fulfillment confirmation are required';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger WHERE tgname = 'orders_protect_snapshots'
  ) THEN
    CREATE TRIGGER orders_protect_snapshots
      BEFORE UPDATE ON orders
      FOR EACH ROW EXECUTE FUNCTION protect_order_snapshots();
  END IF;
END;
$$;

CREATE TABLE IF NOT EXISTS public_notices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type text NOT NULL CHECK (type IN ('WANTED', 'PROMO', 'ANNOUNCEMENT')),
  title_en text NOT NULL,
  title_ha text NOT NULL,
  summary_en text NOT NULL,
  summary_ha text NOT NULL,
  requirements_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  offer_label text,
  custom_whatsapp_number text,
  is_active boolean NOT NULL DEFAULT true,
  expires_at timestamptz,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT public_notices_requirements_array CHECK (jsonb_typeof(requirements_json) = 'array' AND jsonb_array_length(requirements_json) <= 5),
  CONSTRAINT public_notices_requirements_text CHECK (NOT jsonb_path_exists(requirements_json, '$[*] ? (@.type() != "string")')),
  CONSTRAINT public_notices_whatsapp_e164 CHECK (custom_whatsapp_number IS NULL OR custom_whatsapp_number ~ E'^\\+[1-9][0-9]{7,14}$')
);

CREATE TABLE IF NOT EXISTS notice_inquiries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  inquiry_code text NOT NULL UNIQUE CHECK (inquiry_code ~ '^MH-REQ-[0-9]{4}-[A-F0-9]{8}$'),
  notice_id uuid REFERENCES public_notices(id) ON DELETE SET NULL,
  notice_title_en_snapshot text NOT NULL,
  notice_title_ha_snapshot text NOT NULL,
  notice_type_snapshot text NOT NULL CHECK (notice_type_snapshot IN ('WANTED', 'PROMO', 'ANNOUNCEMENT')),
  offer_label_snapshot text,
  whatsapp_override_snapshot text,
  customer_name text CHECK (customer_name IS NULL OR char_length(customer_name) <= 80),
  customer_whatsapp text NOT NULL CHECK (customer_whatsapp ~ E'^\\+[1-9][0-9]{7,14}$'),
  status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'TERMS_AGREED', 'COMPLETED', 'CLOSED')),
  agreed_terms_note text,
  agreed_amount_ngn numeric(18,2) CHECK (agreed_amount_ngn IS NULL OR agreed_amount_ngn >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS notice_inquiry_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  inquiry_id uuid NOT NULL REFERENCES notice_inquiries(id) ON DELETE CASCADE,
  sender_role text NOT NULL CHECK (sender_role IN ('CUSTOMER', 'ADMIN', 'SYSTEM')),
  message_type text NOT NULL CHECK (message_type IN ('TEXT', 'AGREED_TERMS', 'STATUS_CHANGE')),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 4000 AND body = btrim(body)),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS public_notices_active_expiry_sort_idx ON public_notices(is_active, expires_at, sort_order);
CREATE INDEX IF NOT EXISTS notice_inquiries_status_created_idx ON notice_inquiries(status, created_at DESC);
CREATE INDEX IF NOT EXISTS notice_inquiry_messages_inquiry_created_idx ON notice_inquiry_messages(inquiry_id, created_at ASC);

COMMIT;
