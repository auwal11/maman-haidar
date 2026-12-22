import { useCallback, useEffect, useState, type FormEvent } from 'react'
import useSWR from 'swr'
import { ApiError, api, getTrackedOrders, isColdStart, removeTrackedOrder, saveTrackedOrder, shouldPauseChatPolling, type CustomerOrderSummary, type OrderMessage, type OrderStatus, type OrderType, type PublicAsset, type TrackedOrder } from '../lib/api'
import { t, type Locale } from '../lib/copy'
import { BottomNav, Button, EmptyState, Field, Header, InlineNotice, PageTitle, SectionTitle, StatusPill, formatNaira, formatQuantity, formatRateNaira, type CustomerTab } from './ui'

export function CustomerExperience({ locale, setLocale, theme, toggleTheme }: { locale: Locale; setLocale: (locale: Locale) => void; theme: 'light' | 'dark'; toggleTheme: () => void }) {
  const [tab, setTab] = useState<CustomerTab>('home')
  const [sellSymbol, setSellSymbol] = useState('')
  const [created, setCreated] = useState<{ order: CustomerOrderSummary; token: string } | null>(null)
  const [activeOrderCode, setActiveOrderCode] = useState(() => getTrackedOrders()[0]?.orderCode ?? '')
  const [accessToken, setAccessToken] = useState(() => getTrackedOrders()[0]?.customerToken ?? '')
  const [savedOrders, setSavedOrders] = useState<TrackedOrder[]>(() => getTrackedOrders())
  const updateSavedOrderStatus = useCallback((code: string, status: OrderStatus) => {
    const saved = getTrackedOrders().find((order) => order.orderCode === code)
    if (saved && saved.status !== status) { saveTrackedOrder({ ...saved, status }); setSavedOrders(getTrackedOrders()) }
  }, [])
  const [lookupCode, setLookupCode] = useState('')
  const [lookupPhone, setLookupPhone] = useState('')
  const [lookupError, setLookupError] = useState('')
  const assets = useSWR('public-assets', api.publicAssets, { revalidateOnFocus: true, shouldRetryOnError: false })
  const settings = useSWR('public-settings', api.publicSettings, { revalidateOnFocus: false, shouldRetryOnError: false })
  const list = assets.data?.assets ?? []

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
      setAccessToken(found.accessToken)
      setActiveOrderCode(code)
    } catch (error) {
      setLookupError(isColdStart(error) ? 'cold' : 'not-found')
    }
  }

  function openCreatedOrder() {
    if (!created) return
    setAccessToken(created.token)
    setActiveOrderCode(created.order.orderCode)
    setSavedOrders(getTrackedOrders())
    setLookupCode(created.order.orderCode)
    setLookupPhone('')
    setTab('track')
  }

  return (
    <div className="app-shell">
      <Header locale={locale} setLocale={setLocale} theme={theme} toggleTheme={toggleTheme} />
      <main className="page-content" key={tab}>
        {tab === 'home' && <Home locale={locale} assets={list} loading={assets.isLoading} error={assets.error} retry={() => void assets.mutate()} supportUrl={settings.data?.whatsappSupportUrl ?? null} openBuy={() => { setCreated(null); setTab('buy') }} openSell={openSell} openTrack={() => setTab('track')} />}
        {tab === 'buy' && <OrderForm type="BUY" assets={list} loadingAssets={assets.isLoading} created={created?.order.type === 'BUY' ? created : null} locale={locale} supportUrl={settings.data?.whatsappSupportUrl ?? null} onCreated={(value) => { setCreated(value); setAccessToken(value.token); setActiveOrderCode(value.order.orderCode); setSavedOrders(getTrackedOrders()); setTab('track') }} openChat={openCreatedOrder} />}
        {tab === 'sell' && <OrderForm type="SELL" assets={list} loadingAssets={assets.isLoading} initialSymbol={sellSymbol} created={created?.order.type === 'SELL' ? created : null} locale={locale} supportUrl={settings.data?.whatsappSupportUrl ?? null} onCreated={(value) => { setCreated(value); setAccessToken(value.token); setActiveOrderCode(value.order.orderCode); setSavedOrders(getTrackedOrders()); setTab('track') }} openChat={openCreatedOrder} />}
        {tab === 'track' && created && <CreatedCard created={created} locale={locale} supportUrl={settings.data?.whatsappSupportUrl ?? null} openChat={openCreatedOrder} />}
        {tab === 'track' && <TrackPage locale={locale} lookupCode={lookupCode} setLookupCode={setLookupCode} lookupPhone={lookupPhone} setLookupPhone={setLookupPhone} lookupOrder={lookupOrder} lookupError={lookupError} activeOrderCode={activeOrderCode} accessToken={accessToken} savedOrders={savedOrders} selectOrder={(saved) => { setAccessToken(saved.customerToken); setActiveOrderCode(saved.orderCode) }} onRemove={(code) => { removeTrackedOrder(code); setSavedOrders(getTrackedOrders()) }} onStatusChange={updateSavedOrderStatus} supportUrl={settings.data?.whatsappSupportUrl ?? null} />}
      </main>
      <BottomNav current={tab} onChange={(next) => { setTab(next as CustomerTab); if (next !== 'buy' && next !== 'sell') setCreated(null) }} locale={locale} badgeCount={savedOrders.filter((order) => !['COMPLETED', 'CANCELLED'].includes(order.status ?? 'NEW')).length} />
    </div>
  )
}

function whatsappOrderLink(supportUrl: string | null, order: Pick<CustomerOrderSummary, 'orderCode' | 'type' | 'symbol' | 'quantity'>, token?: string) {
  const digits = supportUrl ? new URL(supportUrl).pathname.replace(/\D/g, '') : ''
  if (!digits) return null
  const text = [`Order ID: ${order.orderCode}`, `Type: ${order.type}`, token ? `Token: ${token}` : `Token: ${order.symbol}`, `Quantity: ${order.quantity}`].join('\n')
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`
}

function Home({ locale, assets, loading, error, retry, supportUrl, openBuy, openSell, openTrack }: {
  locale: Locale; assets: PublicAsset[]; loading: boolean; error?: Error; retry: () => void; supportUrl: string | null; openBuy: () => void; openSell: (symbol?: string) => void; openTrack: () => void
}) {
  const marketAssets = assets.filter((asset) => asset.homepageMarket)
  return (
    <div className="home-view">
      <section className="hero-block">
        <p className="eyebrow"><span className="live-dot" />{t(locale, 'tagline')}</p>
        <h1>{t(locale, 'exchange')}</h1>
        <p className="hero-copy">{t(locale, 'heroBody')}</p>
        <div className="hero-actions">
          <Button onClick={openBuy}>{t(locale, 'startBuy')}<span aria-hidden="true">→</span></Button>
          <Button variant="outline" onClick={() => openSell()}>{t(locale, 'startSell')}<span aria-hidden="true">→</span></Button>
        </div>
        <Button variant="subtle" className="track-cta" onClick={openTrack}>{t(locale, 'trackOrder')}<span aria-hidden="true">→</span></Button>
      </section>

      <section className="home-section">
        <div className="market-heading"><div><p className="eyebrow">MAMAN HAIDAR</p><SectionTitle title={t(locale, 'market')} /></div><span className="api-indicator"><i /> Live</span></div>
        <p className="section-note">{t(locale, 'marketNote')}</p>
        {loading ? <div className="empty-state" role="status">{locale === 'en' ? 'Loading live rates…' : 'Ana loda farashin yanzu…'}</div>
          : error ? <InlineNotice tone="warning" onRetry={retry} retryLabel={t(locale, 'retry')}>{isColdStart(error) ? t(locale, 'coldStart') : t(locale, 'genericError')}</InlineNotice>
            : marketAssets.length ? <ul className="market-list">{marketAssets.map((asset) => <li key={asset.symbol}><button className="market-row" type="button" onClick={() => openSell(asset.symbol)}><span className="token-mark">{asset.symbol.slice(0, 3)}</span><span className="market-token"><strong>{asset.symbol}</strong><small>{asset.name}</small></span><span className="market-price">{asset.sellRateNgn ? <><strong className="mono">{formatRateNaira(asset.sellRateNgn)}</strong><small>/ {asset.symbol}</small></> : <span className="ask-chip">{t(locale, 'askBefore')}</span>}</span><span className="row-arrow" aria-hidden="true">→</span></button></li>)}</ul>
              : <EmptyState>{t(locale, 'noRates')}</EmptyState>}
      </section>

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

      {supportUrl && <a className="support-link" href={supportUrl} target="_blank" rel="noreferrer"><span>{t(locale, 'support')}</span><span aria-hidden="true">↗</span></a>}
      <footer className="site-footer"><span>MAMAN HAIDAR</span><span>{t(locale, 'tagline')}</span><a className="footer-admin-link" href="/admin">{t(locale, 'adminPortal')}</a></footer>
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
      onCreated({ order: { ...result.order, agreedUnitRateNgn: null, agreedTotalNgn: null, pendingOffer: null, requiredNextAction: 'WAIT_FOR_QUOTE', instructions: null, createdAt, updatedAt: createdAt }, token: result.accessToken })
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
      {whatsappOrderLink(supportUrl, created.order, created.order.symbol) && <a className="button button-outline whatsapp-action" href={whatsappOrderLink(supportUrl, created.order, created.order.symbol) ?? undefined} target="_blank" rel="noreferrer">{t(locale, 'chatAdminWhatsapp')}<span aria-hidden="true">↗</span></a>}
      <Button onClick={openChat}>{t(locale, 'openChat')}<span aria-hidden="true">→</span></Button>
    </section>
  )
}

function TrackPage({ locale, lookupCode, setLookupCode, lookupPhone, setLookupPhone, lookupOrder, lookupError, activeOrderCode, accessToken, savedOrders, selectOrder, onRemove, onStatusChange, supportUrl }: {
  locale: Locale; lookupCode: string; setLookupCode: (value: string) => void; lookupPhone: string; setLookupPhone: (value: string) => void; lookupOrder: () => Promise<void>; lookupError: string; activeOrderCode: string; accessToken: string; savedOrders: TrackedOrder[]; selectOrder: (order: TrackedOrder) => void; onRemove: (code: string) => void; onStatusChange: (code: string, status: OrderStatus) => void; supportUrl: string | null
}) {
  const [busy, setBusy] = useState(false)
  const [showLookup, setShowLookup] = useState(false)
  async function submitLookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    try { await lookupOrder() } finally { setBusy(false) }
  }
  return (
    <section className="track-view">
      <PageTitle title={t(locale, 'trackTitle')} subtitle={t(locale, 'trackBody')} />
      <section className="saved-orders-section"><SectionTitle title={t(locale, 'myOrders')} action={<span className="count-badge mono">{savedOrders.length}</span>} />
        {savedOrders.length ? <div className="saved-orders-list">{savedOrders.map((saved) => <SavedOrderCard key={saved.orderCode} saved={saved} locale={locale} active={activeOrderCode === saved.orderCode} onSelect={() => selectOrder(saved)} onRemove={onRemove} onStatusChange={onStatusChange} />)}</div> : <EmptyState>{t(locale, 'noSavedOrders')}</EmptyState>}
      </section>
      <details className="lookup-disclosure" open={showLookup} onToggle={(event) => setShowLookup((event.currentTarget as HTMLDetailsElement).open)}><summary>{t(locale, 'findAnotherOrder')}</summary>
        <form className="lookup-card" onSubmit={submitLookup} noValidate>
          <Field label={t(locale, 'orderCode')}><input className="form-control mono" value={lookupCode} placeholder="MH-2026-XXXXXXXX" onChange={(event) => setLookupCode(event.target.value.toUpperCase())} autoCapitalize="characters" /></Field>
          <Field label={t(locale, 'whatsapp')}><input className="form-control mono" type="tel" inputMode="tel" autoComplete="tel" placeholder="+234 801 234 5678" value={lookupPhone} onChange={(event) => setLookupPhone(event.target.value)} /></Field>
          {lookupError && <InlineNotice tone={lookupError === 'cold' ? 'warning' : 'error'} onRetry={lookupError === 'cold' ? () => void lookupOrder() : undefined} retryLabel={t(locale, 'retry')}>{t(locale, lookupError === 'cold' ? 'coldStart' : 'invalidOrder')}</InlineNotice>}
          <Button type="submit" busy={busy} busyLabel={t(locale, 'lookupLoading')}>{t(locale, 'lookup')}<span aria-hidden="true">→</span></Button>
        </form>
      </details>
      {activeOrderCode && accessToken && <OrderChat key={activeOrderCode} orderCode={activeOrderCode} token={accessToken} locale={locale} supportUrl={supportUrl} onStatusChange={onStatusChange} />}
    </section>
  )
}

function SavedOrderCard({ saved, locale, active, onSelect, onRemove, onStatusChange }: { saved: TrackedOrder; locale: Locale; active: boolean; onSelect: () => void; onRemove: (code: string) => void; onStatusChange: (code: string, status: OrderStatus) => void }) {
  const detail = useSWR(`saved-order:${saved.orderCode}`, () => api.customerOrder(saved.orderCode, saved.customerToken), { refreshInterval: 0, isPaused: shouldPauseChatPolling, revalidateOnFocus: true, shouldRetryOnError: false })
  useEffect(() => { if (detail.data?.order.status) onStatusChange(saved.orderCode, detail.data.order.status) }, [detail.data?.order.status, onStatusChange, saved.orderCode])
  const status = detail.data?.order.status ?? saved.status ?? 'NEW'
  const terminal = status === 'COMPLETED' || status === 'CANCELLED'
  return <article className={`saved-order-card${active ? ' selected' : ''}`}><button type="button" className="saved-order-open" onClick={onSelect}><span className="saved-order-main"><strong className="mono">{saved.orderCode}</strong><StatusPill status={status} locale={locale} /></span><span className="saved-order-meta">{saved.type} · {formatQuantity(saved.quantity)} {saved.symbol} · {t(locale, 'token')}: {saved.customerToken.slice(0, 14)}…</span></button>{terminal && <button className="remove-order-button" type="button" onClick={() => onRemove(saved.orderCode)}>{t(locale, 'removeThisDevice')}</button>}</article>
}

function OrderChat({ orderCode, token, locale, supportUrl, onStatusChange }: { orderCode: string; token: string; locale: Locale; supportUrl: string | null; onStatusChange: (code: string, status: OrderStatus) => void }) {
  const [message, setMessage] = useState('')
  const [reference, setReference] = useState('')
  const [payoutBank, setPayoutBank] = useState({ bankName: '', accountNumber: '', accountName: '' })
  const [offerRate, setOfferRate] = useState('')
  const [inlineError, setInlineError] = useState('')
  const [busyAction, setBusyAction] = useState('')
  const [confirmCancel, setConfirmCancel] = useState(false)
  const [actionSuccess, setActionSuccess] = useState('')
  const order = useSWR(`customer-order:${orderCode}`, () => api.customerOrder(orderCode, token), { refreshInterval: 2500, isPaused: shouldPauseChatPolling, revalidateOnFocus: true, shouldRetryOnError: false })
  const messages = useSWR(`customer-messages:${orderCode}`, () => api.customerMessages(orderCode, token), { refreshInterval: 2500, isPaused: shouldPauseChatPolling, revalidateOnFocus: true, shouldRetryOnError: false })
  const data = order.data?.order
  useEffect(() => { if (data?.status) onStatusChange(orderCode, data.status) }, [data?.status, onStatusChange, orderCode])

  async function runAction(key: string, action: () => Promise<unknown>) {
    setBusyAction(key); setInlineError(''); setActionSuccess('')
    try {
      await action()
      setActionSuccess(key)
      await Promise.all([order.mutate(), messages.mutate()])
      window.setTimeout(() => setActionSuccess(''), 1600)
    } catch (error) {
      setInlineError(error instanceof Error && 'status' in error && (error as { status: number }).status === 409 ? 'conflict' : isColdStart(error) ? 'cold' : 'error')
    } finally { setBusyAction('') }
  }

  async function sendMessage(type: 'TEXT' | 'TRANSACTION_REFERENCE' | 'PAYOUT_BANK') {
    const body = type === 'TEXT' ? message.trim() : type === 'TRANSACTION_REFERENCE' ? reference.trim() : JSON.stringify({ kind: 'PAYOUT_BANK', ...payoutBank })
    if (type === 'PAYOUT_BANK' && (!payoutBank.bankName.trim() || payoutBank.accountNumber.replace(/\D/g, '').length < 10 || !payoutBank.accountName.trim())) { setInlineError('payoutBank'); return }
    if (!body) { setInlineError(type === 'TEXT' ? 'message' : 'reference'); return }
    await runAction(type, async () => {
      await api.customerMessage(orderCode, token, body, type === 'PAYOUT_BANK' ? 'TEXT' : type)
      if (type === 'TEXT') setMessage(''); else if (type === 'TRANSACTION_REFERENCE') setReference(''); else setPayoutBank({ bankName: '', accountNumber: '', accountName: '' })
    })
  }

  if (order.isLoading || !data) {
    if (order.error) return <InlineNotice tone={isColdStart(order.error) ? 'warning' : 'error'} onRetry={() => void order.mutate()} retryLabel={t(locale, 'retry')}>{t(locale, isColdStart(order.error) ? 'coldStart' : 'unauthorized')}</InlineNotice>
    return <div className="empty-state" role="status">{locale === 'en' ? 'Loading your order…' : 'Ana loda odarka…'}</div>
  }
  const pendingOffer = data.pendingOffer
  const canCancel = data.status === 'NEW' || data.status === 'QUOTED'
  const canNegotiate = ['NEW', 'QUOTED'].includes(data.status) && (data.type === 'BUY' || data.sellRateSnapshotNgn === null)
  const isClosed = ['CANCELLED', 'COMPLETED'].includes(data.status)
  const actionText = data.requiredNextAction ? t(locale, `next_${data.requiredNextAction}` as never) : t(locale, 'instructionWait')

  return (
    <div className="order-chat-view">
      <section className="order-summary-card">
        <div className="order-summary-heading"><div><small>{t(locale, 'orderId')}</small><strong className="mono">{data.orderCode}</strong></div><StatusPill status={data.status} locale={locale} /></div>
        <div className="order-stats"><div><dt>{t(locale, 'token')}</dt><dd className="mono">{formatQuantity(data.quantity)} {data.symbol}</dd></div><div><dt>{t(locale, 'nextAction')}</dt><dd>{actionText}</dd></div></div>
        {data.status !== 'CANCELLED' && <ol className="order-stage-track" aria-label={locale === 'en' ? 'Order progress' : 'Ci gaban oda'}>{(['submitted', 'chatStage', 'agreedStage', 'verifyStage', 'doneStage'] as const).map((stage, index) => {
          const activeStage = data.status === 'NEW' ? 0 : data.status === 'QUOTED' ? 1 : data.status === 'PRICE_AGREED' ? 2 : data.status === 'INSTRUCTIONS_ASSIGNED' || data.status === 'INCOMING_VERIFIED' ? 3 : 4
          return <li className={index <= activeStage ? 'reached' : ''} aria-current={index === activeStage ? 'step' : undefined} key={stage}><span>{index + 1}</span><small>{t(locale, stage)}</small></li>
        })}</ol>}
        {data.sellRateSnapshotNgn && <span className="locked-rate-badge">{t(locale, 'lockedPublishedRate')}: {formatRateNaira(data.sellRateSnapshotNgn)} / {data.symbol}</span>}
        {data.sellRateSnapshotNgn && <div className="snapshot-row"><span>{t(locale, 'initialEstimate')}</span><strong className="mono">{formatNaira(data.initialEstimatedTotalNgn)} <small>({formatRateNaira(data.sellRateSnapshotNgn)} / {data.symbol})</small></strong></div>}
        {data.agreedTotalNgn && <div className="locked-row"><span>{t(locale, 'lockedTerms')}</span><strong className="mono math-equation">{formatRateNaira(data.agreedUnitRateNgn)} × {formatQuantity(data.quantity)} = {formatNaira(data.agreedTotalNgn)}</strong><small>{t(locale, 'lockedTermsNote')}</small></div>}
        {data.status === 'PRICE_AGREED' && <InlineNotice tone="warning">{t(locale, 'cancelBlocked')}</InlineNotice>}
      </section>

      {data.instructions && <section className={`instruction-card${data.status === 'COMPLETED' ? ' historical-record' : ''}`}>
        {data.status === 'COMPLETED' && <span className="history-label">{t(locale, 'historicalRecord')}</span>}
        <p className="eyebrow">{data.type === 'SELL' ? t(locale, 'wallet') : t(locale, 'bank')}</p>
        {data.type === 'SELL' && 'wallet' in data.instructions ? <><h2>{data.instructions.wallet.label}</h2><p className="address-value mono">{data.instructions.wallet.address}</p>{data.status !== 'COMPLETED' && <Button variant="outline" className="small-button" onClick={() => void navigator.clipboard.writeText(data.instructions && 'wallet' in data.instructions ? data.instructions.wallet.address : '')}>{t(locale, 'copyDetails')}</Button>}</> : data.type === 'BUY' && 'bankAccount' in data.instructions ? <><h2>{data.instructions.bankAccount.bankName}</h2><p>{t(locale, 'accountName')}: {data.instructions.bankAccount.accountName}</p><p className="address-value mono">{data.instructions.bankAccount.accountNumber}</p>{data.status !== 'COMPLETED' && <Button variant="outline" className="small-button" onClick={() => void navigator.clipboard.writeText(data.instructions && 'bankAccount' in data.instructions ? data.instructions.bankAccount.accountNumber : '')}>{t(locale, 'copyDetails')}</Button>}</> : null}
        {!['INCOMING_VERIFIED', 'COMPLETED', 'CANCELLED'].includes(data.status) && <div className="reference-form"><Field label={t(locale, 'sendReference')}><textarea className="form-control textarea-control" placeholder={t(locale, 'referencePlaceholder')} value={reference} onChange={(event) => setReference(event.target.value)} maxLength={2000} /></Field><p className="field-hint">{t(locale, 'referenceNotice')}</p>{actionSuccess === 'TRANSACTION_REFERENCE' && <p className="note-sent" role="status">{t(locale, 'noteSent')}</p>}<Button busy={busyAction === 'TRANSACTION_REFERENCE'} busyLabel={t(locale, 'sendingNote')} state={actionSuccess === 'TRANSACTION_REFERENCE' ? 'success' : undefined} onClick={() => void sendMessage('TRANSACTION_REFERENCE')}>{t(locale, 'submitReference')}</Button></div>}
      </section>}
      {whatsappOrderLink(supportUrl, data, data.symbol) && <a className="button button-outline whatsapp-action" href={whatsappOrderLink(supportUrl, data, data.symbol) ?? undefined} target="_blank" rel="noreferrer">{t(locale, 'chatAdminWhatsapp')}<span aria-hidden="true">↗</span></a>}
      {!data.instructions && <InlineNotice tone="info">{t(locale, 'instructionWait')}</InlineNotice>}

      {pendingOffer && (data.type === 'BUY' || data.sellRateSnapshotNgn === null) && <section className="offer-card"><div className="offer-top"><span className="eyebrow">{t(locale, 'offer')}</span><span className="offer-by">{pendingOffer.offeredBy === 'ADMIN' ? (locale === 'en' ? 'MAMAN HAIDAR' : 'MAMAN HAIDAR') : t(locale, 'pending')}</span></div><strong className="offer-equation mono">{formatRateNaira(pendingOffer.unitRateNgn)} × {formatQuantity(data.quantity)} = {formatNaira(pendingOffer.totalNgn)}</strong>{pendingOffer.note && <p>{pendingOffer.note}</p>}{pendingOffer.offeredBy === 'ADMIN' && <Button busy={busyAction === 'accept'} busyLabel={t(locale, 'updateOrder')} state={actionSuccess === 'accept' ? 'success' : undefined} disabled={busyAction !== ''} onClick={() => void runAction('accept', () => api.customerAcceptOffer(orderCode, token, pendingOffer.id))}>{t(locale, 'acceptOffer')}<span aria-hidden="true">→</span></Button>}{pendingOffer.offeredBy === 'CUSTOMER' && <p className="field-hint">{t(locale, 'pendingOffer')}</p>}</section>}

      {canNegotiate && <section className="offer-form-card"><SectionTitle title={t(locale, 'makeOffer')} /><Field label={t(locale, 'unitRate')}><input className="form-control mono" type="number" min="0.01" step="0.01" inputMode="decimal" value={offerRate} onChange={(event) => setOfferRate(event.target.value)} /></Field><p className="math-preview mono">{offerRate ? `${formatRateNaira(offerRate)} × ${formatQuantity(data.quantity)} = ${formatNaira(Number(offerRate) * Number(data.quantity))}` : '—'}</p><Button variant="outline" busy={busyAction === 'offer'} busyLabel={t(locale, 'updateOrder')} state={actionSuccess === 'offer' ? 'success' : undefined} disabled={!offerRate || Number(offerRate) <= 0 || busyAction !== ''} onClick={() => void runAction('offer', () => api.customerOffer(orderCode, token, offerRate))}>{t(locale, 'submitOffer')}<span aria-hidden="true">→</span></Button></section>}

      {data.type === 'SELL' && ['PRICE_AGREED', 'INSTRUCTIONS_ASSIGNED'].includes(data.status) && <section className="payout-bank-card"><SectionTitle title={t(locale, 'payoutBankTitle')} /><Field label={t(locale, 'bankName')}><input className="form-control" value={payoutBank.bankName} onChange={(event) => setPayoutBank({ ...payoutBank, bankName: event.target.value })} maxLength={100} /></Field><Field label={t(locale, 'accountNumber')}><input className="form-control mono" inputMode="numeric" value={payoutBank.accountNumber} onChange={(event) => setPayoutBank({ ...payoutBank, accountNumber: event.target.value })} maxLength={40} /></Field><Field label={t(locale, 'accountName')}><input className="form-control" value={payoutBank.accountName} onChange={(event) => setPayoutBank({ ...payoutBank, accountName: event.target.value })} maxLength={150} /></Field>{inlineError === 'payoutBank' && <InlineNotice tone="error">{t(locale, 'payoutBankRequired')}</InlineNotice>}<Button disabled={Boolean(busyAction)} busy={busyAction === 'PAYOUT_BANK'} busyLabel={t(locale, 'sendingNote')} onClick={() => void sendMessage('PAYOUT_BANK')}>{t(locale, 'sendPayoutBank')}</Button></section>}
      <section className="chat-card">
        <div className="chat-heading"><div><p className="eyebrow">{t(locale, 'officialHistory')}</p><h2>{t(locale, 'conversation')}</h2></div><span className="live-chip"><i /> {t(locale, 'live')}</span></div>
        {messages.error && <InlineNotice tone="warning" onRetry={() => void messages.mutate()} retryLabel={t(locale, 'retry')}>{t(locale, isColdStart(messages.error) ? 'coldStart' : 'genericError')}</InlineNotice>}
        <div className="chat-log" aria-live="polite">{(messages.data?.messages ?? []).map((entry) => <MessageBubble key={entry.id} message={entry} locale={locale} />)}{!messages.isLoading && !messages.data?.messages.length && <p className="chat-empty">{t(locale, 'noMessages')}</p>}</div>
        {inlineError && <InlineNotice tone={inlineError === 'cold' ? 'warning' : 'error'} onRetry={inlineError === 'cold' ? () => { setInlineError(''); void order.mutate() } : undefined} retryLabel={t(locale, 'retry')}>{inlineError === 'conflict' ? t(locale, 'conflict') : inlineError === 'cold' ? t(locale, 'coldStart') : t(locale, inlineError === 'reference' ? 'errorReference' : inlineError === 'message' ? 'errorRequired' : 'genericError')}</InlineNotice>}
        {!isClosed && <div className="chat-composer"><textarea className="form-control chat-input" rows={2} placeholder={t(locale, 'messagePlaceholder')} value={message} onChange={(event) => setMessage(event.target.value)} maxLength={4000} /><Button className="send-button" disabled={!message.trim() || busyAction !== ''} busy={busyAction === 'TEXT'} busyLabel={t(locale, 'updateOrder')} state={actionSuccess === 'TEXT' ? 'success' : undefined} onClick={() => void sendMessage('TEXT')}>{t(locale, 'send')}</Button></div>}
      </section>
      {canCancel && <div className="cancel-row">{confirmCancel ? <><span>{t(locale, 'cancelConfirm')}</span><Button variant="danger" className="small-button" busy={busyAction === 'cancel'} busyLabel={t(locale, 'updateOrder')} onClick={() => void runAction('cancel', () => api.customerCancel(orderCode, token))}>{t(locale, 'cancel')}</Button><Button variant="subtle" className="small-button" onClick={() => setConfirmCancel(false)}>{t(locale, 'keepOrder')}</Button></> : <Button variant="subtle" className="cancel-trigger" onClick={() => setConfirmCancel(true)}>{t(locale, 'cancelOrder')}</Button>}</div>}
    </div>
  )
}

function MessageBubble({ message, locale }: { message: OrderMessage; locale: Locale }) {
  const kind = message.sender.toLowerCase()
  const sender = message.sender === 'ADMIN' ? 'MAMAN HAIDAR' : t(locale, message.sender === 'CUSTOMER' ? 'you' : 'system')
  let payout: { kind?: string; bankName?: string; accountNumber?: string; accountName?: string } | null = null
  try { const parsed = JSON.parse(message.body); if (parsed?.kind === 'PAYOUT_BANK') payout = parsed } catch { /* ordinary text message */ }
  const paymentNote = message.message_type === 'TRANSACTION_REFERENCE' || message.messageType === 'TRANSACTION_REFERENCE'
  return <div className={`chat-bubble bubble-${kind}`}><small>{sender}</small>{paymentNote && <span className="message-kind-badge">{t(locale, 'sentNotice')} · {t(locale, 'paymentNote')}</span>}{payout && <><span className="message-kind-badge payout-badge">{t(locale, 'payoutBankBadge')}</span><p>{t(locale, 'bankName')}: {payout.bankName}</p><p>{t(locale, 'accountName')}: {payout.accountName}</p><p className="mono">{t(locale, 'accountNumber')}: {payout.accountNumber}</p><button className="copy-account-button" type="button" onClick={() => void navigator.clipboard.writeText(payout?.accountNumber ?? '')}>{t(locale, 'copyAccountNumber')}</button></>}{!payout && <p>{message.body}</p>}</div>
}
