import { sql } from 'drizzle-orm'
import { db } from '../db/pool.js'

export class CancellationConflictError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'CancellationConflictError'
  }
}

type QueryRows<Row> = { rows: Row[] }
type LockedOrder = { id: string; status: string; order_type: string; assigned_wallet_address_snapshot: string | null; assigned_account_number_snapshot: string | null }

export async function cancelOrder(input: {
  orderCode: string
  actor: 'ADMIN' | 'CUSTOMER'
  reason?: string
  adminId?: string
}): Promise<void> {
  if (!db) throw new Error('Database is not configured')
  const reason = input.actor === 'ADMIN' ? input.reason?.trim() : 'Customer requested cancellation'
  if (!reason) throw new TypeError('A cancellation reason is required')

  await db.transaction(async (transaction) => {
    const result = await transaction.execute(sql`
      SELECT id, status, order_type, assigned_wallet_address_snapshot, assigned_account_number_snapshot
      FROM orders WHERE order_code = ${input.orderCode} FOR UPDATE
    `) as QueryRows<LockedOrder>
    const order = result.rows[0]
    if (!order) throw new CancellationConflictError('Order not found')
    if (order.status === 'COMPLETED' || order.status === 'CANCELLED') {
      throw new CancellationConflictError('This order can no longer be cancelled')
    }

    const hasInstructions = Boolean(order.assigned_wallet_address_snapshot || order.assigned_account_number_snapshot)
    if (input.actor === 'CUSTOMER' && (
      ['PRICE_AGREED', 'INSTRUCTIONS_ASSIGNED', 'INCOMING_VERIFIED'].includes(order.status) || hasInstructions
    )) {
      throw new CancellationConflictError('Customers can cancel only before agreeing to a price or receiving payment instructions')
    }

    await transaction.execute(sql`
      UPDATE orders SET status = 'CANCELLED', cancellation_reason = ${reason}, updated_at = now()
      WHERE id = ${order.id}::uuid
    `)
    await transaction.execute(sql`
      INSERT INTO order_events (order_id, actor_type, actor_admin_id, event_type, details)
      VALUES (${order.id}::uuid, ${input.actor}, ${input.adminId ?? null}::uuid, 'ORDER_CANCELLED', ${JSON.stringify({ reason })}::jsonb)
    `)
  })
}
