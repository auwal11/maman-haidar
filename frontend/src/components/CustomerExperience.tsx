import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import useSWR from 'swr'
import { ApiError, api, getTrackedOrders, isColdStart, removeTrackedOrder, saveTrackedOrder, shouldPauseChatPolling, type CustomerOrderOffer, type CustomerOrderSummary, type OrderMessage, type OrderStatus, type OrderType, type PublicAsset, type TrackedOrder } from '../lib/api'
import { t, type Locale } from '../lib/copy'
import { InquiryTrack, NoticeSection } from './NoticeExperience'
import { OfficialReceiptCard } from './OfficialReceiptCard'
import { getTrackedInquiries, type TrackedInquiry } from '../lib/api'
import { BrandMark } from './BrandMark'
import { BottomNav, Button, EmptyState, Field, Header, InlineNotice, PageTitle, SectionTitle, StatusPill, WhatsAppIcon, formatNaira, formatQuantity, formatRateNaira, type CustomerTab } from './ui'

export function CustomerExperience({ locale, setLocale, theme, themeMode, toggleTheme, resetThemeToAuto }: { locale: Locale; setLocale: (locale: Locale) => void; theme: 'light' | 'dark'; themeMode: 'auto' | 'light' | 'dark'; toggleTheme: () => void; resetThemeToAuto: () => void }) {
  const [tab, setTab] = useState<CustomerTab>('home')
  const [sellSymbol, setSellSymbol] = useState('')
  const [created, setCreated] = useState<{ order: CustomerOrderSummary; token: string } | null>(null)
  const [confirmationVisible, setConfirmationVisible] = useState(false)
  const [activeOrderCode, setActiveOrderCode] = useState(() => getTrackedOrders()[0]?.orderCode ?? '')
  const [expandedOrderCode, setExpandedOrderCode] = useState('')
  const [savedOrders, setSavedOrders] = useState<TrackedOrder[]>(() => getTrackedOrders())
  const [savedInquiries, setSavedInquiries] = useState<TrackedInquiry[]>(() => getTrackedInquiries())
  const updateSavedOrderStatus = useCallback((code: string, status: OrderStatus) => {
    const saved = getTrackedOrders().find((order) => order.orderCode === code)
    if (saved && saved.status !== status) { saveTrackedOrder({ ...saved, status }); setSavedOrders(getTrackedOrders()) }
    if (code === created?.order.orderCode && status !== 'NEW') setConfirmationVisible(false)
  }, [created?.order.orderCode])
  const [lookupCode, setLookupCode] = useState('')
  const [lookupPhone, setLookupPhone] = useState('')
  const [lookupError, setLookupError] = useState('')
  const assets = useSWR('public-assets', api.publicAssets, { revalidateOnFocus: true, shouldRetryOnError: false })
  const settings = useSWR('public-settings', api.publicSettings, { revalidateOnFocus: false, shouldRetryOnError: false })
  const list = assets.data?.assets ?? []

  useEffect(() => {
    if (!created || tab !== 'track' || !confirmationVisible) return
    const timeout = window.setTimeout(() => setConfirmationVisible(false), 6000)
    return () => window.clearTimeout(timeout)
  }, [created, tab, confirmationVisible])

  function openSell(symbol?: string) {
    if (symbol) setSellSymbol(symbol)
    setCreated(null)
    setTab('sell')
  }

  async function lookupOrder() {
    setLookupError('')
    try {
      const code = lookupCode.trim().toUpperCase()
      const found = await api.lookupOrder(code, lookupPhone.trim())
      const detail = (await api.customerOrder(code, found.accessToken)).order
      const saved = { orderCode: code, customerToken: found.accessToken, type: detail.type, symbol: detail.symbol, quantity: detail.quantity, createdAt: detail.createdAt, status: detail.status }
      saveTrackedOrder(saved)
      setSavedOrders(getTrackedOrders())
      setConfirmationVisible(false)
      setActiveOrderCode(code)
      setExpandedOrderCode(code)
    } catch (error) {
      setLookupError(isColdStart(error) ? 'cold' : 'not-found')
    }
  }

  function openCreatedOrder() {
    if (!created) return
    setConfirmationVisible(false)
    setActiveOrderCode(created.order.orderCode)
    setExpandedOrderCode(created.order.orderCode)
    setSavedOrders(getTrackedOrders())
    setLookupCode(created.order.orderCode)
    setLookupPhone('')
    setTab('track')
  }

  return (
    <div className="app-shell">
      <Header locale={locale} setLocale={setLocale} theme={theme} themeMode={themeMode} toggleTheme={toggleTheme} resetThemeToAuto={resetThemeToAuto} />
      <main className="page-content" key={tab}>
        {tab === 'home' && <Home locale={locale} assets={list} loading={assets.isLoading} error={assets.error} retry={() => void assets.mutate()} supportUrl={settings.data?.whatsappSupportUrl ?? null} openBuy={(symbol) => { setSellSymbol(symbol); setCreated(null); setTab('buy') }} openSell={openSell} openTrack={() => setTab('track')} />}
        {tab === 'buy' && <OrderForm type="BUY" assets={list} loadingAssets={assets.isLoading} initialSymbol={sellSymbol} created={created?.order.type === 'BUY' ? created : null} locale={locale} supportUrl={settings.data?.whatsappSupportUrl ?? null} onCreated={(value) => { setCreated(value); setConfirmationVisible(true); setActiveOrderCode(value.order.orderCode); setSavedOrders(getTrackedOrders()); setTab('track') }} openChat={openCreatedOrder} />}
        {tab === 'sell' && <OrderForm type="SELL" assets={list} loadingAssets={assets.isLoading} initialSymbol={sellSymbol} created={created?.order.type === 'SELL' ? created : null} locale={locale} supportUrl={settings.data?.whatsappSupportUrl ?? null} onCreated={(value) => { setCreated(value); setConfirmationVisible(true); setActiveOrderCode(value.order.orderCode); setSavedOrders(getTrackedOrders()); setTab('track') }} openChat={openCreatedOrder} />}
        {tab === 'track' && created && confirmationVisible && <ConfirmationBanner created={created} locale={locale} onDismiss={() => setConfirmationVisible(false)} openOrder={openCreatedOrder} />}
        {tab === 'track' && <TrackPage locale={locale} inquiries={savedInquiries} setInquiries={(items) => { localStorage.setItem('maman-haidar:tracked-inquiries', JSON.stringify(items)); setSavedInquiries(items) }} lookupCode={lookupCode} setLookupCode={setLookupCode} lookupPhone={lookupPhone} setLookupPhone={setLookupPhone} lookupOrder={lookupOrder} lookupError={lookupError} activeOrderCode={activeOrderCode} expandedOrderCode={expandedOrderCode} setExpandedOrderCode={setExpandedOrderCode} theme={theme} savedOrders={savedOrders} selectOrder={(saved) => { setConfirmationVisible(false); setActiveOrderCode(saved.orderCode) }} onRemove={(code) => { removeTrackedOrder(code); setSavedOrders(getTrackedOrders()) }} onStatusChange={updateSavedOrderStatus} supportUrl={settings.data?.whatsappSupportUrl ?? null} />}
      </main>
      <BottomNav current={tab} onChange={(next) => { setTab(next as CustomerTab); if (next !== 'buy' && next !== 'sell') setCreated(null) }} locale={locale} badgeCount={savedOrders.filter((order) => !['COMPLETED', 'CANCELLED'].includes(order.status ?? 'NEW')).length} />
    </div>
  )
}

function whatsappOrderLink(supportUrl: string | null, order: Pick<CustomerOrderSummary, 'orderCode' | 'type' | 'symbol' | 'quantity'>) {
  const digits = supportUrl ? new URL(supportUrl).pathname.replace(/\D/g, '') : ''
  if (!digits) return null
  const text = [`Order ID: ${order.orderCode}`, `Type: ${order.type}`, `Token: ${order.symbol}`, `Quantity: ${order.quantity}`].join('\n')
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`
}

function Home({ locale, assets, loading, error, retry, supportUrl, openBuy, openSell, openTrack }: {
  locale: Locale; assets: PublicAsset[]; loading: boolean; error?: Error; retry: () => void; supportUrl: string | null; openBuy: (symbol: string) => void; openSell: (symbol?: string) => void; openTrack: () => void
}) {
  const marketAssets = assets.filter((asset) => asset.homepageMarket)
  const [tradeSide, setTradeSide] = useState<'SELL' | 'BUY'>('SELL')
  const [tradeSymbol, setTradeSymbol] = useState('')
  const [tradeQuantity, setTradeQuantity] = useState('')
  const chosenAsset = tradeSymbol ? assets.find((asset) => asset.symbol === tradeSymbol) : undefined
  const rate = tradeSide === 'SELL' ? chosenAsset?.sellRateNgn : null
  const validTradeQuantity = /^(?:\d+)(?:\.\d{1,8})?$/.test(tradeQuantity) && Number(tradeQuantity) > 0
  const estimate = validTradeQuantity && rate ? Number(tradeQuantity) * Number(rate) : null
  const amount = estimate !== null && Number.isFinite(estimate) ? `₦${estimate.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '—'
  return (
    <div className="home-view">
      <section className="hero-block">
        <p className="eyebrow"><span className="live-dot" />{t(locale, 'liveDesk')}</p>
        <h1>{t(locale, 'exchange')}</h1>
        <p className="hero-copy">{t(locale, 'heroBody')}</p>
        <section className="quick-trade-card" aria-label={locale === 'en' ? 'Quick trade' : 'Saurin mu’amala'}>
          <div className="segment-control trade-segment" role="group" aria-label={locale === 'en' ? 'Trade type' : 'Nau’in mu’amala'}>
            <button type="button" className={tradeSide === 'SELL' ? 'active' : ''} aria-pressed={tradeSide === 'SELL'} onClick={() => setTradeSide('SELL')}>{t(locale, 'sellCrypto')}</button>
            <button type="button" className={tradeSide === 'BUY' ? 'active' : ''} aria-pressed={tradeSide === 'BUY'} onClick={() => setTradeSide('BUY')}>{t(locale, 'buyCrypto')}</button>
          </div>
          <div className="quick-field">
            <div className="quick-label-row"><span className="field-label">{t(locale, 'token')}</span><span className="quick-token-list" role="group" aria-label={t(locale, 'chooseToken')}>
              {assets.map((asset) => <button type="button" key={asset.symbol} className={`quick-token${tradeSymbol === asset.symbol ? ' selected' : ''}`} aria-pressed={tradeSymbol === asset.symbol} onClick={() => setTradeSymbol(asset.symbol)}>{asset.symbol}</button>)}
            </span></div>
          </div>
          <label className="quick-field">
            <span className="quick-label-row"><span className="field-label">{t(locale, 'quantity')}</span>{rate && <span className="quick-rate mono">{formatRateNaira(rate)} / {chosenAsset?.symbol}</span>}</span>
            <span className="quick-quantity-wrap"><input className="quick-quantity mono" type="text" inputMode="decimal" placeholder="0" value={tradeQuantity} onChange={(event) => setTradeQuantity(event.target.value)} aria-label={t(locale, 'quantity')} /><span>{chosenAsset?.symbol ?? '—'}</span></span>
          </label>
          <div className="quick-estimate"><div className="quick-estimate-row"><span>{t(locale, 'estimate')}</span><strong className="mono">{amount}</strong></div>{validTradeQuantity && rate && chosenAsset && <small>{`${tradeQuantity} ${chosenAsset.symbol} × ${formatRateNaira(rate)} = ${amount}`}</small>}</div>
          <Button disabled={!chosenAsset || !validTradeQuantity} onClick={() => { if (chosenAsset) tradeSide === 'SELL' ? openSell(chosenAsset.symbol) : openBuy(chosenAsset.symbol) }}>{t(locale, tradeSide === 'SELL' ? 'startSellOrder' : 'startBuyOrder')}<span aria-hidden="true">→</span></Button>
        </section>
        <Button variant="subtle" className="track-cta" onClick={openTrack}>{t(locale, 'trackOrder')}<span aria-hidden="true">→</span></Button>
      </section>

      <section className="home-section">
        <div className="market-heading"><div><p className="eyebrow">MAMAN HAIDAR</p><SectionTitle title={t(locale, 'market')} /></div><span className="api-indicator"><i /> Live</span></div>
        <p className="section-note">{t(locale, 'marketNote')}</p>
        {loading ? <div className="empty-state" role="status">{locale === 'en' ? 'Loading live rates…' : 'Ana loda farashin yanzu…'}</div>
          : error ? <InlineNotice tone="warning" onRetry={retry} retryLabel={t(locale, 'retry')}>{isColdStart(error) ? t(locale, 'coldStart') : t(locale, 'genericError')}</InlineNotice>
            : marketAssets.length ? <ul className="market-list">{marketAssets.map((asset) => <li key={asset.symbol}><button className="market-row" type="button" aria-pressed={tradeSymbol === asset.symbol} onClick={() => { setTradeSide('SELL'); setTradeSymbol(asset.symbol) }}><span className="token-mark">{asset.symbol.slice(0, 3)}</span><span className="market-token"><strong>{asset.symbol}</strong><small>{asset.name}</small></span><span className="market-price">{asset.sellRateNgn ? <><strong className="mono">{formatRateNaira(asset.sellRateNgn)}</strong><small>/ {asset.symbol}</small></> : <span className="ask-chip">{t(locale, 'askBefore')}</span>}</span><span className="row-arrow" aria-hidden="true">→</span></button></li>)}</ul>
              : <EmptyState>{t(locale, 'noRates')}</EmptyState>}
      </section>

      <NoticeSection locale={locale} supportNumber={supportUrl} />

      <section className="home-section steps-section">
        <p className="eyebrow">{locale === 'en' ? 'BUILT AROUND CLARITY' : 'AN GINA AKAN BAYANAI'}</p>
        <SectionTitle title={t(locale, 'howItWorks')} />
        <ol className="steps-list"><li><span>1</span>{t(locale, 'step1')}</li><li><span>2</span>{t(locale, 'step2')}</li><li><span>3</span>{t(locale, 'step3')}</li></ol>
      </section>

      <section className="home-section faq-section">
        <p className="eyebrow">MAMAN HAIDAR</p><SectionTitle title={t(locale, 'faq')} />
        <details><summary>{t(locale, 'faqQ1')}</summary><p>{t(locale, 'faqA1')}</p></details>
        <details><summary>{t(locale, 'faqQ2')}</summary><p>{t(locale, 'faqA2')}</p></details>
        <details><summary>{t(locale, 'faqQ3')}</summary><p>{t(locale, 'faqA3')}</p></details>
      </section>

      {supportUrl && <a className="support-link" href={supportUrl} target="_blank" rel="noreferrer"><span>{t(locale, 'support')}</span><WhatsAppIcon /></a>}
      <footer className="site-footer"><span className="site-footer-brand"><BrandMark className="footer-brand-mark" /><strong>MAMAN HAIDAR</strong></span><span>{t(locale, 'tagline')}</span></footer>
    </div>
  )
}

function OrderForm({ type, assets, loadingAssets, initialSymbol, created, locale, supportUrl, onCreated, openChat }: {
  type: OrderType; assets: PublicAsset[]; loadingAssets: boolean; initialSymbol?: string; created: { order: CustomerOrderSummary; token: string } | null; locale: Locale; supportUrl: string | null; onCreated: (value: { order: CustomerOrderSummary; token: string }) => void; openChat: () => void
}) {
  const [symbol, setSymbol] = useState(initialSymbol || assets[0]?.symbol || '')
  const [quantity, setQuantity] = useState('')
  const [whatsapp, setWhatsapp] = useState('')
  const [errors, setErrors] = useState<{ quantity?: string; whatsapp?: string }>({})
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState('')
  const selected = assets.find((asset) => asset.symbol === symbol) ?? assets[0]
  useEffect(() => {
    if (!symbol && (initialSymbol || assets[0]?.symbol)) setSymbol(initialSymbol || assets[0].symbol)
  }, [assets, initialSymbol, symbol])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const next: { quantity?: string; whatsapp?: string } = {}
    if (!/^(?:\d+)(?:\.\d{1,8})?$/.test(quantity) || Number(quantity) <= 0) next.quantity = t(locale, 'errorQuantity')
    if (whatsapp.replace(/\D/g, '').length < 10) next.whatsapp = t(locale, 'errorWhatsapp')
    setErrors(next)
    setFormError('')
    if (Object.keys(next).length || !symbol) return
    setBusy(true)
    try {
      const result = await api.createOrder({ type, symbol, quantity, whatsapp })
      const createdAt = new Date().toISOString()
      saveTrackedOrder({ orderCode: result.order.orderCode, customerToken: result.accessToken, type: result.order.type, symbol: result.order.symbol, quantity: result.order.quantity, createdAt, status: result.order.status })
      onCreated({ order: { ...result.order, agreedUnitRateNgn: null, agreedTotalNgn: null, pendingOffer: null, requiredNextAction: 'WAIT_FOR_QUOTE', instructions: null, payoutBank: null, createdAt, updatedAt: createdAt }, token: result.accessToken })
    } catch (error) {
      if (error instanceof ApiError && error.code === 'INVALID_WHATSAPP_NUMBER') setErrors({ whatsapp: t(locale, 'errorWhatsapp') })
      else if (error instanceof ApiError && error.code === 'INVALID_INPUT') setErrors({ quantity: t(locale, 'errorQuantity') })
      else setFormError(isColdStart(error) ? 'cold' : t(locale, 'genericError'))
    } finally {
      setBusy(false)
    }
  }

  if (created) return <CreatedCard created={created} locale={locale} supportUrl={supportUrl} openChat={openChat} />

  return (
    <section className="form-view">
      <PageTitle title={t(locale, type === 'BUY' ? 'buyTitle' : 'sellTitle')} subtitle={t(locale, type === 'BUY' ? 'formBodyBuy' : 'formBodySell')} />
      <form className="form-card" onSubmit={submit} noValidate>
        <div className="field token-field">
          <span className="field-label">{t(locale, 'chooseToken')}</span>
          <div className="token-grid" role="group" aria-label={t(locale, 'chooseToken')}>
            {assets.map((asset) => <button className={`token-option${symbol === asset.symbol ? ' selected' : ''}`} key={asset.symbol} type="button" aria-pressed={symbol === asset.symbol} onClick={() => setSymbol(asset.symbol)}>
              <span className="token-option-copy"><strong>{asset.symbol}</strong><small>{type === 'SELL' && asset.sellRateNgn ? formatRateNaira(asset.sellRateNgn) : t(locale, 'askBefore')}</small></span>
              <span className="token-mark" aria-hidden="true">{asset.symbol.slice(0, 2)}</span>
            </button>)}
          </div>
        </div>
        {loadingAssets && <p className="field-hint">{locale === 'en' ? 'Loading available tokens…' : 'Ana loda alamomin da ake da su…'}</p>}
        {!loadingAssets && !assets.length && <InlineNotice tone="warning">{t(locale, 'noRates')}</InlineNotice>}
        <Field label={t(locale, 'quantity')} error={errors.quantity}>
          <input className={`form-control mono${errors.quantity ? ' invalid' : ''}`} type="text" inputMode="decimal" autoComplete="off" value={quantity} onChange={(event) => setQuantity(event.target.value)} aria-invalid={Boolean(errors.quantity)} />
        </Field>
        {type === 'SELL' && selected?.sellRateNgn && <div className="estimate-box"><span>{t(locale, 'estimate')}</span><strong className="mono">{quantity ? formatNaira(Number(quantity) * Number(selected.sellRateNgn)) : '—'}</strong><small>{t(locale, 'estimateDisclaimer')}</small></div>}
        {type === 'SELL' && selected && !selected.sellRateNgn && <InlineNotice tone="warning">{t(locale, 'askNotice')}</InlineNotice>}
        <Field label={t(locale, 'whatsapp')} error={errors.whatsapp}>
          <input className={`form-control mono${errors.whatsapp ? ' invalid' : ''}`} type="tel" inputMode="tel" autoComplete="tel" placeholder="+234 801 234 5678" value={whatsapp} onChange={(event) => setWhatsapp(event.target.value)} aria-invalid={Boolean(errors.whatsapp)} />
        </Field>
        <InlineNotice tone="info">{t(locale, type === 'SELL' ? 'sellWarning' : 'buyWarning')}</InlineNotice>
        {formError && <InlineNotice tone="error" onRetry={formError === 'cold' ? () => setFormError('') : undefined} retryLabel={t(locale, 'retry')}>{formError === 'cold' ? t(locale, 'coldStart') : t(locale, 'genericError')}</InlineNotice>}
        <Button type="submit" busy={busy} disabled={busy || !symbol || !assets.length} busyLabel={t(locale, 'placingOrder')}>{t(locale, 'placeOrder')}<span aria-hidden="true">→</span></Button>
      </form>
    </section>
  )
}

function CreatedCard({ created, locale, supportUrl, openChat }: { created: { order: CustomerOrderSummary; token: string }; locale: Locale; supportUrl: string | null; openChat: () => void }) {
  const [copied, setCopied] = useState(false)
  async function copyCode() {
    try { await navigator.clipboard.writeText(created.order.orderCode); setCopied(true); window.setTimeout(() => setCopied(false), 1600) } catch { setCopied(false) }
  }
  return (
    <section className="confirmation-card">
      <div className="confirmation-mark" aria-hidden="true">✓</div>
      <p className="eyebrow">{locale === 'en' ? 'REQUEST RECEIVED' : 'AN KARƁI BUƘATA'}</p>
      <h1>{t(locale, 'orderCreated')}</h1>
      <div className="order-code-card"><div><small>{t(locale, 'orderId')}</small><strong className="mono">{created.order.orderCode}</strong></div><Button variant="outline" className="small-button" onClick={() => void copyCode()}>{copied ? t(locale, 'copied') : t(locale, 'copy')}</Button></div>
      <dl className="summary-grid"><div><dt>{t(locale, 'token')}</dt><dd className="mono">{formatQuantity(created.order.quantity)} {created.order.symbol}</dd></div><div><dt>{t(locale, 'orderStatus')}</dt><dd><StatusPill status={created.order.status} locale={locale} /></dd></div></dl>
      {whatsappOrderLink(supportUrl, created.order) && <a className="whatsapp-pill" href={whatsappOrderLink(supportUrl, created.order) ?? undefined} target="_blank" rel="noreferrer"><WhatsAppIcon />{t(locale, 'whatsappSupport')}</a>}
      <Button onClick={openChat}>{t(locale, 'openChat')}<span aria-hidden="true">→</span></Button>
    </section>
  )
}

function ConfirmationBanner({ created, locale, onDismiss, openOrder }: { created: { order: CustomerOrderSummary; token: string }; locale: Locale; onDismiss: () => void; openOrder: () => void }) {
  return <aside className="order-confirmation-banner" role="status"><span className="confirmation-check" aria-hidden="true">✓</span><button type="button" className="confirmation-open" onClick={openOrder}><strong>{t(locale, 'orderCreated')}</strong><span className="mono">{created.order.orderCode} · {formatQuantity(created.order.quantity)} {created.order.symbol}</span></button><button type="button" className="confirmation-dismiss" aria-label={t(locale, 'dismiss')} onClick={onDismiss}>×</button></aside>
}

function TrackPage({ locale, theme, inquiries, setInquiries, lookupCode, setLookupCode, lookupPhone, setLookupPhone, lookupOrder, lookupError, activeOrderCode, expandedOrderCode, setExpandedOrderCode, savedOrders, selectOrder, onRemove, onStatusChange, supportUrl }: {
  locale: Locale; theme: 'light' | 'dark'; inquiries: TrackedInquiry[]; setInquiries: (items: TrackedInquiry[]) => void; lookupCode: string; setLookupCode: (value: string) => void; lookupPhone: string; setLookupPhone: (value: string) => void; lookupOrder: () => Promise<void>; lookupError: string; activeOrderCode: string; expandedOrderCode: string; setExpandedOrderCode: (code: string) => void; savedOrders: TrackedOrder[]; selectOrder: (order: TrackedOrder) => void; onRemove: (code: string) => void; onStatusChange: (code: string, status: OrderStatus) => void; supportUrl: string | null
}) {
  const [busy, setBusy] = useState(false)
  const [showLookup, setShowLookup] = useState(false)
  const [trackSegment, setTrackSegment] = useState<'orders' | 'requests'>('orders')
  const [orderFilter, setOrderFilter] = useState<'all' | 'active' | 'completed'>('all')
  const [orderSort, setOrderSort] = useState<'newest' | 'oldest'>('newest')
  async function submitLookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    try { await lookupOrder() } finally { setBusy(false) }
  }
  const visibleOrders = [...savedOrders]
    .filter((saved) => orderFilter === 'all' || (orderFilter === 'completed' ? saved.status === 'COMPLETED' : !['COMPLETED', 'CANCELLED'].includes(saved.status ?? 'NEW')))
    .sort((left, right) => {
      const difference = Date.parse(left.createdAt) - Date.parse(right.createdAt)
      return orderSort === 'newest' ? -difference : difference
    })
  return (
    <section className="track-view">
      {trackSegment === 'orders' && (!savedOrders.length || showLookup) && <PageTitle title={t(locale, 'trackTitle')} subtitle={t(locale, 'trackBody')} />}
      <div className="segment-control track-segment"><button type="button" className={trackSegment === 'orders' ? 'active' : ''} onClick={() => setTrackSegment('orders')}>{t(locale, 'myOrders')} <span className="count-badge mono">{savedOrders.length}</span></button><button type="button" className={trackSegment === 'requests' ? 'active' : ''} onClick={() => setTrackSegment('requests')}>{locale === 'ha' ? 'Nemana' : 'Requests'} <span className="count-badge mono">{inquiries.length}</span></button></div>
      {trackSegment === 'requests' ? <InquiryTrack locale={locale} entries={inquiries} onEntriesChange={setInquiries} /> : <section className="saved-orders-section"><SectionTitle title={t(locale, 'myOrders')} action={<span className="count-badge mono">{savedOrders.length}</span>} />
        {savedOrders.length > 0 && <div className="saved-orders-toolbar">
          <div className="saved-order-filters" role="group" aria-label={t(locale, 'filter')}>
            {(['all', 'active', 'completed'] as const).map((filter) => <button key={filter} type="button" aria-pressed={orderFilter === filter} className={orderFilter === filter ? 'selected' : ''} onClick={() => setOrderFilter(filter)}>{t(locale, filter)}</button>)}
          </div>
          <label className="saved-order-sort"><span>{t(locale, 'orderSort')}</span><select className="input-select" value={orderSort} onChange={(event) => setOrderSort(event.target.value as 'newest' | 'oldest')}><option value="newest">{t(locale, 'orderNewestFirst')}</option><option value="oldest">{t(locale, 'orderOldestFirst')}</option></select></label>
        </div>}
        {savedOrders.length ? visibleOrders.length ? <div className="saved-orders-list">{visibleOrders.map((saved) => {
          const expanded = expandedOrderCode === saved.orderCode
          return <div className="saved-order-entry" key={saved.orderCode}>
            <SavedOrderCard saved={saved} locale={locale} active={activeOrderCode === saved.orderCode} expanded={expanded} onSelect={() => {
              if (expanded) setExpandedOrderCode('')
              else { setExpandedOrderCode(saved.orderCode); selectOrder(saved) }
            }} onRemove={onRemove} onStatusChange={onStatusChange} />
            {expanded && <div id={`order-details-${saved.orderCode}`} className="saved-order-details"><OrderChat key={saved.orderCode} orderCode={saved.orderCode} token={saved.customerToken} locale={locale} theme={theme} supportUrl={supportUrl} onStatusChange={onStatusChange} /></div>}
          </div>
        })}</div> : <EmptyState>{t(locale, 'noOrders')}</EmptyState> : <EmptyState>{t(locale, 'noSavedOrders')}</EmptyState>}
      </section>}
      {trackSegment === 'orders' && <details className="lookup-disclosure" open={showLookup} onToggle={(event) => setShowLookup((event.currentTarget as HTMLDetailsElement).open)}><summary>{t(locale, 'findAnotherOrder')}</summary>
        <form className="lookup-card" onSubmit={submitLookup} noValidate>
          <Field label={t(locale, 'orderCode')}><input className="form-control mono" value={lookupCode} placeholder="MH-2026-XXXXXXXX" onChange={(event) => setLookupCode(event.target.value.toUpperCase())} autoCapitalize="characters" /></Field>
          <Field label={t(locale, 'whatsapp')}><input className="form-control mono" type="tel" inputMode="tel" autoComplete="tel" placeholder="+234 801 234 5678" value={lookupPhone} onChange={(event) => setLookupPhone(event.target.value)} /></Field>
          {lookupError && <InlineNotice tone={lookupError === 'cold' ? 'warning' : 'error'} onRetry={lookupError === 'cold' ? () => void lookupOrder() : undefined} retryLabel={t(locale, 'retry')}>{t(locale, lookupError === 'cold' ? 'coldStart' : 'invalidOrder')}</InlineNotice>}
          <Button type="submit" busy={busy} busyLabel={t(locale, 'lookupLoading')}>{t(locale, 'lookup')}<span aria-hidden="true">→</span></Button>
        </form>
      </details>}
    </section>
  )
}

function SavedOrderCard({ saved, locale, active, expanded, onSelect, onRemove, onStatusChange }: { saved: TrackedOrder; locale: Locale; active: boolean; expanded: boolean; onSelect: () => void; onRemove: (code: string) => void; onStatusChange: (code: string, status: OrderStatus) => void }) {
  const detail = useSWR(`saved-order:${saved.orderCode}`, () => api.customerOrder(saved.orderCode, saved.customerToken), { refreshInterval: 0, isPaused: shouldPauseChatPolling, revalidateOnFocus: true, shouldRetryOnError: false })
  useEffect(() => { if (detail.data?.order.status) onStatusChange(saved.orderCode, detail.data.order.status) }, [detail.data?.order.status, onStatusChange, saved.orderCode])
  const status = saved.status ?? detail.data?.order.status ?? 'NEW'
  const terminal = status === 'COMPLETED' || status === 'CANCELLED'
  const createdAt = new Date(saved.createdAt)
  const shortDate = Number.isNaN(createdAt.getTime()) ? '' : createdAt.toLocaleDateString(locale === 'ha' ? 'ha-NG' : 'en-NG', { month: 'short', day: 'numeric' })
  return <article className={`saved-order-card${active ? ' selected' : ''}${expanded ? ' expanded' : ''}`}><button type="button" className="saved-order-open" aria-expanded={expanded} aria-controls={expanded ? `order-details-${saved.orderCode}` : undefined} onClick={onSelect}><span className="saved-order-main"><span className={`type-chip type-${saved.type.toLowerCase()}`}>{saved.type}</span><strong className="saved-order-quantity">{formatQuantity(saved.quantity)} {saved.symbol}</strong><StatusPill status={status} locale={locale} /></span><span className="saved-order-meta"><span className="mono">{saved.orderCode}</span>{shortDate && <time className="order-date" dateTime={saved.createdAt}>{shortDate}</time>}<span className="saved-order-chevron" aria-hidden="true">{expanded ? '−' : '+'}</span></span></button>{terminal && <button className="remove-order-button" type="button" onClick={() => onRemove(saved.orderCode)}>{t(locale, 'removeThisDevice')}</button>}</article>
}

function OrderChat({ orderCode, token, locale, theme, supportUrl, onStatusChange }: { orderCode: string; token: string; locale: Locale; theme: 'light' | 'dark'; supportUrl: string | null; onStatusChange: (code: string, status: OrderStatus) => void }) {
  const [message, setMessage] = useState('')
  const [reference, setReference] = useState('')
  const [payoutBank, setPayoutBank] = useState({ bankName: '', accountNumber: '', accountName: '' })
  const [deliveryNote, setDeliveryNote] = useState('')
  const [offerRate, setOfferRate] = useState('')
  const [inlineError, setInlineError] = useState('')
  const [busyAction, setBusyAction] = useState('')
  const [offerPanelOpen, setOfferPanelOpen] = useState(false)
  const [referenceOpen, setReferenceOpen] = useState(false)
  const [payoutEditing, setPayoutEditing] = useState(false)
  const chatLogRef = useRef<HTMLDivElement>(null)
  const messageInputRef = useRef<HTMLTextAreaElement>(null)
  const order = useSWR(`customer-order:${orderCode}`, () => api.customerOrder(orderCode, token), { refreshInterval: 5000, isPaused: shouldPauseChatPolling, revalidateOnFocus: true, shouldRetryOnError: false })
  const messages = useSWR(`customer-messages:${orderCode}`, () => api.customerMessages(orderCode, token), { refreshInterval: 5000, isPaused: shouldPauseChatPolling, revalidateOnFocus: true, shouldRetryOnError: false })
  const data = order.data?.order
  useEffect(() => { if (data?.payoutBank && !payoutEditing) setPayoutBank(data.payoutBank) }, [data?.payoutBank, payoutEditing])
  useEffect(() => { if (data?.status) onStatusChange(orderCode, data.status) }, [data?.status, onStatusChange, orderCode])
  useEffect(() => { const log = chatLogRef.current; if (log) log.scrollTop = log.scrollHeight }, [messages.data?.messages.length, data?.offers?.length])

  async function runAction(key: string, action: () => Promise<unknown>) {
    setBusyAction(key); setInlineError('')
    try {
      await action()
      await Promise.all([order.mutate(), messages.mutate()])
    } catch (error) {
      setInlineError(error instanceof Error && 'status' in error && (error as { status: number }).status === 409 ? 'conflict' : isColdStart(error) ? 'cold' : 'error')
    } finally { setBusyAction('') }
  }

  async function sendMessage(type: 'TEXT' | 'TRANSACTION_REFERENCE') {
    const body = type === 'TEXT' ? message.trim() : reference.trim()
    if (!body) { setInlineError(type === 'TEXT' ? 'message' : 'reference'); return }
    await runAction(type, async () => {
      await api.customerMessage(orderCode, token, body, type)
      if (type === 'TEXT') { setMessage(''); if (messageInputRef.current) messageInputRef.current.style.height = 'auto' } else { setReference(''); setReferenceOpen(false) }
    })
  }

  async function savePayoutBank(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const accountNumber = payoutBank.accountNumber.trim().replace(/ +/g, '')
    if (!payoutBank.bankName.trim() || !/^\d{4,30}$/.test(accountNumber) || !payoutBank.accountName.trim()) { setInlineError('payoutBank'); return }
    await runAction('payout-bank', async () => {
      const saved = await api.saveCustomerPayoutBank(orderCode, token, { bankName: payoutBank.bankName.trim(), accountNumber, accountName: payoutBank.accountName.trim() })
      setPayoutBank(saved.payoutBank)
      setPayoutEditing(false)
    })
  }

  async function sendDeliveryNote() {
    const note = deliveryNote.trim()
    if (!note) { setInlineError('deliveryNote'); return }
    await runAction('delivery-note', async () => {
      await api.customerMessage(orderCode, token, JSON.stringify({ kind: 'DELIVERY_NOTE', note }), 'TEXT')
      setDeliveryNote('')
    })
  }

  if (order.isLoading || !data) {
    if (order.error) return <InlineNotice tone={isColdStart(order.error) ? 'warning' : 'error'} onRetry={() => void order.mutate()} retryLabel={t(locale, 'retry')}>{t(locale, isColdStart(order.error) ? 'coldStart' : 'unauthorized')}</InlineNotice>
    return <div className="empty-state" role="status">{locale === 'en' ? 'Loading your order…' : 'Ana loda odarka…'}</div>
  }
  const pendingOffer = data.pendingOffer
  const canCancel = ['NEW', 'QUOTED'].includes(data.status)
  const canNegotiate = ['NEW', 'QUOTED'].includes(data.status) && (data.type === 'BUY' || data.sellRateSnapshotNgn === null)
  const isClosed = ['CANCELLED', 'COMPLETED'].includes(data.status)
  const actionText = data.requiredNextAction ? t(locale, `next_${data.requiredNextAction}` as never) : t(locale, 'instructionWait')

  const sentReference = Boolean((messages.data?.messages ?? []).some((entry) => entry.message_type === 'TRANSACTION_REFERENCE' || entry.messageType === 'TRANSACTION_REFERENCE'))
  const sentDeliveryNote = (messages.data?.messages ?? []).some((entry) => { try { return entry.sender === 'CUSTOMER' && JSON.parse(entry.body)?.kind === 'DELIVERY_NOTE' } catch { return false } })
  const chatEvents = [
    ...(data.offers ?? []).map((offer) => ({ kind: 'offer' as const, id: `offer-${offer.id}`, createdAt: offer.createdAt, offer })),
    ...(messages.data?.messages ?? []).map((message) => ({ kind: 'message' as const, id: message.id, createdAt: message.created_at ?? message.createdAt ?? '', message })),
  ].sort((left, right) => Date.parse(left.createdAt) - Date.parse(right.createdAt))
  const historical = ['COMPLETED', 'CANCELLED'].includes(data.status)
  const whatsappUrl = whatsappOrderLink(supportUrl, data)
  const activeStage = data.status === 'NEW' ? 0 : data.status === 'QUOTED' ? 1 : data.status === 'PRICE_AGREED' ? 2 : ['INSTRUCTIONS_ASSIGNED', 'INCOMING_VERIFIED'].includes(data.status) ? 3 : 4

  return (
    <div className="order-chat-view">
      <section className="order-summary-card">
        <div className="order-summary-heading"><div><small>{t(locale, 'orderId')}</small><strong className="mono">{data.orderCode}</strong></div><StatusPill status={data.status} locale={locale} /></div>
        <div className="customer-order-meta"><span className={`type-chip type-${data.type.toLowerCase()}`}>{data.type}</span><strong className="mono">{formatQuantity(data.quantity)} {data.symbol}</strong>{whatsappUrl && <a className="whatsapp-pill" href={whatsappUrl} target="_blank" rel="noreferrer"><WhatsAppIcon />{t(locale, 'whatsappSupport')}</a>}</div>
        <ol className="order-stage-track" aria-label={locale === 'en' ? 'Order progress' : 'Ci gaban oda'}>{(['submitted', 'chatStage', 'agreedStage', 'verifyStage', 'doneStage'] as const).map((stage, index) => <li className={index <= activeStage ? 'reached' : ''} aria-current={index === activeStage ? 'step' : undefined} key={stage}><span>{index + 1}</span><small>{t(locale, stage)}</small></li>)}</ol>
        <p className="next-step-line"><strong>{t(locale, 'nextAction')}:</strong> {actionText}</p>
      </section>

      {historical ? <section className="active-step-card historical-record"><span className="history-label">{t(locale, 'historicalRecord')}</span><strong>{t(locale, `status_${data.status}` as never)}</strong>{data.agreedTotalNgn && <span className="historical-price mono">{formatRateNaira(data.agreedUnitRateNgn)} × {formatQuantity(data.quantity)} = {formatNaira(data.agreedTotalNgn)}</span>}</section>
        : data.status === 'PRICE_AGREED' ? <section className="active-step-card"><span className="step-label">{t(locale, 'lockedTerms')}</span><strong className="step-price mono">{formatRateNaira(data.agreedUnitRateNgn)} × {formatQuantity(data.quantity)} = {formatNaira(data.agreedTotalNgn)}</strong><p className="field-hint">{t(locale, 'lockedTermsNote')}</p><InlineNotice tone="warning">{t(locale, 'cancelBlocked')}</InlineNotice></section>
          : data.status === 'INSTRUCTIONS_ASSIGNED' && data.instructions ? <section className="active-step-card instruction-card"><span className="step-label">{data.type === 'SELL' ? t(locale, 'wallet') : t(locale, 'bank')}</span>
            {data.type === 'SELL' && 'wallet' in data.instructions ? <><h2>{data.instructions.wallet.label}</h2><p className="address-value mono">{data.instructions.wallet.address}</p><Button variant="outline" className="small-button" onClick={() => void navigator.clipboard.writeText(data.instructions && 'wallet' in data.instructions ? data.instructions.wallet.address : '')}>{t(locale, 'copyDetails')}</Button></> : data.type === 'BUY' && 'bankAccount' in data.instructions ? <><h2>{data.instructions.bankAccount.bankName}</h2><p>{t(locale, 'accountName')}: {data.instructions.bankAccount.accountName}</p><p className="address-value mono">{data.instructions.bankAccount.accountNumber}</p><Button variant="outline" className="small-button" onClick={() => void navigator.clipboard.writeText(data.instructions && 'bankAccount' in data.instructions ? data.instructions.bankAccount.accountNumber : '')}>{t(locale, 'copyDetails')}</Button></> : null}
            {sentReference && !referenceOpen ? <button className="sent-note-chip" type="button" onClick={() => setReferenceOpen(true)}>{t(locale, 'noteSent')} · {t(locale, 'addAnotherNote')}</button> : <details className="step-disclosure" open={referenceOpen} onToggle={(event) => setReferenceOpen((event.currentTarget as HTMLDetailsElement).open)}><summary>{t(locale, 'sendReference')}</summary><div className="disclosure-panel"><Field label={t(locale, 'sendReference')}><textarea className="form-control textarea-control" placeholder={t(locale, data.type === 'BUY' ? 'referencePlaceholderBuy' : 'referencePlaceholderSell')} value={reference} onChange={(event) => setReference(event.target.value)} maxLength={2000} /></Field><p className="field-hint">{t(locale, 'referenceNotice')}</p><Button busy={busyAction === 'TRANSACTION_REFERENCE'} busyLabel={t(locale, 'sendingNote')} onClick={() => void sendMessage('TRANSACTION_REFERENCE')}>{t(locale, 'submitReference')}</Button></div></details>}
            {data.type === 'BUY' && <details className="step-disclosure" open={!sentDeliveryNote}><summary>{sentDeliveryNote ? t(locale, 'deliveryNoteSent') : t(locale, 'deliveryNote')}</summary><div className="disclosure-panel"><Field label={t(locale, 'deliveryNote')}><textarea className="form-control textarea-control" value={deliveryNote} onChange={(event) => setDeliveryNote(event.target.value)} maxLength={500} placeholder={t(locale, 'deliveryNoteHint')} /></Field><Button disabled={!deliveryNote.trim() || Boolean(busyAction)} busy={busyAction === 'delivery-note'} busyLabel={t(locale, 'sendingDeliveryNote')} onClick={() => void sendDeliveryNote()}>{t(locale, 'sendDeliveryNote')}</Button></div></details>}
          </section>
            : canNegotiate ? <section className="active-step-card"><span className="step-label">{t(locale, 'offer')}</span>{pendingOffer && <div className="offer-card"><div className="offer-top"><span className="eyebrow">{t(locale, 'offer')}</span><span className="offer-by">{pendingOffer.offeredBy === 'ADMIN' ? t(locale, 'supportTeam') : t(locale, 'you')}</span></div><strong className="offer-equation mono">{formatRateNaira(pendingOffer.unitRateNgn)} × {formatQuantity(data.quantity)} = {formatNaira(pendingOffer.totalNgn)}</strong>{pendingOffer.note && <p>{pendingOffer.note}</p>}{pendingOffer.offeredBy === 'ADMIN' ? <Button busy={busyAction === 'accept'} busyLabel={t(locale, 'accepting')} disabled={busyAction !== ''} onClick={() => void runAction('accept', () => api.customerAcceptOffer(orderCode, token, pendingOffer.id))}>{t(locale, 'acceptOffer')}</Button> : <span className="waiting-pill">{t(locale, 'pendingOffer')}</span>}</div>}
              {canNegotiate && pendingOffer?.offeredBy !== 'CUSTOMER' && <details className="step-disclosure offer-disclosure" open={offerPanelOpen} onToggle={(event) => setOfferPanelOpen((event.currentTarget as HTMLDetailsElement).open)}><summary>{t(locale, 'suggestDifferentRate')}</summary><div className="disclosure-panel"><Field label={t(locale, 'unitRate')}><input className="form-control mono" type="number" min="0.01" step="0.01" inputMode="decimal" value={offerRate} onChange={(event) => setOfferRate(event.target.value)} /></Field><p className="math-preview mono">{offerRate ? `${formatRateNaira(offerRate)} × ${formatQuantity(data.quantity)} = ${formatNaira(Number(offerRate) * Number(data.quantity))}` : '—'}</p><Button variant="outline" busy={busyAction === 'offer'} busyLabel={t(locale, 'sendingOffer')} disabled={!offerRate || Number(offerRate) <= 0 || busyAction !== ''} onClick={() => void runAction('offer', async () => { await api.customerOffer(orderCode, token, offerRate); setOfferRate(''); setOfferPanelOpen(false) })}>{t(locale, 'submitOffer')}</Button></div></details>}
            </section> : <section className="active-step-card"><span className="step-label">{data.sellRateSnapshotNgn ? t(locale, 'lockedPublishedRate') : t(locale, 'nextAction')}</span>{data.sellRateSnapshotNgn && <strong className="step-price mono">{formatRateNaira(data.sellRateSnapshotNgn)} / {data.symbol}</strong>}<p className="field-hint">{data.sellRateSnapshotNgn ? t(locale, 'instructionWait') : actionText}</p></section>}

      {data.type === 'SELL' && data.payoutBank && <section className="payout-bank-card payout-bank-summary"><div className="payout-bank-heading"><div><span className="step-label">{t(locale, 'payoutBankSummary')}</span><h2>{data.payoutBank.bankName}</h2></div>{!isClosed && <Button variant="subtle" className="small-button" onClick={() => { setPayoutBank(data.payoutBank!); setPayoutEditing(true) }}>{t(locale, 'edit')}</Button>}</div><span>{t(locale, 'accountName')}: {data.payoutBank.accountName}</span><span className="mono">{t(locale, 'accountNumber')}: {data.payoutBank.accountNumber}</span>{payoutEditing && !isClosed && <form className="disclosure-panel payout-bank-edit" onSubmit={savePayoutBank}><Field label={t(locale, 'bankName')}><input className="form-control" autoComplete="organization" value={payoutBank.bankName} onChange={(event) => setPayoutBank({ ...payoutBank, bankName: event.target.value })} maxLength={150} required /></Field><Field label={t(locale, 'accountNumber')}><input className="form-control mono" inputMode="numeric" autoComplete="off" value={payoutBank.accountNumber} onChange={(event) => setPayoutBank({ ...payoutBank, accountNumber: event.target.value })} maxLength={50} pattern="[0-9 ]{4,50}" required /></Field><Field label={t(locale, 'accountName')}><input className="form-control" autoComplete="name" value={payoutBank.accountName} onChange={(event) => setPayoutBank({ ...payoutBank, accountName: event.target.value })} maxLength={200} required /></Field>{inlineError === 'payoutBank' && <InlineNotice tone="error">{t(locale, 'payoutBankRequired')}</InlineNotice>}<Button type="submit" disabled={Boolean(busyAction)} busy={busyAction === 'payout-bank'} busyLabel={t(locale, 'saving')}>{t(locale, 'savePayoutBank')}</Button><Button type="button" variant="subtle" className="small-button" onClick={() => { setPayoutEditing(false); setPayoutBank(data.payoutBank!) }}>{t(locale, 'cancel')}</Button></form>}</section>}
      {data.type === 'SELL' && !data.payoutBank && ['INSTRUCTIONS_ASSIGNED', 'INCOMING_VERIFIED'].includes(data.status) && <section className="payout-bank-card payout-bank-form"><span className="step-label">{t(locale, 'payoutBankTitle')}</span><p className="field-hint">{t(locale, 'payoutBankIntro')}</p><form className="disclosure-panel" onSubmit={savePayoutBank}><Field label={t(locale, 'bankName')}><input className="form-control" autoComplete="organization" value={payoutBank.bankName} onChange={(event) => setPayoutBank({ ...payoutBank, bankName: event.target.value })} maxLength={150} required /></Field><Field label={t(locale, 'accountNumber')}><input className="form-control mono" inputMode="numeric" autoComplete="off" value={payoutBank.accountNumber} onChange={(event) => setPayoutBank({ ...payoutBank, accountNumber: event.target.value })} maxLength={50} pattern="[0-9 ]{4,50}" required /></Field><Field label={t(locale, 'accountName')}><input className="form-control" autoComplete="name" value={payoutBank.accountName} onChange={(event) => setPayoutBank({ ...payoutBank, accountName: event.target.value })} maxLength={200} required /></Field>{inlineError === 'payoutBank' && <InlineNotice tone="error">{t(locale, 'payoutBankRequired')}</InlineNotice>}<Button type="submit" disabled={Boolean(busyAction)} busy={busyAction === 'payout-bank'} busyLabel={t(locale, 'saving')}>{t(locale, 'savePayoutBank')}</Button></form></section>}

      {inlineError && <InlineNotice tone={inlineError === 'cold' ? 'warning' : 'error'} onRetry={inlineError === 'cold' ? () => { setInlineError(''); void order.mutate() } : undefined} retryLabel={t(locale, 'retry')}>{inlineError === 'conflict' ? t(locale, 'conflict') : inlineError === 'cold' ? t(locale, 'coldStart') : t(locale, inlineError === 'reference' ? 'errorReference' : inlineError === 'message' ? 'errorRequired' : 'genericError')}</InlineNotice>}
      <section className="chat-card">
        <div className="chat-heading"><h2><span className="chat-heading-icon" aria-hidden="true">◌</span>{t(locale, 'messages')}</h2><span className="live-chip"><i /> {t(locale, 'live')}</span></div>
        {messages.error && <InlineNotice tone="warning" onRetry={() => void messages.mutate()} retryLabel={t(locale, 'retry')}>{t(locale, isColdStart(messages.error) ? 'coldStart' : 'genericError')}</InlineNotice>}
        <div className="chat-log" ref={chatLogRef} aria-live="polite">{chatEvents.map((event) => event.kind === 'offer' ? <OfferEventCard key={event.id} offer={event.offer} quantity={data.quantity} symbol={data.symbol} locale={locale} /> : <MessageBubble key={event.id} message={event.message} locale={locale} theme={theme} />)}{!messages.isLoading && !chatEvents.length && <p className="chat-empty"><span className="chat-empty-icon" aria-hidden="true">◌</span>{t(locale, 'noMessages')}</p>}</div>
        {!isClosed && <div className="chat-composer"><textarea ref={messageInputRef} className="form-control chat-input" rows={1} placeholder={t(locale, 'messagePlaceholder')} value={message} onChange={(event) => { setMessage(event.target.value); event.currentTarget.style.height = 'auto'; event.currentTarget.style.height = `${Math.min(event.currentTarget.scrollHeight, 112)}px` }} maxLength={4000} /><Button className="send-button" aria-label={t(locale, 'send')} disabled={!message.trim() || busyAction !== ''} busy={busyAction === 'TEXT'} busyLabel={t(locale, 'sendingMessage')} onClick={() => void sendMessage('TEXT')}>↑</Button></div>}
      </section>
      {canCancel && <details className="cancel-details"><summary>{t(locale, 'cancelOrder')}</summary><div className="cancel-row"><span>{t(locale, 'cancelConfirm')}</span><Button variant="danger" className="small-button" busy={busyAction === 'cancel'} busyLabel={t(locale, 'cancelling')} onClick={() => void runAction('cancel', () => api.customerCancel(orderCode, token))}>{t(locale, 'cancel')}</Button></div></details>}
    </div>
  )
}

function OfferEventCard({ offer, quantity, symbol, locale }: { offer: CustomerOrderOffer; quantity: string; symbol: string; locale: Locale }) {
  const status = offer.status === 'PENDING' ? t(locale, 'pending') : offer.status === 'ACCEPTED' ? t(locale, 'agreed') : t(locale, 'offerSuperseded')
  const time = new Date(offer.createdAt).toLocaleTimeString(locale === 'ha' ? 'ha-NG' : 'en-NG', { hour: 'numeric', minute: '2-digit' })
  return <article className="offer-event-card"><span className="message-kind-badge">{t(locale, 'offer')} · {offer.offeredBy === 'CUSTOMER' ? t(locale, 'you') : t(locale, 'supportTeam')}</span><strong className="mono">{formatRateNaira(offer.unitRateNgn)} × {formatQuantity(quantity)} {symbol} = {formatNaira(offer.totalNgn)}</strong><span className="offer-event-status">{status}</span>{offer.note && <p>{offer.note}</p>}<time dateTime={offer.createdAt}>{time}</time></article>
}

function MessageBubble({ message, locale, theme }: { message: OrderMessage; locale: Locale; theme: 'light' | 'dark' }) {
  if ((message.message_type === 'OFFICIAL_RECEIPT' || message.messageType === 'OFFICIAL_RECEIPT') && message.receipt_snapshot_json) return <OfficialReceiptCard receipt={message.receipt_snapshot_json} locale={locale} theme={theme} />
  const sender = message.sender === 'ADMIN' ? t(locale, 'supportTeam') : t(locale, message.sender === 'CUSTOMER' ? 'you' : 'system')
  const side = message.sender === 'SYSTEM' ? 'system' : message.sender === 'CUSTOMER' ? 'outgoing' : 'incoming'
  let payout: { kind?: string; bankName?: string; accountNumber?: string; accountName?: string } | null = null
  let destinationNote: string | null = null
  try { const parsed = JSON.parse(message.body); if (parsed?.kind === 'PAYOUT_BANK') payout = parsed; if (parsed?.kind === 'DELIVERY_NOTE' && typeof parsed.note === 'string') destinationNote = parsed.note } catch { /* ordinary text message */ }
  const paymentNote = message.message_type === 'TRANSACTION_REFERENCE' || message.messageType === 'TRANSACTION_REFERENCE'
  const offerEvent = message.message_type === 'OFFER' || message.messageType === 'OFFER'
  const timestamp = message.created_at ?? message.createdAt
  const time = timestamp ? new Date(timestamp).toLocaleTimeString(locale === 'ha' ? 'ha-NG' : 'en-NG', { hour: 'numeric', minute: '2-digit' }) : ''
  return <article className={`chat-bubble bubble-${side}${paymentNote || offerEvent || payout || destinationNote ? ' bubble-event' : ''}`}><small>{sender}</small>{paymentNote && <span className="message-kind-badge">{t(locale, 'sentNotice')} · {t(locale, 'paymentNote')}</span>}{offerEvent && <span className="message-kind-badge offer-badge">{t(locale, 'offer')}</span>}{payout && <><span className="message-kind-badge payout-badge">{t(locale, 'payoutBankBadge')}</span><p>{t(locale, 'bankName')}: {payout.bankName}</p><p>{t(locale, 'accountName')}: {payout.accountName}</p><p className="mono">{t(locale, 'accountNumber')}: {payout.accountNumber}</p><button className="copy-account-button" type="button" onClick={() => void navigator.clipboard.writeText(payout?.accountNumber ?? '')}>{t(locale, 'copyAccountNumber')}</button></>}{destinationNote && <><span className="message-kind-badge">{t(locale, 'deliveryNote')}</span><p>{destinationNote}</p></>}{!payout && !destinationNote && <p>{message.body}</p>}{time && <time dateTime={timestamp}>{time}</time>}</article>
}
