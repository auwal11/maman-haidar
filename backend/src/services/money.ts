import { Decimal } from 'decimal.js'

export function calculateNairaTotal(unitRate: string, quantity: string): string {
  const rate = new Decimal(unitRate)
  const amount = new Decimal(quantity)
  if (!rate.isFinite() || !amount.isFinite() || rate.lte(0) || amount.lte(0)) {
    throw new RangeError('Rate and quantity must be greater than zero')
  }
  return rate.mul(amount).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2)
}
