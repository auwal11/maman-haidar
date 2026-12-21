import assert from 'node:assert/strict'
import test from 'node:test'
import { calculateNairaTotal } from '../src/services/money.js'
import { normalizeWhatsAppNumber } from '../src/services/phone.js'

test('calculates NGN totals with decimal rounding', () => {
  assert.equal(calculateNairaTotal('123.45', '0.01'), '1.23')
  assert.equal(calculateNairaTotal('123.45', '1.25'), '154.31')
})

test('rejects non-positive financial inputs', () => {
  assert.throws(() => calculateNairaTotal('0', '1'), RangeError)
  assert.throws(() => calculateNairaTotal('120', '-1'), RangeError)
})

test('normalizes Nigerian local WhatsApp numbers to E.164', () => {
  assert.equal(normalizeWhatsAppNumber('080 1234-5678'), '+2348012345678')
  assert.equal(normalizeWhatsAppNumber('+44 20 7946 0958'), '+442079460958')
  assert.equal(normalizeWhatsAppNumber('not a phone number'), null)
})
