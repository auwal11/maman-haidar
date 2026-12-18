-- Allow the canonical versioned BUY negotiation to continue after PRICE_AGREED.
-- Payment instructions remain admin-only, network-gated, and account-currency-gated.
create or replace function public.admin_attach_buy_bank_instructions(p_order_ref text,p_bank_id uuid,p_actor uuid)
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare o public.orders%rowtype; q public.order_quotes%rowtype; v public.buy_offer_versions%rowtype; b public.bank_accounts%rowtype; now_at timestamptz:=clock_timestamp(); amount numeric; cur text; offer_id uuid;
begin
 select * into o from public.orders where order_id=p_order_ref for update;
 if not found or o.side<>'BUY' or o.network_id is null then raise exception 'accepted BUY price and confirmed network required'; end if;
 if o.status='PRICE_AGREED' then
   select * into v from public.buy_offer_versions where id=o.agreed_offer_id and order_id=o.id and status='ACCEPTED' for share;
   if not found then raise exception 'accepted versioned BUY offer required'; end if;
   amount:=o.agreed_total_amount; cur:=o.agreed_currency; offer_id:=v.id;
 else
   if o.status<>'QUOTE_ACCEPTED' or o.quote_accepted_at is null then raise exception 'accepted live BUY quote and confirmed network required'; end if;
   select * into q from public.order_quotes where id=(select quote_id from public.order_messages where order_id=o.id and message_type='quote' order by created_at desc limit 1) and order_id=o.id and status='ACCEPTED' for share;
   if not found or q.expires_at<=now_at then raise exception 'accepted quote is not live'; end if;
   amount:=q.total; cur:=q.currency; offer_id:=q.id;
 end if;
 if not exists(select 1 from public.asset_networks where asset_id=o.asset_id and network_id=o.network_id and enabled) then raise exception 'unsupported network'; end if;
 select * into b from public.bank_accounts where id=p_bank_id and active and currency=cur for share;
 if not found then raise exception 'active matching bank account required'; end if;
 insert into public.order_bank_snapshots(order_id,bank_name,account_name,account_number,amount_expected,currency,attached_by,source_bank_id)
 values(o.id,b.bank_name,b.account_name,b.account_number,amount,cur,p_actor,b.id);
 update public.orders set status='AWAITING_CUSTOMER_PAYMENT',updated_at=now_at where id=o.id;
 insert into public.order_status_history(order_id,old_status,new_status,actor_type,actor_id,customer_visible,customer_message) values(o.id,o.status,'AWAITING_CUSTOMER_PAYMENT','admin',p_actor,true,'Order-specific payment instructions have been attached.');
 insert into public.audit_logs(actor_type,actor_id,action,entity_type,entity_id,metadata) values('admin',p_actor,'buy.bank_instructions_attached','order',o.id,jsonb_build_object('bank_account_id',b.id,'offer_id',offer_id));
 return jsonb_build_object('status','AWAITING_CUSTOMER_PAYMENT');
end $$;
revoke all on function public.admin_attach_buy_bank_instructions(text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.admin_attach_buy_bank_instructions(text,uuid,uuid) to service_role;
