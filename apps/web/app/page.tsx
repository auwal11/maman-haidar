'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { ArrowRight, ArrowUpRight, Check, ChevronDown, Menu, ShieldCheck, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { MarketRates, SupportedAssets } from '../components/market-board';

const HeroScene = dynamic(() => import('../components/hero-scene'), {
  ssr: false,
  loading: () => <div className="scene-fallback" aria-hidden="true"><div className="scene-orbit"/><div className="scene-core"/></div>
});

const steps = [
  ['01', 'Choose your direction', 'Start a BUY request for a private quote or SELL at a published rate.'],
  ['02', 'Confirm the details', 'We review the asset, network and transaction terms with you directly.'],
  ['03', 'Track every stage', 'Follow the order in one place. Payment and receipt checks are completed manually.']
];
const faqs = [
  ['Do you publish BUY prices?', 'No. BUY pricing is quoted privately for each order after the details have been reviewed.'],
  ['When will I see a receiving wallet?', 'Only after an administrator contacts you, confirms the order and approves a wallet for that specific SELL order. Never send before those instructions appear in your tracking page.'],
  ['Does uploading a receipt confirm my payment?', 'No. A receipt is information for review, not confirmation that funds arrived. An administrator verifies the business bank account independently.'],
  ['How do I follow my order?', 'Use your order reference and the WhatsApp number submitted with the request on the Track Order page.']
];

function BrandMark({ light = false }: { light?: boolean }) {
  return <Link href="/" className={`brand ${light ? 'brand-light' : ''}`} aria-label="MAMAN HAIDAR home">
    <span className="brand-mark" aria-hidden="true"><svg viewBox="0 0 42 42"><path d="M5 32V10h5l6.5 10L23 10h5v22h-5V18l-6.5 9L10 18v14zm25-22h6v22h-6z"/><circle cx="34" cy="8" r="2.5"/></svg></span>
    <span className="brand-name">MAMAN HAIDAR<span>Digital Asset OTC</span></span>
  </Link>;
}

function Header() {
  const [open, setOpen] = useState(false);
  return <header className="site-header"><div className="nav-wrap">
    <BrandMark/>
    <button className="mobile-menu" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={open ? 'Close navigation' : 'Open navigation'}>{open ? '×' : <Menu size={22}/>}</button>
    <nav className={`main-nav ${open ? 'nav-open' : ''}`} aria-label="Main navigation">
      <Link href="/market" onClick={() => setOpen(false)}>Market Rates</Link>
      <a href="#assets" onClick={() => setOpen(false)}>Supported assets</a>
      <a href="#process" onClick={() => setOpen(false)}>How it works</a>
      <a href="#contact" onClick={() => setOpen(false)}>Contact</a>
      <Link href="/track" className="track-link" onClick={() => setOpen(false)}>Track order <ArrowUpRight size={17}/></Link>
    </nav>
    <div className="nav-actions"><Link href="/sell" className="nav-sell">SELL CRYPTO <ArrowRight size={17}/></Link></div>
  </div></header>;
}

function Hero() {
  return <section className="hero">
    <div className="hero-copy">
      <div className="eyebrow"><span className="eyebrow-line"/> A considered way to exchange</div>
      <h1>Move Your Digital Assets <em>With Confidence.</em></h1>
      <p className="hero-intro">Buy and sell supported digital assets through a simple, guided and transparent process.</p>
      <div className="hero-actions">
        <Link className="button button-primary" href="/buy">BUY CRYPTO <ArrowUpRight size={18}/></Link>
        <Link className="button button-ghost" href="/sell">SELL CRYPTO <ArrowRight size={18}/></Link>
        <Link className="button button-ghost" href="/track">TRACK ORDER <ArrowRight size={18}/></Link>
      </div>
      <div className="hero-footnote"><span className="tiny-emblem">MH</span><span>Clear steps. Order-specific instructions.<br/>Personal coordination at every stage.</span></div>
    </div>
    <div className="hero-art"><HeroScene/>
      <div className="art-caption"><span>01 — MAMAN HAIDAR</span><span>Guided asset exchange</span></div>
      <div className="floating-label floating-label-top"><span className="label-index">A</span>Private BUY quotes</div>
      <div className="floating-label floating-label-bottom"><span className="label-index label-index-copper">B</span>Confirmed SELL instructions</div>
    </div>
    <div className="hero-vertical-note">A MORE CONSIDERED EXCHANGE <span/></div>
  </section>;
}

function ProcessSection() {
  return <section id="process" className="process-section section-pad">
    <div className="process-top"><div><div className="eyebrow"><span className="eyebrow-line"/> A SIMPLE, GUIDED PROCESS</div><h2>Considered at every <em>step.</em></h2></div><span className="process-seal"><Sparkles size={20}/><span>ONE ORDER<br/>ONE CLEAR PATH</span></span></div>
    <div className="process-grid">{steps.map(([number, title, copy]) => <article key={number} className="process-card"><span className="process-count">{number}</span><div className="process-line"/><h3>{title}</h3><p>{copy}</p></article>)}</div>
    <div className="feature-strip">
      <div><span className="feature-icon"><ShieldCheck size={21}/></span><strong>Manual payment verification</strong><span>Receipts are reviewed; actual payment is confirmed independently.</span></div>
      <div><span className="feature-icon"><Check size={21}/></span><strong>Network confirmation</strong><span>Transaction details are checked before instructions are approved.</span></div>
      <div><span className="feature-icon"><ArrowRight size={21}/></span><strong>WhatsApp-assisted</strong><span>Direct coordination when your order details are ready to review.</span></div>
    </div>
  </section>;
}

function FaqSection() {
  const [open, setOpen] = useState<number | null>(0);
  return <section id="faq" className="faq-section section-pad">
    <div className="faq-intro"><div className="eyebrow"><span className="eyebrow-line"/> GOOD TO KNOW</div><h2>Questions, <em>answered.</em></h2><p>We believe clear expectations make for better transactions.</p><Link href="/track" className="text-link">Check an existing order <ArrowRight size={17}/></Link></div>
    <div className="faq-list">{faqs.map(([question, answer], index) => <div className={`faq-item ${open === index ? 'faq-open' : ''}`} key={question}>
      <button onClick={() => setOpen(open === index ? null : index)} aria-expanded={open === index}><span className="faq-num">{String(index + 1).padStart(2, '0')}</span><strong>{question}</strong><ChevronDown size={20}/></button>
      <AnimatePresence initial={false}>{open === index && <motion.div className="faq-answer" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: .25 }}><p>{answer}</p></motion.div>}</AnimatePresence>
    </div>)}</div>
  </section>;
}

function Footer() {
  const whatsappNumber = process.env.NEXT_PUBLIC_WHATSAPP_BUSINESS_NUMBER?.replace(/\D/g, '');
  return <footer id="contact" className="footer">
    <div className="footer-cta"><div><div className="eyebrow"><span className="eyebrow-line"/> START WITH CLARITY</div><h2>Your next move,<br/><em>made thoughtfully.</em></h2></div><div className="footer-cta-actions"><Link href="/buy" className="button button-light">BUY CRYPTO <ArrowUpRight size={18}/></Link><Link href="/sell" className="footer-secondary">SELL CRYPTO <ArrowRight size={17}/></Link><Link href="/track" className="footer-secondary">TRACK ORDER <ArrowRight size={17}/></Link></div></div>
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

export default function HomePage() {
  return <><Header/><main><Hero/><MarketRates/><SupportedAssets/><ProcessSection/><FaqSection/></main><Footer/></>;
}
