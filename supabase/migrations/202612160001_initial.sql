create extension if not exists pgcrypto;

create table if not exists public.admin_profiles (
  user_id uuid primary key references auth.users(id) on delete restrict,
  role text not null check (role in ('owner','admin','accountant','support')),
  active boolean not null default false,
  display_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.networks (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  display_name text not null,
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.assets (
  id uuid primary key default gen_random_uuid(),
  symbol text not null unique check (symbol ~ '^[A-Z0-9]{2,16}$'),
  display_name text not null,
  icon_path text,
  precision smallint not null default 8 check (precision between 0 and 18),
  enabled boolean not null default false,
  public_visible boolean not null default false,
  ask_before_sending boolean not null default true,
  archived_at timestamptz,
  display_order integer not null default 0,
  warning text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.asset_networks (
  asset_id uuid not null references public.assets(id) on delete restrict,
  network_id uuid not null references public.networks(id) on delete restrict,
  enabled boolean not null default true,
  warning text,
  primary key (asset_id,network_id)
);
create table if not exists public.sell_rates (
  id uuid primary key default gen_random_uuid(),
  asset_id uuid not null references public.assets(id) on delete restrict,
  network_id uuid not null references public.networks(id) on delete restrict,
  unit_rate numeric(30,12) not null check (unit_rate > 0),
  currency char(3) not null default 'NGN',
  published boolean not null default false,
  ask_before_sending boolean not null default false,
  effective_at timestamptz not null default now(),
  updated_by uuid references public.admin_profiles(user_id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists sell_rates_public_idx on public.sell_rates(asset_id,network_id,effective_at desc) where published = true and ask_before_sending = false;

create table if not exists public.wallets (
  id uuid primary key default gen_random_uuid(),
  asset_id uuid not null references public.assets(id) on delete restrict,
  network_id uuid not null references public.networks(id) on delete restrict,
  address text not null,
  memo_requirement text,
  network_instructions text,
  active boolean not null default false,
  archived_at timestamptz,
  created_by uuid references public.admin_profiles(user_id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.bank_accounts (
  id uuid primary key default gen_random_uuid(),
  bank_name text not null,
  account_name text not null,
  account_number text not null,
  currency char(3) not null default 'NGN',
  active boolean not null default false,
  created_by uuid references public.admin_profiles(user_id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_id text not null unique check (order_id ~ '^MH-[0-9]{4}-[A-Z2-9]{8}$'),
  side text not null check (side in ('BUY','SELL')),
  asset_id uuid not null references public.assets(id) on delete restrict,
  asset_symbol text not null,
  network_id uuid not null references public.networks(id) on delete restrict,
  network_code text not null,
  quantity numeric(30,12) not null check (quantity > 0),
  whatsapp_encrypted text not null,
  whatsapp_hash text not null,
  destination_address text,
  destination_memo text,
  idempotency_key uuid not null unique,
  status text not null default 'SUBMITTED',
  initial_rate_snapshot jsonb,
  quote_id uuid,
  quote_amount numeric(30,12),
  quote_currency char(3),
  quote_expires_at timestamptz,
  quote_terms text,
  quote_accepted_at timestamptz,
  customer_transaction_reference text,
  internal_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((side = 'BUY' and destination_address is not null) or side = 'SELL')
);
create index if not exists orders_created_idx on public.orders(created_at desc);
create index if not exists orders_status_side_idx on public.orders(side,status,created_at desc);
create index if not exists orders_phone_hash_idx on public.orders(whatsapp_hash);
create index if not exists orders_asset_idx on public.orders(asset_id,created_at desc);
create index if not exists orders_transaction_ref_idx on public.orders(customer_transaction_reference) where customer_transaction_reference is not null;

create table if not exists public.order_status_history (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  old_status text,
  new_status text not null,
  actor_type text not null check (actor_type in ('customer','admin','system')),
  actor_id uuid,
  customer_visible boolean not null default false,
  customer_message text,
  created_at timestamptz not null default now()
);
create index if not exists order_status_order_idx on public.order_status_history(order_id,created_at);

create table if not exists public.order_wallet_snapshots (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders(id) on delete restrict,
  asset_symbol text not null,
  network_code text not null,
  wallet_address text not null,
  memo_requirement text,
  network_instructions text,
  approved_at timestamptz not null,
  approved_by uuid not null references public.admin_profiles(user_id) on delete restrict,
  source_wallet_id uuid references public.wallets(id) on delete set null
);
create table if not exists public.order_bank_snapshots (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders(id) on delete restrict,
  bank_name text not null,
  account_name text not null,
  account_number text not null,
  amount_expected numeric(30,12) not null check(amount_expected > 0),
  currency char(3) not null,
  attached_at timestamptz not null default now(),
  attached_by uuid not null references public.admin_profiles(user_id) on delete restrict,
  source_bank_id uuid references public.bank_accounts(id) on delete set null
);

create table if not exists public.buy_quotes (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  asset_symbol text not null,
  quantity numeric(30,12) not null,
  unit_rate numeric(30,12) not null check(unit_rate > 0),
  total_payable numeric(30,12) not null check(total_payable > 0),
  currency char(3) not null,
  network_terms text not null,
  expires_at timestamptz not null,
  internal_notes text,
  issued_by uuid not null references public.admin_profiles(user_id) on delete restrict,
  status text not null default 'ISSUED' check(status in ('ISSUED','ACCEPTED','DECLINED','EXPIRED','SUPERSEDED')),
  created_at timestamptz not null default now()
);
create index if not exists buy_quotes_order_idx on public.buy_quotes(order_id,created_at desc);
alter table public.orders add constraint orders_quote_fk foreign key (quote_id) references public.buy_quotes(id) on delete restrict;

create table if not exists public.order_receipts (
  id uuid primary key default gen_random_uuid(), order_id uuid not null references public.orders(id) on delete restrict,
  storage_path text not null, mime_type text not null, byte_size bigint not null check(byte_size > 0), uploaded_at timestamptz not null default now(), uploaded_by text not null default 'customer'
);
create table if not exists public.transaction_evidence (
  id uuid primary key default gen_random_uuid(), order_id uuid not null references public.orders(id) on delete restrict,
  kind text not null check(kind in ('crypto_received','crypto_sent','sell_payout','buy_receipt','admin_document')),
  storage_path text not null, mime_type text not null, byte_size bigint not null check(byte_size > 0), uploaded_by uuid references public.admin_profiles(user_id) on delete set null, created_at timestamptz not null default now()
);
create table if not exists public.payment_verifications (
  id uuid primary key default gen_random_uuid(), order_id uuid not null references public.orders(id) on delete restrict,
  outcome text not null check(outcome in ('confirmed','not_received','under_review')), transaction_reference text, notes text,
  verified_by uuid not null references public.admin_profiles(user_id) on delete restrict, verified_at timestamptz not null default now()
);
create table if not exists public.crypto_verifications (
  id uuid primary key default gen_random_uuid(), order_id uuid not null references public.orders(id) on delete restrict,
  direction text not null check(direction in ('received','sent')), outcome text not null check(outcome in ('confirmed','not_found','under_review')),
  tx_hash text, notes text, verified_by uuid not null references public.admin_profiles(user_id) on delete restrict, verified_at timestamptz not null default now()
);
create table if not exists public.payouts (
  id uuid primary key default gen_random_uuid(), order_id uuid not null references public.orders(id) on delete restrict,
  amount numeric(30,12) not null check(amount > 0), currency char(3) not null, reference text, verified boolean not null default false,
  notes text, recorded_by uuid not null references public.admin_profiles(user_id) on delete restrict, created_at timestamptz not null default now()
);
create table if not exists public.order_accounting (
  id uuid primary key default gen_random_uuid(), order_id uuid not null unique references public.orders(id) on delete restrict,
  revenue numeric(30,12) not null default 0, acquisition_or_disposal_value numeric(30,12) not null default 0,
  customer_payout numeric(30,12) not null default 0, network_fees numeric(30,12) not null default 0,
  bank_charges numeric(30,12) not null default 0, other_expenses numeric(30,12) not null default 0,
  adjustments numeric(30,12) not null default 0, realized_profit numeric(30,12) not null,
  currency char(3) not null, notes text, confirmed boolean not null default false,
  confirmed_by uuid references public.admin_profiles(user_id) on delete restrict, confirmed_at timestamptz,
  updated_at timestamptz not null default now()
);
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(), actor_type text not null check(actor_type in ('admin','customer','system')),
  actor_id uuid, action text not null, entity_type text not null, entity_id uuid, metadata jsonb not null default '{}'::jsonb,
  ip_hash text, device_metadata jsonb, created_at timestamptz not null default now()
);
create index if not exists audit_entity_idx on public.audit_logs(entity_type,entity_id,created_at desc);
create index if not exists audit_created_idx on public.audit_logs(created_at desc);
create table if not exists public.site_settings (key text primary key, value jsonb not null default '{}'::jsonb, updated_by uuid references public.admin_profiles(user_id), updated_at timestamptz not null default now());
create table if not exists public.faq_items (id uuid primary key default gen_random_uuid(), question text not null, answer text not null, display_order integer not null default 0, published boolean not null default false, updated_by uuid references public.admin_profiles(user_id), updated_at timestamptz not null default now());
create table if not exists public.notification_logs (id uuid primary key default gen_random_uuid(), channel text not null, template text not null, order_id uuid references public.orders(id) on delete restrict, outcome text not null, provider_reference text, created_at timestamptz not null default now());

create or replace function public.reject_audit_mutation() returns trigger language plpgsql as $$ begin raise exception 'audit_logs is append-only'; end $$;
create trigger audit_append_only before update or delete on public.audit_logs for each row execute function public.reject_audit_mutation();

create or replace function public.log_new_order() returns trigger language plpgsql as $$
begin
  insert into public.order_status_history(order_id,old_status,new_status,actor_type,customer_visible,customer_message)
  values(new.id,null,new.status,'customer',true,'Order request received.');
  insert into public.audit_logs(actor_type,action,entity_type,entity_id,metadata)
  values('customer','order.created','order',new.id,jsonb_build_object('side',new.side,'asset',new.asset_symbol));
  return new;
end $$;
create trigger order_created_log after insert on public.orders for each row execute function public.log_new_order();

-- All business tables are private by default. Only the trusted API service role bypasses RLS.
do $$ declare t text; begin
  foreach t in array array['admin_profiles','networks','assets','asset_networks','sell_rates','wallets','bank_accounts','orders','order_status_history','order_wallet_snapshots','order_bank_snapshots','buy_quotes','order_receipts','transaction_evidence','payment_verifications','crypto_verifications','payouts','order_accounting','audit_logs','site_settings','faq_items','notification_logs'] loop
    execute format('alter table public.%I enable row level security',t);
  end loop;
end $$;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('order-evidence','order-evidence',false,10485760,array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict(id) do update set public=false,file_size_limit=10485760,allowed_mime_types=excluded.allowed_mime_types;
