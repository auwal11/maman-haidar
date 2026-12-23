ALTER TABLE wallets
  ADD COLUMN IF NOT EXISTS network text NOT NULL DEFAULT 'Sidra Chain',
  ALTER COLUMN label SET DEFAULT '';

UPDATE wallets
SET token_symbol = upper(btrim(token_symbol)),
    network = btrim(network),
    label = btrim(label),
    address = btrim(address);

UPDATE wallets
SET network = 'Sidra Chain'
WHERE length(network) = 0;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'wallets_token_symbol_normalized') THEN
    ALTER TABLE wallets
      ADD CONSTRAINT wallets_token_symbol_normalized CHECK (token_symbol = upper(btrim(token_symbol)));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'wallets_network_valid') THEN
    ALTER TABLE wallets
      ADD CONSTRAINT wallets_network_valid CHECK (length(btrim(network)) BETWEEN 2 AND 60);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'wallets_label_length') THEN
    ALTER TABLE wallets
      ADD CONSTRAINT wallets_label_length CHECK (length(label) <= 100);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'wallets_address_valid') THEN
    ALTER TABLE wallets
      ADD CONSTRAINT wallets_address_valid CHECK (length(btrim(address)) BETWEEN 4 AND 500);
  END IF;
END $$;
