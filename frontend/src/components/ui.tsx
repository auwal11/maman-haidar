import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { BrandMark } from './BrandMark'
import type { Locale } from '../lib/copy'
import { t } from '../lib/copy'
import type { OrderStatus } from '../lib/api'

export type CustomerTab = 'home' | 'buy' | 'sell' | 'track'
export type AdminTab = 'overview' | 'orders' | 'rates' | 'setup'

export function formatNaira(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—'
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return '—'
  return `₦${parsed.toLocaleString('en-NG', { maximumFractionDigits: 2 })}`
}

export function formatRateNaira(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—'
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return '—'
  const hasFraction = String(value).includes('.')
  return `₦${parsed.toLocaleString('en-NG', { minimumFractionDigits: hasFraction ? 2 : 0, maximumFractionDigits: 2 })}`
}

export function formatQuantity(value: string | number): string {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed.toLocaleString('en-NG', { maximumFractionDigits: 8 }) : String(value)
}

export function StatusPill({ status, locale }: { status: OrderStatus; locale: Locale }) {
  return <span className={`status-pill status-${status.toLowerCase()}`}>{t(locale, `status_${status}`)}</span>
}

export function Button({
  children, variant = 'primary', busy = false, busyLabel, state, className = '', disabled, ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'outline' | 'subtle' | 'accent' | 'danger'
  busy?: boolean
  busyLabel?: string
  state?: 'success' | 'error'
}) {
  return (
    <button
      {...props}
      className={`button button-${variant}${busy ? ' is-loading' : ''}${state ? ` is-${state}` : ''}${className ? ` ${className}` : ''}`}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
    >
      {busy && <span className="spinner" aria-hidden="true" />}
      {busy ? busyLabel : children}
    </button>
  )
}

export function Field({
  label, error, hint, children, className = '',
}: { label: string; error?: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <div className={`field ${className}`}>
      <label className="field-label">{label}<span className="field-control">{children}</span></label>
      {error ? <p className="field-error" role="alert">{error}</p> : hint ? <p className="field-hint">{hint}</p> : null}
    </div>
  )
}

export function InlineNotice({ children, tone = 'info', onRetry, retryLabel }: { children: ReactNode; tone?: 'info' | 'warning' | 'error' | 'success'; onRetry?: () => void; retryLabel?: string }) {
  return (
    <div className={`inline-notice notice-${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      <span>{children}</span>
      {onRetry && <button className="notice-retry" type="button" onClick={onRetry}>{retryLabel}</button>}
    </div>
  )
}

export function PageTitle({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return <div className="page-heading"><div><h1 className="page-title">{title}</h1>{subtitle && <p className="page-subtitle">{subtitle}</p>}</div>{action}</div>
}

export function SectionTitle({ title, action }: { title: string; action?: ReactNode }) {
  return <div className="section-title-row"><h2 className="section-title">{title}</h2>{action}</div>
}

export function Header({
  locale, setLocale, theme, toggleTheme, admin = false, onRefresh, refreshing = false,
}: { locale: Locale; setLocale: (locale: Locale) => void; theme: 'light' | 'dark'; toggleTheme: () => void; admin?: boolean; onRefresh?: () => void; refreshing?: boolean }) {
  return (
    <header className={`topbar${admin ? ' topbar-admin' : ''}`}>
      <a className="brand" href={admin ? '/admin' : '/'} aria-label="MAMAN HAIDAR">
        <BrandMark />
        <span className="brand-lockup"><strong>MAMAN HAIDAR</strong><small>{admin ? t(locale, 'overview') : t(locale, 'tagline')}</small></span>
      </a>
      <div className="header-actions">
        {onRefresh && <button className={`icon-button${refreshing ? ' is-loading' : ''}`} type="button" aria-label={t(locale, 'refresh')} onClick={onRefresh} disabled={refreshing}>↻</button>}
        <div className="locale-switch" role="group" aria-label={t(locale, 'language')}>
          <button type="button" className={locale === 'en' ? 'selected' : ''} aria-pressed={locale === 'en'} onClick={() => setLocale('en')}>EN</button>
          <span aria-hidden="true">|</span>
          <button type="button" className={locale === 'ha' ? 'selected' : ''} aria-pressed={locale === 'ha'} onClick={() => setLocale('ha')}>HA</button>
        </div>
        {admin && <a className="role-switch" href="/">{t(locale, 'customerPortal')}</a>}
        <button className="icon-button theme-button" type="button" aria-label={`${t(locale, 'theme')}: ${t(locale, theme)}`} aria-pressed={theme === 'dark'} onClick={toggleTheme}>{theme === 'dark' ? '☼' : '◐'}</button>
      </div>
    </header>
  )
}

const customerNav: CustomerTab[] = ['home', 'buy', 'sell', 'track']
const adminNav: AdminTab[] = ['overview', 'orders', 'rates', 'setup']

export function BottomNav({
  current, onChange, locale, admin = false, badgeCount = 0,
}: { current: CustomerTab | AdminTab; onChange: (tab: CustomerTab | AdminTab) => void; locale: Locale; admin?: boolean; badgeCount?: number }) {
  const tabs = admin ? adminNav : customerNav
  return (
    <nav className={`bottom-nav${admin ? ' bottom-nav-admin' : ''}`} aria-label={t(locale, 'navigation')}>
      {tabs.map((tab) => (
        <button key={tab} className={`nav-item${current === tab ? ' active' : ''}`} type="button" aria-current={current === tab ? 'page' : undefined} onClick={() => onChange(tab)}>
          <span className="nav-icon" aria-hidden="true">{navIcon(tab)}</span>
          <span>{t(locale, tab)}</span>
          {((admin && tab === 'orders') || (!admin && tab === 'track')) && badgeCount > 0 && <span className="nav-badge">{badgeCount > 99 ? '99+' : badgeCount}</span>}
        </button>
      ))}
    </nav>
  )
}

function navIcon(tab: CustomerTab | AdminTab): string {
  const icons: Record<CustomerTab | AdminTab, string> = { home: '⌂', buy: '↑', sell: '↓', track: '▢', overview: '▦', orders: '▤', rates: '◇', setup: '⚙' }
  return icons[tab]
}

export function BottomSheet({ title, subtitle, onClose, children, footer, locale }: { title: string; subtitle?: string; onClose: () => void; children: ReactNode; footer?: ReactNode; locale: Locale }) {
  return (
    <div className="sheet-layer" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="bottom-sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="sheet-handle" />
        <header className="sheet-header"><div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div><button className="icon-button" type="button" aria-label={t(locale, 'close')} onClick={onClose}>×</button></header>
        <div className="sheet-content">{children}</div>
        {footer && <footer className="sheet-footer">{footer}</footer>}
      </section>
    </div>
  )
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <div className="empty-state">{children}</div>
}
