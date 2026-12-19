'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, CheckCircle2, ShieldCheck } from 'lucide-react';
import { apiUrl } from '../lib/api';
import { subscribeToPublicDataRefresh } from '../lib/public-data-refresh';
import { SiteFooter, SiteHeader } from './site-chrome';

type Props = { side: 'BUY' | 'SELL' };
type Result = { orderId: string; side: 'BUY' | 'SELL'; status: string; assetSymbol: string; quantity: string; whatsapp?: string };
type AssetOption = { id: string; symbol: string; display_name?: string; icon_path?: string | null; ask_before_sending?: boolean };
const phonePattern = /^\+?[1-9]\d{7,14}$/;

export default function OrderForm({ side }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const [assets, setAssets] = useState<AssetOption[]>([]);
  const [assetsLoading, setAssetsLoading] = useState(true);
  const [assetsError, setAssetsError] = useState('');
  const [assetSymbol, setAssetSymbol] = useState('');
  const [quantity, setQuantity] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const keyRef = useRef<string | null>(null);

  useEffect(() => {
    let active = true;
    let firstLoad = true;
    const refresh = async () => {
      try {
        const assetsResponse = await fetch(apiUrl('/public/assets'), { cache: 'no-store' });
        const assetsPayload = await assetsResponse.json();
        if (!assetsResponse.ok || !assetsPayload.ok) throw new Error(assetsPayload.error || 'Asset information is temporarily unavailable.');
        if (active) {
          setAssets(assetsPayload.data || []);
          setAssetsError('');
          if (firstLoad) {
            const requested = new URLSearchParams(window.location.search).get('asset')?.toUpperCase();
            if (requested && (assetsPayload.data || []).some((item: AssetOption) => item.symbol === requested)) setAssetSymbol(requested);
          }
        }
      } catch {
        if (active && firstLoad) setAssetsError('Asset information is temporarily unavailable. Please try again later.');
      } finally {
        if (active) {
          setAssetsLoading(false);
          firstLoad = false;
        }
      }
    };
    void refresh();
    const unsubscribe = subscribeToPublicDataRefresh(() => { void refresh(); });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const selected = assets.find(asset => asset.symbol === assetSymbol);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    const phone = whatsapp.replace(/[\s().-]/g, '');
    if (!selected || !quantity || !phonePattern.test(phone)) {
      setError(!selected ? 'Select an available asset.' : !quantity ? 'Enter a valid quantity.' : 'Enter a valid WhatsApp number with country code.');
      return;
    }
    if (!keyRef.current) keyRef.current = crypto.randomUUID();
    setBusy(true);
    try {
      const response = await fetch(apiUrl(`/orders/${side.toLowerCase()}`), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          assetSymbol: selected.symbol,
          quantity: quantity.trim(),
          whatsapp: whatsapp.trim(),
          idempotencyKey: keyRef.current
        })
      });
      const payload = await response.json();
      if (!response.ok || !payload.ok) throw new Error(payload.error || 'The request could not be submitted. Please try again.');
      setResult({ ...payload.data, side, assetSymbol: payload.data.assetSymbol || selected.symbol, quantity: payload.data.quantity || quantity, whatsapp: whatsapp.trim() });
      keyRef.current = null;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The request could not be submitted. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  const selling = side === 'SELL';
  return <div className="page-shell order-reference-page">
    <SiteHeader />
    <main className="form-page">
      <Link href="/" className="back-link"><ArrowLeft size={17} /> Back to home</Link>
      <div className="page-heading">
        <div className="eyebrow"><span className="eyebrow-line" /> {selling ? 'SELL ASSETS' : 'BUY ASSETS'}</div>
        <h1>{selling ? 'Sell Your Crypto' : 'Buy Crypto'}</h1>
        <p>{selling ? 'Choose an asset, enter the amount you want to sell, and submit your request. Our team will review it and confirm your offer.' : 'Choose your asset, enter the amount you want to buy, and request a private quotation from our team.'}</p>
      </div>
      {!result ? <form className="form-card" onSubmit={submit} noValidate>
        <fieldset id="asset-picker" className="asset-picker" disabled={assetsLoading || assets.length === 0}>
          <legend>Select Asset</legend>
          {assetsLoading ? <p className="asset-picker-note">Loading available assets…</p> : assets.map(asset => <button key={asset.id} className={`asset-choice ${assetSymbol === asset.symbol ? 'is-selected' : ''}`} type="button" aria-pressed={assetSymbol === asset.symbol} onClick={() => setAssetSymbol(asset.symbol)}>
            <span className="asset-choice-logo">{asset.icon_path ? <img src={asset.icon_path} alt="" /> : <span aria-hidden="true">{asset.symbol.slice(0, 2)}</span>}</span>
            <span className="asset-choice-copy"><strong>{asset.display_name || asset.symbol}</strong><small>{asset.symbol}</small></span>
            <span className={`asset-choice-status ${asset.ask_before_sending ? 'needs-quote' : ''}`}>{asset.ask_before_sending ? 'Admin Quote Required' : 'Available'}</span>
          </button>)}
        </fieldset>
        <small className="asset-picker-help">{assetsError || 'Choose an asset eligible for a new request.'}</small>

        <div className="field">
          <label htmlFor="quantity">{selling ? 'How much do you want to sell?' : 'How much do you want to buy?'}</label>
          <div className="quantity-input"><input id="quantity" required inputMode="decimal" pattern="(?:0|[1-9]\d{0,17})(?:\.\d{1,12})?" placeholder={selected ? `e.g. 100 ${selected.symbol}` : 'Enter quantity'} value={quantity} onChange={event => setQuantity(event.target.value)} />{selected && <span>{selected.symbol}</span>}</div>
          <small>Enter a number using up to 12 decimal places.</small>
        </div>
        {selling ? <div className="estimate-panel"><span>SELL quotation</span><strong>{selected?.ask_before_sending ? 'Awaiting Admin Quote' : 'Price will be confirmed by our team.'}</strong>{selected?.ask_before_sending && <small>Admin Quote Required</small>}</div> : <div className="estimate-panel"><span>Private quotation</span><strong>Your price will be confirmed by our team.</strong></div>}

        <div className="field"><label htmlFor="whatsapp">Your WhatsApp Number</label><input id="whatsapp" type="tel" required autoComplete="tel" minLength={8} maxLength={24} placeholder="+234 800 000 0000" value={whatsapp} onChange={event => setWhatsapp(event.target.value)} /><small>Include your country code. We’ll use this number to verify order tracking.</small></div>
        <div className="form-safety"><ShieldCheck size={19} /><span>{selling ? 'Do not send crypto until the administrator provides order-specific deposit instructions in your tracking page.' : 'BUY prices remain private and order-specific. Payment details are shared only after you accept an administrator’s quote.'}</span></div>
        {error && <div className="form-error" role="alert"><p>{error}</p><button type="button" className="retry-button" onClick={() => document.getElementById('asset-picker')?.focus()}>Review details and retry</button></div>}
        {assets.length === 0 && !assetsLoading && <p className="form-error" role="status">{assetsError || 'No assets are currently available for requests.'}</p>}
        <button className="button button-primary form-submit" type="submit" disabled={busy || assets.length === 0} aria-busy={busy}>{busy ? <><span className="button-spinner" aria-hidden="true" />Submitting Request...</> : <>{selling ? 'Submit SELL Request' : 'Request BUY'}<ArrowRight size={17} /></>}</button>
      </form> : <section className="form-card">
        <p className="form-success" role="status"><CheckCircle2 size={22} /> Request Submitted Successfully</p>
        <div className="order-result"><strong>ORDER ID</strong><div className="order-id">{result.orderId}</div>
          <p><strong>Asset:</strong> {result.assetSymbol}<br /><strong>Quantity:</strong> {result.quantity}<br /><strong>Request type:</strong> {result.side}<br /><strong>WhatsApp contact:</strong> {result.whatsapp || whatsapp}<br /><strong>Current status:</strong> {result.status}</p>
          <p>Please wait for our admin’s response in your order tracking page. Keep your order ID and WhatsApp number private.</p>
          <Link href={`/track?orderId=${encodeURIComponent(result.orderId)}`}>Track this order <ArrowRight size={17} /></Link>
        </div>
      </section>}
    </main>
    <SiteFooter />
  </div>;
}
