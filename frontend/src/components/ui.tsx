import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { BrandMark } from './BrandMark'
import type { Locale } from '../lib/copy'
import { t } from '../lib/copy'
import type { OrderStatus } from '../lib/api'

export type CustomerTab = 'home' | 'buy' | 'sell' | 'track'
export type AdminTab = 'overview' | 'orders' | 'rates' | 'notices' | 'setup'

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
  locale, setLocale, theme, themeMode = 'auto', toggleTheme, resetThemeToAuto, admin = false, onRefresh, refreshing = false,
}: { locale: Locale; setLocale: (locale: Locale) => void; theme: 'light' | 'dark'; themeMode?: 'auto' | 'light' | 'dark'; toggleTheme: () => void; resetThemeToAuto?: () => void; admin?: boolean; onRefresh?: () => void; refreshing?: boolean }) {
  return (
    <header className={`topbar${admin ? ' topbar-admin' : ''}`}>
      <a className="brand" href={admin ? '/admin' : '/'} aria-label="MAMAN HAIDAR">
        <BrandMark />
        <span className="brand-lockup"><strong>MAMAN HAIDAR</strong><small>{t(locale, 'tagline')}</small></span>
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
        {themeMode !== 'auto' && resetThemeToAuto && <button className="theme-auto" type="button" aria-label="Use automatic theme schedule" title="Return to automatic theme schedule" onClick={resetThemeToAuto}>Auto</button>}
      </div>
    </header>
  )
}

const customerNav: CustomerTab[] = ['home', 'buy', 'sell', 'track']
const adminNav: AdminTab[] = ['overview', 'orders', 'rates', 'notices', 'setup']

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
          {((admin && (tab === 'orders' || tab === 'notices')) || (!admin && tab === 'track')) && badgeCount > 0 && <span className="nav-badge">{badgeCount > 99 ? '99+' : badgeCount}</span>}
        </button>
      ))}
    </nav>
  )
}

function navIcon(tab: CustomerTab | AdminTab): string {
  const icons: Record<CustomerTab | AdminTab, string> = { home: '⌂', buy: '↑', sell: '↓', track: '▢', overview: '▦', orders: '▤', rates: '◇', notices: '◉', setup: '⚙' }
  return icons[tab]
}

export function BottomSheet({ title, subtitle, onClose, children, footer, locale, headerActions }: { title: string; subtitle?: string; onClose: () => void; children: ReactNode; footer?: ReactNode; locale: Locale; headerActions?: ReactNode }) {
  return (
    <div className="sheet-layer" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="bottom-sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="sheet-handle" />
        <header className="sheet-header"><div className="sheet-title"><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div><div className="sheet-header-actions">{headerActions}<button className="icon-button" type="button" aria-label={t(locale, 'close')} onClick={onClose}>×</button></div></header>
        <div className="sheet-content">{children}</div>
        {footer && <footer className="sheet-footer">{footer}</footer>}
      </section>
    </div>
  )
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <div className="empty-state">{children}</div>
}

export function WhatsAppIcon() {
  return <svg className="whatsapp-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M20.52 3.48A11.87 11.87 0 0 0 12.08 0C5.52 0 .18 5.34.18 11.9c0 2.1.55 4.15 1.6 5.96L.08 24l6.28-1.65a11.9 11.9 0 0 0 5.7 1.45h.01c6.56 0 11.9-5.34 11.9-11.9 0-3.18-1.24-6.17-3.45-8.42ZM12.07 21.8a9.9 9.9 0 0 1-5.04-1.38l-.36-.21-3.73.98 1-3.64-.23-.37a9.87 9.87 0 0 1-1.52-5.28c0-5.46 4.45-9.9 9.91-9.9 2.65 0 5.14 1.03 7.01 2.9a9.84 9.84 0 0 1 2.9 7.01c0 5.46-4.45 9.9-9.91 9.9Zm5.43-7.41c-.3-.15-1.77-.87-2.04-.97-.28-.1-.48-.15-.68.15-.2.3-.78.97-.95 1.17-.18.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.47-.89-.79-1.49-1.77-1.67-2.07-.17-.3-.02-.46.13-.61.14-.13.3-.35.45-.52.15-.18.2-.3.3-.5.1-.2.05-.38-.03-.53-.08-.15-.68-1.63-.93-2.23-.25-.58-.5-.5-.68-.51h-.58c-.2 0-.53.08-.8.38-.28.3-1.05 1.02-1.05 2.5 0 1.47 1.08 2.9 1.23 3.1.15.2 2.12 3.24 5.14 4.54.72.31 1.28.5 1.72.64.72.23 1.37.2 1.89.12.58-.09 1.77-.72 2.02-1.42.25-.7.25-1.3.18-1.42-.08-.13-.28-.2-.58-.35Z" /></svg>
}
