'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, ArrowUpRight, ChevronDown, Info, Search } from 'lucide-react';
import { apiUrl } from '../lib/api';
import { subscribeToPublicDataRefresh } from '../lib/public-data-refresh';
import { SiteFooter, SiteHeader } from './site-chrome';
import styles from './market-experience.module.css';

type Network = { code?: string; display_name?: string; enabled?: boolean };
type AssetNetwork = { enabled?: boolean; networks?: Network | Network[] | null };
type Rate = {
  asset_id?: string;
  network_id?: string;
  assets?: { symbol?: string; display_name?: string; icon_path?: string | null };
  networks?: Network | Network[] | null;
  unit_rate: string | number;
  currency: string;
  effective_at?: string;
  updated_at: string;
};
type PublicAsset = {
  symbol: string;
  display_name?: string;
  icon_path?: string | null;
  ask_before_sending?: boolean;
  category?: 'LAUNCHED' | 'PRE_LAUNCH' | 'STABLECOIN' | 'OTHER';
  asset_networks?: AssetNetwork[] | null;
};
type Filter = 'all' | 'launched' | 'prelaunch' | 'stablecoin';

function networkList(asset: PublicAsset): Network[] {
  const byCode = new Map<string, Network>();
  for (const relation of asset.asset_networks ?? []) {
    if (relation.enabled === false) continue;
    const networks = Array.isArray(relation.networks) ? relation.networks : relation.networks ? [relation.networks] : [];
    for (const network of networks) {
      if (network.enabled === false) continue;
      const key = network.code ?? network.display_name;
      if (key) byCode.set(key, network);
    }
  }
  return [...byCode.values()];
}

function networkNames(value: Network | Network[] | null | undefined): string[] {
  const networks = Array.isArray(value) ? value : value ? [value] : [];
  return networks.map(network => network.display_name ?? network.code).filter((name): name is string => Boolean(name));
}

export default function MarketExperience() {
  const [assets, setAssets] = useState<PublicAsset[]>([]);
  const [rates, setRates] = useState<Rate[]>([]);
  const [assetsState, setAssetsState] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const [ratesState, setRatesState] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    let active = true;
    const refresh = () => {
      fetch(apiUrl('/public/assets'), { cache: 'no-store' })
        .then(async response => {
          const payload = await response.json();
          if (!response.ok || !payload.ok) throw new Error('Assets unavailable');
          return payload.data as PublicAsset[];
        })
        .then(rows => { if (active) { setAssets(rows); setAssetsState('ready'); } })
        .catch(() => { if (active) setAssetsState('unavailable'); });
      fetch(apiUrl('/public/sell-rates'), { cache: 'no-store' })
        .then(async response => {
          const payload = await response.json();
          if (!response.ok || !payload.ok) throw new Error('Rates unavailable');
          return payload.data as Rate[];
        })
        .then(rows => { if (active) { setRates(rows); setRatesState('ready'); } })
        .catch(() => { if (active) setRatesState('unavailable'); });
    };
    refresh();
    const unsubscribe = subscribeToPublicDataRefresh(refresh);
    return () => { active = false; unsubscribe(); };
  }, []);

  const ratesBySymbol = useMemo(() => {
    const result = new Map<string, Rate[]>();
    for (const rate of rates) {
      const symbol = rate.assets?.symbol;
      if (!symbol) continue;
      const current = result.get(symbol) ?? [];
      current.push(rate);
      result.set(symbol, current);
    }
    return result;
  }, [rates]);

  const visibleAssets = useMemo(() => {
    const search = query.trim().toLowerCase();
    return assets.filter(asset => {
      const assetRates = ratesBySymbol.get(asset.symbol) ?? [];
      const askBeforeSending = Boolean(asset.ask_before_sending);
      const matchesFilter = filter === 'all'
        || (filter === 'launched' && asset.category === 'LAUNCHED')
        || (filter === 'prelaunch' && asset.category === 'PRE_LAUNCH')
        || (filter === 'stablecoin' && asset.category === 'STABLECOIN');
      const networks = [...networkList(asset).flatMap(network => [network.code ?? '', network.display_name ?? '']), ...assetRates.flatMap(rate => networkNames(rate.networks))].join(' ');
      const matchesSearch = `${asset.symbol} ${asset.display_name ?? ''} ${networks}`.toLowerCase().includes(search);
      return matchesFilter && matchesSearch;
    });
  }, [assets, ratesBySymbol, query, filter]);

  function toggleDetails(symbol: string) {
    setExpanded(current => {
      const next = new Set(current);
      if (next.has(symbol)) next.delete(symbol);
      else next.add(symbol);
      return next;
    });
  }

  function summaryRate(assetRates: Rate[]) {
    const firstRate = assetRates[0];
    if (!firstRate) return null;
    const uniqueTerms = new Set(assetRates.map(rate => `${rate.currency.trim()} ${rate.unit_rate}`));
    return uniqueTerms.size === 1 ? `${firstRate.currency.trim()} ${firstRate.unit_rate}` : `${assetRates.length} published rates`;
  }

  const filters: Array<[Filter, string]> = [
    ['all', 'All Assets'],
    ['launched', 'Launched'],
    ['prelaunch', 'Pre-launch'],
    ['stablecoin', 'Stablecoin']
  ];

  return <div className={styles.page}>
    <SiteHeader/>

    <section className={styles.hero}>
      <div className={styles.heroInner}>
        <div className={styles.heroTopline}>
          <Link href="/" className={styles.backLink}><ArrowLeft size={17}/> Home</Link>
          <span className={styles.heroBadge}><span/> Public rate board</span>
        </div>
        <p className={styles.kicker}>MAMAN HAIDAR · SELL MARKET</p>
        <h1>Published Rates</h1>
        <p className={styles.heroCopy}>Rates are subject to change. Wait for administrator-approved, order-specific instructions before sending any asset.</p>
      </div>
    </section>

    <main className={styles.content}>
      <div className={styles.contentHeading}>
        <div><p className={styles.sectionEyebrow}>EXPLORE THE MARKET</p><h2>Explore Assets</h2></div>
        <p>Only assets and SELL rates configured by MAMAN HAIDAR appear here.</p>
      </div>
      <label className={styles.search}>
        <Search size={20} aria-hidden="true"/><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search coin or symbol..." aria-label="Search assets by name, symbol or network"/>
      </label>
      <div className={styles.filters} role="group" aria-label="Filter assets">
        {filters.map(([value, label]) => <button key={value} type="button" className={`${styles.filter} ${filter === value ? styles.filterActive : ''}`} aria-pressed={filter === value} onClick={() => setFilter(value)}>{label}</button>)}
      </div>

      {assetsState === 'loading' && <div className={styles.empty} role="status">Loading publicly listed assets…</div>}
      {assetsState === 'unavailable' && <div className={styles.empty} role="alert">Asset information is temporarily unavailable. Please try again later.</div>}
      {assetsState === 'ready' && visibleAssets.length === 0 && <div className={styles.empty}>{assets.length === 0 ? 'No public assets are currently listed.' : 'No assets match your search or filter.'}</div>}
      {assetsState === 'ready' && visibleAssets.length > 0 && <><div className={styles.tableHead}><span>Asset / Token</span><span>SELL RATE</span></div><div className={styles.assetList}>
        {visibleAssets.map(asset => {
          const assetRates = ratesBySymbol.get(asset.symbol) ?? [];
          const networks = networkList(asset);
          const askBeforeSending = Boolean(asset.ask_before_sending);
          const rateSummary = summaryRate(assetRates);
          const isExpanded = expanded.has(asset.symbol);
          return <article className={styles.assetCard} key={asset.symbol}>
            <div className={styles.assetMain}>
              <span className={styles.assetMark} aria-hidden="true">{asset.icon_path ? <img src={asset.icon_path} alt=""/> : asset.symbol.slice(0, 2)}</span>
              <div className={styles.assetIdentity}>
                <strong className={styles.assetName}>{asset.display_name ?? asset.symbol}</strong>
                <span className={styles.assetSymbol}>{asset.symbol} · {asset.category === 'PRE_LAUNCH' ? 'Pre-launch' : asset.category === 'STABLECOIN' ? 'Stablecoin' : 'Launched'}</span>
              </div>
              <div className={styles.assetRate}>
                {rateSummary ?? (ratesState === 'loading' ? 'Checking…' : 'On request')}
                {rateSummary && <small>SELL RATE</small>}
                {!rateSummary && ratesState === 'ready' && <small>No published rate</small>}
                {!rateSummary && ratesState === 'unavailable' && <small>Rate unavailable</small>}
              </div>
              <span className={`${styles.status} ${askBeforeSending ? styles.statusAsk : ''}`}><span aria-hidden="true"/>{askBeforeSending ? 'Ask Before Sending' : 'Available'}</span>
              <button type="button" className={styles.detailsButton} aria-expanded={isExpanded} aria-controls={`asset-details-${asset.symbol}`} onClick={() => toggleDetails(asset.symbol)}>
                {isExpanded ? 'Close' : 'Details'} <ChevronDown size={16}/>
              </button>
            </div>
            {isExpanded && <div className={styles.details} id={`asset-details-${asset.symbol}`}>
              {networks.length > 0 && <div className={styles.networkSection}>
                <p className={styles.detailsTitle}>Configured networks</p>
                <div className={styles.networkChips}>{networks.map((network, index) => <span key={`${network.code ?? network.display_name}-${index}`} className={styles.networkChip}>{network.display_name ?? network.code}</span>)}</div>
              </div>}
              {assetRates.length > 0 ? <>
                <p className={styles.detailsTitle}>Published selling rates</p>
                {assetRates.map((rate, index) => <div className={styles.rateRow} key={`${Array.isArray(rate.networks) ? rate.networks.map(n => n.code).join('-') : rate.networks?.code ?? 'network'}-${rate.currency}-${index}`}>
                  <span className={styles.rateNetwork}>{networkNames(rate.networks).join(', ') || 'Order-specific instructions'}</span>
                  <strong className={styles.rateAmount}>{rate.currency.trim()} {rate.unit_rate} / unit</strong>
                </div>)}
              </> : <p className={styles.detailsNote}>{askBeforeSending ? 'Ask MAMAN HAIDAR to confirm availability and terms for your order before sending.' : ratesState === 'unavailable' ? 'Published rate information is currently unavailable. Ask MAMAN HAIDAR for a current quote before sending.' : 'No SELL rate is currently published for this asset. Ask for current terms before sending.'}</p>}
              {askBeforeSending ? <div className={styles.askNotice}>Ask Before Sending — confirm availability and instructions before sending.</div> : <Link href={`/sell?asset=${encodeURIComponent(asset.symbol)}`} className={`${styles.sellLink} ${styles.sellLinkDetails}`}>Sell {asset.symbol} <ArrowRight size={17}/></Link>}
            </div>}
          </article>;
        })}
      </div></>}

      <aside className={styles.infoBox}>
        <div className={styles.infoHeading}><Info size={19} aria-hidden="true"/> Important rate information</div>
        <p>Published rates apply to SELL transactions only. BUY prices are provided privately by MAMAN HAIDAR after reviewing your request. Rates may change; confirm the current terms for your order. Never transfer an asset until the order-specific instructions are approved.</p>
      </aside>
    </main>

    <section className={styles.buyCta}>
      <div className={styles.buyCtaInner}>
        <div><p className={styles.ctaEyebrow}>LOOKING TO BUY?</p><h2>Want to buy crypto?</h2><p>Buying prices are individually confirmed by MAMAN HAIDAR. Request a quote before making payment.</p></div>
        <Link href="/buy" className={styles.buyButton}>Request Buy Quote <ArrowUpRight size={17}/></Link>
        <div className={styles.trackRow}><span>Already placed an order?</span><Link href="/track">Track Order <ArrowRight size={16}/></Link></div>
      </div>
    </section>
    <SiteFooter showCta={false}/>
  </div>;
}
