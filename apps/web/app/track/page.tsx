'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, ShieldCheck } from 'lucide-react';
import { apiUrl } from '../../lib/api';

type TimelineItem = { status: string; at: string; message: string };
type Tracked = {
  orderId: string;
  side: 'BUY' | 'SELL';
  assetSymbol: string;
  network: string;
  quantity: string;
  status: string;
  createdAt: string;
  timeline: TimelineItem[];
  walletInstructions?: { address: string; network?: string; memo?: string | null; networkInstructions?: string | null } | null;
  bankInstructions?: { bank_name: string; account_name: string; account_number: string; amount_expected: string; currency: string } | null;
  quote?: { amount: string; currency: string } | null;
  rateSnapshot?: { unitRate: string; currency: string } | null;
};

const statusLabel = (status: string) => status.replaceAll('_', ' ').toLowerCase().replace(/\b\w/g, letter => letter.toUpperCase());

export default function TrackPage() {
  const [orderId, setOrderId] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [order, setOrder] = useState<Tracked | null>(null);
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('orderId');
    if (id) setOrderId(id);
  }, []);

  async function lookup(event?: React.FormEvent) {
    event?.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const response = await fetch(apiUrl('/orders/track'), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ orderId: orderId.trim(), whatsapp: whatsapp.trim() })
      });
      const payload = await response.json();
      if (!response.ok || !payload.ok) throw new Error('Order details could not be verified. Check both details and try again.');
      setOrder(payload.data);
    } catch {
      setOrder(null);
      setError('Order details could not be verified. Check both details and try again.');
    } finally {
      setBusy(false);
    }
  }

  async function submitReference(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await fetch(apiUrl('/orders/transfer-reference'), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ orderId, whatsapp, reference })
      });
      const payload = await response.json();
      if (!response.ok || !payload.ok) throw new Error(payload.error || 'Reference could not be submitted.');
      setMessage('Reference submitted. The digital asset has not yet been confirmed as received.');
      setReference('');
      await lookup();
    } catch (submissionError) {
      setError(submissionError instanceof Error ? submissionError.message : 'Reference could not be submitted.');
    } finally {
      setBusy(false);
    }
  }

  return <div className="page-shell">
    <header className="site-header inner-header"><div className="nav-wrap">
      <Link href="/" className="brand" aria-label="MAMAN HAIDAR home"><span className="brand-mark" aria-hidden="true"><svg viewBox="0 0 42 42"><path d="M5 32V10h5l6.5 10L23 10h5v22h-5V18l-6.5 9L10 18v14zm25-22h6v22h-6z"/><circle cx="34" cy="8" r="2.5"/></svg></span><span className="brand-name">MAMAN HAIDAR<span>Digital Asset OTC</span></span></Link>
      <Link href="/sell" className="track-link">NEW ORDER <ArrowRight size={16}/></Link>
    </div></header>
    <main className="form-page">
      <Link href="/" className="back-link"><ArrowLeft size={17}/> Back to home</Link>
      <div className="page-heading"><div className="eyebrow"><span className="eyebrow-line"/> PRIVATE ORDER TRACKING</div><h1>Track Your <em>Order</em></h1><p>Enter both your order reference and the WhatsApp number used when placing it. Both details are required to protect your information.</p></div>
      <div className="order-layout">
        <section className="form-card">
          <form onSubmit={lookup}>
            <div className="field"><label htmlFor="orderId">Order reference</label><input id="orderId" value={orderId} onChange={event => setOrderId(event.target.value.toUpperCase())} required autoComplete="off" placeholder="MH-2026-ABCD2345" pattern="MH-\d{4}-[A-Z2-9]{8}"/></div>
            <div className="field"><label htmlFor="whatsapp">WhatsApp number</label><input id="whatsapp" value={whatsapp} onChange={event => setWhatsapp(event.target.value)} type="tel" required autoComplete="tel" minLength={8} maxLength={24} placeholder="+234 800 000 0000"/></div>
            {error && <p className="form-error" role="alert">{error}</p>}
            {message && <p className="form-success" role="status">{message}</p>}
            <button className="button button-primary form-submit" disabled={busy}>{busy ? 'Verifying…' : 'View order status'} <ArrowRight size={17}/></button>
          </form>
          <div className="form-safety tracking-safety"><ShieldCheck size={19}/><span>Your details are checked privately. Failed checks use the same message whether an order exists or not.</span></div>
        </section>
        {order && <section className="tracking-card" aria-live="polite">
          <h2>{order.side === 'SELL' ? 'SELL order' : 'BUY order'}</h2>
          <code className="order-id tracking-order-id">{order.orderId}</code>
          <div className="tracking-meta"><span className="tag">{order.assetSymbol}</span><span className="tag">{order.quantity}</span><span className="tag">{order.network}</span></div>
          <div className="tracking-status"><span>CURRENT STATUS</span><strong>{statusLabel(order.status)}</strong></div>
          {order.side === 'SELL' && order.rateSnapshot && <div className="instruction-box"><h3>Rate recorded for this request</h3><p>{order.rateSnapshot.currency} {order.rateSnapshot.unitRate} per unit, subject to final confirmed terms.</p></div>}
          {order.side === 'SELL' && order.walletInstructions && <div className="instruction-box"><h3>Approved deposit instructions</h3><p>Asset: {order.assetSymbol} · Network: {order.walletInstructions.network || order.network}</p><code>{order.walletInstructions.address}</code>{order.walletInstructions.memo && <p>Memo / tag: <strong>{order.walletInstructions.memo}</strong></p>}{order.walletInstructions.networkInstructions && <p>{order.walletInstructions.networkInstructions}</p>}</div>}
          {order.side === 'SELL' && !order.walletInstructions && <div className="form-safety"><ShieldCheck size={18}/><span>Do not transfer yet. This order has no administrator-approved wallet instructions.</span></div>}
          {order.side === 'BUY' && order.quote && <div className="instruction-box"><h3>Private quote</h3><p>{order.quote.currency} {order.quote.amount} payable for this order, subject to quote expiry and terms.</p></div>}
          {order.side === 'BUY' && order.bankInstructions && <div className="instruction-box"><h3>Order-specific payment details</h3><p>{order.bankInstructions.bank_name} · {order.bankInstructions.account_name}</p><code>{order.bankInstructions.account_number}</code><p>Amount: {order.bankInstructions.currency} {order.bankInstructions.amount_expected}</p></div>}
          {order.side === 'SELL' && order.status === 'AWAITING_CUSTOMER_TRANSFER' && order.walletInstructions && <form onSubmit={submitReference} className="transfer-reference-form">
            <div className="field"><label htmlFor="reference">Transaction hash or reference</label><input id="reference" value={reference} onChange={event => setReference(event.target.value)} required minLength={8} maxLength={160} placeholder="Paste your transaction reference"/></div>
            <button className="button button-ghost" disabled={busy}>Submit reference <ArrowRight size={17}/></button>
            <p className="helper-note">Submitting a reference does not confirm that the transfer has been received.</p>
          </form>}
          <div className="timeline"><h3>Order timeline</h3>{(order.timeline || []).map((item, index) => <div className="timeline-row" key={`${item.status}-${index}`}>
            <span className="timeline-pin"/><div><strong>{statusLabel(item.status)}</strong><p>{item.message}</p><time>{new Date(item.at).toLocaleString('en-NG', { timeZone: 'Africa/Lagos' })} WAT</time></div>
          </div>)}</div>
        </section>}
      </div>
    </main>
    <footer className="page-footer"><span>© {new Date().getFullYear()} MAMAN HAIDAR</span><span><Link href="/privacy">Privacy Policy</Link> · <Link href="/terms">Terms</Link></span><span>Order details are shown only after verification.</span></footer>
  </div>;
}
