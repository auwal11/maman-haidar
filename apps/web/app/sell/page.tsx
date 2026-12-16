import type { Metadata } from 'next';
import OrderForm from '../../components/order-form';
export const metadata:Metadata={title:'Sell digital assets'};
export default function SellPage(){return <OrderForm side="SELL"/>;}
