import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canTransition, orderRequestSchema } from './index.js';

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
