-- Network selection is removed from customer/admin workflows. Existing network,
-- rate, wallet, and order records are preserved; new orders remain networkless.

create or replace function public.customer_decide_order_quote(
  p_order_ref text, p_phone_hash text, p_quote_id uuid, p_accept boolean
) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare
  o public.orders%rowtype;
  q public.order_quotes%rowtype;
  target text;
  now_at timestamptz := clock_timestamp();
begin
  select * into o from public.orders
    where order_id=p_order_ref and whatsapp_hash=p_phone_hash for update;
  if not found or o.status<>'AWAITING_CUSTOMER_ACCEPTANCE' then
    raise exception 'quote unavailable';
  end if;
  select * into q from public.order_quotes
    where id=p_quote_id and order_id=o.id for update;
  if not found or q.status<>'ISSUED' then raise exception 'quote unavailable'; end if;
  if q.expires_at<=now_at then
    update public.order_quotes set status='EXPIRED',decided_at=now_at where id=q.id;
    target:='EXPIRED';
  elsif p_accept then
    update public.order_quotes set status='ACCEPTED',decided_at=now_at where id=q.id;
    target:=case when o.side='SELL' then 'AWAITING_WALLET_CONFIRMATION' else 'QUOTE_ACCEPTED' end;
  else
    update public.order_quotes set status='DECLINED',decided_at=now_at where id=q.id;
    target:='QUOTE_DECLINED';
  end if;
  insert into public.order_quote_events(quote_id,order_id,event,actor_role,created_at)
    values(q.id,o.id,lower(target),'customer',now_at);
  update public.orders set status=target,
    quote_accepted_at=case when target in ('QUOTE_ACCEPTED','AWAITING_WALLET_CONFIRMATION') then now_at else quote_accepted_at end,
    updated_at=now_at where id=o.id;
  insert into public.order_status_history(order_id,old_status,new_status,actor_type,customer_visible,customer_message)
    values(o.id,o.status,target,'customer',true,
      case when target in ('QUOTE_ACCEPTED','AWAITING_WALLET_CONFIRMATION') then 'Quotation accepted.'
           when target='QUOTE_DECLINED' then 'Quotation declined.'
           else 'Quotation expired before response.' end);
  insert into public.order_notifications(order_id,recipient_role,kind)
    values(o.id,'admin',case when target in ('QUOTE_ACCEPTED','AWAITING_WALLET_CONFIRMATION') then 'quote_accepted'
                             when target='EXPIRED' then 'quote_expired' else 'quote_declined' end);
  insert into public.audit_logs(actor_type,action,entity_type,entity_id,metadata)
    values('customer','order.quote_decided','order',o.id,jsonb_build_object('quote_id',q.id,'decision',target));
  return jsonb_build_object('status',target,'quote_id',q.id);
end $$;

create or replace function public.admin_approve_sell_wallet(
  p_order_ref text, p_wallet_id uuid, p_actor uuid
) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare
  o public.orders%rowtype;
  w public.wallets%rowtype;
  n public.networks%rowtype;
  now_at timestamptz := clock_timestamp();
begin
  select * into o from public.orders where order_id=p_order_ref for update;
  if not found or o.side<>'SELL' or o.status<>'AWAITING_WALLET_CONFIRMATION' then
    raise exception 'order is not awaiting wallet approval';
  end if;
  select wallet_row.* into w
    from public.wallets wallet_row
    join public.networks network_row on network_row.id=wallet_row.network_id and network_row.enabled
    join public.asset_networks pair_row on pair_row.asset_id=wallet_row.asset_id
      and pair_row.network_id=wallet_row.network_id and pair_row.enabled
    where wallet_row.id=p_wallet_id and wallet_row.asset_id=o.asset_id
      and wallet_row.active and wallet_row.archived_at is null;
  if not found then raise exception 'active supported wallet for this asset not found'; end if;
  select * into n from public.networks where id=w.network_id and enabled;
  if not found then raise exception 'wallet network is unavailable'; end if;
  insert into public.order_wallet_snapshots(
    order_id,asset_symbol,network_code,wallet_address,memo_requirement,
    network_instructions,approved_at,approved_by,source_wallet_id
  ) values(
    o.id,o.asset_symbol,n.code,w.address,w.memo_requirement,
    w.network_instructions,now_at,p_actor,w.id
  );
  -- The selected wallet's network is recorded only in the protected instruction snapshot.
  -- The order itself stays networkless; historical network fields are not rewritten.
  update public.orders set status='AWAITING_CUSTOMER_TRANSFER',updated_at=now_at where id=o.id;
  insert into public.order_status_history(order_id,old_status,new_status,actor_type,actor_id,customer_visible,customer_message)
    values(o.id,o.status,'AWAITING_CUSTOMER_TRANSFER','admin',p_actor,true,
      'An administrator approved order-specific deposit instructions.');
  insert into public.audit_logs(actor_type,actor_id,action,entity_type,entity_id,metadata)
    values('admin',p_actor,'sell.wallet_approved','order',o.id,jsonb_build_object('wallet_id',w.id));
  return jsonb_build_object('status','AWAITING_CUSTOMER_TRANSFER');
end $$;

create or replace function public.admin_attach_buy_bank_instructions(
  p_order_ref text, p_bank_id uuid, p_actor uuid
) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare
  o public.orders%rowtype;
  q public.order_quotes%rowtype;
  v public.buy_offer_versions%rowtype;
  b public.bank_accounts%rowtype;
  now_at timestamptz := clock_timestamp();
  amount numeric;
  cur text;
  offer_id uuid;
begin
  select * into o from public.orders where order_id=p_order_ref for update;
  if not found or o.side<>'BUY' then raise exception 'BUY order required'; end if;
  if o.status='PRICE_AGREED' then
    select * into v from public.buy_offer_versions
      where id=o.agreed_offer_id and order_id=o.id and status='ACCEPTED' for share;
    if not found then raise exception 'accepted versioned BUY offer required'; end if;
    amount:=o.agreed_total_amount;
    cur:=o.agreed_currency;
    offer_id:=v.id;
  else
    if o.status<>'QUOTE_ACCEPTED' or o.quote_accepted_at is null then
      raise exception 'accepted BUY quote required';
    end if;
    select * into q from public.order_quotes
      where id=(select quote_id from public.order_messages
        where order_id=o.id and message_type='quote' order by created_at desc limit 1)
        and order_id=o.id and status='ACCEPTED' for share;
    if not found or q.expires_at<=now_at then raise exception 'accepted quote is not live'; end if;
    amount:=q.total;
    cur:=q.currency;
    offer_id:=q.id;
  end if;
  select * into b from public.bank_accounts
    where id=p_bank_id and active and currency=cur for share;
  if not found then raise exception 'active matching bank account required'; end if;
  insert into public.order_bank_snapshots(
    order_id,bank_name,account_name,account_number,amount_expected,currency,attached_by,source_bank_id
  ) values(o.id,b.bank_name,b.account_name,b.account_number,amount,cur,p_actor,b.id);
  update public.orders set status='AWAITING_CUSTOMER_PAYMENT',updated_at=now_at where id=o.id;
  insert into public.order_status_history(order_id,old_status,new_status,actor_type,actor_id,customer_visible,customer_message)
    values(o.id,o.status,'AWAITING_CUSTOMER_PAYMENT','admin',p_actor,true,
      'Order-specific payment instructions have been attached.');
  insert into public.audit_logs(actor_type,actor_id,action,entity_type,entity_id,metadata)
    values('admin',p_actor,'buy.bank_instructions_attached','order',o.id,
      jsonb_build_object('bank_account_id',b.id,'offer_id',offer_id));
  return jsonb_build_object('status','AWAITING_CUSTOMER_PAYMENT');
end $$;

revoke all on function public.customer_decide_order_quote(text,text,uuid,boolean) from public,anon,authenticated;
revoke all on function public.admin_approve_sell_wallet(text,uuid,uuid) from public,anon,authenticated;
revoke all on function public.admin_attach_buy_bank_instructions(text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.customer_decide_order_quote(text,text,uuid,boolean) to service_role;
grant execute on function public.admin_approve_sell_wallet(text,uuid,uuid) to service_role;
grant execute on function public.admin_attach_buy_bank_instructions(text,uuid,uuid) to service_role;

-- The service API no longer exposes a network-confirmation step.
revoke all on function public.admin_confirm_order_network(text,text,uuid) from public,anon,authenticated;
drop function if exists public.admin_confirm_order_network(text,text,uuid);
