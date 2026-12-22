ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS payout_bank_name text,
  ADD COLUMN IF NOT EXISTS payout_account_number text,
  ADD COLUMN IF NOT EXISTS payout_account_name text;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orders_payout_bank_complete') THEN
    ALTER TABLE orders
      ADD CONSTRAINT orders_payout_bank_complete CHECK (
        (payout_bank_name IS NULL AND payout_account_number IS NULL AND payout_account_name IS NULL)
        OR (payout_bank_name IS NOT NULL AND payout_account_number IS NOT NULL AND payout_account_name IS NOT NULL)
      );
  END IF;
END $$;
