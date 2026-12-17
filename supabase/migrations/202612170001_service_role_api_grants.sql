-- The Fastify API uses Supabase's service_role key and still needs explicit SQL privileges
-- for tables created by migrations. RLS remains enabled; no anon/public access is added.
GRANT USAGE ON SCHEMA public TO service_role;

GRANT SELECT ON TABLE
  public.assets,
  public.asset_networks,
  public.networks,
  public.sell_rates,
  public.orders,
  public.order_status_history,
  public.order_wallet_snapshots,
  public.order_bank_snapshots,
  public.admin_profiles
TO service_role;

-- Guest order creation and DB triggers append customer-visible history and audit entries.
GRANT INSERT ON TABLE
  public.orders,
  public.order_status_history,
  public.audit_logs
TO service_role;

-- Admin status changes and customer SELL transfer-reference submissions update the order row.
GRANT UPDATE ON TABLE public.orders TO service_role;
