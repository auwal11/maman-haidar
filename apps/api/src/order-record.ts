export type NewOrderRecordInput = {
  orderId: string;
  side: 'BUY' | 'SELL';
  assetId: string;
  assetSymbol: string;
  quantity: string;
  whatsappEncrypted: string;
  whatsappHash: string;
  destinationAddress?: string | null;
  destinationMemo?: string | null;
  idempotencyKey: string;
};

/** New orders are deliberately networkless. Per-network rates are never inferred here. */
export function buildNewOrderRecord(input: NewOrderRecordInput) {
  return {
    order_id: input.orderId,
    side: input.side,
    asset_id: input.assetId,
    asset_symbol: input.assetSymbol,
    network_id: null,
    network_code: null,
    quantity: input.quantity,
    whatsapp_encrypted: input.whatsappEncrypted,
    whatsapp_hash: input.whatsappHash,
    destination_address: input.side === 'BUY' ? input.destinationAddress ?? null : null,
    destination_memo: input.side === 'BUY' ? input.destinationMemo ?? null : null,
    idempotency_key: input.idempotencyKey,
    status: input.side === 'BUY' ? 'AWAITING_QUOTE' : 'SUBMITTED',
    initial_rate_snapshot: null
  };
}
