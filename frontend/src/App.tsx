import { useState } from 'react'
import useSWR from 'swr'
import { fetchPublicAssets, fetchPublicSettings } from './lib/api'
import type { PublicAsset } from './lib/api'
import { BrandMark } from './components/BrandMark'

type Locale = 'en' | 'ha'
type Section = 'home' | 'buy' | 'sell' | 'track'

const copy = {
  en: {
    kicker: 'Digital asset OTC',
    title: 'Exchange with clarity.',
    description: 'A calm, guided way to buy and sell digital assets. Every quote and payment instruction is confirmed with you before you proceed.',
    buy: 'Buy crypto',
    sell: 'Sell crypto',
    rates: 'Published sell rates',
    ratesNote: 'Rates shown here are estimates. Final terms are confirmed with you in chat before you agree.',
    empty: 'No sell rates are published yet.',
    unavailable: 'The market is waking up. Please try again shortly.',
    steps: 'A clear process',
    stepOne: 'Choose an asset and enter your amount.',
    stepTwo: 'Review and accept the quote in your order chat.',
    stepThree: 'Follow the verified payment instructions for your order.',
    home: 'Home',
    track: 'Track',
    ask: 'Ask before sending',
    support: 'Chat with support',
  },
  ha: {
    kicker: 'Kasuwancin kadarorin dijital',
    title: 'Mu’amala cikin gaskiya.',
    description: 'Hanya mai sauƙi da jagora don saya ko sayar da kadarorin dijital. Za a tabbatar da kowace ƙima da umarnin biya kafin ka amince.',
    buy: 'Saya crypto',
    sell: 'Sayar da crypto',
    rates: 'Farashin sayarwa da aka wallafa',
    ratesNote: 'Farashin nan ƙiyasi ne. Za mu tabbatar da ƙarshe ta saƙo kafin ka amince.',
    empty: 'Ba a wallafa farashin sayarwa ba tukuna.',
    unavailable: 'Kasuwar tana tashi. A sake gwadawa nan ba da daɗewa ba.',
    steps: 'Tsari mai haske',
    stepOne: 'Zaɓi kadara sannan ka shigar da adadi.',
    stepTwo: 'Duba kuma ka amince da ƙimar a tattaunawar odarka.',
    stepThree: 'Bi sahihan umarnin biya na odarka.',
    home: 'Gida',
    track: 'Bibiyi',
    ask: 'Tambaya kafin aika kuɗi',
    support: 'Tuntuɓi tallafi',
  },
} as const

type LocalizedStrings = { [Key in keyof typeof copy.en]: string }

function formatRate(value: string): string {
  const [whole = '0', fractional = '00'] = value.split('.')
  const groupedWhole = BigInt(whole).toLocaleString('en-NG')
  return `₦${groupedWhole}.${fractional.padEnd(2, '0').slice(0, 2)}`
}

function MarketRows({ assets, strings }: { assets: PublicAsset[]; strings: LocalizedStrings }) {
  if (assets.length === 0) {
    return <p className="empty-state">{strings.empty}</p>
  }

  return (
    <ul className="market-list">
      {assets.slice(0, 5).map((asset) => (
        <li className="market-row" key={asset.symbol}>
          <span className="asset-symbol">{asset.symbol}</span>
          <span className="asset-name">{asset.name}</span>
          <span className="asset-rate">{asset.sellRateNgn ? formatRate(asset.sellRateNgn) : strings.ask}</span>
        </li>
      ))}
    </ul>
  )
}

export default function App() {
  const [locale, setLocale] = useState<Locale>('en')
  const [section, setSection] = useState<Section>('home')
  const [theme, setTheme] = useState<'light' | 'dark'>('light')
  const strings = copy[locale]
  const assets = useSWR('/public/assets', fetchPublicAssets, {
    revalidateOnFocus: true,
    shouldRetryOnError: false,
  })
  const settings = useSWR('/public/settings', fetchPublicSettings, {
    revalidateOnFocus: false,
    shouldRetryOnError: false,
  })

  return (
    <main className="site-frame">
      <header className="topbar">
        <a className="brand" href="#home" aria-label="MAMAN HAIDAR home" onClick={() => setSection('home')}>
          <BrandMark />
          <span className="brand-name">MAMAN <strong>HAIDAR</strong></span>
        </a>
        <div className="top-actions">
          <button className="locale-switch" type="button" onClick={() => setLocale(locale === 'en' ? 'ha' : 'en')} aria-label="Change language">
            {locale === 'en' ? 'HA' : 'EN'}
          </button>
          <button className="theme-switch" type="button" aria-pressed={theme === 'dark'} aria-label="Toggle dark mode" onClick={() => {
            const next = theme === 'dark' ? 'light' : 'dark'
            setTheme(next)
            document.documentElement.dataset.theme = next
            document.querySelector('meta[name="theme-color"]')?.setAttribute('content', next === 'dark' ? '#091310' : '#F7F6F2')
          }}>
            <span aria-hidden="true">◐</span>
          </button>
        </div>
      </header>

      <div className="page-content">
      <section className="hero" id="home">
        <p className="eyebrow"><span className="status-dot" />{strings.kicker}</p>
        <h1>{strings.title}</h1>
        <p className="hero-copy">{strings.description}</p>
        <div className="action-row">
          <button className="button button-primary" type="button" onClick={() => setSection('buy')}>
            {strings.buy}<span aria-hidden="true">↗</span>
          </button>
          <button className="button button-secondary" type="button" onClick={() => setSection('sell')}>
            {strings.sell}<span aria-hidden="true">↗</span>
          </button>
        </div>
      </section>

      <section className="market-section" aria-labelledby="market-heading">
        <div className="section-heading">
          <div>
            <p className="section-label">MAMAN HAIDAR</p>
            <h2 id="market-heading">{strings.rates}</h2>
          </div>
          <span className="live-indicator" aria-label="Data from the configured API"><span /> API</span>
        </div>
        <p className="section-note">{strings.ratesNote}</p>
        {assets.isLoading ? (
          <div className="empty-state" role="status">Loading published rates…</div>
        ) : assets.error ? (
          <div className="empty-state" role="status">{strings.unavailable}</div>
        ) : (
          <MarketRows assets={assets.data?.assets ?? []} strings={strings} />
        )}
      </section>

      <section className="process-section" aria-labelledby="process-heading">
        <p className="section-label">{locale === 'en' ? 'BUILT AROUND TRUST' : 'AN GINA AKAN AMANA'}</p>
        <h2 id="process-heading">{strings.steps}</h2>
        <ol className="process-list">
          <li><span className="step-index">1</span><span>{strings.stepOne}</span></li>
          <li><span className="step-index">2</span><span>{strings.stepTwo}</span></li>
          <li><span className="step-index">3</span><span>{strings.stepThree}</span></li>
        </ol>
      </section>

      {settings.data?.whatsappSupportUrl && (
        <a className="support-link" href={settings.data.whatsappSupportUrl} target="_blank" rel="noreferrer">
          {strings.support}<span aria-hidden="true">↗</span>
        </a>
      )}
      </div>

      {section !== 'home' && (
        <div className="flow-notice" role="status">
          <strong>{section === 'buy' ? strings.buy : section === 'sell' ? strings.sell : strings.track}</strong>
          <span>{locale === 'en' ? 'Order forms are being connected to the live API.' : 'Ana haɗa fom ɗin oda da API.'}</span>
          <button type="button" onClick={() => setSection('home')}>{strings.home}</button>
        </div>
      )}

      <nav className="bottom-nav" aria-label="Main navigation">
        <button className={section === 'home' ? 'nav-item active' : 'nav-item'} type="button" aria-current={section === 'home' ? 'page' : undefined} onClick={() => setSection('home')}>
          <span className="nav-mark" aria-hidden="true">⌂</span><span>{strings.home}</span>
        </button>
        <button className={section === 'buy' ? 'nav-item active' : 'nav-item'} type="button" aria-current={section === 'buy' ? 'page' : undefined} onClick={() => setSection('buy')}>
          <span className="nav-mark" aria-hidden="true">＋</span><span>BUY</span>
        </button>
        <button className={section === 'sell' ? 'nav-item active' : 'nav-item'} type="button" aria-current={section === 'sell' ? 'page' : undefined} onClick={() => setSection('sell')}>
          <span className="nav-mark" aria-hidden="true">−</span><span>SELL</span>
        </button>
        <button className={section === 'track' ? 'nav-item active' : 'nav-item'} type="button" aria-current={section === 'track' ? 'page' : undefined} onClick={() => setSection('track')}>
          <span className="nav-mark" aria-hidden="true">◎</span><span>{strings.track}</span>
        </button>
      </nav>
    </main>
  )
}
