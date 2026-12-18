import { z } from 'zod';

export const OrderSide = z.enum(['BUY', 'SELL']);
export const orderRequestSchema = z.object({
  assetSymbol: z.string().trim().min(2).max(16).regex(/^[A-Z0-9]+$/),
  network: z.string().trim().min(2).max(60).optional(),
  quantity: z.string().trim().regex(/^(?:0|[1-9]\d{0,17})(?:\.\d{1,12})?$/),
  whatsapp: z.string().trim().min(8).max(24),
  destinationAddress: z.string().trim().min(8).max(160).optional(),
  destinationMemo: z.string().trim().max(120).optional(),
  idempotencyKey: z.string().uuid()
}).strict();
export const trackRequestSchema = z.object({ orderId: z.string().regex(/^MH-\d{4}-[A-Z2-9]{8}$/), whatsapp: z.string().trim().min(8).max(24) }).strict();
export const transactionReferenceSchema = z.object({ orderId: z.string().regex(/^MH-\d{4}-[A-Z2-9]{8}$/), whatsapp: z.string().trim().min(8).max(24), reference: z.string().trim().min(8).max(160) }).strict();
export const sellStatuses = ['SUBMITTED','AWAITING_ADMIN_CONTACT','AWAITING_TERMS_CONFIRMATION','AWAITING_WALLET_CONFIRMATION','AWAITING_CUSTOMER_TRANSFER','TRANSFER_REPORTED','CRYPTO_UNDER_VERIFICATION','CRYPTO_CONFIRMED','PAYOUT_PROCESSING','COMPLETED','CANCELLED','REJECTED','EXPIRED'] as const;
export const buyStatuses = ['SUBMITTED','AWAITING_QUOTE','QUOTE_SENT','AWAITING_CUSTOMER_ACCEPTANCE','AWAITING_ADMIN_CONTACT','PRICE_AGREED','QUOTE_ACCEPTED','AWAITING_PAYMENT_DETAILS','AWAITING_CUSTOMER_PAYMENT','RECEIPT_SUBMITTED','PAYMENT_UNDER_REVIEW','PAYMENT_CONFIRMED','CRYPTO_TRANSFER_PROCESSING','COMPLETED','CANCELLED','REJECTED','EXPIRED'] as const;
export type SellStatus = typeof sellStatuses[number];
export type BuyStatus = typeof buyStatuses[number];
export const allowedTransitions: Record<'BUY'|'SELL', Record<string, readonly string[]>> = {
  SELL: { SUBMITTED:['AWAITING_ADMIN_CONTACT','CANCELLED','REJECTED'], AWAITING_ADMIN_CONTACT:['AWAITING_TERMS_CONFIRMATION','CANCELLED','REJECTED'], AWAITING_TERMS_CONFIRMATION:['AWAITING_WALLET_CONFIRMATION','CANCELLED','REJECTED'], AWAITING_WALLET_CONFIRMATION:['AWAITING_CUSTOMER_TRANSFER','CANCELLED','REJECTED'], AWAITING_CUSTOMER_TRANSFER:['TRANSFER_REPORTED','CANCELLED','EXPIRED'], TRANSFER_REPORTED:['CRYPTO_UNDER_VERIFICATION'], CRYPTO_UNDER_VERIFICATION:['CRYPTO_CONFIRMED','AWAITING_CUSTOMER_TRANSFER'], CRYPTO_CONFIRMED:['PAYOUT_PROCESSING'], PAYOUT_PROCESSING:['COMPLETED'] },
  BUY: { SUBMITTED:['AWAITING_QUOTE','AWAITING_CUSTOMER_ACCEPTANCE','CANCELLED','REJECTED'], AWAITING_QUOTE:['QUOTE_SENT','CANCELLED','REJECTED'], QUOTE_SENT:['AWAITING_CUSTOMER_ACCEPTANCE','EXPIRED'], AWAITING_CUSTOMER_ACCEPTANCE:['PRICE_AGREED','AWAITING_ADMIN_CONTACT','CANCELLED','EXPIRED'], AWAITING_ADMIN_CONTACT:['AWAITING_CUSTOMER_ACCEPTANCE','PRICE_AGREED','CANCELLED'], PRICE_AGREED:['AWAITING_PAYMENT_DETAILS','CANCELLED'], QUOTE_ACCEPTED:['AWAITING_PAYMENT_DETAILS','CANCELLED'], AWAITING_PAYMENT_DETAILS:['AWAITING_CUSTOMER_PAYMENT'], AWAITING_CUSTOMER_PAYMENT:['RECEIPT_SUBMITTED','PAYMENT_UNDER_REVIEW','CANCELLED','EXPIRED'], RECEIPT_SUBMITTED:['PAYMENT_UNDER_REVIEW'], PAYMENT_UNDER_REVIEW:['PAYMENT_CONFIRMED','AWAITING_CUSTOMER_PAYMENT'], PAYMENT_CONFIRMED:['CRYPTO_TRANSFER_PROCESSING'], CRYPTO_TRANSFER_PROCESSING:['COMPLETED'] }
};
export function canTransition(side: 'BUY'|'SELL', from: string, to: string): boolean { return allowedTransitions[side][from]?.includes(to) ?? false; }
export function isQuoteExpiryValid(expiresAt: string, nowMs = Date.now(), maxDays = 30): boolean {
  const expiry = Date.parse(expiresAt);
  return Number.isFinite(expiry) && expiry > nowMs && expiry <= nowMs + maxDays * 24 * 60 * 60 * 1000;
}
export function isBuyQuoteRespondable(status: string, expiresAt: string, nowMs = Date.now()): boolean {
  const expiry = Date.parse(expiresAt);
  return status === 'ISSUED' && Number.isFinite(expiry) && expiry > nowMs;
}
export function canManageBusiness(role: string): boolean { return ['owner','admin','accountant'].includes(role); }
export type SafeOrder = { orderId:string; side:'BUY'|'SELL'; assetSymbol:string; network:string; quantity:string; status:string; createdAt:string; rateSnapshot?:{unitRate:string;currency:string}|null; walletInstructions?:{address:string;memo?:string|null;networkInstructions?:string|null}|null; bankInstructions?:{bankName:string;accountName:string;accountNumber:string;amount:string;currency:string}|null; timeline:Array<{status:string;at:string;message:string}> };
