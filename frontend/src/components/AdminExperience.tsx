import { useEffect, useRef, useState, type FormEvent } from 'react'
import useSWR from 'swr'
import { api, isColdStart, shouldPauseChatPolling, type AdminAsset, type AdminBankAccount, type AdminOrder, type AdminOffer, type AdminWallet, type AssetInput, type OrderStatus, type OrderType, type Report, type AdminNotificationSnapshot } from '../lib/api'
import { t, type Locale } from '../lib/copy'
import { BrandMark } from './BrandMark'
import { AdminNotices } from './NoticeExperience'
import { OfficialReceiptCard } from './OfficialReceiptCard'
import { BottomNav, BottomSheet, Button, EmptyState, Field, Header, InlineNotice, PageTitle, SectionTitle, StatusPill, WhatsAppIcon, formatNaira, formatQuantity, formatRateNaira, type AdminTab } from './ui'

type AdminLiveAlert = { id: string; orderCode?: string; inquiryCode?: string; inquiryTitle?: string; orderType?: OrderType; noticeType?: string; symbol?: string; quantity?: string; kind: 'newOrder' | 'customerMessage' | 'counterOffer' | 'paymentNote' | 'newInquiry' | 'customerInquiryMessage'; createdAt: string }

export function AdminExperience({ locale, setLocale, theme, themeMode, toggleTheme, resetThemeToAuto }: { locale: Locale; setLocale: (locale: Locale) => void; theme: 'light' | 'dark'; themeMode: 'auto' | 'light' | 'dark'; toggleTheme: () => void; resetThemeToAuto: () => void }) {
  const session = useSWR('admin-session', api.adminMe, { shouldRetryOnError: false, revalidateOnFocus: true })
  const authorized = Boolean(session.data?.admin)
  const [tab, setTab] = useState<AdminTab>('overview')
  const [orderStatusFilter, setOrderStatusFilter] = useState<OrderFilter>('ALL')
  const [orderTypeFilter, setOrderTypeFilter] = useState<OrderType | null>(null)
  const [selectedOrder, setSelectedOrder] = useState('')
  const [selectedInquiry, setSelectedInquiry] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const [globalError, setGlobalError] = useState('')
  const [signOutBusy, setSignOutBusy] = useState(false)
  const [liveAlerts, setLiveAlerts] = useState<AdminLiveAlert[]>([])
  const [unreadAlertIds, setUnreadAlertIds] = useState<string[]>([])
  const [liveToast, setLiveToast] = useState<AdminLiveAlert | null>(null)
  const [alertsOpen, setAlertsOpen] = useState(false)
  const [alertsMuted, setAlertsMuted] = useState(false)
  const notificationBaseline = useRef<Map<string, AdminNotificationSnapshot> | null>(null)
  const inquiryNotificationBaseline = useRef<Map<string, string | null> | null>(null)
  const audioContext = useRef<AudioContext | null>(null)
  useEffect(() => {
    if (!authorized) return
    const params = new URLSearchParams(window.location.search)
    const order = params.get('order')
    const inquiry = params.get('inquiry')
    if (order && /^MH-\d{4}-[A-F0-9]{8}$/.test(order)) setSelectedOrder(order)
    if (inquiry && /^MH-REQ-\d{4}-[A-F0-9]{8}$/.test(inquiry)) { setSelectedInquiry(inquiry); setTab('notices') }
  }, [authorized])
  const overview = useSWR(authorized ? 'admin-overview' : null, api.adminOverview, { refreshInterval: 7000, isPaused: shouldPauseChatPolling, revalidateOnFocus: true, shouldRetryOnError: false })
  const orders = useSWR(authorized ? 'admin-orders' : null, () => api.adminOrders(), { refreshInterval: 7000, isPaused: shouldPauseChatPolling, revalidateOnFocus: true, shouldRetryOnError: false })
  const notifications = useSWR(authorized ? 'admin-notifications' : null, api.adminNotifications, { refreshInterval: 5000, isPaused: shouldPauseChatPolling, revalidateOnFocus: true, shouldRetryOnError: false })
  const assets = useSWR(authorized ? 'admin-assets' : null, api.adminAssets, { revalidateOnFocus: true, shouldRetryOnError: false })
  const wallets = useSWR(authorized ? 'admin-wallets' : null, api.adminWallets, { revalidateOnFocus: true, shouldRetryOnError: false })
  const banks = useSWR(authorized ? 'admin-banks' : null, api.adminBanks, { revalidateOnFocus: true, shouldRetryOnError: false })
  const settings = useSWR(authorized ? 'admin-settings' : null, api.adminSettings, { revalidateOnFocus: true, shouldRetryOnError: false })

  useEffect(() => {
    const currentRows = notifications.data?.orders
    if (!currentRows) return
    const current = new Map(currentRows.map((order) => [order.order_code, order]))
    const previous = notificationBaseline.current
    notificationBaseline.current = current
    if (!previous) return
    const arriving: AdminLiveAlert[] = []
    for (const order of currentRows) {
      const before = previous.get(order.order_code)
      const base = { orderCode: order.order_code, orderType: order.order_type, symbol: order.token_symbol, quantity: order.quantity, createdAt: new Date().toISOString() }
      if (!before) arriving.push({ ...base, id: `order-${order.order_code}`, kind: 'newOrder' })
      const paymentNoteChanged = Boolean(order.latest_payment_note_id && order.latest_payment_note_id !== before?.latest_payment_note_id)
      if (paymentNoteChanged) arriving.push({ ...base, id: `payment-${order.order_code}-${order.latest_payment_note_id}`, kind: 'paymentNote' })
      if (order.latest_customer_message_id && order.latest_customer_message_id !== before?.latest_customer_message_id && !paymentNoteChanged) arriving.push({ ...base, id: `message-${order.order_code}-${order.latest_customer_message_id}`, kind: 'customerMessage' })
      if (order.latest_customer_offer_id && order.latest_customer_offer_id !== before?.latest_customer_offer_id) arriving.push({ ...base, id: `offer-${order.order_code}-${order.latest_customer_offer_id}`, kind: 'counterOffer' })
    }
    if (!arriving.length) return
    const next = arriving
    setLiveAlerts((existing) => [...next, ...existing].filter((alert, index, all) => all.findIndex((candidate) => candidate.id === alert.id) === index).slice(0, 24))
    setUnreadAlertIds((existing) => [...next.map((alert) => alert.id), ...existing].slice(0, 99))
    setLiveToast(next[0])
    const toastId = next[0].id
    window.setTimeout(() => setLiveToast((currentToast) => currentToast?.id === toastId ? null : currentToast), 6500)
    if (!alertsMuted) {
      playAlertTone()
      try { if (typeof navigator.vibrate === 'function') navigator.vibrate([120, 60, 120]) } catch { /* vibration is optional */ }
    }
  }, [notifications.data?.orders, alertsMuted])

  useEffect(() => {
    const rows = notifications.data?.inquiries
    if (!rows) return
    const current = new Map(rows.map((inquiry) => [inquiry.inquiry_code, inquiry.latest_customer_message_id]))
    const previous = inquiryNotificationBaseline.current
    inquiryNotificationBaseline.current = current
    if (!previous) return
    const arriving: AdminLiveAlert[] = []
    for (const inquiry of rows) {
      const before = previous.get(inquiry.inquiry_code)
      if (before === undefined) arriving.push({ id: `inquiry-${inquiry.inquiry_code}`, inquiryCode: inquiry.inquiry_code, inquiryTitle: inquiry.notice_title, noticeType: inquiry.notice_type, kind: 'newInquiry', createdAt: inquiry.updated_at })
      else if (inquiry.latest_customer_message_id && inquiry.latest_customer_message_id !== before) arriving.push({ id: `inquiry-message-${inquiry.inquiry_code}-${inquiry.latest_customer_message_id}`, inquiryCode: inquiry.inquiry_code, inquiryTitle: inquiry.notice_title, noticeType: inquiry.notice_type, kind: 'customerInquiryMessage', createdAt: inquiry.updated_at })
    }
    if (!arriving.length) return
    setLiveAlerts((existing) => [...arriving, ...existing].filter((alert, index, all) => all.findIndex((candidate) => candidate.id === alert.id) === index).slice(0, 24))
    setUnreadAlertIds((existing) => [...arriving.map((alert) => alert.id), ...existing].slice(0, 99))
    setLiveToast(arriving[0])
    const toastId = arriving[0].id
    window.setTimeout(() => setLiveToast((currentToast) => currentToast?.id === toastId ? null : currentToast), 6500)
    if (!alertsMuted) { playAlertTone(); try { if (typeof navigator.vibrate === 'function') navigator.vibrate([120, 60, 120]) } catch { /* vibration is optional */ } }
  }, [notifications.data?.inquiries, alertsMuted])

  function primeAlertAudio() {
    try {
      const Context = window.AudioContext
      if (!Context) return
      audioContext.current ??= new Context()
      void audioContext.current.resume().catch(() => undefined)
    } catch { /* audio is optional */ }
  }

  function playAlertTone() {
    try {
      const context = audioContext.current
      if (!context || context.state !== 'running') return
      const oscillator = context.createOscillator()
      const gain = context.createGain()
      oscillator.type = 'sine'
      oscillator.frequency.setValueAtTime(740, context.currentTime)
      oscillator.frequency.setValueAtTime(990, context.currentTime + 0.08)
      gain.gain.setValueAtTime(0.0001, context.currentTime)
      gain.gain.exponentialRampToValueAtTime(0.045, context.currentTime + 0.025)
      gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.24)
      oscillator.connect(gain); gain.connect(context.destination)
      oscillator.start(); oscillator.stop(context.currentTime + 0.25)
    } catch { /* notifications remain available without audio */ }
  }

  async function refreshAll() {
    setRefreshing(true)
    setGlobalError('')
    try { await Promise.all([overview.mutate(), orders.mutate(), notifications.mutate(), assets.mutate(), wallets.mutate(), banks.mutate(), settings.mutate()]) }
    catch { setGlobalError('cold') }
    finally { setRefreshing(false) }
  }

  async function signOut() {
    setSignOutBusy(true)
    try { await api.adminLogout(); await session.mutate(undefined, { revalidate: false }); setTab('overview') }
    catch (error) { setGlobalError(isColdStart(error) ? 'cold' : 'error') }
    finally { setSignOutBusy(false) }
  }

  if (session.isLoading) return <div className="app-shell"><Header locale={locale} setLocale={setLocale} theme={theme} themeMode={themeMode} toggleTheme={toggleTheme} resetThemeToAuto={resetThemeToAuto} admin /><main className="page-content"><div className="empty-state" role="status">{locale === 'en' ? 'Checking administrator session…' : 'Ana duba zaman mai gudanarwa…'}</div></main></div>
  if (!authorized) return <div className="app-shell"><Header locale={locale} setLocale={setLocale} theme={theme} themeMode={themeMode} toggleTheme={toggleTheme} resetThemeToAuto={resetThemeToAuto} admin /><AdminLogin locale={locale} error={session.error} onSuccess={async () => { await session.mutate() }} /></div>

  const pendingCount = overview.data?.actionRequired.length ?? 0
  const hasColdStart = [overview.error, orders.error, assets.error, wallets.error, banks.error, settings.error].some(isColdStart)

  return (
    <div className="app-shell app-admin">
      <Header locale={locale} setLocale={setLocale} theme={theme} themeMode={themeMode} toggleTheme={toggleTheme} resetThemeToAuto={resetThemeToAuto} admin onRefresh={() => void refreshAll()} refreshing={refreshing} />
      <AdminNotificationCenter locale={locale} alerts={liveAlerts} unreadIds={unreadAlertIds} toast={liveToast} open={alertsOpen} muted={alertsMuted} onToggleOpen={() => { setAlertsOpen((current) => !current); primeAlertAudio() }} onToggleSound={() => { primeAlertAudio(); setAlertsMuted((current) => !current) }} onDismissToast={() => setLiveToast(null)} onSelect={(alert) => { if (alert.inquiryCode) { setSelectedInquiry(alert.inquiryCode); setTab('notices') } else if (alert.orderCode) setSelectedOrder(alert.orderCode); setAlertsOpen(false); setLiveToast(null); setUnreadAlertIds((current) => current.filter((id) => id !== alert.id)) }} />
      <main className="page-content admin-content" key={tab}>
        {globalError && <InlineNotice tone={globalError === 'cold' ? 'warning' : 'error'} onRetry={globalError === 'cold' ? () => void refreshAll() : undefined} retryLabel={t(locale, 'retry')}>{t(locale, globalError === 'cold' ? 'coldStart' : 'genericError')}</InlineNotice>}
        {hasColdStart && <InlineNotice tone="warning" onRetry={() => void refreshAll()} retryLabel={t(locale, 'retry')}>{t(locale, 'coldStart')}</InlineNotice>}
        {tab === 'overview' && <Overview locale={locale} data={overview.data} loading={overview.isLoading} onRetry={() => void overview.mutate()} onOpenOrder={setSelectedOrder} onGoOrders={(filter) => { setTab('orders'); setOrderStatusFilter(filter === 'NEW' ? 'NEW' : 'ALL'); setOrderTypeFilter(filter === 'BUY' || filter === 'SELL' ? filter : null); void orders.mutate() }} />}
        {tab === 'orders' && <Orders locale={locale} items={orders.data?.orders ?? []} loading={orders.isLoading} initialStatus={orderStatusFilter} initialType={orderTypeFilter} onStatusChange={(filter) => { setOrderStatusFilter(filter); setOrderTypeFilter(null) }} onOpenOrder={setSelectedOrder} />}
        {tab === 'rates' && <Rates locale={locale} assets={assets.data?.assets ?? []} loading={assets.isLoading} onRefresh={() => void assets.mutate()} />}
        {tab === 'notices' && <AdminNotices locale={locale} selectedCode={selectedInquiry} onHandled={() => { setSelectedInquiry(''); const url = new URL(window.location.href); url.searchParams.delete('inquiry'); window.history.replaceState({}, '', url) }} />}
        {tab === 'setup' && <Setup locale={locale} wallets={wallets.data?.wallets ?? []} banks={banks.data?.bankAccounts ?? []} settings={settings.data?.settings ?? {}} onRefresh={() => void refreshAll()} onSignOut={signOut} signOutBusy={signOutBusy} />}
      </main>
      <BottomNav current={tab} onChange={(next) => setTab(next as AdminTab)} locale={locale} admin badgeCount={pendingCount} />
      {selectedOrder && <OrderSheet key={selectedOrder} orderCode={selectedOrder} locale={locale} theme={theme} wallets={wallets.data?.wallets ?? []} banks={banks.data?.bankAccounts ?? []} onClose={() => setSelectedOrder('')} refresh={refreshAll} />}
    </div>
  )
}

const ADMIN_EMAIL_STORAGE_KEY = 'maman-haidar.admin-email'

function readStoredAdminEmail() {
  try { return window.localStorage.getItem(ADMIN_EMAIL_STORAGE_KEY) ?? '' }
  catch { return '' }
}

function storeAdminEmail(value: string) {
  try {
    if (value) window.localStorage.setItem(ADMIN_EMAIL_STORAGE_KEY, value)
    else window.localStorage.removeItem(ADMIN_EMAIL_STORAGE_KEY)
  } catch { /* storage can be unavailable in private mode */ }
}

function AdminLogin({ locale, error, onSuccess }: { locale: Locale; error?: Error; onSuccess: () => Promise<void> }) {
  const [email, setEmail] = useState(readStoredAdminEmail)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  function updateEmail(next: string) {
    setEmail(next)
    storeAdminEmail(next)
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setNotice(''); setBusy(true)
    const trimmedEmail = email.trim()
    storeAdminEmail(trimmedEmail)
    try { await api.adminLogin(trimmedEmail, password); setPassword(''); await onSuccess() }
    catch (failure) { setNotice(isColdStart(failure) ? 'cold' : (failure as { status?: number }).status === 401 ? 'credentials' : (failure as { status?: number }).status === 403 ? 'csrf' : 'error') }
    finally { setBusy(false) }
  }
  return (
    <main className="auth-page">
      <form className="auth-card" onSubmit={submit}>
        <div className="auth-mark"><BrandMark className="auth-brand-mark" /></div><p className="eyebrow">MAMAN HAIDAR</p>
        <PageTitle title={t(locale, 'signIn')} />
        {error && isColdStart(error) && <InlineNotice tone="warning">{t(locale, 'coldStart')}</InlineNotice>}
        {notice && <InlineNotice tone={notice === 'cold' ? 'warning' : 'error'}>{t(locale, notice === 'credentials' ? 'invalidCredentials' : notice === 'csrf' ? 'csrfError' : notice === 'cold' ? 'coldStart' : 'genericError')}</InlineNotice>}
        <Field label={t(locale, 'email')}><input className="form-control" type="email" autoComplete="username" value={email} onChange={(event) => updateEmail(event.target.value)} required /></Field>
        <Field label={t(locale, 'password')}><input className="form-control" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required /></Field>
        <Button type="submit" busy={busy} busyLabel={t(locale, 'signingIn')}>{t(locale, 'signInButton')}<span aria-hidden="true">→</span></Button>
      </form>
    </main>
  )
}

function Overview({ locale, data, loading, onRetry, onOpenOrder, onGoOrders }: { locale: Locale; data?: Awaited<ReturnType<typeof api.adminOverview>>; loading: boolean; onRetry: () => void; onOpenOrder: (code: string) => void; onGoOrders: (status?: string) => void }) {
  if (loading && !data) return <div className="empty-state" role="status">{locale === 'en' ? 'Loading live dashboard…' : 'Ana loda dashboard…'}</div>
  if (!data) return <InlineNotice tone="warning" onRetry={onRetry} retryLabel={t(locale, 'retry')}>{t(locale, 'coldStart')}</InlineNotice>
  const rows = data.actionRequired
  return (
    <section className="admin-view overview-view">
      <div className="overview-topline"><h1 className="page-title">{t(locale, 'overview')}</h1><span>{new Date().toLocaleDateString(locale === 'ha' ? 'ha-NG' : 'en-NG', { day: 'numeric', month: 'short' })}</span></div>
      <div className="kpi-strip">
        <button className="kpi-tile" type="button" onClick={() => onGoOrders('NEW')}><span>{t(locale, 'new')}</span><strong className="mono">{data.kpis.new}</strong></button>
        <button className="kpi-tile buy" type="button" onClick={() => onGoOrders('BUY')}><span>{t(locale, 'pendingBuy')}</span><strong className="mono">{data.kpis.pendingBuy}</strong></button>
        <button className="kpi-tile sell" type="button" onClick={() => onGoOrders('SELL')}><span>{t(locale, 'pendingSell')}</span><strong className="mono">{data.kpis.pendingSell}</strong></button>
      </div>
      <div className="summary-chips"><span>{t(locale, 'total')} <strong className="mono">{data.kpis.total}</strong></span><span>{t(locale, 'completed')} <strong className="mono">{data.kpis.completed}</strong></span></div>
      <SectionTitle title={t(locale, 'actionRequired')} action={<span className="count-badge mono">{rows.length}</span>} />
      {!rows.length ? <EmptyState>{t(locale, 'noPendingActions')}</EmptyState> : <div className="compact-orders">{rows.slice(0, 5).map((order) => <button className="compact-order" key={order.order_code} type="button" onClick={() => onOpenOrder(order.order_code)}><span className="compact-order-main"><span className={`type-chip type-${order.order_type.toLowerCase()}`}>{t(locale, order.order_type.toLowerCase() as 'buy' | 'sell')}</span><strong className="mono">{formatQuantity(order.quantity)} {order.token_symbol}</strong><StatusPill status={order.status} locale={locale} /></span><span className="compact-order-meta"><span className="mono">{order.order_code}</span><span>{t(locale, 'manage')} →</span></span></button>)}</div>}
    </section>
  )
}

type OrderFilter = 'ALL' | 'NEW' | 'QUOTED' | 'PRICE_AGREED' | 'COMPLETED'

function Orders({ locale, items, loading, initialStatus, initialType, onStatusChange, onOpenOrder }: { locale: Locale; items: AdminOrder[]; loading: boolean; initialStatus: OrderFilter; initialType: OrderType | null; onStatusChange: (filter: OrderFilter) => void; onOpenOrder: (code: string) => void }) {
  const [filter, setFilter] = useState<OrderFilter>(initialStatus)
  const [typeFilter, setTypeFilter] = useState<OrderType | null>(initialType)
  const [search, setSearch] = useState('')
  useEffect(() => { setFilter(initialStatus); setTypeFilter(initialType) }, [initialStatus, initialType])
  const filters: Array<{ key: OrderFilter; label: string }> = [{ key: 'ALL', label: t(locale, 'all') }, { key: 'NEW', label: t(locale, 'pending') }, { key: 'QUOTED', label: t(locale, 'quoted') }, { key: 'PRICE_AGREED', label: t(locale, 'agreed') }, { key: 'COMPLETED', label: t(locale, 'done') }]
  const result = items.filter((order) => (filter === 'ALL' || order.status === filter) && (!typeFilter || order.order_type === typeFilter) && `${order.order_code} ${order.token_symbol} ${order.whatsapp_e164}`.toLowerCase().includes(search.toLowerCase()))
  return <section className="admin-view"><PageTitle title={t(locale, 'orders')} subtitle={`${items.length} ${t(locale, 'orders').toLowerCase()}`} /><input className="form-control search-input" placeholder={t(locale, 'filter')} value={search} onChange={(event) => setSearch(event.target.value)} /><div className="filter-row" role="tablist" aria-label={t(locale, 'filter')}>{filters.map(({ key, label }) => <button key={key} data-filter={key} role="tab" aria-selected={filter === key} className={`filter-chip${filter === key ? ' active' : ''}`} onClick={() => { setFilter(key); setTypeFilter(null); onStatusChange(key) }} type="button">{label}</button>)}</div>{typeFilter && <div className="filter-context"><span>{t(locale, typeFilter === 'BUY' ? 'pendingBuy' : 'pendingSell')}</span><button type="button" onClick={() => { setTypeFilter(null); onStatusChange(filter) }}>{t(locale, 'all')} ×</button></div>}{loading && !items.length ? <div className="empty-state">{locale === 'en' ? 'Loading orders…' : 'Ana loda oda…'}</div> : result.length ? <div className="compact-orders">{result.map((order) => <OrderListCard key={order.order_code} order={order} locale={locale} onOpen={onOpenOrder} />)}</div> : <EmptyState>{t(locale, 'noOrders')}</EmptyState>}</section>
}

function OrderListCard({ order, locale, onOpen }: { order: AdminOrder; locale: Locale; onOpen: (code: string) => void }) {
  return <button className="compact-order admin-order-row" type="button" onClick={() => onOpen(order.order_code)}><span className="compact-order-main"><span className={`type-chip type-${order.order_type.toLowerCase()}`}>{t(locale, order.order_type.toLowerCase() as 'buy' | 'sell')}</span><strong className="mono">{formatQuantity(order.quantity)} {order.token_symbol}</strong><StatusPill status={order.status} locale={locale} /></span><span className="compact-order-meta"><span className="mono">{order.order_code} · {order.whatsapp_e164}</span><span>→</span></span></button>
}

function Rates({ locale, assets, loading, onRefresh }: { locale: Locale; assets: AdminAsset[]; loading: boolean; onRefresh: () => void }) {
  const [segment, setSegment] = useState<'assets' | 'rates'>('assets')
  const [editAsset, setEditAsset] = useState<AdminAsset | null | undefined>(undefined)
  const [notice, setNotice] = useState('')
  async function update(id: string, input: AssetInput) {
    setNotice('')
    try { await api.updateAsset(id, input); await onRefresh(); setNotice('saved') }
    catch { setNotice('error') }
  }
  return <section className="admin-view">
    <PageTitle title={t(locale, 'rates')} subtitle={t(locale, 'noBuyRates')} action={<Button className="small-button" onClick={() => setEditAsset(null)}>+ {t(locale, 'add')}</Button>} />
    <div className="segment-control" role="tablist"><button className={segment === 'assets' ? 'active' : ''} role="tab" aria-selected={segment === 'assets'} type="button" onClick={() => setSegment('assets')}>{t(locale, 'assetList')}</button><button className={segment === 'rates' ? 'active' : ''} role="tab" aria-selected={segment === 'rates'} type="button" onClick={() => setSegment('rates')}>{t(locale, 'sellRates')}</button></div>
    {notice === 'saved' && <InlineNotice tone="success">{t(locale, 'save')} ✓</InlineNotice>}{notice === 'error' && <InlineNotice tone="error">{t(locale, 'genericError')}</InlineNotice>}
    {loading ? <div className="empty-state">{locale === 'en' ? 'Loading assets…' : 'Ana loda kadarori…'}</div> : assets.length ? <div className="resource-list">{assets.map((asset) => <article className="resource-row" key={asset.id}>
      <button className="resource-main" type="button" onClick={() => setEditAsset(asset)}><span className="token-mark">{asset.symbol.slice(0, 3)}</span><span><strong>{asset.symbol} <small>{asset.name}</small></strong><em className="mono">{segment === 'rates' ? asset.sell_rate_ngn ? formatRateNaira(asset.sell_rate_ngn) : t(locale, 'askBefore') : asset.sell_rate_ngn ? formatRateNaira(asset.sell_rate_ngn) : t(locale, 'optional')}</em></span><span className="row-arrow">›</span></button>
      <div className="resource-toggles"><Toggle label={t(locale, 'active')} checked={asset.is_active} onChange={(checked) => void update(asset.id, { isActive: checked })} /><Toggle label={t(locale, 'publish')} checked={asset.sell_rate_published} disabled={!asset.sell_rate_ngn} onChange={(checked) => void update(asset.id, { sellRatePublished: checked })} /><Toggle label={t(locale, 'homepage')} checked={asset.homepage_market} onChange={(checked) => void update(asset.id, { homepageMarket: checked })} /></div>
    </article>)}</div> : <EmptyState>{t(locale, 'noAssets')}</EmptyState>}
    {editAsset !== undefined && <AssetSheet asset={editAsset} locale={locale} onClose={() => setEditAsset(undefined)} onSaved={async () => { setEditAsset(undefined); await onRefresh() }} />}
  </section>
}

function Toggle({ label, checked, disabled, onChange }: { label: string; checked: boolean; disabled?: boolean; onChange: (checked: boolean) => void }) {
  return <label className={`toggle-row${disabled ? ' disabled' : ''}`}><span>{label}</span><input type="checkbox" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} /></label>
}

function AssetSheet({ asset, locale, onClose, onSaved }: { asset: AdminAsset | null; locale: Locale; onClose: () => void; onSaved: () => Promise<void> }) {
  const [symbol, setSymbol] = useState(asset?.symbol ?? '')
  const [name, setName] = useState(asset?.name ?? '')
  const [rate, setRate] = useState(asset?.sell_rate_ngn ?? '')
  const [published, setPublished] = useState(asset?.sell_rate_published ?? false)
  const [homepage, setHomepage] = useState(asset?.homepage_market ?? false)
  const [active, setActive] = useState(asset?.is_active ?? true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError('')
    const normalizedSymbol = symbol.trim().toUpperCase()
    if (!normalizedSymbol || !name.trim()) { setError('required'); return }
    if (!/^[A-Z0-9][A-Z0-9._-]{0,19}$/.test(normalizedSymbol)) { setError('symbolInvalid'); return }
    if (published && (!rate || Number(rate) <= 0)) { setError('rate'); return }
    setBusy(true)
    try {
      const payload = { symbol: normalizedSymbol, name: name.trim(), isActive: active, sellRateNgn: rate.trim() || null, sellRatePublished: published, homepageMarket: homepage }
      if (asset) await api.updateAsset(asset.id, payload)
      else await api.saveAsset(payload)
      await onSaved()
    } catch (failure) { const code = (failure as { code?: string }).code; setError(isColdStart(failure) ? 'cold' : code === 'INVALID_SYMBOL' ? 'symbolInvalid' : code === 'SYMBOL_ALREADY_EXISTS' ? 'symbolDuplicate' : code === 'INVALID_INPUT' ? 'required' : 'save') }
    finally { setBusy(false) }
  }
  return <BottomSheet title={asset ? t(locale, 'edit') : t(locale, 'addToken')} subtitle="MAMAN HAIDAR" onClose={onClose} locale={locale}>
    <form className="sheet-form" onSubmit={save} noValidate>
      <Field label={t(locale, 'symbol')}><input className="form-control mono" value={symbol} onChange={(event) => setSymbol(event.target.value.toUpperCase())} maxLength={20} required pattern="[A-Z0-9][A-Z0-9._-]{0,19}" autoCapitalize="characters" /></Field>
      <Field label={t(locale, 'name')}><input className="form-control" value={name} onChange={(event) => setName(event.target.value)} maxLength={100} required /></Field>
      <Field label={`${t(locale, 'sellRate')} · ${t(locale, 'optional')}`}><input className="form-control mono" type="number" min="0.01" step="0.01" inputMode="decimal" value={rate} onChange={(event) => setRate(event.target.value)} placeholder={t(locale, 'askBefore')} /></Field>
      <Toggle label={t(locale, 'publish')} checked={published} disabled={!rate} onChange={setPublished} /><Toggle label={t(locale, 'homepage')} checked={homepage} onChange={setHomepage} /><Toggle label={t(locale, 'active')} checked={active} onChange={setActive} />
      {error && <InlineNotice tone={error === 'cold' ? 'warning' : 'error'}>{t(locale, error === 'rate' ? 'errorRate' : error === 'cold' ? 'coldStart' : error === 'required' ? 'errorRequired' : error === 'symbolInvalid' ? 'errorSymbolInvalid' : error === 'symbolDuplicate' ? 'errorSymbolDuplicate' : 'genericError')}</InlineNotice>}
      <Button type="submit" busy={busy} busyLabel={t(locale, 'saving')}>{t(locale, 'save')}<span aria-hidden="true">→</span></Button>
    </form>
  </BottomSheet>
}

function Setup({ locale, wallets, banks, settings, onRefresh, onSignOut, signOutBusy }: { locale: Locale; wallets: AdminWallet[]; banks: AdminBankAccount[]; settings: Record<string, string>; onRefresh: () => void; onSignOut: () => void; signOutBusy: boolean }) {
  const [range, setRange] = useState<'today' | '7d' | '30d' | 'all'>('today')
  const [sheet, setSheet] = useState<'wallet' | 'bank' | null>(null)
  const [editingWallet, setEditingWallet] = useState<AdminWallet | null>(null)
  const [notice, setNotice] = useState('')
  const report = useSWR(`admin-report:${range}`, api.report.bind(null, range), { refreshInterval: 12000, isPaused: shouldPauseChatPolling, shouldRetryOnError: false })
  const [supportNumber, setSupportNumber] = useState(settings.whatsapp_support_number ?? '')
  useEffect(() => { setSupportNumber(settings.whatsapp_support_number ?? '') }, [settings.whatsapp_support_number])
  async function saveSupport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setNotice('')
    try { await api.saveSettings({ whatsapp_support_number: supportNumber.trim() }); await onRefresh(); setNotice('saved') }
    catch { setNotice('error') }
  }
  return <section className="admin-view setup-view">
    <PageTitle title={t(locale, 'setup')} />
    <OrderAlerts locale={locale} />
    <div className="setup-section receiving-wallets-section">
      <SectionTitle title={t(locale, 'receivingWallets')} action={<Button className="small-button" onClick={() => { setEditingWallet(null); setSheet('wallet') }}>+ {t(locale, 'add')}</Button>} />
      <p className="field-hint">{t(locale, 'receivingWalletsHint')}</p>
      {wallets.length ? <div className="wallet-list">{wallets.map((wallet) => <ReceivingWalletCard key={wallet.id} wallet={wallet} locale={locale} onEdit={() => { setEditingWallet(wallet); setSheet('wallet') }} onChanged={onRefresh} />)}</div> : <EmptyState>{t(locale, 'noWallets')}</EmptyState>}
    </div>
    <div className="setup-section"><SectionTitle title={t(locale, 'banks')} action={<Button className="small-button" onClick={() => setSheet('bank')}>+ {t(locale, 'add')}</Button>} />{banks.length ? banks.map((bank) => <ResourceToggle key={bank.id} name={bank.bank_name} detail={`${bank.account_name} · ${bank.account_number}`} active={bank.is_active} locale={locale} onToggle={async (checked) => { await api.updateBank(bank.id, { isActive: checked }); await onRefresh() }} />) : <EmptyState>{t(locale, 'noBanks')}</EmptyState>}</div>
    <div className="setup-section"><SectionTitle title={t(locale, 'reports')} /><div className="filter-row range-row">{(['today', '7d', '30d', 'all'] as const).map((item) => <button type="button" key={item} className={`filter-chip${range === item ? ' active' : ''}`} aria-pressed={range === item} onClick={() => setRange(item)}>{t(locale, item === 'today' ? 'today' : item === '7d' ? 'sevenDays' : item === '30d' ? 'thirtyDays' : 'allTime')}</button>)}</div>{report.error ? <InlineNotice tone="warning" onRetry={() => void report.mutate()} retryLabel={t(locale, 'retry')}>{t(locale, isColdStart(report.error) ? 'coldStart' : 'genericError')}</InlineNotice> : <ReportCard report={report.data} loading={report.isLoading} locale={locale} />}</div>
    <div className="setup-section"><SectionTitle title={t(locale, 'support')} /><form className="support-setting" onSubmit={saveSupport}><Field label={t(locale, 'supportNumber')}><input className="form-control mono" type="tel" inputMode="tel" autoComplete="tel" value={supportNumber} onChange={(event) => setSupportNumber(event.target.value)} placeholder="+234 801 234 5678" /></Field>{notice === 'saved' && <InlineNotice tone="success">{t(locale, 'save')} ✓</InlineNotice>}{notice === 'error' && <InlineNotice tone="error">{t(locale, 'genericError')}</InlineNotice>}<Button type="submit">{t(locale, 'saveSettings')}<span aria-hidden="true">→</span></Button></form></div>
    <Button variant="subtle" className="signout-button" busy={signOutBusy} busyLabel={t(locale, 'signOut')} onClick={onSignOut}>{t(locale, 'signOut')}</Button>
    {sheet === 'wallet' && <WalletSheet wallet={editingWallet} locale={locale} onClose={() => { setSheet(null); setEditingWallet(null) }} onSaved={async () => { setSheet(null); setEditingWallet(null); await onRefresh() }} />}
    {sheet === 'bank' && <BankSheet locale={locale} onClose={() => setSheet(null)} onSaved={async () => { setSheet(null); await onRefresh() }} />}
  </section>
}

function AdminNotificationCenter({ locale, alerts, unreadIds, toast, open, muted, onToggleOpen, onToggleSound, onDismissToast, onSelect }: { locale: Locale; alerts: AdminLiveAlert[]; unreadIds: string[]; toast: AdminLiveAlert | null; open: boolean; muted: boolean; onToggleOpen: () => void; onToggleSound: () => void; onDismissToast: () => void; onSelect: (alert: AdminLiveAlert) => void }) {
  const title = (alert: AdminLiveAlert) => alert.kind === 'newInquiry' ? t(locale, 'alertNewInquiry') : alert.kind === 'customerInquiryMessage' ? t(locale, 'alertCustomerInquiryMessage') : t(locale, alert.kind === 'newOrder' ? 'alertNewOrder' : alert.kind === 'customerMessage' ? 'alertCustomerMessage' : alert.kind === 'counterOffer' ? 'alertCounterOffer' : 'alertPaymentNote').replace('{type}', alert.orderType ?? '')
  const subtitle = (alert: AdminLiveAlert) => alert.inquiryTitle ? `${alert.inquiryTitle} · ${t(locale, 'tapToOpen')}` : `${formatQuantity(alert.quantity ?? '')} ${alert.symbol ?? ''} — ${t(locale, 'tapToOpen')}`
  const identifier = (alert: AdminLiveAlert) => alert.inquiryCode ?? alert.orderCode
  return <aside className="admin-live-alerts" aria-label={t(locale, 'orderAlerts')}>
    <div className="admin-alert-controls"><button className="alert-bell" type="button" aria-label={`${t(locale, 'orderAlerts')} · ${unreadIds.length}`} aria-expanded={open} aria-controls="admin-alert-feed" onClick={onToggleOpen}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" /></svg>{unreadIds.length > 0 && <span className="alert-count">{unreadIds.length > 99 ? '99+' : unreadIds.length}</span>}</button><button className="alert-sound" type="button" aria-pressed={!muted} onClick={onToggleSound}>{muted ? t(locale, 'notificationSoundOff') : t(locale, 'notificationSoundOn')}</button></div>
    {open && <div className="notification-dropdown" id="admin-alert-feed"><div className="notification-dropdown-heading"><strong>{t(locale, 'orderAlerts')}</strong><span className="count-badge mono">{unreadIds.length}</span></div>{alerts.length ? alerts.map((alert) => <button type="button" className={`notification-item${unreadIds.includes(alert.id) ? ' unread' : ''}`} key={alert.id} onClick={() => onSelect(alert)}><span className="notification-item-copy"><strong>{title(alert)} · {identifier(alert)}</strong><small>{subtitle(alert)}</small></span>{unreadIds.includes(alert.id) && <i aria-label={t(locale, 'unreadNotifications')} />}</button>) : <p className="notification-empty">{t(locale, 'noRecentNotifications')}</p>}</div>}
    {toast && <div className="live-alert-toast" role="status"><button type="button" className="live-alert-open" onClick={() => onSelect(toast)}><span className="alert-toast-mark" aria-hidden="true">✓</span><span className="notification-item-copy"><strong>{title(toast)} · {toast.orderCode}</strong><small>{subtitle(toast)}</small></span></button><button type="button" className="confirmation-dismiss" aria-label={t(locale, 'dismiss')} onClick={onDismissToast}>×</button></div>}
  </aside>
}

function decodeVapidKey(value: string): ArrayBuffer {
  const padding = '='.repeat((4 - value.length % 4) % 4)
  const decoded = atob(value.replace(/-/g, '+').replace(/_/g, '/') + padding)
  const bytes = new Uint8Array(decoded.length)
  for (let index = 0; index < decoded.length; index += 1) bytes[index] = decoded.charCodeAt(index)
  return bytes.buffer
}

function OrderAlerts({ locale }: { locale: Locale }) {
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState('')
  const [configured, setConfigured] = useState<boolean | null>(null)
  useEffect(() => { void api.pushConfig().then((config) => setConfigured(config.enabled && Boolean(config.publicKey))).catch(() => setConfigured(false)) }, [])
  async function enable() {
    setBusy('enable'); setStatus('')
    try {
      if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) { setStatus('pushUnsupported'); return }
      const config = await api.pushConfig()
      setConfigured(config.enabled && Boolean(config.publicKey))
      if (!config.enabled || !config.publicKey) { setStatus('pushNotConfigured'); return }
      const permission = await Notification.requestPermission()
      if (permission !== 'granted') { setStatus(permission === 'denied' ? 'pushBlocked' : 'pushPermissionDismissed'); return }
      const registration = await navigator.serviceWorker.register('/sw.js')
      const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: decodeVapidKey(config.publicKey) })
      await api.pushSubscribe(subscription.toJSON())
      setStatus('pushEnabled')
    } catch (error) { setStatus((error as { status?: number }).status === 503 ? 'pushNotConfigured' : 'pushError') }
    finally { setBusy('') }
  }
  async function disable() {
    setBusy('disable'); setStatus('')
    try {
      const registration = await navigator.serviceWorker.getRegistration('/sw.js')
      const subscription = await registration?.pushManager.getSubscription()
      if (subscription) { await api.pushUnsubscribe(subscription.endpoint); await subscription.unsubscribe() }
      setStatus('pushDisabled')
    } catch { setStatus('pushError') } finally { setBusy('') }
  }
  async function test() {
    setBusy('test'); setStatus('')
    try { await api.pushTest(); setStatus('pushTestSent') } catch (error) { setStatus((error as { status?: number }).status === 503 ? 'pushNotConfigured' : 'pushError') } finally { setBusy('') }
  }
  return <div className="setup-section order-alerts-card"><SectionTitle title={t(locale, 'orderAlerts')} /><p className="field-hint">{t(locale, 'pushDescription')}</p>{configured === false && <InlineNotice tone="warning">{t(locale, 'pushNotConfigured')}</InlineNotice>}{status && <InlineNotice tone={status === 'pushError' || status === 'pushBlocked' ? 'warning' : 'success'}>{t(locale, status as never)}</InlineNotice>}<div className="push-actions"><Button disabled={Boolean(busy) || configured === false} busy={busy === 'enable'} onClick={() => void enable()}>{t(locale, 'enableOrderAlerts')}</Button><Button variant="outline" disabled={Boolean(busy)} busy={busy === 'disable'} onClick={() => void disable()}>{t(locale, 'disableAlerts')}</Button><Button variant="subtle" disabled={Boolean(busy) || configured === false} busy={busy === 'test'} onClick={() => void test()}>{t(locale, 'sendTestNotification')}</Button></div></div>
}

function ReportCard({ report, loading, locale }: { report?: Report; loading: boolean; locale: Locale }) {
  if (loading && !report) return <div className="empty-state">{locale === 'en' ? 'Loading report…' : 'Ana loda rahoto…'}</div>
  if (!report) return <EmptyState>{t(locale, 'genericError')}</EmptyState>
  return <dl className="report-grid"><div><dt>{t(locale, 'buyVolume')}</dt><dd className="mono">{formatNaira(report.buy_volume_ngn)}</dd></div><div><dt>{t(locale, 'sellVolume')}</dt><dd className="mono">{formatNaira(report.sell_volume_ngn)}</dd></div><div><dt>{t(locale, 'completedCount')}</dt><dd className="mono">{report.completed_count.toLocaleString('en-NG')}</dd></div><div><dt>{t(locale, 'totalCompletedVolume')}</dt><dd className="mono">{formatNaira(report.total_completed_volume_ngn)}</dd></div></dl>
}

function ResourceToggle({ name, detail, active, locale, onToggle }: { name: string; detail: string; active: boolean; locale: Locale; onToggle: (checked: boolean) => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  async function change(value: boolean) { setBusy(true); setError(false); try { await onToggle(value) } catch { setError(true) } finally { setBusy(false) } }
  return <div className="resource-row"><div className="resource-main static"><span className="resource-copy"><strong>{name}</strong><small className="mono">{detail}</small></span><label className="switch-control"><span className="sr-only">{name}</span><input type="checkbox" checked={active} disabled={busy} onChange={(event) => void change(event.target.checked)} /></label></div>{error && <InlineNotice tone="error">{t(locale, 'genericError')}</InlineNotice>}</div>
}

function ReceivingWalletCard({ wallet, locale, onEdit, onChanged }: { wallet: AdminWallet; locale: Locale; onEdit: () => void; onChanged: () => void | Promise<void> }) {
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  async function copyAddress() {
    setError('')
    try { await navigator.clipboard.writeText(wallet.address); setCopied(true); window.setTimeout(() => setCopied(false), 1500) }
    catch { setError('copy') }
  }
  async function toggleActive(checked: boolean) {
    setBusy(true); setError('')
    try { await api.updateWallet(wallet.id, { isActive: checked }); await onChanged() }
    catch { setError('toggle') }
    finally { setBusy(false) }
  }
  async function removeWallet() {
    setBusy(true); setError('')
    try { await api.deleteWallet(wallet.id); await onChanged() }
    catch { setError('delete'); setConfirmDelete(false) }
    finally { setBusy(false) }
  }
  return <article className={`wallet-card${wallet.is_active ? '' : ' is-inactive'}`}>
    <div className="wallet-card-head">
      <div className="wallet-identity">
        <span className="token-mark" aria-hidden="true">{wallet.token_symbol.slice(0, 3)}</span>
        <div className="wallet-title">
          <div className="wallet-title-line"><strong className="mono">{wallet.token_symbol}</strong><span className={`wallet-status-badge${wallet.is_active ? ' active' : ''}`}>{t(locale, wallet.is_active ? 'active' : 'inactive')}</span></div>
          <span className="wallet-network">{wallet.network}</span>
        </div>
      </div>
      <label className="switch-control"><span className="sr-only">{`${t(locale, 'active')} · ${wallet.token_symbol}`}</span><input type="checkbox" checked={wallet.is_active} disabled={busy} onChange={(event) => void toggleActive(event.target.checked)} /></label>
    </div>
    <dl className="wallet-meta">
      <div><dt>{t(locale, 'walletLabel')}</dt><dd><span>{wallet.label || t(locale, 'noLabel')}</span></dd></div>
      <div><dt>{t(locale, 'addressLabel')}</dt><dd><code className="wallet-address mono">{wallet.address}</code><button className="wallet-copy-button" type="button" aria-label={`${t(locale, 'copyAddress')} · ${wallet.token_symbol}`} onClick={() => void copyAddress()}>{copied ? t(locale, 'copied') : t(locale, 'copy')}</button></dd></div>
    </dl>
    {confirmDelete && <div className="wallet-delete-confirm" role="alertdialog" aria-label={t(locale, 'confirmDeleteWallet')}><span>{t(locale, 'confirmDeleteWallet')}</span><div className="wallet-delete-actions"><Button variant="danger" className="small-button" busy={busy} busyLabel={t(locale, 'deleting')} onClick={() => void removeWallet()}>{t(locale, 'deleteWallet')}</Button><Button variant="subtle" className="small-button" disabled={busy} onClick={() => setConfirmDelete(false)}>{t(locale, 'cancel')}</Button></div></div>}
    {error && <InlineNotice tone="error">{t(locale, 'genericError')}</InlineNotice>}
    <div className="wallet-card-actions">
      <button className="wallet-action-button" type="button" onClick={onEdit}>{t(locale, 'edit')}</button>
      {!confirmDelete && <button className="wallet-action-button danger" type="button" onClick={() => setConfirmDelete(true)}>{t(locale, 'deleteWallet')}</button>}
    </div>
  </article>
}

function WalletSheet({ wallet, locale, onClose, onSaved }: { wallet: AdminWallet | null; locale: Locale; onClose: () => void; onSaved: () => Promise<void> }) {
  const [tokenSymbol, setTokenSymbol] = useState(wallet?.token_symbol ?? '')
  const [network, setNetwork] = useState(wallet?.network ?? '')
  const [label, setLabel] = useState(wallet?.label ?? '')
  const [address, setAddress] = useState(wallet?.address ?? '')
  const [active, setActive] = useState(wallet?.is_active ?? true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError('')
    const normalizedSymbol = tokenSymbol.trim().toUpperCase()
    const normalizedNetwork = network.trim()
    const normalizedAddress = address.trim()
    const normalizedLabel = label.trim()
    if (!normalizedSymbol || !normalizedNetwork || !normalizedAddress) { setError('required'); return }
    if (!/^[A-Z0-9][A-Z0-9._-]{0,19}$/.test(normalizedSymbol)) { setError('symbolInvalid'); return }
    if (normalizedNetwork.length < 2 || normalizedNetwork.length > 60) { setError('network'); return }
    if (normalizedAddress.length < 4) { setError('address'); return }
    setBusy(true)
    try {
      const payload = { tokenSymbol: normalizedSymbol, network: normalizedNetwork, address: normalizedAddress, label: normalizedLabel, isActive: active }
      if (wallet) await api.updateWallet(wallet.id, payload)
      else await api.saveWallet(payload)
      await onSaved()
    } catch (failure) {
      const code = (failure as { code?: string }).code
      setError(isColdStart(failure) ? 'cold' : code === 'INVALID_INPUT' ? 'invalid' : 'generic')
    } finally { setBusy(false) }
  }
  return <BottomSheet title={wallet ? t(locale, 'editWallet') : t(locale, 'addWallet')} subtitle="MAMAN HAIDAR" onClose={onClose} locale={locale}>
    <form className="sheet-form" onSubmit={save} noValidate>
      <Field label={t(locale, 'assetSymbol')}><input className="form-control mono" value={tokenSymbol} onChange={(event) => setTokenSymbol(event.target.value.toUpperCase())} placeholder="SIDRA" maxLength={20} autoCapitalize="characters" required /></Field>
      <Field label={t(locale, 'walletNetwork')}><input className="form-control" value={network} onChange={(event) => setNetwork(event.target.value)} placeholder={t(locale, 'networkPlaceholder')} maxLength={60} required /></Field>
      <Field label={t(locale, 'addressLabel')}><textarea className="form-control textarea-control mono" value={address} onChange={(event) => setAddress(event.target.value)} placeholder="0x…" maxLength={500} required /></Field>
      <Field label={t(locale, 'walletLabelOptional')}><input className="form-control" value={label} onChange={(event) => setLabel(event.target.value)} maxLength={100} /></Field>
      <Toggle label={t(locale, 'active')} checked={active} onChange={setActive} />
      {error && <InlineNotice tone={error === 'cold' ? 'warning' : 'error'}>{t(locale, error === 'cold' ? 'coldStart' : error === 'required' || error === 'invalid' ? 'errorRequired' : error === 'symbolInvalid' ? 'errorSymbolInvalid' : error === 'address' ? 'errorWalletAddress' : error === 'network' ? 'errorWalletNetwork' : 'genericError')}</InlineNotice>}
      <Button type="submit" busy={busy} busyLabel={t(locale, 'saving')}>{t(locale, 'save')}<span aria-hidden="true">→</span></Button>
    </form>
  </BottomSheet>
}

function BankSheet({ locale, onClose, onSaved }: { locale: Locale; onClose: () => void; onSaved: () => Promise<void> }) {
  const [bankName, setBankName] = useState('')
  const [accountName, setAccountName] = useState('')
  const [accountNumber, setAccountNumber] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function save(event: FormEvent<HTMLFormElement>) { event.preventDefault(); setError(''); if (!bankName.trim() || !accountName.trim() || accountNumber.replace(/\D/g, '').length < 10) { setError('required'); return } setBusy(true); try { await api.saveBank({ bankName: bankName.trim(), accountName: accountName.trim(), accountNumber: accountNumber.trim(), isActive: true }); await onSaved() } catch { setError('error') } finally { setBusy(false) } }
  return <BottomSheet title={t(locale, 'addBank')} onClose={onClose} locale={locale}><form className="sheet-form" onSubmit={save} noValidate><Field label={t(locale, 'bankName')}><input className="form-control" value={bankName} onChange={(event) => setBankName(event.target.value)} maxLength={150} /></Field><Field label={t(locale, 'accountName')}><input className="form-control" value={accountName} onChange={(event) => setAccountName(event.target.value)} maxLength={200} /></Field><Field label={t(locale, 'accountNumber')}><input className="form-control mono" inputMode="numeric" value={accountNumber} onChange={(event) => setAccountNumber(event.target.value)} maxLength={50} /></Field>{error && <InlineNotice tone="error">{t(locale, error === 'required' ? 'errorRequired' : 'genericError')}</InlineNotice>}<Button type="submit" busy={busy} busyLabel={t(locale, 'saving')}>{t(locale, 'save')}<span aria-hidden="true">→</span></Button></form></BottomSheet>
}

function AdminOfferEventCard({ offer, quantity, symbol, locale }: { offer: AdminOffer; quantity: string; symbol: string; locale: Locale }) {
  const status = offer.status === 'PENDING' ? t(locale, 'pending') : offer.status === 'ACCEPTED' ? t(locale, 'agreed') : t(locale, 'offerSuperseded')
  const time = new Date(offer.created_at).toLocaleTimeString(locale === 'ha' ? 'ha-NG' : 'en-NG', { hour: 'numeric', minute: '2-digit' })
  return <article className="offer-event-card"><span className="message-kind-badge">{t(locale, 'offer')} · {offer.offered_by === 'CUSTOMER' ? t(locale, 'customerPortal') : 'MAMAN HAIDAR'}</span><strong className="mono">{formatRateNaira(offer.unit_rate_ngn)} × {formatQuantity(quantity)} {symbol} = {formatNaira(offer.total_ngn)}</strong><span className="offer-event-status">{status}</span>{offer.note && <p>{offer.note}</p>}<time dateTime={offer.created_at}>{time}</time></article>
}

function AdminMessageBubble({ message, locale, theme }: { message: import('../lib/api').OrderMessage; locale: Locale; theme: 'light' | 'dark' }) {
  if ((message.message_type === 'OFFICIAL_RECEIPT' || message.messageType === 'OFFICIAL_RECEIPT') && message.receipt_snapshot_json) return <OfficialReceiptCard receipt={message.receipt_snapshot_json} locale={locale} theme={theme} />
  let payout: { kind?: string; bankName?: string; accountNumber?: string; accountName?: string } | null = null
  let destinationNote: string | null = null
  try { const parsed = JSON.parse(message.body); if (parsed?.kind === 'PAYOUT_BANK') payout = parsed; if (parsed?.kind === 'DELIVERY_NOTE' && typeof parsed.note === 'string') destinationNote = parsed.note } catch { /* message is regular text */ }
  const paymentNote = message.message_type === 'TRANSACTION_REFERENCE' || message.messageType === 'TRANSACTION_REFERENCE'
  const offerEvent = message.message_type === 'OFFER' || message.messageType === 'OFFER'
  const side = message.sender === 'SYSTEM' ? 'system' : message.sender === 'ADMIN' ? 'outgoing' : 'incoming'
  const sender = message.sender === 'ADMIN' ? 'MAMAN HAIDAR' : message.sender === 'CUSTOMER' ? t(locale, 'customerPortal') : t(locale, 'system')
  const timestamp = message.created_at ?? message.createdAt
  const time = timestamp ? new Date(timestamp).toLocaleTimeString(locale === 'ha' ? 'ha-NG' : 'en-NG', { hour: 'numeric', minute: '2-digit' }) : ''
  return <article className={`chat-bubble bubble-${side}${paymentNote || offerEvent || payout || destinationNote ? ' bubble-event' : ''}`}><small>{sender}</small>{paymentNote && <span className="message-kind-badge">{t(locale, 'sentNotice')} · {t(locale, 'paymentNote')}</span>}{offerEvent && <span className="message-kind-badge offer-badge">{t(locale, 'offer')}</span>}{payout && <><span className="message-kind-badge payout-badge">{t(locale, 'payoutBankBadge')}</span><p>{t(locale, 'bankName')}: {payout.bankName}</p><p>{t(locale, 'accountName')}: {payout.accountName}</p><p className="mono">{t(locale, 'accountNumber')}: {payout.accountNumber}</p><button className="copy-account-button" type="button" onClick={() => void navigator.clipboard.writeText(payout?.accountNumber ?? '')}>{t(locale, 'copyAccountNumber')}</button></>}{destinationNote && <><span className="message-kind-badge">{t(locale, 'deliveryNote')}</span><p>{destinationNote}</p></>}{!payout && !destinationNote && <p>{message.body}</p>}{time && <time dateTime={timestamp}>{time}</time>}</article>
}

function readPayoutBank(messages: import('../lib/api').OrderMessage[]) {
  for (const message of [...messages].reverse()) {
    try {
      const value = JSON.parse(message.body)
      if (value?.kind === 'PAYOUT_BANK' && typeof value.bankName === 'string' && typeof value.accountNumber === 'string' && typeof value.accountName === 'string') return { bankName: value.bankName, accountNumber: value.accountNumber, accountName: value.accountName }
    } catch { /* Ignore ordinary chat messages. */ }
  }
  return null
}

function readDeliveryNote(messages: import('../lib/api').OrderMessage[]) {
  for (const message of [...messages].reverse()) {
    if (message.sender !== 'CUSTOMER') continue
    try { const value = JSON.parse(message.body); if (value?.kind === 'DELIVERY_NOTE' && typeof value.note === 'string' && value.note.trim().length <= 500) return value.note.trim() }
    catch { /* Ignore ordinary chat messages. */ }
  }
  return ''
}

function OrderSheet({ orderCode, locale, theme, wallets, banks, onClose, refresh }: { orderCode: string; locale: Locale; theme: 'light' | 'dark'; wallets: AdminWallet[]; banks: AdminBankAccount[]; onClose: () => void; refresh: () => Promise<void> }) {
  const detail = useSWR(`admin-order:${orderCode}`, () => api.adminOrder(orderCode), { refreshInterval: 5000, isPaused: shouldPauseChatPolling, revalidateOnFocus: true, shouldRetryOnError: false })
  const [quote, setQuote] = useState('')
  const [selectedWallet, setSelectedWallet] = useState('')
  const [walletChoiceTouched, setWalletChoiceTouched] = useState(false)
  const [receivingLabel, setReceivingLabel] = useState('')
  const [receivingAddress, setReceivingAddress] = useState('')
  const [walletFieldsTouched, setWalletFieldsTouched] = useState(false)
  const [selectedBank, setSelectedBank] = useState('')
  const [reference, setReference] = useState('')
  const [verificationNote, setVerificationNote] = useState('')
  const [externalConfirmed, setExternalConfirmed] = useState(false)
  const [completedTotal, setCompletedTotal] = useState('')
  const [paymentNote, setPaymentNote] = useState('')
  const [deliveryNote, setDeliveryNote] = useState('')
  const [payoutBankOverride, setPayoutBankOverride] = useState({ bankName: '', accountNumber: '', accountName: '' })
  const [completedTotalError, setCompletedTotalError] = useState('')
  const [confirmVariance, setConfirmVariance] = useState(false)
  const [copiedOrderId, setCopiedOrderId] = useState(false)
  const [cancelReason, setCancelReason] = useState('')
  const [message, setMessage] = useState('')
  const chatLogRef = useRef<HTMLDivElement>(null)
  const messageInputRef = useRef<HTMLTextAreaElement>(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const data = detail.data
  useEffect(() => { if (data?.order.agreed_total_ngn && !completedTotal) setCompletedTotal(data.order.agreed_total_ngn) }, [data?.order.agreed_total_ngn, completedTotal])
  useEffect(() => { if (!deliveryNote && data?.messages) { const note = readDeliveryNote(data.messages); if (note) setDeliveryNote(note) } }, [data?.messages, deliveryNote])
  useEffect(() => { const log = chatLogRef.current; if (log) log.scrollTop = log.scrollHeight }, [data?.messages.length, data?.offers.length])
  async function perform(key: string, action: () => Promise<unknown>) {
    setBusy(key); setError(''); setSuccess('')
    try { await action(); setSuccess(key); await Promise.all([detail.mutate(), refresh()]); window.setTimeout(() => setSuccess(''), 1400) }
    catch (failure) { setError(isColdStart(failure) ? 'cold' : (failure as { status?: number }).status === 409 ? 'conflict' : (failure as { code?: string }).code === 'CSRF_VALIDATION_FAILED' ? 'csrf' : 'error') }
    finally { setBusy('') }
  }
  if (detail.isLoading && !data) return <BottomSheet title={orderCode} onClose={onClose} locale={locale}><div className="empty-state">{locale === 'en' ? 'Loading order detail…' : 'Ana loda bayanan oda…'}</div></BottomSheet>
  if (detail.error || !data) return <BottomSheet title={orderCode} onClose={onClose} locale={locale}><InlineNotice tone="warning" onRetry={() => void detail.mutate()} retryLabel={t(locale, 'retry')}>{t(locale, isColdStart(detail.error) ? 'coldStart' : 'genericError')}</InlineNotice></BottomSheet>
  const { order } = data
  const payoutBankInChat = order.payout_bank_name && order.payout_account_number && order.payout_account_name ? { bankName: order.payout_bank_name, accountNumber: order.payout_account_number, accountName: order.payout_account_name } : readPayoutBank(data.messages)
  const hasPayoutOverride = Object.values(payoutBankOverride).some((value) => value.trim().length > 0)
  const payoutDetailsReady = Boolean(payoutBankInChat || Object.values(payoutBankOverride).every((value) => value.trim().length > 0))
  const pendingOffer = data.offers.find((offer) => offer.status === 'PENDING')
  const canOffer = ['NEW', 'QUOTED'].includes(order.status) && (order.order_type === 'BUY' || order.sell_rate_snapshot_ngn === null)
  const hasPublishedSellRate = order.order_type === 'SELL' && order.sell_rate_snapshot_ngn !== null
  const completedTotalDeviates = Number(order.agreed_total_ngn) > 0 && Math.abs(Number(completedTotal) - Number(order.agreed_total_ngn)) / Number(order.agreed_total_ngn) > 0.1
  const customerDigits = order.whatsapp_e164.replace(/\D/g, '')
  const whatsappSummary = encodeURIComponent(`Order ID: ${order.order_code}\nType: ${order.order_type}\nToken: ${order.token_symbol}\nQuantity: ${order.quantity}`)
  const customerWhatsappUrl = `https://wa.me/${customerDigits}?text=${whatsappSummary}`
  const isClosed = ['COMPLETED', 'CANCELLED'].includes(order.status)
  const canCancel = ['NEW', 'QUOTED'].includes(order.status)
  const isHistorical = isClosed
  const matchingWallets = wallets.filter((wallet) => wallet.is_active && wallet.token_symbol === order.token_symbol)
  const activeWallets = matchingWallets.length ? matchingWallets : wallets.filter((wallet) => wallet.is_active)
  const walletFilterFallback = matchingWallets.length === 0 && activeWallets.length > 0
  const activeBanks = banks.filter((bank) => bank.is_active)
  const resolvedWallet = walletChoiceTouched ? selectedWallet : (matchingWallets.length === 1 ? matchingWallets[0].id : '')
  const selectedSavedWallet = activeWallets.find((wallet) => wallet.id === resolvedWallet) ?? null
  const receivingAddressValue = walletFieldsTouched ? receivingAddress : selectedSavedWallet?.address ?? ''
  const receivingLabelValue = walletFieldsTouched ? receivingLabel : selectedSavedWallet?.label ?? ''
  const resolvedBank = selectedBank || (activeBanks.length === 1 ? activeBanks[0].id : '')
  function chooseReceivingWallet(id: string) {
    const wallet = activeWallets.find((item) => item.id === id) ?? null
    setWalletChoiceTouched(true)
    setSelectedWallet(id)
    setReceivingAddress(wallet?.address ?? '')
    setReceivingLabel(wallet?.label ?? '')
    setWalletFieldsTouched(false)
  }
  function updateReceivingField(field: 'label' | 'address', value: string) {
    if (!walletFieldsTouched) {
      setReceivingAddress(selectedSavedWallet?.address ?? '')
      setReceivingLabel(selectedSavedWallet?.label ?? '')
      setWalletFieldsTouched(true)
    }
    if (field === 'label') setReceivingLabel(value)
    else setReceivingAddress(value)
  }
  function assignmentPayload() {
    if (order.order_type === 'BUY') return { bankAccountId: resolvedBank }
    if (selectedSavedWallet && !walletFieldsTouched) return { walletId: selectedSavedWallet.id }
    return { walletLabel: receivingLabelValue.trim(), walletAddress: receivingAddressValue.trim() }
  }
  const realStatus = order.status as OrderStatus
  const chatEvents = [
    ...data.offers.map((offer) => ({ kind: 'offer' as const, id: `offer-${offer.id}`, createdAt: offer.created_at, offer })),
    ...data.messages.map((message) => ({ kind: 'message' as const, id: message.id, createdAt: message.created_at ?? message.createdAt ?? '', message })),
  ].sort((left, right) => Date.parse(left.createdAt) - Date.parse(right.createdAt))

  return <BottomSheet title={`${order.order_type} · ${order.token_symbol}`} subtitle={`${order.order_code} · ${formatQuantity(order.quantity)} ${order.token_symbol} · ${order.whatsapp_e164}`} onClose={onClose} locale={locale} headerActions={!isHistorical ? <div className="modal-header-actions"><Button variant="outline" className="small-button" onClick={() => { void navigator.clipboard.writeText(order.order_code); setCopiedOrderId(true); window.setTimeout(() => setCopiedOrderId(false), 1500) }}>{copiedOrderId ? t(locale, 'copied') : t(locale, 'copyId')}</Button><a className="header-whatsapp" href={customerWhatsappUrl} target="_blank" rel="noreferrer"><WhatsAppIcon />{t(locale, 'whatsappCustomer')}</a></div> : undefined}>
    <div className="admin-order-detail">
      <div className="order-summary-heading"><div><small>{t(locale, 'orderId')}</small><strong className="mono">{order.order_code}</strong></div><StatusPill status={realStatus} locale={locale} /></div>
      {hasPublishedSellRate && <span className="locked-rate-badge">{t(locale, 'lockedPublishedRate')}: {formatRateNaira(order.sell_rate_snapshot_ngn)} / {order.token_symbol}</span>}
      <dl className="detail-grid"><div><dt>{locale === 'en' ? 'Order type' : 'Nau’in oda'}</dt><dd>{t(locale, order.order_type.toLowerCase() as 'buy' | 'sell')}</dd></div><div><dt>{t(locale, 'token')}</dt><dd className="mono">{formatQuantity(order.quantity)} {order.token_symbol}</dd></div><div><dt>{t(locale, 'whatsapp')}</dt><dd className="mono">{order.whatsapp_e164}</dd></div><div><dt>{t(locale, 'submitted')}</dt><dd>{new Date(order.created_at).toLocaleString(locale === 'ha' ? 'ha-NG' : 'en-NG', { dateStyle: 'medium', timeStyle: 'short' })}</dd></div>{order.initial_estimated_total_ngn && <div><dt>{t(locale, 'initialEstimate')}</dt><dd className="mono">{formatNaira(order.initial_estimated_total_ngn)}</dd></div>}{order.agreed_total_ngn && <div className="agreed-price"><dt>{t(locale, 'lockedTerms')}</dt><dd className="mono math-equation">{formatRateNaira(order.agreed_unit_rate_ngn)} × {formatQuantity(order.quantity)} = {formatNaira(order.agreed_total_ngn)}</dd></div>}</dl>
      {error && <InlineNotice tone={error === 'cold' ? 'warning' : 'error'} onRetry={error === 'cold' ? () => void detail.mutate() : undefined} retryLabel={t(locale, 'retry')}>{t(locale, error === 'cold' ? 'coldStart' : error === 'csrf' ? 'csrfError' : error === 'conflict' ? 'conflict' : 'genericError')}</InlineNotice>}
      {success && !(success === 'fulfill' && order.status === 'COMPLETED') && <InlineNotice tone="success">{t(locale, 'orderUpdated')} ✓</InlineNotice>}

      <section className="detail-section"><div className="chat-heading"><h2><span className="chat-heading-icon" aria-hidden="true">◌</span>{t(locale, 'conversation')}</h2>{isHistorical ? <span className="history-label">{t(locale, 'historicalRecord')}</span> : <span className="live-chip"><i /> {t(locale, 'live')}</span>}</div>
        <div className="chat-log admin-chat-log" ref={chatLogRef} aria-live={isHistorical ? 'off' : 'polite'}>{chatEvents.map((event) => event.kind === 'offer' ? <AdminOfferEventCard key={event.id} offer={event.offer} quantity={order.quantity} symbol={order.token_symbol} locale={locale} /> : <AdminMessageBubble key={event.id} message={event.message} locale={locale} theme={theme} />)}{!chatEvents.length && <p className="chat-empty"><span className="chat-empty-icon" aria-hidden="true">◌</span>{t(locale, 'noMessages')}</p>}</div>
        {!isClosed && <div className="chat-composer"><textarea ref={messageInputRef} className="form-control chat-input" rows={1} value={message} maxLength={4000} onChange={(event) => { setMessage(event.target.value); event.currentTarget.style.height = 'auto'; event.currentTarget.style.height = `${Math.min(event.currentTarget.scrollHeight, 112)}px` }} placeholder={t(locale, 'messagePlaceholder')} /><Button className="send-button" aria-label={t(locale, 'send')} disabled={!message.trim() || Boolean(busy)} busy={busy === 'message'} busyLabel={t(locale, 'sendingMessage')} state={success === 'message' ? 'success' : undefined} onClick={() => void perform('message', async () => { await api.adminMessage(order.order_code, message.trim()); setMessage(''); if (messageInputRef.current) messageInputRef.current.style.height = 'auto' })}>↑</Button></div>}
      </section>

      {isHistorical ? <section className="active-step-card historical-record"><span className="history-label">{t(locale, 'historicalRecord')}</span><strong>{t(locale, `status_${realStatus}` as never)}</strong>{(order.assigned_wallet_address_snapshot || order.assigned_bank_name_snapshot) && <div className="assignment-summary"><strong>{t(locale, 'assignedSummary')}</strong>{order.assigned_wallet_address_snapshot ? <><span>{order.assigned_wallet_label_snapshot} · {order.token_symbol}</span><span className="mono">{order.assigned_wallet_address_snapshot}</span></> : <><span>{order.assigned_bank_name_snapshot}</span><span>{order.assigned_account_name_snapshot}</span><span className="mono">{order.assigned_account_number_snapshot}</span></>}</div>}{order.order_type === 'SELL' && payoutBankInChat && <div className="assignment-summary"><strong>{t(locale, 'payoutBankSummary')}</strong><span>{payoutBankInChat.bankName}</span><span>{payoutBankInChat.accountName}</span><span className="mono">{payoutBankInChat.accountNumber}</span></div>}{data.financial && <span>{t(locale, 'completedTotal')}: <strong className="mono">{formatNaira(data.financial.completed_total_ngn)}</strong></span>}{order.status === 'COMPLETED' && data.messages.find((item) => item.message_type === 'OFFICIAL_RECEIPT' && item.receipt_snapshot_json)?.receipt_snapshot_json && <OfficialReceiptCard compact receipt={data.messages.find((item) => item.message_type === 'OFFICIAL_RECEIPT' && item.receipt_snapshot_json)!.receipt_snapshot_json!} locale={locale} theme={theme} />}</section>
        : canOffer ? <section className="detail-section active-admin-step"><SectionTitle title={pendingOffer?.offered_by === 'CUSTOMER' ? t(locale, 'counter') : t(locale, 'sendQuote')} />
          {pendingOffer && <div className="offer-preview offer-preview-calm"><strong className="mono">{formatRateNaira(pendingOffer.unit_rate_ngn)} × {formatQuantity(order.quantity)} = {formatNaira(pendingOffer.total_ngn)}</strong><small>{pendingOffer.offered_by === 'CUSTOMER' ? (locale === 'en' ? 'Customer offer' : 'Tayin abokin ciniki') : t(locale, 'pending')}</small>{pendingOffer.offered_by === 'CUSTOMER' ? <Button variant="outline" className="small-button" busy={busy === 'accept-offer'} busyLabel={t(locale, 'accepting')} onClick={() => void perform('accept-offer', () => api.adminAcceptOffer(order.order_code, pendingOffer.id))}>{t(locale, 'accept')} · {formatNaira(pendingOffer.total_ngn)}</Button> : <span className="waiting-pill">{t(locale, 'pending')}</span>}</div>}
          <details className="step-disclosure"><summary>{pendingOffer?.offered_by === 'CUSTOMER' ? t(locale, 'counter') : t(locale, 'sendQuote')}</summary><div className="disclosure-panel"><Field label={t(locale, 'unitRate')}><input className="form-control mono" type="number" min="0.01" step="0.01" inputMode="decimal" value={quote} onChange={(event) => setQuote(event.target.value)} /></Field><p className="math-preview mono">{quote ? `${formatRateNaira(quote)} × ${formatQuantity(order.quantity)} = ${formatNaira(Number(quote) * Number(order.quantity))}` : '—'}</p><Button disabled={!quote || Number(quote) <= 0 || Boolean(busy)} busy={busy === 'quote'} busyLabel={t(locale, 'sendingOffer')} onClick={() => void perform('quote', async () => { await api.adminOffer(order.order_code, quote); setQuote('') })}>{pendingOffer?.offered_by === 'CUSTOMER' ? t(locale, 'counter') : t(locale, 'sendQuote')}</Button></div></details>
        </section>
          : (order.status === 'PRICE_AGREED' || (hasPublishedSellRate && order.status === 'NEW')) ? <section className="detail-section active-admin-step">
            <SectionTitle title={t(locale, 'assignInstructions')} />
            {order.order_type === 'SELL' ? <>
              <Field label={t(locale, 'selectSavedWallet')}>
                <select className="input-select" value={resolvedWallet} onChange={(event) => chooseReceivingWallet(event.target.value)}>
                  <option value="">{t(locale, 'selectWallet')}</option>
                  {activeWallets.map((wallet) => <option key={wallet.id} value={wallet.id}>{wallet.token_symbol} · {wallet.network} · {wallet.label || t(locale, 'noLabel')} · {wallet.address.length > 12 ? `${wallet.address.slice(0, 6)}...${wallet.address.slice(-4)}` : wallet.address}</option>)}
                </select>
              </Field>
              {walletFilterFallback && <p className="field-hint">{t(locale, 'noMatchingWallets')}</p>}
              <Field label={t(locale, 'receivingWalletAddress')}>
                <textarea className="form-control textarea-control mono" value={receivingAddressValue} onChange={(event) => updateReceivingField('address', event.target.value)} placeholder="0x…" maxLength={500} rows={2} />
              </Field>
              <Field label={t(locale, 'receivingWalletLabel')}>
                <input className="form-control" value={receivingLabelValue} onChange={(event) => updateReceivingField('label', event.target.value)} maxLength={100} />
              </Field>
              <p className="field-hint">{t(locale, 'manualWalletHint')}</p>
            </> : <Field label={t(locale, 'bank')}>
              <select className="input-select" value={resolvedBank} onChange={(event) => setSelectedBank(event.target.value)}>
                <option value="">{t(locale, 'selectBank')}</option>
                {activeBanks.map((bank) => <option key={bank.id} value={bank.id}>{bank.bank_name} · {bank.account_number}</option>)}
              </select>
            </Field>}
            <Button disabled={Boolean(busy) || (order.order_type === 'SELL' ? receivingAddressValue.trim().length < 4 : !resolvedBank)} busy={busy === 'assign'} busyLabel={t(locale, 'confirmingWallet')} onClick={() => void perform('assign', () => api.assignInstructions(order.order_code, assignmentPayload()))}>{order.order_type === 'SELL' ? t(locale, 'assignWallet') : t(locale, 'assignBank')}</Button>
          </section>
            : ['INSTRUCTIONS_ASSIGNED', 'INCOMING_VERIFIED'].includes(order.status) ? <>
              {(order.assigned_wallet_address_snapshot || order.assigned_bank_name_snapshot) && <div className="assignment-summary"><strong>{t(locale, 'assignedSummary')}</strong>{order.assigned_wallet_address_snapshot ? <><span>{order.assigned_wallet_label_snapshot} · {order.token_symbol}</span><span className="mono">{order.assigned_wallet_address_snapshot}</span></> : <><span>{order.assigned_bank_name_snapshot}</span><span>{order.assigned_account_name_snapshot}</span><span className="mono">{order.assigned_account_number_snapshot}</span></>}</div>}
              {order.status === 'INSTRUCTIONS_ASSIGNED' ? <section className="detail-section active-admin-step"><SectionTitle title={t(locale, 'verifyIncoming')} /><label className="check-row"><input type="checkbox" checked={externalConfirmed} onChange={(event) => setExternalConfirmed(event.target.checked)} /><span>{t(locale, 'externalCheck')}</span></label><Field label={t(locale, 'verificationReference')}><input className="form-control mono" value={reference} onChange={(event) => setReference(event.target.value)} maxLength={200} /></Field><Field label={t(locale, 'verificationNote')}><textarea className="form-control textarea-control" value={verificationNote} onChange={(event) => setVerificationNote(event.target.value)} maxLength={1000} /></Field><Button disabled={!externalConfirmed || reference.trim().length < 3 || Boolean(busy)} busy={busy === 'verify'} busyLabel={t(locale, 'verifyingPayment')} onClick={() => void perform('verify', () => api.verifyIncoming(order.order_code, reference.trim(), verificationNote.trim()))}>{t(locale, 'confirmVerify')}</Button></section>
                : <section className="detail-section active-admin-step"><SectionTitle title={t(locale, 'confirmFulfillment')} />
                  {order.order_type === 'SELL' && <div className="receipt-payout-summary"><strong>{t(locale, payoutBankInChat ? 'payoutBankSummary' : 'payoutBankTitle')}</strong>{payoutBankInChat ? <><span>{t(locale, 'bankName')}: {payoutBankInChat.bankName}</span><span className="mono">{t(locale, 'accountNumber')}: {payoutBankInChat.accountNumber}</span><span>{t(locale, 'accountName')}: {payoutBankInChat.accountName}</span><Button variant="outline" className="small-button" onClick={() => void navigator.clipboard.writeText(payoutBankInChat.accountNumber)}>{t(locale, 'copyAccountNumber')}</Button></> : <><InlineNotice tone="warning">{t(locale, 'missingPayoutBank')}</InlineNotice><details className="step-disclosure"><summary>{t(locale, 'enterPayoutBank')}</summary><div className="disclosure-panel"><Field label={t(locale, 'bankName')}><input className="form-control" value={payoutBankOverride.bankName} onChange={(event) => setPayoutBankOverride({ ...payoutBankOverride, bankName: event.target.value })} maxLength={150} /></Field><Field label={t(locale, 'accountNumber')}><input className="form-control mono" inputMode="numeric" value={payoutBankOverride.accountNumber} onChange={(event) => setPayoutBankOverride({ ...payoutBankOverride, accountNumber: event.target.value })} maxLength={50} /></Field><Field label={t(locale, 'accountName')}><input className="form-control" value={payoutBankOverride.accountName} onChange={(event) => setPayoutBankOverride({ ...payoutBankOverride, accountName: event.target.value })} maxLength={200} /></Field></div></details><Button variant="subtle" className="small-button" disabled={Boolean(busy)} onClick={() => void perform('remind-payout', () => api.adminMessage(order.order_code, t(locale, 'remindPayoutBank')))}>{t(locale, 'remindPayoutBank')}</Button></>}
                  </div>}
                  {order.order_type === 'BUY' && <Field label={t(locale, 'deliveryNote')}><textarea className="form-control textarea-control" value={deliveryNote} onChange={(event) => setDeliveryNote(event.target.value)} maxLength={500} placeholder={t(locale, 'deliveryNoteHint')} /></Field>}
                  <Field label={t(locale, 'completedTotal')} error={completedTotalError}><input className={`form-control mono${completedTotalError ? ' invalid' : ''}`} type="text" inputMode="decimal" value={completedTotal} onChange={(event) => { const value = event.target.value; setCompletedTotal(value); setConfirmVariance(false); setCompletedTotalError(value && !/^[0-9]+(?:\.[0-9]{1,2})?$/.test(value) ? t(locale, 'amountFormatError') : '') }} /></Field>
                  {completedTotalDeviates && <label className="check-row variance-warning"><input type="checkbox" checked={confirmVariance} onChange={(event) => setConfirmVariance(event.target.checked)} /><span>{t(locale, 'varianceWarning')}</span></label>}
                  <Field label={t(locale, 'paymentTransferNote')}><textarea className="form-control textarea-control" value={paymentNote} onChange={(event) => setPaymentNote(event.target.value)} maxLength={500} /></Field>
                  <Button disabled={completedTotal === '' || Boolean(completedTotalError) || (completedTotalDeviates && !confirmVariance) || (order.order_type === 'SELL' && !payoutDetailsReady) || (hasPayoutOverride && !Object.values(payoutBankOverride).every((value) => value.trim().length > 0)) || Boolean(busy)} busy={busy === 'fulfill'} busyLabel={t(locale, 'sendingReceipt')} onClick={() => void perform('fulfill', () => api.confirmFulfillment(order.order_code, { completedTotalNgn: completedTotal, ...(paymentNote.trim() ? { note: paymentNote.trim() } : {}), ...(deliveryNote.trim() ? { deliveryNote: deliveryNote.trim() } : {}), ...(order.order_type === 'SELL' && hasPayoutOverride ? { payoutBankOverride: { bankName: payoutBankOverride.bankName.trim(), accountNumber: payoutBankOverride.accountNumber.trim(), accountName: payoutBankOverride.accountName.trim() } } : {}) }))}>{t(locale, 'markPaidSendReceipt')}</Button>
                </section>}
            </>
              : <section className="active-step-card"><span className="step-label">{t(locale, 'nextAction')}</span><span>{t(locale, 'instructionWait')}</span></section>}

      {canCancel && <details className="step-disclosure cancel-detail"><summary>{t(locale, 'cancelOrder')}</summary><div className="disclosure-panel"><Field label={t(locale, 'cancelReason')}><textarea className="form-control textarea-control" value={cancelReason} maxLength={1000} onChange={(event) => setCancelReason(event.target.value)} /></Field><Button variant="danger" disabled={cancelReason.trim().length < 3 || Boolean(busy)} busy={busy === 'cancel'} busyLabel={t(locale, 'cancelling')} onClick={() => void perform('cancel', () => api.adminCancel(order.order_code, cancelReason.trim()))}>{t(locale, 'cancelOrder')}</Button></div></details>}
    </div>
  </BottomSheet>
}
