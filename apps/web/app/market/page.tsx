import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { MarketRates, SupportedAssets } from '../../components/market-board';

export const metadata: Metadata = { title: 'Market Rates', description: 'View administrator-published SELL rates and currently configured digital assets.' };

function Brand() {
  return <Link href="/" className="brand" aria-label="MAMAN HAIDAR home">
    <span className="brand-mark" aria-hidden="true"><svg viewBox="0 0 42 42"><path d="M5 32V10h5l6.5 10L23 10h5v22h-5V18l-6.5 9L10 18v14zm25-22h6v22h-6z"/><circle cx="34" cy="8" r="2.5"/></svg></span>
    <span className="brand-name">MAMAN HAIDAR<span>Digital Asset OTC</span></span>
  </Link>;
}

export default function MarketPage() {
  return <div className="market-page-shell">
    <header className="site-header"><div className="nav-wrap"><Brand/><nav className="market-page-nav" aria-label="Market navigation"><Link href="/buy">BUY CRYPTO</Link><Link href="/sell">SELL CRYPTO</Link><Link href="/track">TRACK ORDER</Link></nav></div></header>
    <main><div className="market-back"><Link href="/"><ArrowLeft size={17}/> Back to home</Link></div><MarketRates sectionId="market-rates" pageTitle/><SupportedAssets sectionId="market-assets"/></main>
    <footer className="page-footer"><span>© {new Date().getFullYear()} MAMAN HAIDAR</span><span><Link href="/privacy">Privacy Policy</Link> · <Link href="/terms">Terms and Conditions</Link></span><Link href="/sell" className="text-link">Start a SELL request <ArrowRight size={17}/></Link></footer>
  </div>;
}
