import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildNewOrderRecord } from './order-record.js';

const base = {
  orderId: 'MH-2026-ABC22345',
  assetId: '0e8fc3d1-685f-49f8-b56f-d748c778dbb9',
  assetSymbol: 'USDT',
  quantity: '12.50',
  whatsappEncrypted: 'encrypted-contact',
  whatsappHash: 'contact-digest',
  idempotencyKey: '1a2b3c4d-1111-4111-8111-111111111111'
};

test('BUY order records remain networkless and do not attach destination data unless supplied', () => {
  const row = buildNewOrderRecord({ ...base, side: 'BUY' });
  assert.equal(row.network_id, null);
  assert.equal(row.network_code, null);
  assert.equal(row.initial_rate_snapshot, null);
  assert.equal(row.status, 'AWAITING_QUOTE');
});

test('SELL order records never infer a network or rate snapshot from a single published network rate', () => {
  const availableSellRates = [{ network_id: 'rate-network-id', network_code: 'TRC20', unit_rate: '1250' }];
  assert.equal(availableSellRates.length, 1);
  const row = buildNewOrderRecord({ ...base, side: 'SELL' });
  assert.equal(row.network_id, null);
  assert.equal(row.network_code, null);
  assert.equal(row.initial_rate_snapshot, null);
  assert.equal(row.status, 'SUBMITTED');
});
