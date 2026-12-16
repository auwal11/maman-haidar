import type { Metadata } from 'next';
import OrderForm from '../../components/order-form';
export const metadata:Metadata={title:'Request a private BUY quote'};
export default function BuyPage(){return <OrderForm side="BUY"/>;}
