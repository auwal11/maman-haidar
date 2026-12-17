'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { ArrowLeft, LogOut, RefreshCw, ShieldCheck } from 'lucide-react';
import { apiUrl } from '../../lib/api';
import styles from './admin-orders.module.css';
import AdminManagement from '../../components/admin-management';

type Order = { order_id: string; side: string; asset_symbol: string; network_code: string; quantity: string; status: string; created_at: string; updated_at?: string; whatsappUrl?: string | null; estimatedValue?: { amount: string; currency: string } | null };
type AdminData = {
  stats: { totalOrders: number; newOrders: number; pendingBuy: number; pendingSell: number; completed: number };
  orders: Order[];
};

let authClient: SupabaseClient | null = null;
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
if (url && anon) authClient = createClient(url, anon, { auth: { persistSession: true, autoRefreshToken: true } });

const statusLabel = (status: string) => status.replaceAll('_', ' ').toLowerCase().replace(/\b\w/g, letter => letter.toUpperCase());
const sideLabel = (side: string) => side === 'SELL' ? 'SELL' : 'BUY';
const nextStatus: Record<string, string> = {
  SUBMITTED: 'AWAITING_ADMIN_CONTACT', AWAITING_ADMIN_CONTACT: 'AWAITING_TERMS_CONFIRMATION',
  AWAITING_TERMS_CONFIRMATION: 'AWAITING_WALLET_CONFIRMATION', AWAITING_WALLET_CONFIRMATION: 'AWAITING_CUSTOMER_TRANSFER',
  TRANSFER_REPORTED: 'CRYPTO_UNDER_VERIFICATION', CRYPTO_UNDER_VERIFICATION: 'CRYPTO_CONFIRMED',
  CRYPTO_CONFIRMED: 'PAYOUT_PROCESSING', PAYOUT_PROCESSING: 'COMPLETED',
  AWAITING_QUOTE: 'QUOTE_SENT', AWAITING_CUSTOMER_ACCEPTANCE: 'QUOTE_ACCEPTED',
  QUOTE_ACCEPTED: 'AWAITING_PAYMENT_DETAILS', AWAITING_CUSTOMER_PAYMENT: 'RECEIPT_SUBMITTED',
  RECEIPT_SUBMITTED: 'PAYMENT_UNDER_REVIEW', PAYMENT_UNDER_REVIEW: 'PAYMENT_CONFIRMED',
  PAYMENT_CONFIRMED: 'CRYPTO_TRANSFER_PROCESSING', CRYPTO_TRANSFER_PROCESSING: 'COMPLETED'
};

export default function AdminPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [token, setToken] = useState('');
  const [data, setData] = useState<AdminData | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [configured, setConfigured] = useState(false);
  const [refreshCount, setRefreshCount] = useState(0);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);

  useEffect(() => {
    setConfigured(Boolean(authClient));
    if (authClient) authClient.auth.getSession().then(({ data: sessionData }) => {
      if (sessionData.session?.access_token) setToken(sessionData.session.access_token);
    });
  }, []);

  useEffect(() => {
    if (!token) return;
    let active = true;
    setBusy(true);
    setError('');
    Promise.all([
      fetch(apiUrl('/admin/dashboard'), { headers: { authorization: `Bearer ${token}` } }),
      fetch(apiUrl('/admin/orders?limit=20'), { headers: { authorization: `Bearer ${token}` } })
    ]).then(async ([dashboardResponse, ordersResponse]) => {
      if (dashboardResponse.status === 401 || ordersResponse.status === 401) throw new Error('This account is not authorized for the MAMAN HAIDAR admin console.');
      if (!dashboardResponse.ok || !ordersResponse.ok) throw new Error('Administrator data is unavailable.');
      const dashboard = await dashboardResponse.json();
      const orders = await ordersResponse.json();
      if (active) {
        setData({ stats: dashboard.data, orders: orders.data.items });
        setLastUpdated(new Date().toISOString());
      }
    }).catch(fetchError => {
      if (active) setError(fetchError instanceof Error ? fetchError.message : 'Administrator data is unavailable.');
    }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [token, refreshCount]);

  async function login(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    if (!authClient) {
      setError('Supabase Auth is not configured. Set the public URL and anon key for this app, then try again.');
      setBusy(false);
      return;
    }
    const result = await authClient.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (result.error) {
      setError('Sign-in failed. Check your administrator credentials.');
      return;
    }
    setToken(result.data.session.access_token);
  }

  async function logout() {
    await authClient?.auth.signOut();
    setToken('');
    setData(null);
    setLastUpdated(null);
  }

  async function advanceOrder(order: Order) {
    const status = nextStatus[order.status];
    if (!status || busy) return;
    setBusy(true); setError('');
    try {
      const response = await fetch(apiUrl(`/admin/orders/${encodeURIComponent(order.order_id)}/status`), {
        method: 'PATCH', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({ status })
      });
      const payload = await response.json();
      if (!response.ok || !payload.ok) throw new Error(payload.error || 'Order status could not be updated.');
      setRefreshCount(count => count + 1);
    } catch (updateError) { setError(updateError instanceof Error ? updateError.message : 'Order status could not be updated.'); }
    finally { setBusy(false); }
  }

  const summary = data ? [
    ['Total orders', data.stats.totalOrders], ['New orders', data.stats.newOrders], ['Pending BUY', data.stats.pendingBuy], ['Pending SELL', data.stats.pendingSell], ['Completed', data.stats.completed]
  ] as Array<[string, number]> : [];

  return <main className={`admin-shell ${styles.adminShell}`}>
    <div className="admin-nav">
      <Link href="/" className="brand" aria-label="MAMAN HAIDAR home"><span className="brand-mark" aria-hidden="true"><svg viewBox="0 0 42 42"><path d="M5 32V10h5l6.5 10L23 10h5v22h-5V18l-6.5 9L10 18v14zm25-22h6v22h-6z"/><circle cx="34" cy="8" r="2.5"/></svg></span><span className="brand-name">MAMAN HAIDAR<span>Administrator</span></span></Link>
      {token && <button className="button button-ghost" onClick={logout}><LogOut size={17}/> Sign out</button>}
    </div>
    {!token ? <section className="form-card admin-login">
      <div className="eyebrow"><span className="eyebrow-line"/> PRIVATE ADMIN ACCESS</div>
      <h1 className="admin-login-title">Administrator sign in</h1>
      <p className="admin-login-copy">Sign-in is restricted to invited Supabase Auth accounts with an active administrator profile. Public registration is disabled.</p>
      {!configured && <p className="form-error">Supabase Auth is not configured. This console remains unavailable until the owner configures the public Supabase URL and anon key.</p>}
      <form onSubmit={login}>
        <div className="field"><label htmlFor="email">Email</label><input id="email" type="email" autoComplete="username" required value={email} onChange={event => setEmail(event.target.value)}/></div>
        <div className="field"><label htmlFor="password">Password</label><input id="password" type="password" autoComplete="current-password" required value={password} onChange={event => setPassword(event.target.value)}/></div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="button button-primary form-submit" disabled={busy || !configured} aria-busy={busy}>{busy ? <span className="button-spinner" aria-hidden="true"/> : <ShieldCheck size={18}/>} {busy ? 'Signing in…' : 'Sign in securely'}</button>
      </form>
      <p className="admin-note">No public sign-up. First administrator setup is documented for the repository owner.</p>
      <Link href="/" className="back-link admin-back"><ArrowLeft size={16}/> Return to site</Link>
    </section> : <>
      <div className="eyebrow"><span className="eyebrow-line"/> OPERATIONS OVERVIEW</div>
      <h1 className="admin-title">Order desk</h1>
      {error && <p className="form-error" role="alert">{error}</p>}
      {busy && <p className="admin-feedback" role="status">Loading current records…</p>}
      {data && <>
        <div className="admin-grid">{summary.map(([label, value]) => <article className="admin-stat" key={label}><span>{label}</span><strong>{value}</strong></article>)}</div>
        <section className={styles.queue} aria-labelledby="incoming-orders-title">
          <div className={styles.queueHeader}>
            <div><p className={styles.queueEyebrow}>ORDER QUEUE</p><h2 id="incoming-orders-title">Incoming Orders</h2><p className={styles.queueMeta}>{lastUpdated ? `Updated ${new Date(lastUpdated).toLocaleTimeString('en-NG', { timeZone: 'Africa/Lagos', hour: '2-digit', minute: '2-digit' })} WAT` : 'Order records'}</p></div>
            <button className={styles.refreshButton} type="button" onClick={() => setRefreshCount(count => count + 1)} disabled={busy}><RefreshCw size={17} className={busy ? styles.spinning : ''}/>{busy ? 'Refreshing…' : 'Refresh queue'}</button>
          </div>
          <div className={styles.orderGrid}>
            {data.orders.map(order => { const next = nextStatus[order.status]; return <article className={styles.orderCard} key={order.order_id}>
              <div className={styles.orderTop}><code className={styles.orderId}>{order.order_id}</code><span className="status-badge" data-status={order.status}>{statusLabel(order.status)}</span></div>
              <div className={styles.orderHeadline}><strong>{order.quantity} {order.asset_symbol}</strong><span>{sideLabel(order.side)} · Customer order</span></div>
              <div className={styles.orderFacts}>
                <div className={styles.orderFact}><span>Estimated value</span><strong>{order.estimatedValue ? `${order.estimatedValue.currency} ${Number(order.estimatedValue.amount).toLocaleString('en-NG', { maximumFractionDigits: 2 })}` : 'Private quote'}</strong></div>
                <div className={styles.orderFact}><span>Network</span><strong>{order.network_code}</strong></div>
                <div className={styles.orderFact}><span>Created</span><strong>{new Date(order.created_at).toLocaleString('en-NG', { timeZone: 'Africa/Lagos' })}</strong></div>
              </div>
              <div className={styles.orderActions}>
                {order.whatsappUrl ? <a className={styles.whatsappButton} href={order.whatsappUrl} target="_blank" rel="noreferrer">◯ Contact on WhatsApp</a> : <span className={styles.whatsappMissing}>Customer contact unavailable</span>}
                {next && <button className={styles.advanceButton} type="button" onClick={() => advanceOrder(order)} disabled={busy}>{busy ? 'Updating…' : `Move to ${statusLabel(next)}`}</button>}
              </div>
            </article>; })}
            {data.orders.length === 0 && <p className={styles.empty}>No orders have been created.</p>}
          </div>
        </section>
        <AdminManagement token={token}/>
      </>}
    </>}
  </main>;
}
