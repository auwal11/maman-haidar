'use client';

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, CheckCircle2, ShieldCheck } from 'lucide-react';
import { apiUrl } from '../lib/api';
import { subscribeToPublicDataRefresh } from '../lib/public-data-refresh';
import { SiteFooter, SiteHeader } from './site-chrome';

type Props = { side: 'BUY' | 'SELL' };
type Result = { orderId: string; side: 'BUY' | 'SELL'; status: string; assetSymbol: string; quantity: string; whatsapp?: string; network?: string };
type AssetOption = { id: string; symbol: string; display_name?: string; icon_path?: string | null; ask_before_sending?: boolean };
type Rate = {
  asset_id: string;
  network_id: string;
  unit_rate: string;
  currency: string;
  effective_at: string;
  ask_before_sending?: boolean;
  assets?: { symbol: string };
  networks?: { code: string; display_name?: string; enabled: boolean };
};
const phonePattern = /^\+?[1-9]\d{7,14}$/;

export default function OrderForm({ side }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const [assets, setAssets] = useState<AssetOption[]>([]);
  const [rates, setRates] = useState<Rate[]>([]);
  const [assetsLoading, setAssetsLoading] = useState(true);
  const [assetsError, setAssetsError] = useState('');
  const [assetSymbol, setAssetSymbol] = useState('');
  const [networkId, setNetworkId] = useState('');
  const [quantity, setQuantity] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const keyRef = useRef<string | null>(null);

  useEffect(() => {
    let active = true;
    let firstLoad = true;
    const refresh = async () => {
      try {
        const [assetsResponse, ratesResponse] = await Promise.all([
          fetch(apiUrl('/public/assets'), { cache: 'no-store' }),
          fetch(apiUrl('/public/sell-rates'), { cache: 'no-store' })
        ]);
        const assetsPayload = await assetsResponse.json();
        if (!assetsResponse.ok || !assetsPayload.ok) throw new Error(assetsPayload.error || 'Asset information is temporarily unavailable.');
        const ratesPayload = ratesResponse.ok ? await ratesResponse.json() : null;
        if (active) {
          setAssets(assetsPayload.data || []);
          setRates(ratesPayload?.ok ? ratesPayload.data || [] : []);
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
  const availableRates = useMemo(() => {
    if (!selected || side !== 'SELL' || selected.ask_before_sending) return [];
    const latestByNetwork = new Map<string, Rate>();
    for (const rate of rates) {
      if (rate.asset_id !== selected.id || rate.ask_before_sending === true || rate.networks?.enabled === false) continue;
      const previous = latestByNetwork.get(rate.network_id);
      if (!previous || Date.parse(rate.effective_at) > Date.parse(previous.effective_at)) latestByNetwork.set(rate.network_id, rate);
    }
    return [...latestByNetwork.values()].sort((left, right) => (left.networks?.display_name ?? left.networks?.code ?? '').localeCompare(right.networks?.display_name ?? right.networks?.code ?? ''));
  }, [selected, rates, side]);

  useEffect(() => {
    setNetworkId(current => {
      if (availableRates.some(rate => rate.network_id === current)) return current;
      return availableRates.length === 1 ? availableRates[0]?.network_id ?? '' : '';
    });
  }, [availableRates]);

  const estimate = availableRates.find(rate => rate.network_id === networkId) ?? null;
  const estimateTotal = () => {
    if (!estimate || !quantity || !/^\d+(?:\.\d{1,12})?$/.test(quantity)) return '';
    const total = Number(quantity) * Number(estimate.unit_rate);
    return Number.isFinite(total) ? new Intl.NumberFormat('en-NG', { maximumFractionDigits: 2 }).format(total) : '';
  };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    const phone = whatsapp.replace(/[\s().-]/g, '');
    if (!selected || !quantity || !phonePattern.test(phone)) {
      setError(!selected ? 'Select an available asset.' : !quantity ? 'Enter a valid quantity.' : 'Enter a valid WhatsApp number with country code.');
      return;
    }
    if (side === 'SELL' && !selected.ask_before_sending && availableRates.length > 1 && !estimate) {
      setError('Choose the network to use the latest published SELL price.');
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
          network: side === 'SELL' ? estimate?.networks?.code : undefined,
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
  const estimatedPayout = estimateTotal();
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

        {selling && selected && !selected.ask_before_sending && availableRates.length > 0 && <label className="field" htmlFor="sell-network">
          <span>Network for current SELL estimate</span>
          <select id="sell-network" value={networkId} onChange={event => setNetworkId(event.target.value)}>
            {availableRates.length > 1 && <option value="">Choose a network</option>}
            {availableRates.map(rate => <option key={rate.network_id} value={rate.network_id}>{rate.networks?.display_name ?? rate.networks?.code ?? 'Network'}</option>)}
          </select>
          <small>Each network may have a different latest published rate.</small>
        </label>}

        <div className="field">
          <label htmlFor="quantity">{selling ? 'How much do you want to sell?' : 'How much do you want to buy?'}</label>
          <div className="quantity-input"><input id="quantity" required inputMode="decimal" pattern="(?:0|[1-9]\d{0,17})(?:\.\d{1,12})?" placeholder={selected ? `e.g. 100 ${selected.symbol}` : 'Enter quantity'} value={quantity} onChange={event => setQuantity(event.target.value)} />{selected && <span>{selected.symbol}</span>}</div>
          <small>Enter a number using up to 12 decimal places.</small>
        </div>
        {selling ? <div className="estimate-panel">
          <span>Estimated Payout</span>
          {estimate && estimatedPayout ? <><strong>{estimate.currency} {estimatedPayout}</strong><small>{estimate.networks?.display_name ?? estimate.networks?.code} · Based on the latest published SELL price. Final payout is confirmed by our admin before you send crypto.</small></> : <>
            <strong>{selected?.ask_before_sending ? 'Awaiting Admin Quote' : availableRates.length > 1 && !networkId ? 'Choose a network to see the estimate' : 'Price will be confirmed by our team.'}</strong>
            {selected?.ask_before_sending && <small>Admin Quote Required</small>}
          </>}
        </div> : <div className="estimate-panel"><span>Private quotation</span><strong>Your price will be confirmed by our team.</strong></div>}

        <div className="field"><label htmlFor="whatsapp">Your WhatsApp Number</label><input id="whatsapp" type="tel" required autoComplete="tel" minLength={8} maxLength={24} placeholder="+234 800 000 0000" value={whatsapp} onChange={event => setWhatsapp(event.target.value)} /><small>Include your country code. We’ll use this number to verify order tracking.</small></div>
        <div className="form-safety"><ShieldCheck size={19} /><span>{selling ? 'Do not send crypto until the administrator confirms the order-specific network and wallet in your tracking page.' : 'BUY prices remain private and order-specific. Payment details are shared only after you accept an administrator’s quote.'}</span></div>
        {error && <div className="form-error" role="alert"><p>{error}</p><button type="button" className="retry-button" onClick={() => document.getElementById('asset-picker')?.focus()}>Review details and retry</button></div>}
        {assets.length === 0 && !assetsLoading && <p className="form-error" role="status">{assetsError || 'No assets are currently available for requests.'}</p>}
        <button className="button button-primary form-submit" type="submit" disabled={busy || assets.length === 0} aria-busy={busy}>{busy ? <><span className="button-spinner" aria-hidden="true" />Submitting Request...</> : <>{selling ? 'Submit SELL Request' : 'Request BUY'}<ArrowRight size={17} /></>}</button>
      </form> : <section className="form-card">
        <p className="form-success" role="status"><CheckCircle2 size={22} /> Request Submitted Successfully</p>
        <div className="order-result"><strong>ORDER ID</strong><div className="order-id">{result.orderId}</div>
          <p><strong>Asset:</strong> {result.assetSymbol}<br /><strong>Quantity:</strong> {result.quantity}<br /><strong>Request type:</strong> {result.side}<br />{result.network && <><strong>Network:</strong> {result.network}<br /></>}<strong>WhatsApp contact:</strong> {result.whatsapp || whatsapp}<br /><strong>Current status:</strong> {result.status}</p>
          <p>Please wait for our admin’s response in your order tracking page. Keep your order ID and WhatsApp number private.</p>
          <Link href={`/track?orderId=${encodeURIComponent(result.orderId)}`}>Track this order <ArrowRight size={17} /></Link>
        </div>
      </section>}
    </main>
    <SiteFooter />
  </div>;
}
