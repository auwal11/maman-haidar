'use client';

import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Check, Eye, EyeOff, Pencil, Plus, RefreshCw, Search, ShieldCheck, X } from 'lucide-react';
import { apiUrl } from '../lib/api';
import styles from './admin-management.module.css';

type PublicationStatus = 'DRAFT' | 'PUBLISHED' | 'HIDDEN' | 'ASK_BEFORE_SENDING';
type Asset = {
  id: string;
  symbol: string;
  display_name: string;
  category?: 'LAUNCHED' | 'PRE_LAUNCH' | 'STABLECOIN' | 'OTHER';
  description?: string | null;
  icon_path?: string | null;
  precision: number;
  enabled: boolean;
  public_visible: boolean;
  ask_before_sending: boolean;
  publication_status?: PublicationStatus;
  display_order: number;
  warning?: string | null;
  archived_at?: string | null;
  updated_at?: string;
};
type Network = { id: string; code: string; display_name: string; enabled: boolean };
type Rate = {
  id: string;
  asset_id: string;
  network_id: string;
  unit_rate: string;
  currency: string;
  published: boolean;
  ask_before_sending: boolean;
  effective_at: string;
  created_at?: string;
  updated_at?: string;
  assets?: { symbol: string };
  networks?: { code: string };
};
type PriceHistory = {
  id: string;
  asset_id: string;
  network_id: string | null;
  event: 'BASELINE' | 'PRICE_SET' | 'PRICE_CHANGED' | 'STATUS_CHANGED';
  previous_unit_rate?: string | null;
  unit_rate?: string | null;
  previous_currency?: string | null;
  currency?: string | null;
  previous_status?: PublicationStatus | null;
  publication_status: PublicationStatus;
  changed_by?: string | null;
  changed_at: string;
  networks?: { code?: string };
};
type Wallet = { id: string; asset_id: string; network_id: string; address: string; memo_requirement?: string | null; network_instructions?: string | null; active: boolean; assets?: { symbol: string }; networks?: { code: string } };
type Bank = { id: string; bank_name: string; account_name: string; account_number: string; currency: string; active: boolean };
type Order = { order_id: string; side: 'BUY' | 'SELL'; asset_id: string; asset_symbol: string; network_id: string; network_code: string; quantity: string; status: string; created_at: string };
type Config = {
  assets: Asset[];
  networks: Network[];
  assetNetworks: Array<{ asset_id: string; network_id: string; enabled: boolean }>;
  rates: Rate[];
  priceHistory: PriceHistory[];
  wallets: Wallet[];
  bankAccounts: Bank[];
};
type AssetDraft = {
  symbol: string;
  display_name: string;
  category: NonNullable<Asset['category']>;
  description: string;
  icon_path: string;
  precision: string;
  network_id: string;
  unit_rate: string;
  currency: string;
  publication_status: PublicationStatus;
};

const blankConfig: Config = { assets: [], networks: [], assetNetworks: [], rates: [], priceHistory: [], wallets: [], bankAccounts: [] };
const newAssetDraft = (): AssetDraft => ({ symbol: '', display_name: '', category: 'OTHER', description: '', icon_path: '', precision: '8', network_id: '', unit_rate: '', currency: 'NGN', publication_status: 'DRAFT' });
const categories = [
  { id: 'LAUNCHED', label: 'Launched' },
  { id: 'PRE_LAUNCH', label: 'Pre-launch' },
  { id: 'STABLECOIN', label: 'Stablecoin' },
  { id: 'OTHER', label: 'Other' }
];
const statusOptions: Array<{ id: PublicationStatus; label: string }> = [
  { id: 'DRAFT', label: 'Save as Draft' },
  { id: 'PUBLISHED', label: 'Publish — Available' },
  { id: 'ASK_BEFORE_SENDING', label: 'Publish — Ask Before Sending' },
  { id: 'HIDDEN', label: 'Hidden' }
];
const decimalPattern = /^(?:0|[1-9]\d{0,17})(?:\.\d{1,12})?$/;
const categoryName = (category?: Asset['category']) => categories.find(item => item.id === category)?.label ?? 'Other';

export default function AdminManagement({ token }: { token: string }) {
  const [config, setConfig] = useState<Config>(blankConfig);
  const [orders, setOrders] = useState<Order[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [version, setVersion] = useState(0);
  const [asset, setAsset] = useState<AssetDraft>(newAssetDraft());
  const [assetPanel, setAssetPanel] = useState(false);
  const [editingAsset, setEditingAsset] = useState<string | null>(null);
  const [assetStep, setAssetStep] = useState(1);
  const [assetQuery, setAssetQuery] = useState('');
  const [assetFilter, setAssetFilter] = useState('ALL');
  const [network, setNetwork] = useState({ code: '', display_name: '', enabled: true });
  const [pair, setPair] = useState({ asset_id: '', network_id: '' });
  const [wallet, setWallet] = useState({ asset_id: '', network_id: '', address: '', memo_requirement: '', network_instructions: '', active: false });
  const [bank, setBank] = useState({ bank_name: '', account_name: '', account_number: '', currency: '', active: false });
  const [walletChoices, setWalletChoices] = useState<Record<string, string>>({});

  const reload = useCallback(async () => {
    if (!token) return;
    setBusy(true);
    setError('');
    try {
      const headers = { authorization: `Bearer ${token}`, cache: 'no-store' };
      const [configResponse, ordersResponse] = await Promise.all([
        fetch(apiUrl('/admin/config'), { headers, cache: 'no-store' }),
        fetch(apiUrl('/admin/orders?limit=50'), { headers, cache: 'no-store' })
      ]);
      if (configResponse.status === 401 || ordersResponse.status === 401) throw new Error('Admin session expired. Sign in again.');
      if (configResponse.status === 403) throw new Error('Wannan role ba shi da izinin sarrafa business settings.');
      const [configPayload, ordersPayload] = await Promise.all([configResponse.json(), ordersResponse.json()]);
      if (!configResponse.ok || !configPayload.ok || !ordersResponse.ok || !ordersPayload.ok) throw new Error('Business settings ba su samu ba.');
      setConfig({ ...blankConfig, ...configPayload.data });
      setOrders(ordersPayload.data.items ?? []);
      setPair(current => ({ ...current, asset_id: current.asset_id || configPayload.data.assets[0]?.id || '', network_id: current.network_id || configPayload.data.networks[0]?.id || '' }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'An kasa loda bayanai.');
    } finally {
      setBusy(false);
    }
  }, [token]);

  useEffect(() => { void reload(); }, [reload, version]);

  async function send(path: string, method: string, body: unknown) {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const response = await fetch(apiUrl(path), {
        method,
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify(body),
        cache: 'no-store'
      });
      const payload = await response.json();
      if (!response.ok || !payload.ok) throw new Error(payload.error || 'An kasa ajiye bayanin.');
      setNotice('An ajiye canjin cikin nasara.');
      setVersion(current => current + 1);
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'An kasa ajiye bayanin.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  const latestRate = (assetId: string, networkId?: string) => config.rates
    .filter(rate => rate.asset_id === assetId && (!networkId || rate.network_id === networkId))
    .sort((a, b) => Date.parse(b.created_at ?? b.effective_at) - Date.parse(a.created_at ?? a.effective_at))[0];
  const statusFor = (item: Asset): PublicationStatus => item.publication_status
    ?? (item.ask_before_sending ? 'ASK_BEFORE_SENDING' : item.public_visible && item.enabled ? 'PUBLISHED' : item.public_visible ? 'DRAFT' : 'HIDDEN');
  const counts = {
    published: config.assets.filter(item => statusFor(item) === 'PUBLISHED').length,
    ask: config.assets.filter(item => statusFor(item) === 'ASK_BEFORE_SENDING').length,
    draft: config.assets.filter(item => statusFor(item) === 'DRAFT').length,
    hidden: config.assets.filter(item => statusFor(item) === 'HIDDEN').length
  };
  const filteredAssets = config.assets.filter(item => {
    const query = assetQuery.trim().toLowerCase();
    const status = statusFor(item);
    const matchesFilter = assetFilter === 'ALL' || assetFilter === status || assetFilter === item.category;
    return matchesFilter && (!query || item.symbol.toLowerCase().includes(query) || item.display_name.toLowerCase().includes(query));
  });

  const openAsset = (item?: Asset, priceFirst = false) => {
    setEditingAsset(item?.id ?? null);
    const rate = item ? latestRate(item.id) : undefined;
    const ratePair = item && rate ? config.assetNetworks.find(pair => pair.asset_id === item.id && pair.network_id === rate.network_id) : undefined;
    const editableRate = rate && (ratePair?.enabled ?? true) ? rate : undefined;
    const currentStatus = item ? statusFor(item) : 'DRAFT';
    setAsset({
      symbol: item?.symbol ?? '',
      display_name: item?.display_name ?? '',
      category: item?.category ?? 'OTHER',
      description: item?.description ?? '',
      icon_path: item?.icon_path ?? '',
      precision: String(item?.precision ?? 8),
      network_id: editableRate?.network_id ?? '',
      unit_rate: editableRate?.unit_rate ?? '',
      currency: editableRate?.currency?.trim() ?? 'NGN',
      publication_status: priceFirst && (currentStatus === 'DRAFT' || currentStatus === 'HIDDEN') ? 'PUBLISHED' : currentStatus
    });
    setAssetStep(priceFirst ? 2 : 1);
    setAssetPanel(true);
    setError('');
    setNotice('');
  };

  const saveManagedAsset = async () => {
    const hasRate = asset.unit_rate.trim().length > 0;
    if (hasRate && (!decimalPattern.test(asset.unit_rate) || !/[1-9]/.test(asset.unit_rate))) {
      setError('SELL price ya zama lamba mafi girma fiye da sifili, da decimal places 12 ko ƙasa.');
      setAssetStep(2);
      return;
    }
    if (asset.publication_status === 'PUBLISHED' && (!asset.network_id || !hasRate)) {
      setError('Domin Publish, zaɓi network sannan ka shigar da SELL price mafi girma fiye da sifili.');
      setAssetStep(2);
      return;
    }
    if (hasRate && !asset.network_id) {
      setError('Zaɓi network da ya dace da wannan SELL price.');
      setAssetStep(2);
      return;
    }
    const body = {
      assetId: editingAsset,
      asset: {
        symbol: asset.symbol.trim().toUpperCase(),
        display_name: asset.display_name.trim(),
        category: asset.category,
        description: asset.description.trim() || null,
        icon_path: asset.icon_path.trim() || null,
        precision: Number(asset.precision)
      },
      networkId: hasRate ? asset.network_id || null : null,
      unitRate: hasRate ? asset.unit_rate.trim() : null,
      currency: asset.currency.trim().toUpperCase() || 'NGN',
      publicationStatus: asset.publication_status
    };
    const saved = await send('/admin/config/assets/workflow', 'POST', body);
    if (saved) {
      setAssetPanel(false);
      setEditingAsset(null);
      setAsset(newAssetDraft());
    }
  };

  const hideAsset = (item: Asset) => send('/admin/config/assets/workflow', 'POST', {
    assetId: item.id,
    asset: null,
    networkId: null,
    unitRate: null,
    currency: 'NGN',
    publicationStatus: 'HIDDEN'
  });

  const form = (title: string, children: ReactNode, id?: string) => <section id={id} className={styles.formCard}><h3>{title}</h3>{children}</section>;
  const text = (label: string, value: string, onChange: (value: string) => void, placeholder = '', type = 'text') => <label className={styles.field}>{label}<input type={type} value={value} placeholder={placeholder} onChange={event => onChange(event.target.value)}/></label>;
  const select = (label: string, value: string, onChange: (value: string) => void, items: Array<{ id: string; label: string }>) => <label className={styles.field}>{label}<select value={value} onChange={event => onChange(event.target.value)}><option value="">Select…</option>{items.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>;
  const check = (label: string, value: boolean, onChange: (value: boolean) => void) => <label className={styles.check}><input type="checkbox" checked={value} onChange={event => onChange(event.target.checked)}/>{label}</label>;
  const selectableNetworks = config.networks.filter(network => {
    const pair = editingAsset ? config.assetNetworks.find(entry => entry.asset_id === editingAsset && entry.network_id === network.id) : undefined;
    return network.enabled && (!editingAsset || !pair || pair.enabled);
  });
  const selectedNetwork = config.networks.find(item => item.id === asset.network_id);
  const assetStatusText = (status: PublicationStatus) => status === 'PUBLISHED' ? 'Published' : status === 'ASK_BEFORE_SENDING' ? 'Ask Before Sending' : status === 'HIDDEN' ? 'Hidden' : 'Draft';
  const saveLabel = asset.publication_status === 'PUBLISHED'
    ? (editingAsset ? 'Update & Publish' : 'Save & Publish')
    : asset.publication_status === 'ASK_BEFORE_SENDING'
      ? 'Publish — Ask Before Sending'
      : asset.publication_status === 'HIDDEN' ? 'Save as Hidden' : 'Save Draft';

  return <section className={styles.wrap} aria-labelledby="business-settings-title">
    <section className={styles.assetManager} aria-labelledby="asset-management-title">
      <div className={styles.assetTop}>
        <div><p className={styles.kicker}>ADMIN DASHBOARD <span className={styles.adminBadge}>ADMIN</span></p><h2 id="asset-management-title">Asset Management</h2><p>Add a token, enter its SELL price, preview it, then publish — all from one workflow.</p></div>
        <button className={styles.addAsset} onClick={() => openAsset()}><Plus size={18}/> Add New Asset</button>
      </div>
      <div className={styles.metrics}>
        <div><span>All assets</span><strong>{config.assets.length}</strong></div>
        <div><span>Published</span><strong>{counts.published}</strong></div>
        <div><span>Ask Before Sending</span><strong>{counts.ask}</strong></div>
        <div><span>Draft</span><strong>{counts.draft}</strong></div>
        <div><span>Hidden</span><strong>{counts.hidden}</strong></div>
      </div>
      <div className={styles.assetToolbar}>
        <div className={styles.searchBox}><Search size={17}/><input aria-label="Search assets" value={assetQuery} onChange={event => setAssetQuery(event.target.value)} placeholder="Search assets…"/></div>
        <div className={styles.filterRow}>
          {['ALL', 'PUBLISHED', 'ASK_BEFORE_SENDING', 'DRAFT', 'HIDDEN', 'LAUNCHED', 'PRE_LAUNCH', 'STABLECOIN', 'OTHER'].map(filter => {
            const label = filter === 'ALL' ? 'All' : filter === 'ASK_BEFORE_SENDING' ? 'Ask Before Sending' : filter === 'PRE_LAUNCH' ? 'Pre-launch' : filter[0] + filter.slice(1).toLowerCase();
            return <button key={filter} className={assetFilter === filter ? styles.filterActive : styles.filterButton} onClick={() => setAssetFilter(filter)}>{label}</button>;
          })}
        </div>
      </div>
      <div className={styles.assetListHeading}><div><p className={styles.kicker}>YOUR ASSETS</p><h3>Live management</h3></div><span>{filteredAssets.length} shown</span></div>
      <div className={styles.assetCards}>
        {filteredAssets.map(item => {
          const rate = latestRate(item.id);
          const status = statusFor(item);
          const statusClass = status === 'PUBLISHED' ? styles.publishedBadge : status === 'ASK_BEFORE_SENDING' ? styles.warningBadge : status === 'HIDDEN' ? styles.hiddenBadge : styles.draftBadge;
          return <article className={styles.assetCard} key={item.id}>
            <div className={styles.assetCardHead}>
              <div className={styles.assetMark}>{item.icon_path ? <img src={item.icon_path} alt=""/> : item.symbol.slice(0, 2)}</div>
              <div className={styles.assetIdentity}><h4>{item.display_name} <small>({item.symbol})</small></h4><span className={statusClass}>{assetStatusText(status).replace('Publish — ', '')}</span></div>
              <button className={styles.iconButton} aria-label={`Edit ${item.symbol}`} onClick={() => openAsset(item)}><Pencil size={17}/></button>
            </div>
            <div className={styles.assetRate}><span>SELL PRICE</span><strong>{rate ? `${rate.currency.trim()} ${rate.unit_rate} / unit` : 'No price set'}</strong></div>
            <div className={styles.assetMeta}><span>{categoryName(item.category)} · {item.enabled ? 'Enabled for requests' : 'Not available for requests'}</span><span className={item.public_visible ? styles.visible : styles.hidden}>{item.public_visible ? <Eye size={14}/> : <EyeOff size={14}/>} {item.public_visible ? 'Visible' : 'Hidden'}</span></div>
            <div className={styles.assetActions}>
              <button className={styles.editButton} onClick={() => openAsset(item)}><Pencil size={15}/> Edit</button>
              <button className={styles.rateButton} onClick={() => openAsset(item, true)}>{rate ? 'Edit SELL Price' : 'Set SELL Price'}</button>
              {status === 'HIDDEN' || status === 'DRAFT'
                ? <button className={styles.publishButton} onClick={() => openAsset(item, true)}><Eye size={15}/> Publish</button>
                : <button className={styles.hideButton} disabled={busy} onClick={() => void hideAsset(item)}><EyeOff size={15}/> Hide</button>}
            </div>
          </article>;
        })}
      </div>
      {!filteredAssets.length && <div className={styles.emptyAssets}>No assets match this filter. Asset data comes directly from Supabase.</div>}
    </section>

    {assetPanel && <div className={styles.assetOverlay} role="dialog" aria-modal="true" aria-labelledby="asset-form-title">
      <div className={styles.assetDrawer}>
        <div className={styles.drawerHead}><div><p className={styles.kicker}>STEP {assetStep} OF 3</p><h3 id="asset-form-title">{editingAsset ? 'Manage asset and SELL price' : 'Add asset and SELL price'}</h3></div><button className={styles.closeButton} onClick={() => setAssetPanel(false)} aria-label="Close"><X size={20}/></button></div>
        <div className={styles.progress}><span className={assetStep >= 1 ? styles.progressOn : ''}/><span className={assetStep >= 2 ? styles.progressOn : ''}/><span className={assetStep >= 3 ? styles.progressOn : ''}/></div>
        {assetStep === 1 && <div className={styles.drawerFields}>
          {text('Asset full name', asset.display_name, value => setAsset(current => ({ ...current, display_name: value })), 'Pi Network')}
          {text('Asset symbol', asset.symbol, value => setAsset(current => ({ ...current, symbol: value.toUpperCase() })), 'PI')}
          {select('Category', asset.category, value => setAsset(current => ({ ...current, category: value as AssetDraft['category'] })), categories)}
          {text('Logo URL (HTTPS or local path)', asset.icon_path, value => setAsset(current => ({ ...current, icon_path: value })), 'https://…')}
          {asset.icon_path && <div className={styles.logoPreview}><img src={asset.icon_path} alt="Asset logo preview"/><span>Logo preview</span></div>}
          {text('Short description', asset.description, value => setAsset(current => ({ ...current, description: value })), 'Optional')}
          {text('Precision', asset.precision, value => setAsset(current => ({ ...current, precision: value })), '8', 'number')}
        </div>}
        {assetStep === 2 && <div className={styles.drawerFields}>
          <p className={styles.stepCopy}>Choose the network and SELL price. NGN is preselected. Drafts may be saved without a price; publishing as Available requires a network and a positive price.</p>
          {select('Network', asset.network_id, value => {
            const rate = editingAsset && value ? latestRate(editingAsset, value) : undefined;
            setAsset(current => ({ ...current, network_id: value, unit_rate: rate?.unit_rate ?? '', currency: rate?.currency?.trim() ?? 'NGN' }));
          }, selectableNetworks.map(entry => ({ id: entry.id, label: `${entry.code} — ${entry.display_name}` })))}
          {text('SELL price per unit', asset.unit_rate, value => setAsset(current => ({ ...current, unit_rate: value })), 'e.g. 1250.00', 'text')}
          {text('Currency', asset.currency, value => setAsset(current => ({ ...current, currency: value.toUpperCase() })), 'NGN')}
          {select('Publication and availability', asset.publication_status, value => setAsset(current => ({ ...current, publication_status: value as PublicationStatus })), statusOptions)}
          {asset.publication_status === 'ASK_BEFORE_SENDING' && <div className={styles.privateNotice}>Customers can submit SELL requests, but the price is not shown publicly; confirm availability, terms and wallet instructions first.</div>}
          {asset.publication_status === 'HIDDEN' && <div className={styles.privateNotice}>This asset and its SELL price will not appear on the public market or order form.</div>}
          {!config.networks.some(entry => entry.enabled) && <p className={styles.formErrorText}>Babu enabled network. Ƙara network a business settings kafin a wallafa farashi.</p>}
          {editingAsset && config.networks.some(entry => entry.enabled) && selectableNetworks.length === 0 && <p className={styles.formErrorText}>Babu enabled pair na wannan asset. Ka kunna supported asset/network pair a business settings kafin publish.</p>}
        </div>}
        {assetStep === 3 && <div className={styles.drawerFields}>
          <div className={styles.previewCard}>
            <div className={styles.assetMark}>{asset.icon_path ? <img src={asset.icon_path} alt=""/> : asset.symbol.slice(0, 2) || 'AS'}</div>
            <div><b>{asset.display_name || 'Asset name'} ({asset.symbol || 'SYMBOL'})</b><span>{categoryName(asset.category)} · {assetStatusText(asset.publication_status)}</span><strong className={styles.previewRate}>{asset.unit_rate ? `${asset.currency.toUpperCase()} ${asset.unit_rate} / unit` : 'SELL price on request'}</strong><small>{selectedNetwork ? `Network: ${selectedNetwork.code}` : 'No network selected'}</small></div>
          </div>
          <p className={styles.stepCopy}>Preview is based on the exact status, network and price that will be saved to Supabase. BUY prices remain private and order-specific.</p>
          {editingAsset && <div className={styles.priceHistory}>
            <strong>SELL price history</strong>
            {config.priceHistory.filter(entry => entry.asset_id === editingAsset).slice(0, 5).map(entry => <div className={styles.historyRow} key={entry.id}>
              <span>{entry.networks?.code ?? 'Asset-wide'} · {entry.event.replaceAll('_', ' ')}</span>
              <b>{entry.previous_unit_rate ? `${entry.previous_currency?.trim() ?? entry.currency?.trim() ?? ''} ${entry.previous_unit_rate} → ${entry.currency?.trim() ?? entry.previous_currency?.trim() ?? ''} ${entry.unit_rate ?? entry.previous_unit_rate}` : entry.unit_rate ? `${entry.currency?.trim() ?? ''} ${entry.unit_rate}` : entry.publication_status.replaceAll('_', ' ')}</b>
              <small>{new Date(entry.changed_at).toLocaleString('en-NG')} · {entry.changed_by ? `Admin ${entry.changed_by.slice(0, 8)}` : 'System / legacy'}</small>
            </div>)}
            {!config.priceHistory.some(entry => entry.asset_id === editingAsset) && <small>No saved price history yet.</small>}
          </div>}
        </div>}
        <div className={styles.drawerActions}>
          {assetStep > 1 && <button className={styles.secondaryButton} onClick={() => setAssetStep(current => current - 1)}>Back</button>}
          {assetStep < 3
            ? <button className={styles.primaryButton} disabled={assetStep === 1 && (!asset.symbol.trim() || !asset.display_name.trim())} onClick={() => setAssetStep(current => current + 1)}>Continue</button>
            : <button className={styles.primaryButton} disabled={busy || !asset.symbol.trim() || !asset.display_name.trim()} onClick={() => void saveManagedAsset()}>{busy ? 'Saving…' : saveLabel}</button>}
        </div>
      </div>
    </div>}

    <div className={styles.heading}><div><p className={styles.kicker}>ADMIN OPERATIONS</p><h2 id="business-settings-title">Business management</h2><p>Sirri da bayanan kuɗi na nan a admin ne kawai. Kada a saka bayanan wallet ko bank sai an tantance su.</p></div><button className={styles.refresh} onClick={() => setVersion(current => current + 1)} disabled={busy}><RefreshCw size={16}/> Sake sabuntawa</button></div>
    {error && <p role="alert" className={styles.error}>{error}</p>}{notice && <p role="status" className={styles.notice}><Check size={16}/>{notice}</p>}
    <div className={styles.grid}>
      {form('Networks & supported pairs', <>
        <form onSubmit={(event: FormEvent) => { event.preventDefault(); void send('/admin/config/networks', 'POST', network).then(ok => ok && setNetwork({ code: '', display_name: '', enabled: true })); }}>{text('Network code', network.code, value => setNetwork({ ...network, code: value.toUpperCase() }), 'e.g. NETWORK')}{text('Display name', network.display_name, value => setNetwork({ ...network, display_name: value }), 'Official network name')}{check('Enabled', network.enabled, value => setNetwork({ ...network, enabled: value }))}<button disabled={busy}>Add network</button></form>
        <form onSubmit={(event: FormEvent) => { event.preventDefault(); void send('/admin/config/asset-networks', 'POST', { ...pair, enabled: true }); }}>{select('Asset', pair.asset_id, value => setPair({ ...pair, asset_id: value }), config.assets.map(item => ({ id: item.id, label: item.symbol })))}{select('Network', pair.network_id, value => setPair({ ...pair, network_id: value }), config.networks.map(item => ({ id: item.id, label: `${item.code} — ${item.display_name}` })))}<button disabled={busy || !pair.asset_id || !pair.network_id}>Enable supported pair</button></form>
        <div className={styles.list}>{config.assetNetworks.map(item => { const assetRecord = config.assets.find(value => value.id === item.asset_id); const networkRecord = config.networks.find(value => value.id === item.network_id); return <article key={`${item.asset_id}-${item.network_id}`}><b>{assetRecord?.symbol || 'Asset'} / {networkRecord?.code || 'Network'}</b><label><input type="checkbox" checked={item.enabled} onChange={event => void send('/admin/config/asset-networks', 'POST', { asset_id: item.asset_id, network_id: item.network_id, enabled: event.target.checked })}/> Pair enabled</label></article>; })}{config.networks.map(item => <article key={item.id}><b>{item.code}</b><span>{item.display_name}</span><label><input type="checkbox" checked={item.enabled} onChange={event => void send(`/admin/config/networks/${item.id}`, 'PATCH', { enabled: event.target.checked })}/> Enabled</label></article>)}</div>
      </>)}
      {form('SELL wallets', <>
        <form onSubmit={(event: FormEvent) => { event.preventDefault(); void send('/admin/config/wallets', 'POST', wallet).then(ok => ok && setWallet({ asset_id: '', network_id: '', address: '', memo_requirement: '', network_instructions: '', active: false })); }}>{select('Asset', wallet.asset_id, value => setWallet({ ...wallet, asset_id: value }), config.assets.map(item => ({ id: item.id, label: item.symbol })))}{select('Network', wallet.network_id, value => setWallet({ ...wallet, network_id: value }), config.networks.map(item => ({ id: item.id, label: item.code })))}{text('Deposit address', wallet.address, value => setWallet({ ...wallet, address: value }), 'Enter verified address')}{text('Memo / tag requirement', wallet.memo_requirement, value => setWallet({ ...wallet, memo_requirement: value }), 'Optional')}{text('Network instructions', wallet.network_instructions, value => setWallet({ ...wallet, network_instructions: value }), 'Optional')}{check('Activate for eligible orders', wallet.active, value => setWallet({ ...wallet, active: value }))}<button disabled={busy}>Save wallet</button></form>
        <div className={styles.list}>{config.wallets.map(item => <article key={item.id}><b>{item.assets?.symbol} / {item.networks?.code}</b><code>{item.address}</code><label><input type="checkbox" checked={item.active} onChange={event => void send(`/admin/config/wallets/${item.id}`, 'PATCH', { active: event.target.checked })}/> Active</label></article>)}</div>
      </>)}
      {form('Bank accounts', <>
        <form onSubmit={(event: FormEvent) => { event.preventDefault(); void send('/admin/config/bank-accounts', 'POST', bank).then(ok => ok && setBank({ bank_name: '', account_name: '', account_number: '', currency: '', active: false })); }}>{text('Bank name', bank.bank_name, value => setBank({ ...bank, bank_name: value }), 'Verified institution')}{text('Account name', bank.account_name, value => setBank({ ...bank, account_name: value }), 'Verified beneficiary')}{text('Account number', bank.account_number, value => setBank({ ...bank, account_number: value }), 'Digits only')}{text('Currency', bank.currency, value => setBank({ ...bank, currency: value.toUpperCase() }), '3-letter currency')}{check('Active for quote acceptance', bank.active, value => setBank({ ...bank, active: value }))}<p className={styles.hint}>Bank details are copied to an order only when its customer accepts a live quote.</p><button disabled={busy}>Save bank account</button></form>
        <div className={styles.list}>{config.bankAccounts.map(item => <article key={item.id}><b>{item.bank_name}</b><span>{item.account_name} · {item.currency}</span><code>{item.account_number}</code><label><input type="checkbox" checked={item.active} onChange={event => void send(`/admin/config/bank-accounts/${item.id}`, 'PATCH', { active: event.target.checked })}/> Active</label></article>)}</div>
      </>)}
    </div>
    <section className={styles.orders}><div className={styles.subheading}><div><p className={styles.kicker}>ORDER-SPECIFIC ACTIONS</p><h3>Waiting for administrator</h3></div><span>{orders.length} latest orders</span></div>
      {orders.filter(item => item.side === 'SELL' && item.status === 'AWAITING_WALLET_CONFIRMATION').map(item => <article className={styles.order} key={item.order_id}>
        <div className={styles.orderInfo}><code>{item.order_id}</code><b>{item.side} · {item.asset_symbol} · {item.quantity} · {item.network_code}</b><span>{item.status.replaceAll('_', ' ')}</span></div>
        <form onSubmit={(event: FormEvent) => { event.preventDefault(); const walletId = walletChoices[item.order_id]; if (walletId) void send(`/admin/orders/${item.order_id}/approve-wallet`, 'POST', { walletId }); }}>{select('Choose wallet for this order', walletChoices[item.order_id] || '', value => setWalletChoices({ ...walletChoices, [item.order_id]: value }), config.wallets.filter(entry => entry.active && entry.asset_id === item.asset_id && entry.network_id === item.network_id).map(entry => ({ id: entry.id, label: entry.address })))}<p className={styles.hint}>This wallet will be snapshotted for this order and only then shown to its customer.</p><button disabled={busy || !walletChoices[item.order_id]}><ShieldCheck size={15}/> Approve wallet for this order</button></form>
      </article>)}
      {!orders.some(item => item.side === 'SELL' && item.status === 'AWAITING_WALLET_CONFIRMATION') && <p className={styles.hint}>Babu SELL order da ke jiran wallet approval a cikin latest order list. BUY/SELL quotes are issued from each order's private chat panel.</p>}
    </section>
  </section>;
}
