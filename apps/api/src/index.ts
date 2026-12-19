import Fastify, { type FastifyRequest } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';
import { canTransition, isBuyQuoteRespondable, orderRequestSchema, trackRequestSchema, transactionReferenceSchema } from '@maman/shared';
import { registerAdminManagementRoutes } from './admin-management.routes.js';
import { registerAdminAssetWorkflowRoutes } from './admin-asset-workflow.routes.js';

async function main() {
const app = Fastify({ logger: { level: process.env.LOG_LEVEL ?? 'info', redact: ['req.headers.authorization', 'req.body.whatsapp', 'req.body.phone', 'res.headers.set-cookie'] }, bodyLimit: 64 * 1024 });
const origin = process.env.WEB_ORIGIN;
const supabaseUrl = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const lookupKey = process.env.PII_LOOKUP_HMAC_KEY;
const encryptionKey = process.env.PII_ENCRYPTION_KEY;
let db: SupabaseClient | null = null;
if (supabaseUrl && serviceKey) db = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

await app.register(helmet, { contentSecurityPolicy: false });
await app.register(cors, { origin: origin ? [origin] : false, credentials: false, methods: ['GET','POST','PATCH','OPTIONS'] });
await app.register(rateLimit, { max: 60, timeWindow: '1 minute' });
app.setErrorHandler((error, request, reply) => {
  request.log.error({ err: error, path: request.url }, 'Request failed');
  const status = (error as { statusCode?: number }).statusCode;
  return reply.code(status && status >= 400 && status < 500 ? status : 500).send({ ok: false, error: status === 429 ? 'Please wait before trying again.' : 'The request could not be completed.' });
});

function requireDb(): SupabaseClient {
  if (!db) throw Object.assign(new Error('Service not configured'), { statusCode: 503 });
  return db;
}
function normalizePhone(value: string): string {
  const compact = value.replace(/[\s().-]/g, '');
  if (!/^\+?[1-9]\d{7,14}$/.test(compact)) throw Object.assign(new Error('Invalid contact'), { statusCode: 400 });
  return compact.startsWith('+') ? compact : `+${compact}`;
}
function phoneDigest(phone: string): string {
  if (!lookupKey) throw Object.assign(new Error('Contact protection is not configured'), { statusCode: 503 });
  return createHmac('sha256', lookupKey).update(phone).digest('hex');
}
function encryptPhone(phone: string): string {
  if (!encryptionKey || !/^[0-9a-f]{64}$/i.test(encryptionKey)) throw Object.assign(new Error('Contact encryption is not configured'), { statusCode: 503 });
  const iv = randomBytes(12); const cipher = createCipheriv('aes-256-gcm', Buffer.from(encryptionKey, 'hex'), iv);
  const encrypted = Buffer.concat([cipher.update(phone, 'utf8'), cipher.final()]);
  return `${iv.toString('hex')}.${cipher.getAuthTag().toString('hex')}.${encrypted.toString('hex')}`;
}
function decryptPhone(value: string): string | null {
  if (!encryptionKey || !/^[0-9a-f]{64}$/i.test(encryptionKey)) return null;
  try {
    const [ivHex, tagHex, encryptedHex] = value.split('.');
    if (!ivHex || !tagHex || !encryptedHex) return null;
    const decipher = createDecipheriv('aes-256-gcm', Buffer.from(encryptionKey, 'hex'), Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    return Buffer.concat([decipher.update(Buffer.from(encryptedHex, 'hex')), decipher.final()]).toString('utf8');
  } catch { return null; }
}
function whatsappUrl(phone: string | null, orderId: string): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, '');
  return digits ? `https://wa.me/${digits}?text=${encodeURIComponent(`Hello, this is MAMAN HAIDAR regarding order ${orderId}.`)}` : null;
}
function generateOrderId(): string {
  const token = randomBytes(5).toString('hex').toUpperCase().replace(/[01]/g, '2');
  return `MH-${new Date().getUTCFullYear()}-${token}`;
}
function noMatch(reply: import('fastify').FastifyReply) { return reply.code(404).send({ ok: false, error: 'Order details could not be verified.' }); }
function dbFailure(result: { error: { message: string } | null }): never | void {
  if (result.error) throw Object.assign(new Error('Database operation failed'), { cause: result.error, statusCode: 500 });
}

app.get('/health', async () => ({ ok: true, service: 'maman-haidar-api', databaseConfigured: Boolean(db && lookupKey && encryptionKey) }));
app.get('/api/v1/public/settings', async () => ({ ok: true, data: { businessName: 'MAMAN HAIDAR', whatsappConfigured: Boolean(process.env.WHATSAPP_BUSINESS_NUMBER), sellRatesAvailable: Boolean(db) } }));
app.get('/api/v1/public/assets', async (_request, reply) => {
  reply.header('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate').header('Pragma', 'no-cache').header('Expires', '0');
  const client = requireDb();
  const result = await client.from('assets').select('id,symbol,display_name,category,description,icon_path,ask_before_sending,precision,asset_networks(enabled,networks(code,display_name,enabled))').eq('enabled', true).eq('public_visible', true).in('publication_status', ['PUBLISHED','ASK_BEFORE_SENDING']).is('archived_at', null).order('display_order');
  if (result.error) return reply.code(503).send({ ok: false, error: 'Asset information is temporarily unavailable.' });
  return { ok: true, data: result.data ?? [] };
});
app.get('/api/v1/public/sell-rates', async (_request, reply) => {
  reply.header('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate').header('Pragma', 'no-cache').header('Expires', '0');
  const client = requireDb();
  const [result, supportedPairs] = await Promise.all([
    client.from('sell_rates').select('asset_id,network_id,unit_rate,currency,effective_at,updated_at,assets!inner(symbol,display_name,icon_path,enabled,public_visible,ask_before_sending,publication_status,archived_at),networks!inner(code,display_name,enabled)').eq('published', true).eq('ask_before_sending', false).lte('effective_at', new Date().toISOString()).eq('assets.enabled', true).eq('assets.public_visible', true).eq('assets.ask_before_sending', false).eq('assets.publication_status', 'PUBLISHED').is('assets.archived_at', null).eq('networks.enabled', true).order('effective_at', { ascending: false }).order('updated_at', { ascending: false }),
    client.from('asset_networks').select('asset_id,network_id').eq('enabled', true)
  ]);
  if (result.error || supportedPairs.error) return reply.code(503).send({ ok: false, error: 'Rates are temporarily unavailable.' });
  const supported = new Set((supportedPairs.data ?? []).map(pair => `${pair.asset_id}:${pair.network_id}`));
  const latestByPair = new Map<string, NonNullable<typeof result.data>[number]>();
  for (const rate of result.data ?? []) {
    const key = `${rate.asset_id}:${rate.network_id}`;
    if (supported.has(key) && !latestByPair.has(key)) latestByPair.set(key, rate);
  }
  return { ok: true, data: [...latestByPair.values()] };
});

async function createOrder(side: 'BUY'|'SELL', body: unknown, reply: import('fastify').FastifyReply) {
  const parsed = orderRequestSchema.safeParse(body);
  if (!parsed.success) return reply.code(400).send({ ok: false, error: 'Please check the order details and try again.' });
  const client = requireDb();
  const phone = normalizePhone(parsed.data.whatsapp);
  const phoneHash = phoneDigest(phone);
  const phoneEncrypted = encryptPhone(phone);
  const requestedNetworkCode = side === 'SELL' ? parsed.data.network?.trim().toUpperCase() : undefined;
  const existing = await client.from('orders').select('id,order_id,side,asset_symbol,network_code,quantity,status,created_at,whatsapp_hash,initial_rate_snapshot').eq('idempotency_key', parsed.data.idempotencyKey).maybeSingle();
  if (existing.error) return reply.code(503).send({ ok: false, error: 'The order could not be verified. Please try again shortly.' });
  if (existing.data) {
    const storedSnapshot = existing.data.initial_rate_snapshot as { networkCode?: string } | null;
    const storedNetworkCode = storedSnapshot?.networkCode ?? existing.data.network_code;
    if (existing.data.whatsapp_hash !== phoneHash || existing.data.side !== side || existing.data.asset_symbol !== parsed.data.assetSymbol || String(existing.data.quantity) !== parsed.data.quantity || (requestedNetworkCode && storedNetworkCode !== requestedNetworkCode)) return reply.code(409).send({ ok: false, error: 'This request key was already used for different order details.' });
    return { ok: true, data: { orderId: existing.data.order_id, side: existing.data.side, assetSymbol: existing.data.asset_symbol, network: existing.data.network_code, quantity: existing.data.quantity, status: existing.data.status, createdAt: existing.data.created_at, rateSnapshot: existing.data.initial_rate_snapshot ?? null, walletInstructions: null, bankInstructions: null } };
  }
  const asset = await client.from('assets').select('id,symbol,enabled,public_visible,ask_before_sending,publication_status').eq('symbol', parsed.data.assetSymbol).eq('enabled', true).eq('public_visible', true).in('publication_status', ['PUBLISHED','ASK_BEFORE_SENDING']).is('archived_at', null).maybeSingle();
  if (asset.error || !asset.data) return reply.code(400).send({ ok: false, error: 'That asset is unavailable for new requests.' });
  let selectedNetwork: { id: string; code: string } | null = null;
  if (requestedNetworkCode) {
    const network = await client.from('networks').select('id,code').eq('code', requestedNetworkCode).eq('enabled', true).maybeSingle();
    if (network.error) return reply.code(503).send({ ok: false, error: 'The selected network could not be verified.' });
    if (!network.data) return reply.code(400).send({ ok: false, error: 'That network is unavailable for this request.' });
    const pair = await client.from('asset_networks').select('network_id').eq('asset_id', asset.data.id).eq('network_id', network.data.id).eq('enabled', true).maybeSingle();
    if (pair.error) return reply.code(503).send({ ok: false, error: 'The selected asset/network pair could not be verified.' });
    if (!pair.data) return reply.code(400).send({ ok: false, error: 'That network is not enabled for this asset.' });
    selectedNetwork = network.data;
  }
  let rateSnapshot: Record<string, string> | null = null;
  if (side === 'SELL' && !asset.data.ask_before_sending) {
    let rateQuery = client.from('sell_rates').select('unit_rate,currency,network_id,effective_at,networks!inner(code,enabled)').eq('asset_id', asset.data.id).eq('published', true).eq('ask_before_sending', false).lte('effective_at', new Date().toISOString()).eq('networks.enabled', true).order('effective_at', { ascending: false }).order('updated_at', { ascending: false }).limit(50);
    if (selectedNetwork) rateQuery = rateQuery.eq('network_id', selectedNetwork.id);
    const [rates, supportedPairs] = await Promise.all([
      rateQuery,
      client.from('asset_networks').select('network_id').eq('asset_id', asset.data.id).eq('enabled', true)
    ]);
    if (rates.error || supportedPairs.error) return reply.code(503).send({ ok: false, error: 'The latest SELL price could not be verified.' });
    const enabledNetworkIds = new Set((supportedPairs.data ?? []).map(pair => pair.network_id));
    const pairs = (rates.data ?? []).filter(rate => enabledNetworkIds.has(rate.network_id));
    const latestByPair = new Map<string, (typeof pairs)[number]>();
    for (const rate of pairs) {
      const key = rate.network_id;
      if (!latestByPair.has(key)) latestByPair.set(key, rate);
    }
    const latestRates = [...latestByPair.values()];
    const newest = selectedNetwork ? latestRates.find(rate => rate.network_id === selectedNetwork?.id) : latestRates.length === 1 ? latestRates[0] : undefined;
    if (requestedNetworkCode && !newest) return reply.code(400).send({ ok: false, error: 'The selected network no longer has a published SELL price.' });
    if (newest) {
      const relation = newest.networks as { code?: string } | { code?: string }[] | null;
      const networkCode = selectedNetwork?.code ?? (Array.isArray(relation) ? relation[0]?.code : relation?.code);
      if (networkCode) {
        selectedNetwork ??= { id: newest.network_id, code: networkCode };
        rateSnapshot = { unitRate: String(newest.unit_rate), currency: newest.currency, networkId: newest.network_id, networkCode };
      }
    }
  }
  const orderId = generateOrderId();
  const inserted = await client.from('orders').insert({ order_id: orderId, side, asset_id: asset.data.id, asset_symbol: asset.data.symbol, network_id: selectedNetwork?.id ?? null, network_code: selectedNetwork?.code ?? null, quantity: parsed.data.quantity, whatsapp_encrypted: phoneEncrypted, whatsapp_hash: phoneHash, destination_address: side === 'BUY' ? parsed.data.destinationAddress ?? null : null, destination_memo: side === 'BUY' ? parsed.data.destinationMemo ?? null : null, idempotency_key: parsed.data.idempotencyKey, status: side === 'BUY' ? 'AWAITING_QUOTE' : 'SUBMITTED', initial_rate_snapshot: rateSnapshot }).select('id,order_id,side,asset_symbol,network_code,quantity,status,created_at').single();
  if (inserted.error) {
    // A concurrent request with the same idempotency key may win the insert race.
    const raced = await client.from('orders').select('order_id,side,asset_symbol,network_code,quantity,status,created_at,whatsapp_hash,initial_rate_snapshot').eq('idempotency_key', parsed.data.idempotencyKey).maybeSingle();
    if (raced.data) {
      const storedSnapshot = raced.data.initial_rate_snapshot as { networkCode?: string } | null;
      const storedNetworkCode = storedSnapshot?.networkCode ?? raced.data.network_code;
      if (raced.data.whatsapp_hash !== phoneHash || raced.data.side !== side || raced.data.asset_symbol !== parsed.data.assetSymbol || String(raced.data.quantity) !== parsed.data.quantity || (requestedNetworkCode && storedNetworkCode !== requestedNetworkCode)) return reply.code(409).send({ ok: false, error: 'This request key was already used for different order details.' });
      return { ok: true, data: { orderId: raced.data.order_id, side: raced.data.side, assetSymbol: raced.data.asset_symbol, network: raced.data.network_code, quantity: raced.data.quantity, status: raced.data.status, createdAt: raced.data.created_at, rateSnapshot: raced.data.initial_rate_snapshot ?? null, walletInstructions: null, bankInstructions: null } };
    }
    return reply.code(503).send({ ok: false, error: 'The order could not be saved. Please try again shortly.' });
  }
  return reply.code(201).send({ ok: true, data: { orderId: inserted.data.order_id, side: inserted.data.side, assetSymbol: inserted.data.asset_symbol, network: inserted.data.network_code, quantity: inserted.data.quantity, status: inserted.data.status, createdAt: inserted.data.created_at, rateSnapshot, walletInstructions: null, bankInstructions: null } });
}
app.post('/api/v1/orders/sell', async (request, reply) => createOrder('SELL', request.body, reply));
app.post('/api/v1/orders/buy', async (request, reply) => createOrder('BUY', request.body, reply));

app.post('/api/v1/orders/track', { config: { rateLimit: { max: 8, timeWindow: '15 minutes' } } }, async (request, reply) => {
  const parsed = trackRequestSchema.safeParse(request.body);
  if (!parsed.success) return noMatch(reply);
  const client = requireDb(); const phone = normalizePhone(parsed.data.whatsapp);
  const order = await client.from('orders').select('id,order_id,side,asset_symbol,network_code,quantity,status,created_at,initial_rate_snapshot,quote_id,quote_amount,quote_currency,quote_expires_at,quote_terms,quote_accepted_at').eq('order_id', parsed.data.orderId).eq('whatsapp_hash', phoneDigest(phone)).maybeSingle();
  if (order.error || !order.data) return noMatch(reply);
  const timeline = await client.from('order_status_history').select('new_status,created_at,customer_message').eq('order_id', order.data.id).eq('customer_visible', true).order('created_at');
  const response: Record<string, unknown> = { orderId: order.data.order_id, side: order.data.side, assetSymbol: order.data.asset_symbol, network: order.data.network_code, quantity: order.data.quantity, status: order.data.status, createdAt: order.data.created_at, timeline: (timeline.data ?? []).map((item) => ({ status: item.new_status, at: item.created_at, message: item.customer_message ?? 'Status updated.' })), walletInstructions: null, bankInstructions: null, quote: null, offers: [] };
  const genericQuote = await client.from('order_quotes').select('id,side,version,asset_symbol,quantity,unit_rate,currency,fees,total,terms,expires_at,status').eq('order_id', order.data.id).order('version', {ascending:false}).limit(1).maybeSingle();
  if (order.data.side === 'SELL') {
    if (genericQuote.data) { const q=genericQuote.data; response.quote={quoteId:q.id,side:q.side,amount:String(q.total),currency:q.currency,unitRate:String(q.unit_rate),fees:String(q.fees),total:String(q.total),assetSymbol:q.asset_symbol,quantity:String(q.quantity),terms:q.terms,expiresAt:q.expires_at,status:q.status,canRespond:q.status==='ISSUED'&&order.data.status==='AWAITING_CUSTOMER_ACCEPTANCE'&&isBuyQuoteRespondable(q.status,q.expires_at)}; }
    if (order.data.initial_rate_snapshot) response.rateSnapshot = order.data.initial_rate_snapshot;
    const wallet = await client.from('order_wallet_snapshots').select('asset_symbol,network_code,wallet_address,memo_requirement,network_instructions,approved_at').eq('order_id', order.data.id).not('approved_at', 'is', null).maybeSingle();
    if (wallet.data?.approved_at) response.walletInstructions = { asset: wallet.data.asset_symbol, network: wallet.data.network_code, address: wallet.data.wallet_address, memo: wallet.data.memo_requirement, networkInstructions: wallet.data.network_instructions };
  } else if (order.data.side === 'BUY') {
    const offers = await client.from('buy_offer_versions').select('id,version,asset_symbol,quantity,unit_rate,total_amount,currency,sender_type,status,accepted_at,expires_at,created_at').eq('order_id', order.data.id).order('version', { ascending: false }).limit(100);
    if (offers.error) return reply.code(503).send({ ok: false, error: 'Order negotiation is temporarily unavailable.' });
    response.offers = (offers.data ?? []).map((q) => ({ offerId: q.id, version: q.version, assetSymbol: q.asset_symbol, quantity: String(q.quantity), unitRate: String(q.unit_rate), total: String(q.total_amount), currency: q.currency, senderType: q.sender_type, status: q.status, acceptedAt: q.accepted_at, expiresAt: q.expires_at, createdAt: q.created_at, canRespond: q.status === 'ACTIVE' && new Date(q.expires_at).getTime() > Date.now() }));
    const latest = (offers.data ?? [])[0];
    if (latest) response.quote = { quoteId: latest.id, side: 'BUY', amount: String(latest.total_amount), currency: latest.currency, unitRate: String(latest.unit_rate), total: String(latest.total_amount), expiresAt: latest.expires_at, status: latest.status, canRespond: latest.status === 'ACTIVE' && new Date(latest.expires_at).getTime() > Date.now() };
  } else if (genericQuote.data) {
    const q = genericQuote.data; response.quote = { quoteId:q.id,side:q.side,amount:String(q.total),currency:q.currency,unitRate:String(q.unit_rate),fees:String(q.fees),total:String(q.total),assetSymbol:q.asset_symbol,quantity:String(q.quantity),terms:q.terms,expiresAt:q.expires_at,status:q.status,canRespond:q.status==='ISSUED'&&order.data.status==='AWAITING_CUSTOMER_ACCEPTANCE'&&isBuyQuoteRespondable(q.status,q.expires_at) };
  } else if (order.data.quote_id && order.data.quote_amount && order.data.quote_currency) {
    const quote = await client.from('buy_quotes').select('unit_rate,network_terms,expires_at,status').eq('id', order.data.quote_id).maybeSingle();
    if (quote.data) response.quote = { amount: order.data.quote_amount, currency: order.data.quote_currency, unitRate: quote.data.unit_rate, terms: quote.data.network_terms, expiresAt: quote.data.expires_at, status: quote.data.status, canRespond: order.data.status === 'AWAITING_CUSTOMER_ACCEPTANCE' && isBuyQuoteRespondable(quote.data.status, quote.data.expires_at) };
    const bank = await client.from('order_bank_snapshots').select('bank_name,account_name,account_number,amount_expected,currency,attached_at').eq('order_id', order.data.id).maybeSingle();
    if (bank.data && order.data.quote_accepted_at && ['QUOTE_ACCEPTED','AWAITING_PAYMENT_DETAILS','AWAITING_CUSTOMER_PAYMENT','RECEIPT_SUBMITTED','PAYMENT_UNDER_REVIEW','PAYMENT_CONFIRMED'].includes(order.data.status)) response.bankInstructions = bank.data;
  }
  if (order.data.side === 'BUY' && (order.data.quote_accepted_at || order.data.status === 'PRICE_AGREED') && ['PRICE_AGREED','QUOTE_ACCEPTED','AWAITING_PAYMENT_DETAILS','AWAITING_CUSTOMER_PAYMENT','RECEIPT_SUBMITTED','PAYMENT_UNDER_REVIEW','PAYMENT_CONFIRMED'].includes(order.data.status)) {
    const bank = await client.from('order_bank_snapshots').select('bank_name,account_name,account_number,amount_expected,currency,attached_at').eq('order_id', order.data.id).maybeSingle();
    if (bank.data) response.bankInstructions = bank.data;
  }
  return { ok: true, data: response };
});
app.post('/api/v1/orders/transfer-reference', async (request, reply) => {
  const parsed = transactionReferenceSchema.safeParse(request.body);
  if (!parsed.success) return reply.code(400).send({ ok: false, error: 'Reference could not be submitted.' });
  const client = requireDb(); const phone = normalizePhone(parsed.data.whatsapp);
  const order = await client.from('orders').select('id,side,status').eq('order_id', parsed.data.orderId).eq('whatsapp_hash', phoneDigest(phone)).maybeSingle();
  if (!order.data || order.data.side !== 'SELL' || order.data.status !== 'AWAITING_CUSTOMER_TRANSFER') return noMatch(reply);
  const saved = await client.from('orders').update({ customer_transaction_reference: parsed.data.reference, status: 'TRANSFER_REPORTED' }).eq('id', order.data.id).eq('status', order.data.status).select('id').maybeSingle();
  if (saved.error || !saved.data) return reply.code(409).send({ ok: false, error: 'Reference could not be submitted.' });
  await client.from('order_status_history').insert({ order_id: order.data.id, old_status: order.data.status, new_status: 'TRANSFER_REPORTED', actor_type: 'customer', customer_visible: true, customer_message: 'Transaction reference submitted; receipt of the asset is not yet confirmed.' });
  return { ok: true, data: { received: true, status: 'TRANSFER_REPORTED' } };
});

app.post('/api/v1/orders/buy-offer/counter', { config: { rateLimit: { max: 8, timeWindow: '15 minutes' } } }, async (request, reply) => {
  const body = request.body as { orderId?: unknown; whatsapp?: unknown; unitRate?: unknown };
  if (typeof body.orderId !== 'string' || typeof body.whatsapp !== 'string' || typeof body.unitRate !== 'string' || !/^\d+(?:\.\d{1,12})?$/.test(body.unitRate)) return reply.code(400).send({ ok: false, error: 'Enter a valid proposed price.' });
  let phone: string; try { phone = normalizePhone(body.whatsapp); } catch { return noMatch(reply); }
  const result = await requireDb().rpc('customer_counter_buy_offer', { p_order_ref: body.orderId, p_phone_hash: phoneDigest(phone), p_unit_rate: body.unitRate });
  if (result.error) return reply.code(409).send({ ok: false, error: 'This offer is no longer available for a counteroffer.' });
  return { ok: true, data: result.data };
});

app.post('/api/v1/orders/buy-offer/accept', { config: { rateLimit: { max: 8, timeWindow: '15 minutes' } } }, async (request, reply) => {
  const body = request.body as { orderId?: unknown; whatsapp?: unknown };
  if (typeof body.orderId !== 'string' || typeof body.whatsapp !== 'string') return noMatch(reply);
  let phone: string; try { phone = normalizePhone(body.whatsapp); } catch { return noMatch(reply); }
  const result = await requireDb().rpc('accept_buy_offer', { p_order_ref: body.orderId, p_actor_type: 'customer', p_phone_hash: phoneDigest(phone), p_actor: null });
  if (result.error) return reply.code(409).send({ ok: false, error: 'This offer is expired, replaced, or unavailable.' });
  return { ok: true, data: result.data };
});

async function adminClient(request: FastifyRequest): Promise<{ client: SupabaseClient; actor: string; role: string } | null> {
  const token = request.headers.authorization?.replace(/^Bearer\s+/i, '');
  if (!db || !token) return null;
  const auth = await db.auth.getUser(token);
  if (auth.error || !auth.data.user) return null;
  const profile = await db.from('admin_profiles').select('user_id,role,active').eq('user_id', auth.data.user.id).eq('active', true).maybeSingle();
  if (profile.error || !profile.data) return null;
  return { client: db, actor: auth.data.user.id, role: profile.data.role };
}
app.get('/api/v1/admin/dashboard', async (request, reply) => {
  const auth = await adminClient(request); if (!auth) return reply.code(401).send({ ok: false, error: 'Administrator authentication required.' });
  const [result, unread] = await Promise.all([auth.client.from('orders').select('side,status,created_at').limit(1000), auth.client.from('order_notifications').select('id').eq('recipient_role','admin').is('read_at',null).limit(1000)]);
  if (result.error) return reply.code(503).send({ ok: false, error: 'Dashboard data is unavailable.' });
  const rows = result.data ?? [];
  return { ok: true, data: { totalOrders: rows.length, newOrders: rows.filter(x => x.status === 'SUBMITTED').length, pendingBuy: rows.filter(x => x.side === 'BUY' && x.status !== 'COMPLETED').length, pendingSell: rows.filter(x => x.side === 'SELL' && x.status !== 'COMPLETED').length, completed: rows.filter(x => x.status === 'COMPLETED').length, unreadCount: unread.error ? 0 : (unread.data?.length ?? 0) } };
});
app.get('/api/v1/admin/orders', async (request, reply) => {
  const auth = await adminClient(request); if (!auth) return reply.code(401).send({ ok: false, error: 'Administrator authentication required.' });
  const query = request.query as { side?: string; status?: string; search?: string; limit?: string; offset?: string };
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 30)); const offset = Math.max(0, Number(query.offset) || 0);
  let builder = auth.client.from('orders').select('id,order_id,side,asset_id,asset_symbol,network_id,network_code,quantity,status,created_at,updated_at,whatsapp_encrypted,initial_rate_snapshot', { count: 'exact' }).order('created_at', { ascending: false }).range(offset, offset + limit - 1);
  if (query.side === 'BUY' || query.side === 'SELL') builder = builder.eq('side', query.side);
  if (query.status) builder = builder.eq('status', query.status);
  if (query.search && /^MH-\d{4}-[A-Z2-9]{8}$/.test(query.search)) builder = builder.eq('order_id', query.search);
  const result = await builder;
  if (result.error) return reply.code(503).send({ ok: false, error: 'Orders are unavailable.' });
  const orderRows = result.data ?? [];
  const ids = orderRows.map(o=>o.id);
  const pending = ids.length ? await auth.client.from('order_notifications').select('order_id').in('order_id',ids).eq('recipient_role','admin').is('read_at',null).limit(1000) : {data:[],error:null};
  const unreadByOrder = new Map<string,number>(); for(const n of pending.data??[]) unreadByOrder.set(n.order_id,(unreadByOrder.get(n.order_id)??0)+1);
  const items = orderRows.map(order => {
    const snapshot = order.initial_rate_snapshot as { unitRate?: string; currency?: string } | null;
    const rate = snapshot?.unitRate ? Number(snapshot.unitRate) : null;
    const quantity = Number(order.quantity);
    const estimatedValue = rate !== null && Number.isFinite(quantity) ? { amount: String(rate * quantity), currency: snapshot?.currency ?? 'NGN' } : null;
    return { ...order, unreadCount: unreadByOrder.get(order.id)??0, whatsappUrl: whatsappUrl(decryptPhone(order.whatsapp_encrypted), order.order_id), estimatedValue };
  });
  return { ok: true, data: { items, count: result.count ?? 0, limit, offset } };
});
app.patch('/api/v1/admin/orders/:orderId/status', async (request, reply) => {
  const auth = await adminClient(request); if (!auth) return reply.code(401).send({ ok: false, error: 'Administrator authentication required.' });
  const body = request.body as { status?: unknown; reason?: unknown };
  if (typeof body.status !== 'string' || (body.reason !== undefined && (typeof body.reason !== 'string' || body.reason.length > 500))) return reply.code(400).send({ ok: false, error: 'Invalid status transition.' });
  const client = auth.client;
  const order = await client.from('orders').select('id,side,status').eq('order_id', (request.params as {orderId:string}).orderId).maybeSingle();
  if (!order.data || (order.data.side !== 'BUY' && order.data.side !== 'SELL') || !canTransition(order.data.side, order.data.status, body.status)) return reply.code(409).send({ ok: false, error: 'Invalid status transition.' });
  if (body.status === 'PAYMENT_CONFIRMED' && order.data.side !== 'BUY') return reply.code(409).send({ ok: false, error: 'This action is unavailable.' });
  if (body.status === 'AWAITING_CUSTOMER_TRANSFER' || ['QUOTE_SENT','AWAITING_CUSTOMER_ACCEPTANCE','QUOTE_ACCEPTED','AWAITING_PAYMENT_DETAILS','AWAITING_CUSTOMER_PAYMENT'].includes(body.status)) return reply.code(409).send({ ok: false, error: 'Use the order-specific wallet approval or quote workflow for this status.' });
  const updated = await client.from('orders').update({ status: body.status }).eq('id', order.data.id).eq('status', order.data.status).select('id,status').maybeSingle();
  if (updated.error || !updated.data) return reply.code(409).send({ ok: false, error: 'Order status changed; reload and try again.' });
  await client.from('order_status_history').insert({ order_id: order.data.id, old_status: order.data.status, new_status: body.status, actor_type: 'admin', actor_id: auth.actor, customer_visible: true, customer_message: typeof body.reason === 'string' ? body.reason : null });
  await client.from('audit_logs').insert({ actor_type: 'admin', actor_id: auth.actor, action: 'order.status_changed', entity_type: 'order', entity_id: order.data.id, metadata: { old_status: order.data.status, new_status: body.status } });
  return { ok: true, data: { status: updated.data.status } };
});

// Pollable order-specific messaging APIs; no browser client is granted direct table access.
app.post('/api/v1/orders/chat', { config: { rateLimit: { max: 12, timeWindow: '15 minutes' } } }, async (request, reply) => {
  const body = request.body as { orderId?: unknown; whatsapp?: unknown; action?: unknown; message?: unknown };
  if (typeof body.orderId !== 'string' || typeof body.whatsapp !== 'string') return noMatch(reply);
  let phone: string; try { phone = normalizePhone(body.whatsapp); } catch { return noMatch(reply); }
  const client = requireDb(); const hash = phoneDigest(phone);
  if (body.action === 'send') {
    if (typeof body.message !== 'string' || body.message.trim().length < 1 || body.message.length > 4000) return reply.code(400).send({ok:false,error:'Message must be between 1 and 4000 characters.'});
    const result = await client.rpc('customer_send_order_message', {p_order_ref:body.orderId,p_phone_hash:hash,p_body:body.message});
    if (result.error) return noMatch(reply);
  } else if (body.action === 'read') {
    const result = await client.rpc('mark_order_messages_read',{p_order_ref:body.orderId,p_phone_hash:hash,p_reader_role:'customer'}); if (result.error) return noMatch(reply);
  }
  const order = await client.from('orders').select('id,status').eq('order_id',body.orderId).eq('whatsapp_hash',hash).maybeSingle();
  if (!order.data) return noMatch(reply);
  const orderStatus = order.data.status;
  const [messages,reads,unread] = await Promise.all([
    client.from('order_messages').select('id,sender_role,body,message_type,quote_id,created_at').eq('order_id',order.data.id).order('created_at').limit(200),
    client.from('order_message_reads').select('reader_role,last_read_at').eq('order_id',order.data.id),
    client.from('order_notifications').select('id').eq('order_id',order.data.id).eq('recipient_role','customer').is('read_at',null).limit(100)
  ]);
  if (messages.error || reads.error || unread.error) return reply.code(503).send({ok:false,error:'Conversation is temporarily unavailable.'});
  const quoteIds=(messages.data??[]).map(m=>m.quote_id).filter((id):id is string=>Boolean(id));
  const quotes=quoteIds.length?await client.from('order_quotes').select('id,side,version,asset_symbol,quantity,unit_rate,currency,fees,total,expires_at,terms,status,decided_at,created_at').in('id',quoteIds).limit(100):{data:[],error:null};
  if(quotes.error)return reply.code(503).send({ok:false,error:'Conversation is temporarily unavailable.'});
  const quoteMap=new Map((quotes.data??[]).map(q=>[q.id,{quoteId:q.id,side:q.side,version:q.version,assetSymbol:q.asset_symbol,quantity:String(q.quantity),unitRate:String(q.unit_rate),currency:q.currency,fees:String(q.fees),total:String(q.total),expiresAt:q.expires_at,terms:q.terms,status:q.status,canRespond:q.status==='ISSUED'&&orderStatus==='AWAITING_CUSTOMER_ACCEPTANCE'&&isBuyQuoteRespondable(q.status,q.expires_at)}]));
  const hydrated=(messages.data??[]).map(m=>({...m,senderRole:m.sender_role.toUpperCase(),type:m.message_type==='quote'?'QUOTE':m.message_type.toUpperCase(),quote:m.quote_id?quoteMap.get(m.quote_id)??null:null}));
  return {ok:true,data:{messages:hydrated,quotes:quotes.data??[],reads:reads.data??[],unreadCount:unread.data?.length??0}};
});
app.post('/api/v1/admin/orders/:orderId/chat', async (request, reply) => {
  const auth=await adminClient(request); if(!auth)return reply.code(401).send({ok:false,error:'Administrator authentication required.'});
  const id=(request.params as {orderId:string}).orderId; const body=request.body as {action?:unknown;message?:unknown}; const c=auth.client;
  if(body.action==='send') {
    if(typeof body.message!=='string'||body.message.trim().length<1||body.message.length>4000)return reply.code(400).send({ok:false,error:'Invalid message.'});
    const r=await c.rpc('admin_send_order_message',{p_order_ref:id,p_body:body.message,p_actor:auth.actor,p_kind:'text'}); if(r.error)return reply.code(409).send({ok:false,error:'Message could not be sent.'});
  } else if(body.action==='read') { const r=await c.rpc('mark_order_messages_read',{p_order_ref:id,p_phone_hash:'',p_reader_role:'admin'}); if(r.error)return noMatch(reply); }
  else if(body.action==='note') {
    if(typeof body.message!=='string'||body.message.trim().length<1||body.message.length>4000)return reply.code(400).send({ok:false,error:'Invalid internal note.'});
    const order=await c.from('orders').select('id').eq('order_id',id).maybeSingle();if(!order.data)return noMatch(reply);
    const saved=await c.from('order_internal_notes').insert({order_id:order.data.id,author_id:auth.actor,body:body.message.trim()}).select('id').single();if(saved.error)return reply.code(503).send({ok:false,error:'Internal note could not be saved.'});
  }
  const order=await c.from('orders').select('id').eq('order_id',id).maybeSingle(); if(!order.data)return noMatch(reply);
  const [messages,notes,unread]=await Promise.all([c.from('order_messages').select('id,sender_role,sender_id,body,message_type,quote_id,created_at').eq('order_id',order.data.id).order('created_at').limit(200),c.from('order_internal_notes').select('id,author_id,body,created_at').eq('order_id',order.data.id).order('created_at').limit(100),c.from('order_notifications').select('id').eq('order_id',order.data.id).eq('recipient_role','admin').is('read_at',null).limit(100)]);
  if(messages.error||notes.error||unread.error)return reply.code(503).send({ok:false,error:'Conversation is temporarily unavailable.'});
  const quoteIds=(messages.data??[]).map(m=>m.quote_id).filter((qid):qid is string=>Boolean(qid));
  const quotes=quoteIds.length?await c.from('order_quotes').select('id,side,version,asset_symbol,quantity,unit_rate,currency,fees,total,expires_at,terms,status,decided_at,created_at').in('id',quoteIds).limit(100):{data:[],error:null};
  if(quotes.error)return reply.code(503).send({ok:false,error:'Conversation is temporarily unavailable.'});
  const quoteMap=new Map((quotes.data??[]).map(q=>[q.id,{quoteId:q.id,side:q.side,version:q.version,assetSymbol:q.asset_symbol,quantity:String(q.quantity),unitRate:String(q.unit_rate),currency:q.currency,fees:String(q.fees),total:String(q.total),expiresAt:q.expires_at,terms:q.terms,status:q.status}]));
  const hydrated=(messages.data??[]).map(m=>({...m,senderRole:m.sender_role.toUpperCase(),type:m.message_type==='quote'?'QUOTE':m.message_type.toUpperCase(),quote:m.quote_id?quoteMap.get(m.quote_id)??null:null}));
  const buyOffers = await c.from('buy_offer_versions').select('id,version,asset_symbol,quantity,unit_rate,total_amount,currency,sender_type,status,accepted_at,expires_at,created_at').eq('order_id', order.data.id).order('version',{ascending:false}).limit(100);
  if (buyOffers.error) return reply.code(503).send({ok:false,error:'Conversation is temporarily unavailable.'});
  return {ok:true,data:{messages:hydrated,quotes:quotes.data??[],offers:buyOffers.data??[],internalNotes:notes.data??[],unreadCount:unread.data?.length??0}};
});
app.post('/api/v1/admin/orders/:orderId/network', async(request,reply)=>{
  const auth=await adminClient(request);if(!auth)return reply.code(401).send({ok:false,error:'Administrator authentication required.'});
  const b=request.body as {networkCode?:unknown};if(typeof b.networkCode!=='string')return reply.code(400).send({ok:false,error:'Invalid network.'});
  const r=await auth.client.rpc('admin_confirm_order_network',{p_order_ref:(request.params as {orderId:string}).orderId,p_network_code:b.networkCode,p_actor:auth.actor});
  if(r.error)return reply.code(409).send({ok:false,error:'Network confirmation is unavailable in the current order state.'});return {ok:true,data:r.data};
});
app.post('/api/v1/admin/orders/:orderId/bank-instructions',async(request,reply)=>{
  const auth=await adminClient(request);if(!auth)return reply.code(401).send({ok:false,error:'Administrator authentication required.'});
  const b=request.body as {bankAccountId?:unknown};if(typeof b.bankAccountId!=='string')return reply.code(400).send({ok:false,error:'Invalid bank account.'});
  const r=await auth.client.rpc('admin_attach_buy_bank_instructions',{p_order_ref:(request.params as {orderId:string}).orderId,p_bank_id:b.bankAccountId,p_actor:auth.actor});
  if(r.error)return reply.code(409).send({ok:false,error:'Bank instructions require an accepted live BUY quote and confirmed supported network.'});return {ok:true,data:r.data};
});
app.post('/api/v1/admin/orders/:orderId/quote-v2',async(request,reply)=>{
  const auth=await adminClient(request);if(!auth)return reply.code(401).send({ok:false,error:'Administrator authentication required.'});
  const b=request.body as {rate?:unknown;currency?:unknown;fees?:unknown;expiresAt?:unknown;terms?:unknown};
  if(typeof b.rate!=='string'||!/^\d+(?:\.\d{1,12})?$/.test(b.rate)||typeof b.currency!=='string'||!/^[A-Z]{3}$/.test(b.currency)||typeof b.expiresAt!=='string'||(b.terms!==undefined&&typeof b.terms!=='string'))return reply.code(400).send({ok:false,error:'Invalid quotation.'});
  const r=await auth.client.rpc('admin_issue_order_quote',{p_order_ref:(request.params as {orderId:string}).orderId,p_rate:b.rate,p_currency:b.currency,p_fees:typeof b.fees==='string'?b.fees:'0',p_expires_at:b.expiresAt,p_terms:typeof b.terms==='string'?b.terms:null,p_actor:auth.actor});
  if(r.error)return reply.code(409).send({ok:false,error:'Quotation could not be issued.'});return {ok:true,data:r.data};
});
app.post('/api/v1/orders/quote-v2-decision',{config:{rateLimit:{max:8,timeWindow:'15 minutes'}}},async(request,reply)=>{
  const b=request.body as {orderId?:unknown;whatsapp?:unknown;quoteId?:unknown;accept?:unknown};
  if(typeof b.orderId!=='string'||typeof b.whatsapp!=='string'||typeof b.quoteId!=='string'||typeof b.accept!=='boolean')return noMatch(reply);
  let phone:string;try{phone=normalizePhone(b.whatsapp)}catch{return noMatch(reply)}
  const r=await requireDb().rpc('customer_decide_order_quote',{p_order_ref:b.orderId,p_phone_hash:phoneDigest(phone),p_quote_id:b.quoteId,p_accept:b.accept});
  if(r.error)return reply.code(409).send({ok:false,error:'The quotation is expired or no longer available.'});const result=r.data as {status?:string};if(result.status==='EXPIRED')return reply.code(410).send({ok:false,error:'This quotation expired before your response. Please contact the administrator for a new quote.',data:result});return {ok:true,data:result};
});

registerAdminManagementRoutes(app, adminClient, phoneDigest, requireDb);
registerAdminAssetWorkflowRoutes(app, adminClient);

const port = Number(process.env.NODE_ENV === 'production' ? process.env.PORT ?? 3001 : process.env.API_PORT ?? 3001);
await app.listen({ port, host: '0.0.0.0' });
}

void main().catch((error) => {
  console.error('API startup failed', error);
  process.exitCode = 1;
});
