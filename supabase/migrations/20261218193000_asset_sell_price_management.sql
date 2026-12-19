-- Unified asset + SELL-price management. Additive only: existing orders, rate values,
-- credentials, and business records are preserved.

alter table public.assets
  add column if not exists publication_status text not null default 'DRAFT';

do $$ begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.assets'::regclass
      and conname = 'assets_publication_status_check'
  ) then
    alter table public.assets add constraint assets_publication_status_check
      check (publication_status in ('DRAFT','PUBLISHED','HIDDEN','ASK_BEFORE_SENDING'));
  end if;
end $$;

-- Preserve public behavior while avoiding false "Hidden" labels: the legacy schema
-- cannot distinguish an intentionally hidden asset from one that was never published.
update public.assets a
set publication_status = case
  when a.enabled and a.public_visible and a.ask_before_sending then 'ASK_BEFORE_SENDING'
  when a.enabled and a.public_visible and exists (
    select 1
    from public.sell_rates sr
    join public.networks n on n.id = sr.network_id and n.enabled
    join public.asset_networks an on an.asset_id = sr.asset_id and an.network_id = sr.network_id and an.enabled
    where sr.asset_id = a.id and sr.published and not sr.ask_before_sending and sr.effective_at <= now()
  ) then 'PUBLISHED'
  else 'DRAFT'
end;

create table if not exists public.sell_rate_history (
  id uuid primary key default gen_random_uuid(),
  asset_id uuid not null references public.assets(id) on delete restrict,
  network_id uuid references public.networks(id) on delete restrict,
  source_rate_id uuid references public.sell_rates(id) on delete set null,
  event text not null check (event in ('BASELINE','PRICE_SET','PRICE_CHANGED','STATUS_CHANGED')),
  previous_unit_rate numeric(30,12),
  unit_rate numeric(30,12),
  previous_currency char(3),
  currency char(3),
  previous_status text,
  publication_status text not null check (publication_status in ('DRAFT','PUBLISHED','HIDDEN','ASK_BEFORE_SENDING')),
  changed_by uuid references public.admin_profiles(user_id) on delete set null,
  changed_at timestamptz not null default now()
);
alter table public.sell_rate_history alter column network_id drop not null;
create index if not exists sell_rate_history_asset_idx
  on public.sell_rate_history(asset_id, changed_at desc);
create unique index if not exists sell_rate_history_baseline_rate_idx
  on public.sell_rate_history(source_rate_id) where event = 'BASELINE' and source_rate_id is not null;
alter table public.sell_rate_history enable row level security;
grant select on public.sell_rate_history to service_role;

-- Seed immutable baseline entries for rates that predate this migration.
insert into public.sell_rate_history(
  asset_id, network_id, source_rate_id, event, unit_rate, currency,
  publication_status, changed_by, changed_at
)
select sr.asset_id, sr.network_id, sr.id, 'BASELINE', sr.unit_rate, sr.currency,
       case when sr.ask_before_sending then 'ASK_BEFORE_SENDING'
            when sr.published then 'PUBLISHED'
            else 'DRAFT' end,
       sr.updated_by, sr.created_at
from public.sell_rates sr
where not exists (
  select 1 from public.sell_rate_history h
  where h.source_rate_id = sr.id and h.event = 'BASELINE'
);

create or replace function public.reject_sell_rate_price_mutation()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if old.asset_id is distinct from new.asset_id
     or old.network_id is distinct from new.network_id
     or old.unit_rate is distinct from new.unit_rate
     or old.currency is distinct from new.currency
     or old.effective_at is distinct from new.effective_at then
    raise exception 'sell_rate_price_versions_are_immutable';
  end if;
  return new;
end $$;

drop trigger if exists sell_rates_price_immutable on public.sell_rates;
create trigger sell_rates_price_immutable
before update on public.sell_rates
for each row execute function public.reject_sell_rate_price_mutation();

create or replace function public.reject_sell_rate_history_mutation()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  raise exception 'sell_rate_history_is_append_only';
end $$;

drop trigger if exists sell_rate_history_append_only on public.sell_rate_history;
create trigger sell_rate_history_append_only
before update or delete on public.sell_rate_history
for each row execute function public.reject_sell_rate_history_mutation();

create or replace function public.prevent_initial_rate_snapshot_mutation()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if old.initial_rate_snapshot is distinct from new.initial_rate_snapshot then
    raise exception 'initial_order_rate_snapshot_is_immutable';
  end if;
  return new;
end $$;

drop trigger if exists orders_initial_rate_snapshot_immutable on public.orders;
create trigger orders_initial_rate_snapshot_immutable
before update of initial_rate_snapshot on public.orders
for each row execute function public.prevent_initial_rate_snapshot_mutation();

create or replace function public.admin_save_asset_sell_workflow(
  p_asset_id uuid,
  p_asset_data jsonb,
  p_network_id uuid,
  p_unit_rate numeric,
  p_currency text,
  p_publication_status text,
  p_actor uuid
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_asset public.assets%rowtype;
  v_previous_rate public.sell_rates%rowtype;
  v_saved_rate public.sell_rates%rowtype;
  v_actor_role text;
  v_previous_status text;
  v_event text;
  v_now timestamptz := clock_timestamp();
  v_rate_changed boolean := false;
  v_rate_state_changed boolean := false;
  v_pair_was_published boolean := false;
begin
  select role into v_actor_role
  from public.admin_profiles
  where user_id = p_actor and active = true;
  if not found or v_actor_role not in ('owner','admin','accountant') then
    raise exception 'business_admin_required';
  end if;
  if p_publication_status is null or p_publication_status not in ('DRAFT','PUBLISHED','HIDDEN','ASK_BEFORE_SENDING') then
    raise exception 'invalid_publication_status';
  end if;
  if p_currency is null or p_currency !~ '^[A-Z]{3}$' then
    raise exception 'invalid_rate_currency';
  end if;
  if p_unit_rate is not null and (p_unit_rate <= 0 or p_unit_rate >= 1000000000000000000 or p_unit_rate <> round(p_unit_rate,12)) then
    raise exception 'invalid_sell_rate';
  end if;
  if (p_network_id is null) <> (p_unit_rate is null) then
    raise exception 'network_and_rate_must_be_set_together';
  end if;
  if p_asset_id is null and p_asset_data is null then
    raise exception 'asset_details_required';
  end if;
  if p_asset_id is not null and p_asset_data is null and p_publication_status in ('DRAFT','HIDDEN') then
    -- Status-only hide/draft requests are valid and do not edit the saved price.
    null;
  end if;
  if p_publication_status = 'PUBLISHED' and (p_unit_rate is null or p_network_id is null) then
    raise exception 'published_asset_requires_sell_price_and_network';
  end if;

  if p_asset_id is null then
    if nullif(trim(p_asset_data->>'symbol'),'') is null
       or nullif(trim(p_asset_data->>'display_name'),'') is null then
      raise exception 'asset_name_and_symbol_required';
    end if;
    insert into public.assets(
      symbol, display_name, category, description, icon_path, precision,
      enabled, public_visible, ask_before_sending, publication_status, updated_at
    ) values (
      upper(trim(p_asset_data->>'symbol')),
      trim(p_asset_data->>'display_name'),
      coalesce(p_asset_data->>'category','OTHER'),
      nullif(trim(p_asset_data->>'description'),''),
      nullif(trim(p_asset_data->>'icon_path'),''),
      coalesce((p_asset_data->>'precision')::smallint,8),
      p_publication_status in ('PUBLISHED','ASK_BEFORE_SENDING'),
      p_publication_status in ('PUBLISHED','ASK_BEFORE_SENDING'),
      p_publication_status = 'ASK_BEFORE_SENDING',
      p_publication_status,
      v_now
    ) returning * into v_asset;
  else
    select * into v_asset from public.assets where id = p_asset_id and archived_at is null for update;
    if not found then raise exception 'asset_not_found'; end if;
    v_previous_status := v_asset.publication_status;
    if p_asset_data is not null then
      update public.assets set
        symbol = coalesce(upper(nullif(trim(p_asset_data->>'symbol'),'')),symbol),
        display_name = coalesce(nullif(trim(p_asset_data->>'display_name'),''),display_name),
        category = coalesce(p_asset_data->>'category',category),
        description = case when p_asset_data ? 'description' then nullif(trim(p_asset_data->>'description'),'') else description end,
        icon_path = case when p_asset_data ? 'icon_path' then nullif(trim(p_asset_data->>'icon_path'),'') else icon_path end,
        precision = coalesce((p_asset_data->>'precision')::smallint,precision),
        updated_at = v_now
      where id = v_asset.id returning * into v_asset;
    end if;
  end if;

  if p_network_id is not null then
    if not exists (select 1 from public.networks where id = p_network_id and enabled = true) then
      raise exception 'enabled_network_required';
    end if;
    insert into public.asset_networks(asset_id,network_id,enabled)
    values(v_asset.id,p_network_id,true)
    on conflict (asset_id,network_id) do nothing;
    if p_publication_status = 'PUBLISHED' and not exists (
      select 1 from public.asset_networks
      where asset_id = v_asset.id and network_id = p_network_id and enabled = true
    ) then
      raise exception 'enabled_asset_network_pair_required';
    end if;
    select * into v_previous_rate
    from public.sell_rates
    where asset_id = v_asset.id and network_id = p_network_id
    order by created_at desc, effective_at desc, id desc
    limit 1 for update;
    v_rate_changed := not found
      or v_previous_rate.unit_rate is distinct from p_unit_rate
      or upper(trim(v_previous_rate.currency::text)) is distinct from p_currency
      or v_previous_rate.effective_at > v_now;
    select exists (
      select 1 from public.sell_rates
      where asset_id = v_asset.id and network_id = p_network_id and published = true
    ) into v_pair_was_published;
    v_rate_state_changed := v_rate_changed
      or v_previous_status is distinct from p_publication_status
      or v_pair_was_published is distinct from (p_publication_status = 'PUBLISHED')
      or v_previous_rate.ask_before_sending is distinct from (p_publication_status = 'ASK_BEFORE_SENDING');
  end if;

  -- Asset-wide non-published states disable every network. While the asset stays
  -- published, changing one network only versions that network's current rate.
  -- This preserves independently published prices on all other networks.
  update public.sell_rates
  set published = false,
      ask_before_sending = (p_publication_status = 'ASK_BEFORE_SENDING'),
      updated_by = p_actor,
      updated_at = v_now
  where asset_id = v_asset.id and published = true
    and (p_publication_status <> 'PUBLISHED' or network_id = p_network_id);

  if p_network_id is not null then
    if v_rate_changed then
      insert into public.sell_rates(
        asset_id, network_id, unit_rate, currency, published,
        ask_before_sending, effective_at, updated_by, updated_at
      ) values (
        v_asset.id, p_network_id, p_unit_rate, p_currency,
        p_publication_status = 'PUBLISHED',
        p_publication_status = 'ASK_BEFORE_SENDING',
        v_now, p_actor, v_now
      ) returning * into v_saved_rate;
    else
      update public.sell_rates
      set published = (p_publication_status = 'PUBLISHED'),
          ask_before_sending = (p_publication_status = 'ASK_BEFORE_SENDING'),
          updated_by = p_actor,
          updated_at = v_now
      where id = v_previous_rate.id returning * into v_saved_rate;
    end if;
  end if;

  update public.assets set
    enabled = (p_publication_status in ('PUBLISHED','ASK_BEFORE_SENDING')),
    public_visible = (p_publication_status in ('PUBLISHED','ASK_BEFORE_SENDING')),
    ask_before_sending = (p_publication_status = 'ASK_BEFORE_SENDING'),
    publication_status = p_publication_status,
    updated_at = v_now
  where id = v_asset.id returning * into v_asset;

  if p_network_id is not null and v_rate_state_changed then
    v_event := case
      when v_rate_changed and v_previous_rate.id is not null then 'PRICE_CHANGED'
      when v_rate_changed then 'PRICE_SET'
      else 'STATUS_CHANGED'
    end;
    insert into public.sell_rate_history(
      asset_id, network_id, source_rate_id, event,
      previous_unit_rate, unit_rate, previous_currency, currency,
      previous_status, publication_status, changed_by, changed_at
    ) values (
      v_asset.id, p_network_id, v_saved_rate.id, v_event,
      v_previous_rate.unit_rate, v_saved_rate.unit_rate,
      nullif(trim(v_previous_rate.currency::text),''), v_saved_rate.currency,
      v_previous_status, p_publication_status, p_actor, v_now
    );
  end if;

  if v_previous_status is distinct from p_publication_status then
    insert into public.sell_rate_history(
      asset_id, network_id, event, previous_status, publication_status, changed_by, changed_at
    ) values (
      v_asset.id, null, 'STATUS_CHANGED', v_previous_status, p_publication_status, p_actor, v_now
    );
  end if;

  insert into public.audit_logs(actor_type,actor_id,action,entity_type,entity_id,metadata)
  values(
    'admin',p_actor,'asset_sell_workflow.saved','asset',v_asset.id,
    jsonb_build_object(
      'publication_status',p_publication_status,
      'network_id',p_network_id,
      'previous_unit_rate',v_previous_rate.unit_rate,
      'unit_rate',case when v_saved_rate.id is not null then v_saved_rate.unit_rate else null end,
      'currency',case when v_saved_rate.id is not null then v_saved_rate.currency else null end
    )
  );

  return jsonb_build_object(
    'asset',to_jsonb(v_asset),
    'rate',case when v_saved_rate.id is null then null else to_jsonb(v_saved_rate) end,
    'publication_status',v_asset.publication_status
  );
end;
$$;

revoke all on function public.admin_save_asset_sell_workflow(uuid,jsonb,uuid,numeric,text,text,uuid) from public, anon, authenticated;
grant execute on function public.admin_save_asset_sell_workflow(uuid,jsonb,uuid,numeric,text,text,uuid) to service_role;
