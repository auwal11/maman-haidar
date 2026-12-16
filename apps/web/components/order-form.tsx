'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, ShieldCheck } from 'lucide-react';
import { apiUrl } from '../lib/api';

type Props = { side: 'BUY' | 'SELL' };
type Result = { orderId: string; side: 'BUY' | 'SELL'; status: string; assetSymbol: string; quantity: string; network: string };
type NetworkOption = { code?: string; display_name?: string };
type AssetOption = {
  symbol: string;
  display_name?: string;
  asset_networks?: Array<{ networks?: NetworkOption | null }>;
};

export default function OrderForm({ side }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const [assets, setAssets] = useState<AssetOption[]>([]);
  const [assetsLoading, setAssetsLoading] = useState(true);
  const [assetsError, setAssetsError] = useState('');
  const [assetSymbol, setAssetSymbol] = useState('');
  const [network, setNetwork] = useState('');

  useEffect(() => {
    let active = true;
    fetch(apiUrl('/public/assets'))
      .then(async response => {
        const payload = await response.json();
        if (!response.ok || !payload.ok) throw new Error(payload.error || 'Asset information is temporarily unavailable.');
        return payload.data as AssetOption[];
      })
      .then(rows => { if (active) setAssets(rows); })
      .catch(() => { if (active) setAssetsError('Asset and network options are temporarily unavailable. Please try again later.'); })
      .finally(() => { if (active) setAssetsLoading(false); });
    return () => { active = false; };
  }, []);

  const selectedAsset = assets.find(asset => asset.symbol === assetSymbol);
  const networkOptions = useMemo(() => {
    const seen = new Set<string>();
    return (selectedAsset?.asset_networks ?? []).flatMap(item => {
      const networkOption = item.networks;
      const code = networkOption?.code;
      if (!code || seen.has(code)) return [];
      seen.add(code);
      return [{ code, label: networkOption?.display_name ? `${networkOption.display_name} (${code})` : code }];
    });
  }, [selectedAsset]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setBusy(true);
    const form = new FormData(event.currentTarget);
    const body = {
      assetSymbol: String(form.get('assetSymbol') || ''),
      network: String(form.get('network') || '').trim(),
      quantity: String(form.get('quantity') || '').trim(),
      whatsapp: String(form.get('whatsapp') || '').trim(),
      ...(side === 'BUY' ? {
        destinationAddress: String(form.get('destinationAddress') || '').trim(),
        destinationMemo: String(form.get('destinationMemo') || '').trim() || undefined
      } : {}),
      idempotencyKey: crypto.randomUUID()
    };
    try {
      const response = await fetch(apiUrl(`/orders/${side.toLowerCase()}`), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body)
      });
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.error || 'This service is not configured yet.');
      setResult(data.data);
    } catch (submissionError) {
      setError(submissionError instanceof Error ? submissionError.message : 'The order could not be submitted. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  const selling = side === 'SELL';
  return <div className="page-shell">
    <header className="site-header inner-header"><div className="nav-wrap">
      <Link href="/" className="brand" aria-label="MAMAN HAIDAR home"><span className="brand-mark" aria-hidden="true"><svg viewBox="0 0 42 42"><path d="M5 32V10h5l6.5 10L23 10h5v22h-5V18l-6.5 9L10 18v14zm25-22h6v22h-6z"/><circle cx="34" cy="8" r="2.5"/></svg></span><span className="brand-name">MAMAN HAIDAR<span>Digital Asset OTC</span></span></Link>
      <Link href="/track" className="track-link">TRACK ORDER <ArrowRight size={16}/></Link>
    </div></header>
    <main className="form-page">
      <Link href="/" className="back-link"><ArrowLeft size={17}/> Back to home</Link>
      <div className="page-heading"><div className="eyebrow"><span className="eyebrow-line"/> {selling ? 'SELL ASSETS' : 'BUY ASSETS'}</div>
        <h1>{selling ? <>Start a SELL <em>Request</em></> : <>Start a BUY <em>Request</em></>}</h1>
        <p>{selling ? 'Tell us what you would like to sell. We will review your request and confirm the details directly. Do not send your asset until an administrator confirms the order-specific wallet in your tracking page.' : 'Tell us what asset you want to purchase. BUY pricing is quoted privately for each order; there is no public BUY price list.'}</p>
      </div>
      {!result ? <form className="form-card" onSubmit={submit}>
        <div className="form-grid">
          <div className="field"><label htmlFor="asset">Digital asset</label>
            <select id="asset" name="assetSymbol" required value={assetSymbol} onChange={event => { setAssetSymbol(event.target.value); setNetwork(''); }} disabled={assetsLoading || assets.length === 0}>
              <option value="" disabled>{assetsLoading ? 'Loading configured assets…' : 'Select an asset'}</option>
              {assets.map(asset => <option key={asset.symbol} value={asset.symbol}>{asset.symbol}{asset.display_name ? ` — ${asset.display_name}` : ''}</option>)}
            </select>
            <small>{assetsError || 'Only currently enabled, publicly available assets are listed.'}</small>
          </div>
          <div className="field"><label htmlFor="network">Network</label>
            {networkOptions.length > 0 ? <select id="network" name="network" required value={network} onChange={event => setNetwork(event.target.value)} disabled={!assetSymbol}>
              <option value="" disabled>Select a supported network</option>
              {networkOptions.map(option => <option key={option.code} value={option.code}>{option.label}</option>)}
            </select> : <input id="network" name="network" required maxLength={60} value={network} onChange={event => setNetwork(event.target.value)} placeholder="Enter the network" disabled={!assetSymbol}/ >}
            <small>Always confirm the exact network before transferring.</small>
          </div>
        </div>
        <div className="form-grid">
          <div className="field"><label htmlFor="quantity">Quantity</label><input id="quantity" name="quantity" required inputMode="decimal" pattern="(?:0|[1-9]\d{0,17})(?:\.\d{1,12})?" placeholder="e.g. 125.00"/><small>Enter a number using up to 12 decimal places.</small></div>
          <div className="field"><label htmlFor="whatsapp">WhatsApp number</label><input id="whatsapp" name="whatsapp" type="tel" required autoComplete="tel" minLength={8} maxLength={24} placeholder="+234 800 000 0000"/><small>Use the number you will enter when tracking this order.</small></div>
        </div>
        {!selling && <>
          <div className="field"><label htmlFor="destinationAddress">Your destination wallet address</label><input id="destinationAddress" name="destinationAddress" required autoComplete="off" maxLength={160} placeholder="Enter the wallet address you control"/><small>Double-check the address and network. We will never request a wallet password or seed phrase.</small></div>
          <div className="field"><label htmlFor="destinationMemo">Memo or tag (if required)</label><input id="destinationMemo" name="destinationMemo" maxLength={120} placeholder="Optional network memo or tag"/></div>
        </>}
        <div className="form-safety"><ShieldCheck size={19}/><span>{selling ? 'Your order reference and WhatsApp number are required to track this request. No wallet address is shown until an administrator confirms it for this order.' : 'A private quote and order-specific payment instructions are confirmed by an administrator. A receipt upload is never treated as proof that payment arrived.'}</span></div>
        {error && <p className="form-error" role="alert">{error}</p>}
        {assets.length === 0 && !assetsLoading && <p className="form-error" role="status">{assetsError || 'No publicly available assets are currently configured. Order requests are temporarily unavailable.'}</p>}
        <button className="button button-primary form-submit" type="submit" disabled={busy || assets.length === 0}>{busy ? 'Submitting securely…' : selling ? 'Submit SELL request' : 'Request BUY quote'} <ArrowRight size={17}/></button>
      </form> : <section className="form-card">
        <p className="form-success" role="status">Your request was received. Keep your order reference safe and use the same WhatsApp number to track it.</p>
        <div className="order-result"><strong>YOUR ORDER REFERENCE</strong><div className="order-id">{result.orderId}</div>
          <p>{result.side} · {result.assetSymbol} · {result.quantity} · {result.network}<br/>Status: {result.status}</p>
          <p>{selling ? 'Wait for the administrator to confirm your terms and receiving wallet before sending any digital asset.' : 'Your administrator will prepare a private quote. No public BUY rate or payment account is provided at this stage.'}</p>
          <Link href={`/track?orderId=${encodeURIComponent(result.orderId)}`}>Track this order <ArrowRight size={17}/></Link>
        </div>
      </section>}
    </main>
    <footer className="page-footer"><span>© {new Date().getFullYear()} MAMAN HAIDAR</span><span><Link href="/privacy">Privacy Policy</Link> · <Link href="/terms">Terms</Link></span><span>Clear steps. Order-specific instructions.</span></footer>
  </div>;
}
