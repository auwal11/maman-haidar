import { sql } from 'drizzle-orm'
import { db } from '../db/pool.js'
import { calculateNairaTotal } from './money.js'

type OfferActor = 'ADMIN' | 'CUSTOMER'
type QueryRows<Row> = { rows: Row[] }
type LockedOrder = { id: string; quantity: string; status: string; order_type: string; sell_rate_snapshot_ngn: string | null }
type PendingOffer = { id: string; offered_by: OfferActor; unit_rate_ngn: string; total_ngn: string }

export class OfferConflictError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'OfferConflictError'
  }
}

export async function acceptLatestPendingOffer(input: {
  orderCode: string
  offerId: string
  acceptedBy: OfferActor
  adminId?: string
}): Promise<{ agreedUnitRateNgn: string; agreedTotalNgn: string }> {
  if (!db) throw new Error('Database is not configured')

  return db.transaction(async (transaction) => {
    const lockedResult = await transaction.execute(sql`
      SELECT id, quantity::text AS quantity, status, order_type, sell_rate_snapshot_ngn::text AS sell_rate_snapshot_ngn
      FROM orders
      WHERE order_code = ${input.orderCode}
      FOR UPDATE
    `) as QueryRows<LockedOrder>
    const order = lockedResult.rows[0]
    if (!order) throw new OfferConflictError('Order not found')
    if (order.order_type === 'SELL' && order.sell_rate_snapshot_ngn !== null) {
      throw new OfferConflictError('Fixed-rate SELL orders use the locked market rate and cannot accept offers')
    }
    if (['CANCELLED', 'COMPLETED', 'INSTRUCTIONS_ASSIGNED', 'INCOMING_VERIFIED'].includes(order.status)) {
      throw new OfferConflictError('Order can no longer accept a quote')
    }

    const offerResult = await transaction.execute(sql`
      SELECT id, offered_by, unit_rate_ngn::text AS unit_rate_ngn, total_ngn::text AS total_ngn
      FROM order_offers
      WHERE order_id = ${order.id}::uuid AND status = 'PENDING'
      ORDER BY created_at DESC
      LIMIT 1
      FOR UPDATE
    `) as QueryRows<PendingOffer>
    const offer = offerResult.rows[0]
    if (!offer || offer.id !== input.offerId || offer.offered_by === input.acceptedBy) {
      throw new OfferConflictError('This is no longer the latest offer awaiting your response')
    }

    const agreedTotalNgn = calculateNairaTotal(offer.unit_rate_ngn, order.quantity)
    if (agreedTotalNgn !== offer.total_ngn) {
      throw new OfferConflictError('Offer total does not match the server-calculated amount')
    }

    await transaction.execute(sql`
      UPDATE order_offers
      SET status = 'ACCEPTED', accepted_at = now()
      WHERE id = ${input.offerId}::uuid AND order_id = ${order.id}::uuid AND status = 'PENDING'
    `)
    await transaction.execute(sql`
      UPDATE orders
      SET agreed_unit_rate_ngn = ${offer.unit_rate_ngn}::numeric,
          agreed_total_ngn = ${agreedTotalNgn}::numeric,
          status = 'PRICE_AGREED',
          updated_at = now()
      WHERE id = ${order.id}::uuid
    `)
    await transaction.execute(sql`
      INSERT INTO order_events (order_id, actor_type, actor_admin_id, event_type, details)
      VALUES (
        ${order.id}::uuid,
        ${input.acceptedBy},
        ${input.adminId ?? null}::uuid,
        'OFFER_ACCEPTED',
        ${JSON.stringify({ offerId: input.offerId })}::jsonb
      )
    `)

    return { agreedUnitRateNgn: offer.unit_rate_ngn, agreedTotalNgn }
  })
}
