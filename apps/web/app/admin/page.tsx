'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { ArrowLeft, LogOut, ShieldCheck } from 'lucide-react';
import { apiUrl } from '../../lib/api';

type AdminData = {
  stats: { totalOrders: number; newOrders: number; pendingBuy: number; pendingSell: number; completed: number };
  orders: Array<{ order_id: string; side: string; asset_symbol: string; network_code: string; quantity: string; status: string; created_at: string }>;
};

let authClient: SupabaseClient | null = null;
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
if (url && anon) authClient = createClient(url, anon, { auth: { persistSession: true, autoRefreshToken: true } });

const statusLabel = (status: string) => status.replaceAll('_', ' ').toLowerCase().replace(/\b\w/g, letter => letter.toUpperCase());

export default function AdminPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [token, setToken] = useState('');
  const [data, setData] = useState<AdminData | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [configured, setConfigured] = useState(false);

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
    Promise.all([
      fetch(apiUrl('/admin/dashboard'), { headers: { authorization: `Bearer ${token}` } }),
      fetch(apiUrl('/admin/orders?limit=20'), { headers: { authorization: `Bearer ${token}` } })
    ]).then(async ([dashboardResponse, ordersResponse]) => {
      if (dashboardResponse.status === 401 || ordersResponse.status === 401) throw new Error('This account is not authorized for the MAMAN HAIDAR admin console.');
      if (!dashboardResponse.ok || !ordersResponse.ok) throw new Error('Administrator data is unavailable.');
      const dashboard = await dashboardResponse.json();
      const orders = await ordersResponse.json();
      if (active) setData({ stats: dashboard.data, orders: orders.data.items });
    }).catch(fetchError => {
      if (active) setError(fetchError instanceof Error ? fetchError.message : 'Administrator data is unavailable.');
    }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [token]);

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
  }

  return <main className="admin-shell">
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
        <button className="button button-primary form-submit" disabled={busy || !configured}>{busy ? 'Signing in…' : 'Sign in securely'} <ShieldCheck size={18}/></button>
      </form>
      <p className="admin-note">No public sign-up. First administrator setup is documented for the repository owner.</p>
      <Link href="/" className="back-link admin-back"><ArrowLeft size={16}/> Return to site</Link>
    </section> : <>
      <div className="eyebrow"><span className="eyebrow-line"/> OPERATIONS OVERVIEW</div>
      <h1 className="admin-title">Order desk</h1>
      {busy && <p className="admin-feedback" role="status">Loading current records…</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {data && <>
        <div className="admin-grid">{[
          ['Total orders', data.stats.totalOrders], ['New orders', data.stats.newOrders], ['Pending BUY', data.stats.pendingBuy], ['Pending SELL', data.stats.pendingSell], ['Completed', data.stats.completed]
        ].map(([label, value]) => <article className="admin-stat" key={label}><span>{label}</span><strong>{value}</strong></article>)}</div>
        <div className="admin-list" aria-label="Recent orders">
          <div className="admin-list-head"><span>ORDER REFERENCE</span><span>TYPE</span><span>ASSET</span><span>STATUS</span><span>CREATED</span></div>
          {data.orders.map(order => <div className="admin-order" key={order.order_id}>
            <code data-label="Order reference">{order.order_id}</code>
            <span data-label="Type">{order.side}</span>
            <span data-label="Asset">{order.asset_symbol} · {order.network_code} · {order.quantity}</span>
            <span data-label="Status"><span className="status-badge" data-status={order.status}>{statusLabel(order.status)}</span></span>
            <span data-label="Created">{new Date(order.created_at).toLocaleString('en-NG', { timeZone: 'Africa/Lagos' })}</span>
          </div>)}
          {data.orders.length === 0 && <p className="admin-empty">No orders have been created.</p>}
        </div>
      </>}
    </>}
  </main>;
}
