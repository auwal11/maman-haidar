-- BUY negotiation layer. Applied to production as 20261218174657.
-- BUY offers are versioned and immutable; generic order_quotes remains the SELL quote layer.

alter table public.orders
  add column if not exists agreed_offer_id uuid,
  add column if not exists agreed_unit_rate numeric,
  add column if not exists agreed_total_amount numeric,
  add column if not exists agreed_currency text,
  add column if not exists agreed_at timestamptz;

create table if not exists public.buy_offer_versions (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  version integer not null,
  asset_symbol text not null,
  quantity numeric not null check (quantity > 0),
  unit_rate numeric not null check (unit_rate > 0),
  total_amount numeric generated always as (round(quantity * unit_rate, 12)) stored,
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  sender_type text not null check (sender_type in ('admin','customer')),
  sender_id uuid,
  status text not null default 'ACTIVE' check (status in ('ACTIVE','REPLACED','ACCEPTED','EXPIRED','WITHDRAWN')),
  accepted_by_admin boolean not null default false,
  accepted_by_customer boolean not null default false,
  accepted_at timestamptz,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique(order_id, version)
);
create unique index if not exists buy_offer_one_active on public.buy_offer_versions(order_id) where status = 'ACTIVE';
create index if not exists buy_offer_order_version on public.buy_offer_versions(order_id, version desc);

create or replace function public.admin_send_buy_offer(p_order_ref text,p_unit_rate numeric,p_currency text,p_expires_at timestamptz,p_actor uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype; v integer; id uuid;
begin
  select * into o from orders where order_id=p_order_ref and side='BUY' for update;
  if not found or p_unit_rate <= 0 or p_expires_at <= now() then raise exception 'invalid_buy_offer'; end if;
  update buy_offer_versions set status='REPLACED' where order_id=o.id and status='ACTIVE';
  select coalesce(max(version),0)+1 into v from buy_offer_versions where order_id=o.id;
  insert into buy_offer_versions(order_id,version,asset_symbol,quantity,unit_rate,currency,sender_type,sender_id,expires_at)
  values(o.id,v,o.asset_symbol,o.quantity,p_unit_rate,upper(p_currency),'admin',p_actor,p_expires_at) returning id into id;
  update orders set status='AWAITING_CUSTOMER_ACCEPTANCE',updated_at=now() where id=o.id;
  return jsonb_build_object('id',id,'version',v,'total_amount',round(o.quantity*p_unit_rate,12),'status','ACTIVE');
end $$;

create or replace function public.customer_counter_buy_offer(p_order_ref text,p_phone_hash text,p_unit_rate numeric)
returns jsonb language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype; v integer; id uuid; cur text;
begin
  select * into o from orders where order_id=p_order_ref and side='BUY' and whatsapp_hash=p_phone_hash for update;
  if not found or p_unit_rate <= 0 then raise exception 'invalid_buy_counter'; end if;
  select currency into cur from buy_offer_versions where order_id=o.id and status='ACTIVE' order by version desc limit 1;
  if cur is null then cur := 'NGN'; end if;
  update buy_offer_versions set status='REPLACED' where order_id=o.id and status='ACTIVE';
  select coalesce(max(version),0)+1 into v from buy_offer_versions where order_id=o.id;
  insert into buy_offer_versions(order_id,version,asset_symbol,quantity,unit_rate,currency,sender_type,expires_at)
  values(o.id,v,o.asset_symbol,o.quantity,p_unit_rate,cur,'customer',now()+interval '7 days') returning id into id;
  update orders set status='AWAITING_ADMIN_CONTACT',updated_at=now() where id=o.id;
  return jsonb_build_object('id',id,'version',v,'total_amount',round(o.quantity*p_unit_rate,12),'status','ACTIVE');
end $$;

create or replace function public.accept_buy_offer(p_order_ref text,p_actor_type text,p_phone_hash text,p_actor uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype; q public.buy_offer_versions%rowtype;
begin
  select * into o from orders where order_id=p_order_ref and side='BUY' and (p_actor_type='admin' or whatsapp_hash=p_phone_hash) for update;
  if not found then raise exception 'order_not_found'; end if;
  select * into q from buy_offer_versions where order_id=o.id and status='ACTIVE' and expires_at>now() order by version desc limit 1 for update;
  if not found then raise exception 'offer_not_available'; end if;
  if p_actor_type='admin' and q.sender_type <> 'customer' then raise exception 'wrong_acceptor'; end if;
  if p_actor_type='customer' and q.sender_type <> 'admin' then raise exception 'wrong_acceptor'; end if;
  update buy_offer_versions set status='ACCEPTED',accepted_by_admin=true,accepted_by_customer=true,accepted_at=now() where id=q.id;
  update orders set agreed_offer_id=q.id,agreed_unit_rate=q.unit_rate,agreed_total_amount=q.total_amount,agreed_currency=q.currency,agreed_at=now(),status='PRICE_AGREED',updated_at=now() where id=o.id;
  return jsonb_build_object('offer_id',q.id,'version',q.version,'status','PRICE_AGREED','unit_rate',q.unit_rate,'total_amount',q.total_amount,'currency',q.currency);
end $$;

revoke all on function public.admin_send_buy_offer(text,numeric,text,timestamptz,uuid),public.customer_counter_buy_offer(text,text,numeric),public.accept_buy_offer(text,text,text,uuid) from public,anon,authenticated;
grant execute on function public.admin_send_buy_offer(text,numeric,text,timestamptz,uuid),public.customer_counter_buy_offer(text,text,numeric),public.accept_buy_offer(text,text,text,uuid) to service_role;
