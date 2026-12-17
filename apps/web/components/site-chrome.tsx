'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, ArrowUpRight, Menu, X } from 'lucide-react';

function BrandMark({ light = false }: { light?: boolean }) {
  return <Link href="/" className={`brand ${light ? 'brand-light' : ''}`} aria-label="MAMAN HAIDAR home">
    <span className="brand-mark" aria-hidden="true"><svg viewBox="0 0 42 42"><path d="M5 32V10h5l6.5 10L23 10h5v22h-5V18l-6.5 9L10 18v14zm25-22h6v22h-6z"/><circle cx="34" cy="8" r="2.5"/></svg></span>
    <span className="brand-name">MAMAN HAIDAR<span>Digital Asset OTC</span></span>
  </Link>;
}

export function SiteHeader() {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return <header className="site-header"><div className="nav-wrap">
    <BrandMark/>
    <button className="mobile-menu" type="button" onClick={() => setOpen(value => !value)} aria-expanded={open} aria-controls="public-navigation" aria-label={open ? 'Close navigation' : 'Open navigation'}>
      {open ? <X size={22}/> : <Menu size={22}/>}
    </button>
    <nav id="public-navigation" className={`main-nav ${open ? 'nav-open' : ''}`} aria-label="Main navigation">
      <Link href="/market" onClick={close}>Market Rates</Link>
      <Link href="/buy" onClick={close}>BUY CRYPTO</Link>
      <Link href="/sell" onClick={close}>SELL CRYPTO</Link>
      <Link href="/track" className="track-link" onClick={close}>Track order <ArrowUpRight size={17}/></Link>
      <Link href="/#assets" onClick={close}>Supported assets</Link>
      <Link href="/#contact" onClick={close}>Contact</Link>
    </nav>
    <div className="nav-actions"><Link href="/sell" className="nav-sell" onClick={close}>SELL CRYPTO <ArrowRight size={17}/></Link></div>
  </div></header>;
}

export function SiteFooter({ showCta = true }: { showCta?: boolean }) {
  const whatsappNumber = process.env.NEXT_PUBLIC_WHATSAPP_BUSINESS_NUMBER?.replace(/\D/g, '');
  return <footer id="contact" className="footer">
    {showCta && <div className="footer-cta"><div><div className="eyebrow"><span className="eyebrow-line"/> START WITH CLARITY</div><h2>Your next move,<br/><em>made thoughtfully.</em></h2></div><div className="footer-cta-actions"><Link href="/buy" className="button button-light">BUY CRYPTO <ArrowUpRight size={18}/></Link><Link href="/sell" className="footer-secondary">SELL CRYPTO <ArrowRight size={17}/></Link><Link href="/track" className="footer-secondary">TRACK ORDER <ArrowRight size={17}/></Link></div></div>}
    <div className="footer-main"><div><BrandMark light/><p className="footer-description">A guided, transparent process for buying and selling supported digital assets. Every order is reviewed and confirmed directly.</p></div>
      <div className="footer-links">
        <div><span>EXPLORE</span><Link href="/buy">BUY CRYPTO</Link><Link href="/sell">SELL CRYPTO</Link><Link href="/market">Market Rates</Link><Link href="/#faq">FAQ</Link></div>
        <div><span>YOUR ORDER</span><Link href="/track">TRACK ORDER</Link><Link href="/#contact">Contact</Link>{whatsappNumber ? <a href={`https://wa.me/${whatsappNumber}`} target="_blank" rel="noreferrer">WhatsApp</a> : <span>WhatsApp contact is not configured</span>}</div>
        <div><span>IMPORTANT</span><Link href="/privacy">Privacy Policy</Link><Link href="/terms">Terms and Conditions</Link></div>
      </div>
      <div className="footer-bottom"><span>© {new Date().getFullYear()} MAMAN HAIDAR. All rights reserved.</span><span>Digital asset transactions are subject to confirmation and applicable terms.</span><span className="footer-location">MAMAN HAIDAR</span></div>
    </div>
  </footer>;
}
