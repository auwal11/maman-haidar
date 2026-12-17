import Link from 'next/link';
import { SiteFooter, SiteHeader } from '../../components/site-chrome';
export const metadata={title:'Privacy information'};
export default function PrivacyPage(){return <><SiteHeader/><main className="form-page legal-page"><Link href="/" className="back-link">← Back to MAMAN HAIDAR</Link><div className="page-heading"><div className="eyebrow"><span className="eyebrow-line"/> PRIVACY</div><h1>Privacy information <em>to be published.</em></h1><p>The business owner must provide and approve the privacy notice before accepting customer orders. This placeholder does not describe or represent a finalized privacy policy.</p></div></main><SiteFooter/></>}
