'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, ArrowUpRight, Search, ShieldCheck } from 'lucide-react';
import { apiUrl } from '../lib/api';

type Rate = {
  assets?: { symbol?: string; display_name?: string };
  networks?: { code?: string; display_name?: string };
  unit_rate: string;
  currency: string;
  updated_at: string;
};

type PublicAsset = {
  symbol?: string;
  display_name?: string;
  ask_before_sending?: boolean;
  asset_networks?: Array<{ networks?: { code?: string; display_name?: string } | null }>;
};

export function MarketRates({ sectionId = 'rates', pageTitle = false }: { sectionId?: string; pageTitle?: boolean }) {
  const [rates, setRates] = useState<Rate[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const [query, setQuery] = useState('');
  const [currencyFilter, setCurrencyFilter] = useState('ALL');

  useEffect(() => {
    let active = true;
    fetch(apiUrl('/public/sell-rates'))
      .then(async response => {
        if (!response.ok) throw new Error('Rates unavailable');
        const result = await response.json();
        return result.data as Rate[];
      })
      .then(rows => { if (active) { setRates(rows); setState('ready'); } })
      .catch(() => { if (active) setState('unavailable'); });
    return () => { active = false; };
  }, []);

  const currencies = useMemo(() => Array.from(new Set(rates.map(rate => rate.currency).filter(Boolean))).sort(), [rates]);
  const visibleRates = useMemo(() => rates.filter(rate => {
    const searchText = `${rate.assets?.symbol ?? ''} ${rate.assets?.display_name ?? ''} ${rate.networks?.code ?? ''} ${rate.networks?.display_name ?? ''} ${rate.currency}`.toLowerCase();
    return searchText.includes(query.trim().toLowerCase()) && (currencyFilter === 'ALL' || rate.currency === currencyFilter);
  }), [rates, query, currencyFilter]);

  const HeadingTag = pageTitle ? 'h1' : 'h2';
  return <section id={sectionId} className="rates-section section-pad">
    <div className="section-heading">
      <div><div className="eyebrow"><span className="eyebrow-line"/> PUBLISHED SELL PRICES</div><HeadingTag className="market-page-title">Market <em>Rates</em></HeadingTag></div>
      <p>SELL is the rate at which MAMAN HAIDAR offers to buy an asset from you. BUY quotes are private and order-specific.</p>
    </div>
    <div className="market-toolbar">
      <label className="market-search"><Search size={20} aria-hidden="true"/><input aria-label="Search published sell rates" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search asset or network"/></label>
      {state === 'ready' && currencies.length > 1 && <div className="market-filter" aria-label="Filter rates by currency">
        <button className="filter-chip" type="button" aria-pressed={currencyFilter === 'ALL'} onClick={() => setCurrencyFilter('ALL')}>All currencies</button>
        {currencies.map(currency => <button className="filter-chip" type="button" key={currency} aria-pressed={currencyFilter === currency} onClick={() => setCurrencyFilter(currency)}>{currency}</button>)}
      </div>}
    </div>
    {state === 'ready' && visibleRates.length > 0 ? <div className="rates-grid">
      {visibleRates.map((rate, index) => <article className="rate-card" key={`${rate.assets?.symbol}-${rate.networks?.code}-${index}`}>
        <span className="asset-cell"><b>{rate.assets?.symbol ?? '—'}</b><small>{rate.assets?.display_name ?? 'Digital asset'}</small></span>
        <Link href="/sell" className="rate-action" aria-label={`Start a SELL request for ${rate.assets?.symbol ?? 'this asset'}`}><ArrowUpRight size={20}/></Link>
        <strong className="rate-value">{rate.currency} {rate.unit_rate}<small> / unit</small></strong>
        <span className="rate-meta"><span className="network-cell">Network: {rate.networks?.code ?? rate.networks?.display_name ?? 'Confirm per order'}</span><span className="updated-cell">Updated {new Date(rate.updated_at).toLocaleDateString('en-NG', { day: '2-digit', month: 'short', year: 'numeric' })}</span></span>
      </article>)}
    </div> : <div className="rates-empty">
      <span className="rate-empty-mark" aria-hidden="true">—</span>
      <div><strong>{state === 'loading' ? 'Checking published rates' : state === 'unavailable' ? 'Rates temporarily unavailable' : rates.length > 0 ? 'No matching rates' : 'No rates currently published'}</strong>
        <p>{state === 'loading' ? 'Loading the latest administrator-published SELL rates.' : state === 'unavailable' ? 'Published rates are temporarily unavailable. Ask us before sending any asset.' : rates.length > 0 ? 'Try another asset, network or currency search.' : 'Ask us about the asset before sending. BUY quotations are not public.'}</p></div>
      {state !== 'loading' && <Link href="/sell">Ask about a SELL order <ArrowRight size={17}/></Link>}
    </div>}
    <div className="rate-note"><ShieldCheck size={19}/><span>Only administrator-published SELL rates appear here. Rates may change; confirm the terms for your order. Never send an asset before the order-specific instructions are approved.</span></div>
  </section>;
}

export function SupportedAssets({ sectionId = 'assets' }: { sectionId?: string }) {
  const [assets, setAssets] = useState<PublicAsset[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  useEffect(() => {
    let active = true;
    fetch(apiUrl('/public/assets'))
      .then(async response => {
        if (!response.ok) throw new Error('Assets unavailable');
        const result = await response.json();
        return result.data as PublicAsset[];
      })
      .then(rows => { if (active) { setAssets(rows); setState('ready'); } })
      .catch(() => { if (active) setState('unavailable'); });
    return () => { active = false; };
  }, []);

  return <section id={sectionId} className="assets-section section-pad">
    <div className="section-heading">
      <div><div className="eyebrow"><span className="eyebrow-line"/> SUPPORTED ASSETS</div><h2>A focused set.<br/><em>Handled with care.</em></h2></div>
      <p>Availability depends on asset, network and order review. Confirm the exact network and wait for approved order instructions before transferring.</p>
    </div>
    {state === 'ready' && assets.length > 0 ? <div className="asset-grid">
      {assets.map((asset, index) => {
        const networks = (asset.asset_networks ?? []).map(item => item.networks?.code ?? item.networks?.display_name).filter((value): value is string => Boolean(value));
        return <article className="asset-card" key={`${asset.symbol ?? 'asset'}-${index}`}>
          <div className="asset-card-top"><span className="asset-number">{String(index + 1).padStart(2, '0')}</span><ArrowUpRight size={18} aria-hidden="true"/></div>
          <strong className="asset-symbol">{asset.symbol ?? 'Asset'}</strong>
          <span className="asset-name">{asset.display_name ?? 'Digital asset'}</span>
          <span className="asset-status"><span/>{asset.ask_before_sending ? 'Ask before sending' : 'Confirm availability per order'}</span>
          {networks.length > 0 && <div className="asset-network-list" aria-label="Supported networks">{networks.map((network, networkIndex) => <span className="asset-network" key={`${network}-${networkIndex}`}>{network}</span>)}</div>}
        </article>;
      })}
    </div> : <div className="assets-empty">{state === 'loading' ? 'Loading the currently configured assets.' : state === 'unavailable' ? 'Asset information is temporarily unavailable. Confirm asset and network support with us before sending.' : 'No public assets are currently configured.'}</div>}
    <p className="assets-disclaimer">Only currently enabled, publicly visible assets are listed. No receiving address or private BUY rate is published here.</p>
  </section>;
}
