import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canManageBusiness, canTransition, isBuyQuoteRespondable, isQuoteExpiryValid, orderRequestSchema } from './index.js';

test('SELL state machine only accepts an explicitly defined forward transition', () => {
  assert.equal(canTransition('SELL','SUBMITTED','AWAITING_ADMIN_CONTACT'), true);
  assert.equal(canTransition('SELL','SUBMITTED','AWAITING_CUSTOMER_TRANSFER'), false);
  assert.equal(canTransition('SELL','COMPLETED','SUBMITTED'), false);
});
test('BUY payment must be verified before crypto processing', () => {
  assert.equal(canTransition('BUY','PAYMENT_UNDER_REVIEW','PAYMENT_CONFIRMED'), true);
  assert.equal(canTransition('BUY','PAYMENT_UNDER_REVIEW','CRYPTO_TRANSFER_PROCESSING'), false);
});
test('order validation requires an idempotency key and rejects malformed quantities', () => {
  const valid = {assetSymbol:'USDT',network:'TRC20',quantity:'12.50',whatsapp:'+2348012345678',idempotencyKey:'1a2b3c4d-1111-4111-8111-111111111111'};
  assert.equal(orderRequestSchema.safeParse(valid).success,true);
  assert.equal(orderRequestSchema.safeParse({...valid,quantity:'1e9'}).success,false);
  assert.equal(orderRequestSchema.safeParse({...valid,idempotencyKey:undefined}).success,false);
});
test('new BUY and SELL order payloads may omit network and destination details', () => {
  const networkFree = {assetSymbol:'USDT',quantity:'12.50',whatsapp:'+2348012345678',idempotencyKey:'1a2b3c4d-1111-4111-8111-111111111111'};
  assert.equal(orderRequestSchema.safeParse(networkFree).success,true);
  assert.equal(orderRequestSchema.safeParse({...networkFree,network:'TRC20'}).success,true);
});
test('BUY quote expiry must be future-dated and cannot exceed the issue window', () => {
  const now = Date.parse('2026-12-17T08:00:00.000Z');
  assert.equal(isQuoteExpiryValid('2026-12-18T08:00:00.000Z', now), true);
  assert.equal(isQuoteExpiryValid('2026-12-17T07:59:59.000Z', now), false);
  assert.equal(isQuoteExpiryValid('2027-01-20T08:00:00.000Z', now), false);
  assert.equal(isQuoteExpiryValid('not-a-date', now), false);
});
test('only live issued quotes are actionable by the customer', () => {
  const now = Date.parse('2026-12-17T08:00:00.000Z');
  assert.equal(isBuyQuoteRespondable('ISSUED','2026-12-18T08:00:00.000Z',now),true);
  assert.equal(isBuyQuoteRespondable('ISSUED','2026-12-17T08:00:00.000Z',now),false);
  assert.equal(isBuyQuoteRespondable('ACCEPTED','2026-12-18T08:00:00.000Z',now),false);
});
test('business configuration permissions follow the admin role', () => {
  assert.equal(canManageBusiness('owner'),true);
  assert.equal(canManageBusiness('admin'),true);
  assert.equal(canManageBusiness('accountant'),true);
  assert.equal(canManageBusiness('support'),false);
  assert.equal(canManageBusiness('customer'),false);
});
