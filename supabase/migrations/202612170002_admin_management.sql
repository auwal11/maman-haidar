-- Admin management primitives. RLS stays enabled; the trusted API service_role is the only
-- application caller. Per-order approvals/acceptance/history/audit changes are transactional.

grant select, insert, update on public.assets, public.networks, public.asset_networks,
  public.sell_rates, public.wallets, public.bank_accounts, public.buy_quotes,
  public.order_wallet_snapshots, public.order_bank_snapshots, public.order_status_history,
  public.audit_logs to service_role;

grant usage, select on all sequences in schema public to service_role;

create or replace function public.admin_approve_sell_wallet(
  p_order_ref text, p_wallet_id uuid, p_actor uuid
) returns jsonb language plpgsql security invoker set search_path = public as $$
declare o public.orders%rowtype; w public.wallets%rowtype; now_at timestamptz := clock_timestamp();
begin
  select * into o from public.orders where order_id = p_order_ref for update;
  if not found or o.side <> 'SELL' or o.status <> 'AWAITING_WALLET_CONFIRMATION' then
    raise exception 'order is not awaiting wallet approval';
  end if;
  select * into w from public.wallets where id = p_wallet_id and asset_id = o.asset_id and network_id = o.network_id
    and active and archived_at is null;
  if not found then raise exception 'active matching wallet not found'; end if;
  insert into public.order_wallet_snapshots(order_id,asset_symbol,network_code,wallet_address,memo_requirement,
    network_instructions,approved_at,approved_by,source_wallet_id)
  values(o.id,o.asset_symbol,o.network_code,w.address,w.memo_requirement,w.network_instructions,now_at,p_actor,w.id);
  update public.orders set status='AWAITING_CUSTOMER_TRANSFER',updated_at=now_at where id=o.id;
  insert into public.order_status_history(order_id,old_status,new_status,actor_type,actor_id,customer_visible,customer_message)
  values(o.id,o.status,'AWAITING_CUSTOMER_TRANSFER','admin',p_actor,true,'An administrator approved order-specific deposit instructions.');
  insert into public.audit_logs(actor_type,actor_id,action,entity_type,entity_id,metadata)
  values('admin',p_actor,'sell.wallet_approved','order',o.id,jsonb_build_object('wallet_id',w.id));
  return jsonb_build_object('status','AWAITING_CUSTOMER_TRANSFER');
end $$;

create or replace function public.admin_issue_buy_quote(
  p_order_ref text, p_unit_rate numeric, p_currency text, p_terms text,
  p_expires_at timestamptz, p_internal_notes text, p_actor uuid
) returns jsonb language plpgsql security invoker set search_path = public as $$
declare o public.orders%rowtype; qid uuid; old_status text; next_status text; total numeric(30,12); now_at timestamptz := clock_timestamp();
begin
  if p_unit_rate <= 0 or p_currency !~ '^[A-Z]{3}$' or length(trim(p_terms)) not between 1 and 2000
     or p_expires_at <= now_at or p_expires_at > now_at + interval '30 days' then
    raise exception 'invalid quote fields';
  end if;
  select * into o from public.orders where order_id=p_order_ref for update;
  if not found or o.side <> 'BUY' or o.status not in ('SUBMITTED','AWAITING_QUOTE','AWAITING_CUSTOMER_ACCEPTANCE') then
    raise exception 'order is not eligible for a quote';
  end if;
  update public.buy_quotes set status='SUPERSEDED' where order_id=o.id and status='ISSUED';
  total := round(o.quantity * p_unit_rate, 12);
  insert into public.buy_quotes(order_id,asset_symbol,quantity,unit_rate,total_payable,currency,network_terms,expires_at,internal_notes,issued_by)
  values(o.id,o.asset_symbol,o.quantity,p_unit_rate,total,p_currency,p_terms,p_expires_at,nullif(trim(p_internal_notes),''),p_actor)
  returning id into qid;
  old_status := o.status;
  if o.status='SUBMITTED' then
    insert into public.order_status_history(order_id,old_status,new_status,actor_type,actor_id,customer_visible,customer_message)
    values(o.id,'SUBMITTED','AWAITING_QUOTE','admin',p_actor,true,'An administrator is preparing an order-specific quote.');
    old_status := 'AWAITING_QUOTE';
  end if;
  if old_status='AWAITING_QUOTE' then
    insert into public.order_status_history(order_id,old_status,new_status,actor_type,actor_id,customer_visible,customer_message)
    values(o.id,old_status,'QUOTE_SENT','admin',p_actor,true,'An order-specific quote is ready for review.');
    old_status := 'QUOTE_SENT';
  end if;
  if old_status='QUOTE_SENT' then
    insert into public.order_status_history(order_id,old_status,new_status,actor_type,actor_id,customer_visible,customer_message)
    values(o.id,old_status,'AWAITING_CUSTOMER_ACCEPTANCE','admin',p_actor,true,'Review the quote, terms and expiry before accepting or declining.');
  end if;
  update public.orders set status='AWAITING_CUSTOMER_ACCEPTANCE',quote_id=qid,quote_amount=total,
    quote_currency=p_currency,quote_expires_at=p_expires_at,quote_terms=p_terms,quote_accepted_at=null,updated_at=now_at
  where id=o.id;
  insert into public.audit_logs(actor_type,actor_id,action,entity_type,entity_id,metadata)
  values('admin',p_actor,'buy.quote_issued','order',o.id,jsonb_build_object('quote_id',qid,'currency',p_currency,'expires_at',p_expires_at));
  return jsonb_build_object('quote_id',qid,'status','AWAITING_CUSTOMER_ACCEPTANCE','total_payable',total,'currency',p_currency,'expires_at',p_expires_at);
end $$;

create or replace function public.customer_decide_buy_quote(
  p_order_ref text, p_phone_hash text, p_accept boolean
) returns jsonb language plpgsql security invoker set search_path = public as $$
declare o public.orders%rowtype; q public.buy_quotes%rowtype; b public.bank_accounts%rowtype; now_at timestamptz := clock_timestamp();
begin
  select * into o from public.orders where order_id=p_order_ref and whatsapp_hash=p_phone_hash for update;
  if not found or o.side <> 'BUY' or o.status <> 'AWAITING_CUSTOMER_ACCEPTANCE' or o.quote_id is null then
    raise exception 'order or quote unavailable';
  end if;
  select * into q from public.buy_quotes where id=o.quote_id and order_id=o.id for update;
  if not found or q.status <> 'ISSUED' then raise exception 'quote unavailable'; end if;
  if q.expires_at <= now_at then
    update public.buy_quotes set status='EXPIRED' where id=q.id;
    update public.orders set status='EXPIRED',updated_at=now_at where id=o.id;
    insert into public.order_status_history(order_id,old_status,new_status,actor_type,customer_visible,customer_message)
      values(o.id,o.status,'EXPIRED','system',true,'The quote expired before a response was recorded.');
    insert into public.audit_logs(actor_type,action,entity_type,entity_id,metadata)
      values('system','buy.quote_expired','order',o.id,jsonb_build_object('quote_id',q.id));
    return jsonb_build_object('status','EXPIRED');
  end if;
  if not p_accept then
    update public.buy_quotes set status='DECLINED' where id=q.id;
    update public.orders set status='CANCELLED',updated_at=now_at where id=o.id;
    insert into public.order_status_history(order_id,old_status,new_status,actor_type,customer_visible,customer_message)
      values(o.id,o.status,'CANCELLED','customer',true,'The customer declined this quote.');
    insert into public.audit_logs(actor_type,action,entity_type,entity_id,metadata)
      values('customer','buy.quote_declined','order',o.id,jsonb_build_object('quote_id',q.id));
    return jsonb_build_object('status','CANCELLED');
  end if;
  select * into b from public.bank_accounts where active and currency=q.currency order by created_at desc limit 1;
  if not found then raise exception 'payment details are not configured'; end if;
  update public.buy_quotes set status='ACCEPTED' where id=q.id;
  insert into public.order_bank_snapshots(order_id,bank_name,account_name,account_number,amount_expected,currency,attached_by,source_bank_id)
    values(o.id,b.bank_name,b.account_name,b.account_number,q.total_payable,q.currency,q.issued_by,b.id);
  update public.orders set quote_accepted_at=now_at,status='QUOTE_ACCEPTED',updated_at=now_at where id=o.id;
  insert into public.order_status_history(order_id,old_status,new_status,actor_type,customer_visible,customer_message)
    values(o.id,o.status,'QUOTE_ACCEPTED','customer',true,'The quote was accepted before expiry. Payment instructions are now available.');
  insert into public.order_status_history(order_id,old_status,new_status,actor_type,customer_visible,customer_message)
    values(o.id,'QUOTE_ACCEPTED','AWAITING_PAYMENT_DETAILS','system',true,'Order-specific payment instructions were attached.');
  insert into public.order_status_history(order_id,old_status,new_status,actor_type,customer_visible,customer_message)
    values(o.id,'AWAITING_PAYMENT_DETAILS','AWAITING_CUSTOMER_PAYMENT','system',true,'Payment must be made only to the order-specific account shown below.');
  update public.orders set status='AWAITING_CUSTOMER_PAYMENT',updated_at=now_at where id=o.id;
  insert into public.audit_logs(actor_type,action,entity_type,entity_id,metadata)
    values('customer','buy.quote_accepted','order',o.id,jsonb_build_object('quote_id',q.id,'bank_account_id',b.id));
  return jsonb_build_object('status','AWAITING_CUSTOMER_PAYMENT');
end $$;

revoke all on function public.admin_approve_sell_wallet(text,uuid,uuid) from public, anon, authenticated;
revoke all on function public.admin_issue_buy_quote(text,numeric,text,text,timestamptz,text,uuid) from public, anon, authenticated;
revoke all on function public.customer_decide_buy_quote(text,text,boolean) from public, anon, authenticated;
grant execute on function public.admin_approve_sell_wallet(text,uuid,uuid) to service_role;
grant execute on function public.admin_issue_buy_quote(text,numeric,text,text,timestamptz,text,uuid) to service_role;
grant execute on function public.customer_decide_buy_quote(text,text,boolean) to service_role;
