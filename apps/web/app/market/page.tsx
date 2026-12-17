import type { Metadata } from 'next';
import MarketExperience from '../../components/market-experience';

export const metadata: Metadata = {
  title: 'Market Rates | MAMAN HAIDAR Crypto Exchange',
  description: 'Explore publicly listed digital assets and administrator-published SELL rates from MAMAN HAIDAR.'
};

export default function MarketPage() {
  return <MarketExperience/>;
}
