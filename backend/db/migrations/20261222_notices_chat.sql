BEGIN;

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
