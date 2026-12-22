import { Decimal } from 'decimal.js'

export const NAIRA_FORMAT_ERROR = "Enter a whole Naira amount or up to 2 decimal places (do not use '.' for thousands)"

export function isValidNairaMoneyInput(value: string | number): boolean {
  return (typeof value === 'string' || typeof value === 'number')
    && Number.isFinite(Number(value))
    && /^\d+(?:\.\d{1,2})?$/.test(String(value))
}

export function calculateNairaTotal(unitRate: string, quantity: string): string {
  const rate = new Decimal(unitRate)
  const amount = new Decimal(quantity)
  if (!rate.isFinite() || !amount.isFinite() || rate.lte(0) || amount.lte(0)) {
    throw new RangeError('Rate and quantity must be greater than zero')
  }
  return rate.mul(amount).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2)
}
