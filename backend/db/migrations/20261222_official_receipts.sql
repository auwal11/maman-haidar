BEGIN;

ALTER TABLE order_messages
  ADD COLUMN IF NOT EXISTS receipt_snapshot_json jsonb;

ALTER TABLE order_messages
  DROP CONSTRAINT IF EXISTS order_messages_message_type_check;

ALTER TABLE order_messages
  ADD CONSTRAINT order_messages_message_type_check
  CHECK (message_type IN ('TEXT', 'TRANSACTION_REFERENCE', 'SYSTEM', 'OFFICIAL_RECEIPT'));

ALTER TABLE order_messages
  DROP CONSTRAINT IF EXISTS order_messages_receipt_snapshot_check;

ALTER TABLE order_messages
  ADD CONSTRAINT order_messages_receipt_snapshot_check
  CHECK ((message_type = 'OFFICIAL_RECEIPT') = (receipt_snapshot_json IS NOT NULL));

CREATE UNIQUE INDEX IF NOT EXISTS order_messages_one_official_receipt_per_order_idx
  ON order_messages(order_id)
  WHERE message_type = 'OFFICIAL_RECEIPT';

CREATE OR REPLACE FUNCTION protect_official_receipt_snapshot() RETURNS trigger AS $$
BEGIN
  IF OLD.receipt_snapshot_json IS NOT NULL
    AND OLD.receipt_snapshot_json IS DISTINCT FROM NEW.receipt_snapshot_json THEN
    RAISE EXCEPTION 'Official receipt snapshots are immutable';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS order_messages_protect_receipt_snapshot ON order_messages;
CREATE TRIGGER order_messages_protect_receipt_snapshot
  BEFORE UPDATE ON order_messages
  FOR EACH ROW EXECUTE FUNCTION protect_official_receipt_snapshot();

COMMIT;
