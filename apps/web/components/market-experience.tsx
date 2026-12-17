'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, ArrowUpRight, BarChart3, ChevronDown, Menu, Search, TrendingUp, X } from 'lucide-react';
import { apiUrl } from '../lib/api';
import styles from './market-experience.module.css';

type Network = { code?: string; display_name?: string; enabled?: boolean };
type AssetNetwork = { enabled?: boolean; networks?: Network | Network[] | null };
type Rate = {
  assets?: { symbol?: string; display_name?: string };
  networks?: Network | Network[] | null;
  unit_rate: string | number;
  currency: string;
  updated_at: string;
};
type PublicAsset = {
  symbol: string;
  display_name?: string;
  ask_before_sending?: boolean;
  asset_networks?: AssetNetwork[] | null;
};
type Filter = 'all' | 'available' | 'ask' | 'rates';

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
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    let active = true;
    fetch(apiUrl('/public/assets'))
      .then(async response => {
        const payload = await response.json();
        if (!response.ok || !payload.ok) throw new Error('Assets unavailable');
        return payload.data as PublicAsset[];
      })
      .then(rows => { if (active) { setAssets(rows); setAssetsState('ready'); } })
      .catch(() => { if (active) setAssetsState('unavailable'); });
    fetch(apiUrl('/public/sell-rates'))
      .then(async response => {
        const payload = await response.json();
        if (!response.ok || !payload.ok) throw new Error('Rates unavailable');
        return payload.data as Rate[];
      })
      .then(rows => { if (active) { setRates(rows); setRatesState('ready'); } })
      .catch(() => { if (active) setRatesState('unavailable'); });
    return () => { active = false; };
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
      const isAsk = Boolean(asset.ask_before_sending);
      const matchesFilter = filter === 'all'
        || (filter === 'available' && !isAsk)
        || (filter === 'ask' && isAsk)
        || (filter === 'rates' && assetRates.length > 0);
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

  return <div className={styles.page}>
    <header className={styles.header}>
      <Link href="/" className={styles.brand} aria-label="MAMAN HAIDAR home">
        <span className={styles.brandIcon}><BarChart3 size={23} strokeWidth={2.4}/></span>
        <span><span className={styles.brandName}>MAMAN HAIDAR</span><span className={styles.brandSub}>CRYPTO EXCHANGE</span></span>
      </Link>
      <nav id="market-navigation" className={`${styles.headerLinks} ${menuOpen ? styles.headerLinksOpen : ''}`} aria-label="Main navigation">
        <Link href="/buy" onClick={() => setMenuOpen(false)}>BUY CRYPTO</Link>
        <Link href="/sell" onClick={() => setMenuOpen(false)}>SELL CRYPTO</Link>
      </nav>
      <div className={styles.headerActions}>
        <Link href="/track">TRACK ORDER</Link>
        <button type="button" className={styles.menuToggle} aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'} aria-expanded={menuOpen} aria-controls="market-navigation" onClick={() => setMenuOpen(open => !open)}>
          {menuOpen ? <X size={20}/> : <Menu size={20}/>}
        </button>
      </div>
    </header>

    <section className={styles.hero}>
      <div className={styles.heroInner}>
        <p className={styles.kicker}>DIGITAL ASSET MARKET</p>
        <h1>Market Rates</h1>
        <p className={styles.heroCopy}>Explore available digital assets and our published selling rates.</p>
        <div className={styles.publishedPanel}>
          <span className={styles.publishedLabel}>SELL MARKET</span><TrendingUp className={styles.publishedIcon} size={22}/>
          <h2>Published Rates</h2>
          <p>{ratesState === 'unavailable' ? 'Published rates are temporarily unavailable. Please confirm current terms before sending any asset.' : 'Rates are subject to change. Confirm availability before sending any asset.'}</p>
        </div>
      </div>
    </section>

    <main className={styles.content}>
      <h2>Explore Assets</h2>
      <p className={styles.intro}>Browse the tokens currently listed by MAMAN HAIDAR.</p>
      <label className={styles.search}>
        <Search size={20} aria-hidden="true"/><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search coin or symbol..." aria-label="Search assets by name, symbol or network"/>
      </label>
      <div className={styles.filters} role="group" aria-label="Filter assets">
        {([
          ['all', 'All Assets'], ['available', 'Available'], ['ask', 'Ask Before Sending'], ['rates', 'Published Rates']
        ] as Array<[Filter, string]>).map(([value, label]) => <button key={value} type="button" className={`${styles.filter} ${filter === value ? styles.filterActive : ''}`} aria-pressed={filter === value} onClick={() => setFilter(value)}>{label}</button>)}
      </div>

      {assetsState === 'loading' && <div className={styles.empty} role="status">Loading publicly listed assets…</div>}
      {assetsState === 'unavailable' && <div className={styles.empty} role="alert">Asset information is temporarily unavailable. Please try again later.</div>}
      {assetsState === 'ready' && visibleAssets.length === 0 && <div className={styles.empty}>{assets.length === 0 ? 'No public assets are currently listed.' : 'No assets match your search or filter.'}</div>}
      {assetsState === 'ready' && visibleAssets.length > 0 && <div className={styles.assetList}>
        {visibleAssets.map(asset => {
          const assetRates = ratesBySymbol.get(asset.symbol) ?? [];
          const networks = networkList(asset);
          const askBeforeSending = Boolean(asset.ask_before_sending);
          const rateSummary = summaryRate(assetRates);
          const isExpanded = expanded.has(asset.symbol);
          return <article className={styles.assetCard} key={asset.symbol}>
            <div className={styles.assetMain}>
              <span className={styles.assetMark} aria-hidden="true">{asset.symbol.slice(0, 2)}</span>
              <div className={styles.assetIdentity}>
                <strong className={styles.assetName}>{asset.display_name ?? asset.symbol}</strong>
                <span className={styles.assetSymbol}>{asset.symbol}</span>
              </div>
              <div className={styles.assetRate}>
                {rateSummary ?? (ratesState === 'loading' ? '…' : '—')}
                {rateSummary && <small>Published SELL rate</small>}
                {!rateSummary && ratesState === 'ready' && <small>Rate on request</small>}
                {!rateSummary && ratesState === 'unavailable' && <small>Rate unavailable</small>}
              </div>
              <span className={`${styles.status} ${askBeforeSending ? styles.statusAsk : ''}`}>{askBeforeSending ? 'Ask Before Sending' : 'Available'}</span>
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
                  <span className={styles.rateNetwork}>{networkNames(rate.networks).join(', ') || 'Network confirmed per order'}</span>
                  <strong className={styles.rateAmount}>{rate.currency.trim()} {rate.unit_rate} / unit</strong>
                </div>)}
              </> : <p className={styles.detailsNote}>{askBeforeSending ? 'Ask MAMAN HAIDAR to confirm availability, the network and the terms for your order before sending.' : ratesState === 'unavailable' ? 'Published rate information is currently unavailable. Confirm the rate and network before sending.' : 'No SELL rate is currently published for this asset. Ask for current terms before sending.'}</p>}
              <Link href="/sell" className={`${styles.sellLink} ${styles.sellLinkDetails}`}>Sell {asset.symbol} <ArrowRight size={17}/></Link>
            </div>}
          </article>;
        })}
      </div>}

      <aside className={styles.infoBox}>
        <div className={styles.infoHeading}><span aria-hidden="true">ⓘ</span> Important rate information</div>
        <p>Published rates apply to SELL transactions only. BUY prices are provided privately by MAMAN HAIDAR after reviewing your request. Rates may change; confirm the current terms for your order. Never transfer an asset until the order-specific instructions are approved.</p>
      </aside>
    </main>

    <section className={styles.buyCta}>
      <div className={styles.buyCtaInner}>
        <h2>Want to buy crypto?</h2>
        <p>Buying prices are individually confirmed by MAMAN HAIDAR. Request a quote before making payment.</p>
        <Link href="/buy" className={styles.buyButton}>Request Buy Quote <ArrowUpRight size={17}/></Link>
        <div className={styles.trackRow}><span>Already placed an order?</span><Link href="/track">Track Order <ArrowRight size={16}/></Link></div>
      </div>
    </section>
    <footer className={styles.footer}>
      <span>MAMAN HAIDAR CRYPTO EXCHANGE · © {new Date().getFullYear()}</span>
      <span><Link href="/privacy">Privacy</Link> · <Link href="/terms">Terms</Link></span>
    </footer>
  </div>;
}
