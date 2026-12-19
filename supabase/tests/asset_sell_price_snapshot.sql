-- Run after applying migrations in a disposable Supabase/Postgres test database.
-- The entire fixture is rolled back and does not modify persistent test data.
begin;
do $$
declare
  v_network_id uuid;
  v_asset_id uuid;
  v_order_row_id uuid;
  v_symbol text := 'T' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  v_network_code text := 'SNAP_' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  v_original jsonb := '{"unitRate":"1250.50","currency":"NGN"}'::jsonb;
  v_after jsonb;
begin
  insert into public.networks(code, display_name, enabled)
  values (v_network_code, 'Snapshot test network', true)
  returning id into v_network_id;

  insert into public.assets(symbol, display_name, enabled, public_visible, ask_before_sending)
  values (v_symbol, 'Snapshot test asset', true, true, false)
  returning id into v_asset_id;

  insert into public.orders(
    order_id, side, asset_id, asset_symbol, network_id, network_code, quantity,
    whatsapp_encrypted, whatsapp_hash, idempotency_key, status, initial_rate_snapshot
  ) values (
    'MH-2026-22222222', 'SELL', v_asset_id, v_symbol, v_network_id, v_network_code, 1,
    'test-only-encrypted-value', 'test-only-hash', gen_random_uuid(), 'SUBMITTED', v_original
  ) returning id into v_order_row_id;

  begin
    update public.orders
    set initial_rate_snapshot = '{"unitRate":"1","currency":"NGN"}'::jsonb
    where id = v_order_row_id;
    raise exception 'snapshot mutation unexpectedly succeeded';
  exception when others then
    if sqlerrm = 'snapshot mutation unexpectedly succeeded' then
      raise;
    end if;
    if sqlerrm <> 'initial_order_rate_snapshot_is_immutable' then
      raise;
    end if;
  end;

  select initial_rate_snapshot into v_after from public.orders where id = v_order_row_id;
  if v_after is distinct from v_original then
    raise exception 'order snapshot changed after rejected update';
  end if;
end $$;
rollback;
