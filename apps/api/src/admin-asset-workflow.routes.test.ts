import assert from 'node:assert/strict';
import { test } from 'node:test';
import Fastify from 'fastify';
import type { SupabaseClient } from '@supabase/supabase-js';
import { assetSellWorkflowInput, registerAdminAssetWorkflowRoutes } from './admin-asset-workflow.routes.js';

const validAsset = {
  symbol: 'TEST',
  display_name: 'Test Asset',
  category: 'OTHER' as const,
  precision: 8
};
const networkId = '0e8fc3d1-685f-49f8-b56f-d748c778dbb9';
const actorId = '7db9dd01-3468-4e56-9884-10daf1e39d18';

function input(overrides: Record<string, unknown> = {}) {
  return {
    asset: validAsset,
    networkId,
    unitRate: '1250.50',
    currency: 'NGN',
    publicationStatus: 'PUBLISHED',
    ...overrides
  };
}

test('SELL price validation rejects zero, negative, malformed and excessive precision', () => {
  for (const unitRate of ['0', '0.000000000000', '-1', '-0.5', '1e3', '1.1234567890123', '1234567890123456789']) {
    assert.equal(assetSellWorkflowInput.safeParse(input({ unitRate })).success, false, `accepted invalid price ${unitRate}`);
  }
  for (const unitRate of ['0.000000000001', '1', '1250.123456789012']) {
    assert.equal(assetSellWorkflowInput.safeParse(input({ unitRate })).success, true, `rejected valid price ${unitRate}`);
  }
});

test('workflow requires metadata for new assets and a network/price for publish, but allows price-free draft and ask states', () => {
  assert.equal(assetSellWorkflowInput.safeParse(input({ asset: null, assetId: null })).success, false);
  assert.equal(assetSellWorkflowInput.safeParse(input({ networkId: null })).success, false);
  assert.equal(assetSellWorkflowInput.safeParse(input({ unitRate: null })).success, false);
  assert.equal(assetSellWorkflowInput.safeParse(input({ unitRate: null, networkId: null, publicationStatus: 'PUBLISHED' })).success, false);
  assert.equal(assetSellWorkflowInput.safeParse(input({ unitRate: null, networkId: null, publicationStatus: 'DRAFT' })).success, true);
  assert.equal(assetSellWorkflowInput.safeParse(input({ unitRate: null, networkId: null, publicationStatus: 'ASK_BEFORE_SENDING' })).success, true);
});

test('workflow endpoint requires authentication and a business-management role', async () => {
  let rpcCalls = 0;
  const client = {
    rpc: async () => { rpcCalls += 1; return { data: { saved: true }, error: null }; }
  } as unknown as SupabaseClient;
  const requests: Array<{ auth: { client: SupabaseClient; actor: string; role: string } | null; expected: number }> = [
    { auth: null, expected: 401 },
    { auth: { client, actor: actorId, role: 'support' }, expected: 403 },
    { auth: { client, actor: actorId, role: 'owner' }, expected: 201 }
  ];

  for (const request of requests) {
    const app = Fastify();
    registerAdminAssetWorkflowRoutes(app, async () => request.auth);
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/config/assets/workflow',
      payload: input()
    });
    assert.equal(response.statusCode, request.expected);
    await app.close();
  }
  assert.equal(rpcCalls, 1, 'only the authorized admin request may call the database RPC');
});
