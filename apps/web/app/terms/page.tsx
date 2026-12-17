import Link from 'next/link';
import { SiteFooter, SiteHeader } from '../../components/site-chrome';
export const metadata={title:'Transaction terms'};
export default function TermsPage(){return <><SiteHeader/><main className="form-page legal-page"><Link href="/" className="back-link">← Back to MAMAN HAIDAR</Link><div className="page-heading"><div className="eyebrow"><span className="eyebrow-line"/> TRANSACTION TERMS</div><h1>Terms <em>to be published.</em></h1><p>The business owner must provide and approve transaction terms before production launch. Any order-specific terms will be confirmed directly and recorded with the order.</p></div></main><SiteFooter/></>}
