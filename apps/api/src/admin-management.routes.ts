import { z } from 'zod';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { SupabaseClient } from '@supabase/supabase-js';
import { canManageBusiness, isQuoteExpiryValid } from '@maman/shared';

type AdminContext = { client: SupabaseClient; actor: string; role: string };
type Authenticate = (request: FastifyRequest) => Promise<AdminContext | null>;
const uuid = z.string().uuid();
const currency = z.string().regex(/^[A-Z]{3}$/);
const safeIconPath = z.union([z.string().trim().max(500).url().refine(value => { try { return new URL(value).protocol === 'https:'; } catch { return false; } }), z.string().trim().max(300).regex(/^\/(?!\/)[^\s]*$/), z.null()]);
const assetInput = z.object({ category: z.enum(['LAUNCHED','PRE_LAUNCH','STABLECOIN','OTHER']).default('OTHER'), description: z.string().trim().max(500).nullable().optional(), icon_path: safeIconPath.optional(), symbol: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,16}$/), display_name: z.string().trim().min(2).max(80), precision: z.coerce.number().int().min(0).max(18).default(8), enabled: z.boolean().default(false), public_visible: z.boolean().default(false), ask_before_sending: z.boolean().default(true), display_order: z.coerce.number().int().min(0).max(10000).default(0), warning: z.string().trim().max(300).nullable().optional() });
const networkInput = z.object({ code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{2,24}$/), display_name: z.string().trim().min(2).max(80), enabled: z.boolean().default(true) });
const rateInput = z.object({ asset_id: uuid, network_id: uuid, unit_rate: z.string().trim().regex(/^(?:0|[1-9]\d{0,17})(?:\.\d{1,12})?$/).refine(value => /[1-9]/.test(value)), currency, published: z.boolean().default(false), ask_before_sending: z.boolean().default(false), effective_at: z.string().datetime().optional() });
const walletInput = z.object({ asset_id: uuid, network_id: uuid, address: z.string().trim().min(8).max(240), memo_requirement: z.string().trim().max(300).nullable().optional(), network_instructions: z.string().trim().max(1000).nullable().optional(), active: z.boolean().default(false) });
const bankInput = z.object({ bank_name: z.string().trim().min(2).max(100), account_name: z.string().trim().min(2).max(120), account_number: z.string().trim().regex(/^[0-9]{6,20}$/), currency, active: z.boolean().default(false) });
const quoteInput = z.object({ unitRate: z.string().regex(/^\d+(?:\.\d{1,12})?$/), currency, terms: z.string().trim().min(1).max(2000), expiresAt: z.string().datetime(), internalNotes: z.string().trim().max(1000).optional() });
const decisionInput = z.object({ orderId: z.string().regex(/^MH-\d{4}-[A-Z2-9]{8}$/), whatsapp: z.string().trim().min(8).max(24), accept: z.boolean() });
const idParam = z.object({ id: uuid });

async function privileged(request: FastifyRequest, reply: FastifyReply, authenticate: Authenticate, writes = false) {
  const auth = await authenticate(request);
  if (!auth) { reply.code(401).send({ ok: false, error: 'Administrator authentication required.' }); return null; }
  if (writes && !canManageBusiness(auth.role)) { reply.code(403).send({ ok: false, error: 'This role cannot manage business settings.' }); return null; }
  return auth;
}
function invalid(reply: FastifyReply, message = 'Please check the submitted details.') { return reply.code(400).send({ ok: false, error: message }); }
function failed(reply: FastifyReply, error: { message?: string } | null, status = 503) {
  if (error) return reply.code(status).send({ ok: false, error: status === 409 ? 'This operation is not available in the current order state.' : 'The operation could not be completed.' });
  return null;
}

export function registerAdminManagementRoutes(app: FastifyInstance, authenticate: Authenticate, phoneDigest: (phone: string) => string, getClient: () => SupabaseClient) {
  app.get('/api/v1/admin/bank-accounts', async (request, reply) => {
    const auth = await privileged(request, reply, authenticate, false); if (!auth) return;
    const result = await auth.client.from('bank_accounts').select('id,bank_name,account_name,currency').eq('active', true).order('created_at', {ascending:false}).limit(100);
    if (result.error) return reply.code(503).send({ok:false,error:'Bank accounts are unavailable.'});
    return {ok:true,data:result.data??[]};
  });
  app.get('/api/v1/admin/config', async (request, reply) => {
    const auth = await privileged(request, reply, authenticate, true); if (!auth) return;
    const c = auth.client;
    const [assets, networks, pairs, rates, wallets, banks, history] = await Promise.all([
      c.from('assets').select('id,symbol,display_name,category,description,icon_path,precision,enabled,public_visible,ask_before_sending,publication_status,display_order,warning,archived_at,updated_at').order('display_order'),
      c.from('networks').select('id,code,display_name,enabled').order('display_name'),
      c.from('asset_networks').select('asset_id,network_id,enabled,warning'),
      c.from('sell_rates').select('id,asset_id,network_id,unit_rate,currency,published,ask_before_sending,effective_at,created_at,updated_at,assets(symbol),networks(code)').order('created_at',{ascending:false}).limit(200),
      c.from('wallets').select('id,asset_id,network_id,address,memo_requirement,network_instructions,active,archived_at,assets(symbol),networks(code,enabled)').order('created_at',{ascending:false}),
      c.from('bank_accounts').select('id,bank_name,account_name,account_number,currency,active').order('created_at',{ascending:false}),
      c.from('sell_rate_history').select('id,asset_id,network_id,event,previous_unit_rate,unit_rate,previous_currency,currency,previous_status,publication_status,changed_by,changed_at,networks(code)').order('changed_at',{ascending:false}).limit(300)
    ]);
    if ([assets,networks,pairs,rates,wallets,banks,history].some(x=>x.error)) return reply.code(503).send({ok:false,error:'Business configuration is unavailable.'});
    return {ok:true,data:{assets:assets.data??[],networks:networks.data??[],assetNetworks:pairs.data??[],rates:rates.data??[],priceHistory:history.data??[],wallets:wallets.data??[],bankAccounts:banks.data??[]}};
  });
  app.post('/api/v1/admin/config/assets', async (request,reply)=>{
    const a=await privileged(request,reply,authenticate,true); if(!a)return;
    const p=assetInput.safeParse(request.body); if(!p.success)return invalid(reply);
    const r=await a.client.from('assets').insert(p.data).select('id,symbol,display_name,category,description,icon_path,enabled,public_visible,ask_before_sending').single();
    if(r.error)return reply.code(409).send({ok:false,error:'Asset could not be saved. Check for a duplicate symbol.'});
    await a.client.from('audit_logs').insert({actor_type:'admin',actor_id:a.actor,action:'asset.created',entity_type:'asset',entity_id:r.data.id,metadata:{symbol:r.data.symbol}});
    return reply.code(201).send({ok:true,data:r.data});
  });
  app.patch('/api/v1/admin/config/assets/:id', async (request,reply)=>{
    const a=await privileged(request,reply,authenticate,true); if(!a)return;
    const idp=idParam.safeParse(request.params); const p=assetInput.partial().safeParse(request.body); if(!idp.success||!p.success||!Object.keys(p.data).length)return invalid(reply);
    const r=await a.client.from('assets').update({...p.data,updated_at:new Date().toISOString()}).eq('id',idp.data.id).select('id,symbol,category,description,icon_path,enabled,public_visible,ask_before_sending').maybeSingle();
    if(r.error||!r.data)return reply.code(409).send({ok:false,error:'Asset could not be updated.'});
    await a.client.from('audit_logs').insert({actor_type:'admin',actor_id:a.actor,action:'asset.updated',entity_type:'asset',entity_id:r.data.id,metadata:p.data});
    return {ok:true,data:r.data};
  });
  app.post('/api/v1/admin/config/networks', async (request,reply)=>{
    const a=await privileged(request,reply,authenticate,true); if(!a)return;
    const p=networkInput.safeParse(request.body); if(!p.success)return invalid(reply);
    const r=await a.client.from('networks').insert(p.data).select('id,code,display_name,enabled').single();
    if(r.error)return reply.code(409).send({ok:false,error:'Network could not be saved. Check for a duplicate code.'});
    await a.client.from('audit_logs').insert({actor_type:'admin',actor_id:a.actor,action:'network.created',entity_type:'network',entity_id:r.data.id,metadata:{code:r.data.code}});
    return reply.code(201).send({ok:true,data:r.data});
  });
  app.patch('/api/v1/admin/config/networks/:id', async (request,reply)=>{
    const a=await privileged(request,reply,authenticate,true); if(!a)return;
    const idp=idParam.safeParse(request.params); const p=networkInput.partial().safeParse(request.body); if(!idp.success||!p.success||!Object.keys(p.data).length)return invalid(reply);
    const r=await a.client.from('networks').update(p.data).eq('id',idp.data.id).select('id,code,enabled').maybeSingle();
    if(r.error||!r.data)return reply.code(409).send({ok:false,error:'Network could not be updated.'});
    await a.client.from('audit_logs').insert({actor_type:'admin',actor_id:a.actor,action:'network.updated',entity_type:'network',entity_id:r.data.id,metadata:p.data});
    return {ok:true,data:r.data};
  });
  app.post('/api/v1/admin/config/asset-networks', async (request,reply)=>{
    const a=await privileged(request,reply,authenticate,true); if(!a)return;
    const p=z.object({asset_id:uuid,network_id:uuid,enabled:z.boolean().default(true),warning:z.string().trim().max(300).nullable().optional()}).safeParse(request.body); if(!p.success)return invalid(reply);
    const r=await a.client.from('asset_networks').upsert(p.data,{onConflict:'asset_id,network_id'}).select('asset_id,network_id,enabled').single();
    if(r.error)return reply.code(409).send({ok:false,error:'Asset/network pair could not be saved.'});
    await a.client.from('audit_logs').insert({actor_type:'admin',actor_id:a.actor,action:'asset_network.saved',entity_type:'asset_network',metadata:p.data});
    return {ok:true,data:r.data};
  });
  app.post('/api/v1/admin/config/rates', async (request,reply)=>{
    const a=await privileged(request,reply,authenticate,true); if(!a)return;
    const p=rateInput.safeParse(request.body); if(!p.success)return invalid(reply);
    if(!p.data.published&&!p.data.ask_before_sending)return reply.code(409).send({ok:false,error:'Use the unified asset and SELL-price workflow to save a draft or hide an asset.'});
    const status=p.data.ask_before_sending?'ASK_BEFORE_SENDING':p.data.published?'PUBLISHED':'DRAFT';
    const r=await a.client.rpc('admin_save_asset_sell_workflow',{p_asset_id:p.data.asset_id,p_asset_data:null,p_network_id:p.data.network_id,p_unit_rate:p.data.unit_rate,p_currency:p.data.currency,p_publication_status:status,p_actor:a.actor});
    if(r.error)return reply.code(409).send({ok:false,error:'Rate could not be saved. Check the asset/network selection and positive price.'});
    return reply.code(201).send({ok:true,data:r.data});
  });
  app.patch('/api/v1/admin/config/rates/:id', async (request,reply)=>{
    const a=await privileged(request,reply,authenticate,true); if(!a)return;
    const ip=idParam.safeParse(request.params); const p=z.object({published:z.boolean(),ask_before_sending:z.boolean().optional()}).safeParse(request.body); if(!ip.success||!p.success)return invalid(reply);
    if(!p.data.published&&!p.data.ask_before_sending)return reply.code(409).send({ok:false,error:'Use the unified asset and SELL-price workflow to save a draft or hide an asset.'});
    const existing=await a.client.from('sell_rates').select('id,asset_id,network_id,unit_rate,currency').eq('id',ip.data.id).maybeSingle();
    if(existing.error||!existing.data)return reply.code(409).send({ok:false,error:'Rate could not be updated.'});
    const status=p.data.ask_before_sending?'ASK_BEFORE_SENDING':p.data.published?'PUBLISHED':'HIDDEN';
    const r=await a.client.rpc('admin_save_asset_sell_workflow',{p_asset_id:existing.data.asset_id,p_asset_data:null,p_network_id:existing.data.network_id,p_unit_rate:String(existing.data.unit_rate),p_currency:String(existing.data.currency).trim(),p_publication_status:status,p_actor:a.actor});
    if(r.error)return reply.code(409).send({ok:false,error:'Rate could not be updated.'});
    return {ok:true,data:r.data};
  });
  app.post('/api/v1/admin/config/wallets', async (request,reply)=>{
    const a=await privileged(request,reply,authenticate,true); if(!a)return;
    const p=walletInput.safeParse(request.body); if(!p.success)return invalid(reply);
    const r=await a.client.from('wallets').insert({...p.data,created_by:a.actor}).select('id,asset_id,network_id,active').single();
    if(r.error)return reply.code(409).send({ok:false,error:'Wallet could not be saved.'});
    await a.client.from('audit_logs').insert({actor_type:'admin',actor_id:a.actor,action:'wallet.created',entity_type:'wallet',entity_id:r.data.id,metadata:{asset_id:r.data.asset_id,network_id:r.data.network_id,active:r.data.active}});
    return reply.code(201).send({ok:true,data:r.data});
  });
  app.patch('/api/v1/admin/config/wallets/:id', async (request,reply)=>{
    const a=await privileged(request,reply,authenticate,true); if(!a)return;
    const ip=idParam.safeParse(request.params); const p=z.object({active:z.boolean()}).safeParse(request.body); if(!ip.success||!p.success)return invalid(reply);
    const r=await a.client.from('wallets').update({...p.data,updated_at:new Date().toISOString()}).eq('id',ip.data.id).select('id,active').maybeSingle();
    if(r.error||!r.data)return reply.code(409).send({ok:false,error:'Wallet could not be updated.'});
    await a.client.from('audit_logs').insert({actor_type:'admin',actor_id:a.actor,action:'wallet.updated',entity_type:'wallet',entity_id:r.data.id,metadata:p.data});
    return {ok:true,data:r.data};
  });
  app.post('/api/v1/admin/config/bank-accounts', async (request,reply)=>{
    const a=await privileged(request,reply,authenticate,true); if(!a)return;
    const p=bankInput.safeParse(request.body); if(!p.success)return invalid(reply);
    const r=await a.client.from('bank_accounts').insert({...p.data,created_by:a.actor}).select('id,bank_name,currency,active').single();
    if(r.error)return reply.code(409).send({ok:false,error:'Bank account could not be saved.'});
    await a.client.from('audit_logs').insert({actor_type:'admin',actor_id:a.actor,action:'bank_account.created',entity_type:'bank_account',entity_id:r.data.id,metadata:{currency:r.data.currency,active:r.data.active}});
    return reply.code(201).send({ok:true,data:r.data});
  });
  app.patch('/api/v1/admin/config/bank-accounts/:id', async (request,reply)=>{
    const a=await privileged(request,reply,authenticate,true); if(!a)return;
    const ip=idParam.safeParse(request.params); const p=z.object({active:z.boolean()}).safeParse(request.body); if(!ip.success||!p.success)return invalid(reply);
    const r=await a.client.from('bank_accounts').update({...p.data,updated_at:new Date().toISOString()}).eq('id',ip.data.id).select('id,active').maybeSingle();
    if(r.error||!r.data)return reply.code(409).send({ok:false,error:'Bank account could not be updated.'});
    await a.client.from('audit_logs').insert({actor_type:'admin',actor_id:a.actor,action:'bank_account.updated',entity_type:'bank_account',entity_id:r.data.id,metadata:p.data});
    return {ok:true,data:r.data};
  });
  app.post('/api/v1/admin/orders/:orderId/approve-wallet', async (request,reply)=>{
    const a=await privileged(request,reply,authenticate,true); if(!a)return;
    const ip=z.object({orderId:z.string().regex(/^MH-\d{4}-[A-Z2-9]{8}$/)}).safeParse(request.params);
    const p=z.object({walletId:uuid}).safeParse(request.body); if(!ip.success||!p.success)return invalid(reply);
    const r=await a.client.rpc('admin_approve_sell_wallet',{p_order_ref:ip.data.orderId,p_wallet_id:p.data.walletId,p_actor:a.actor});
    if(failed(reply,r.error,409))return;
    return {ok:true,data:r.data};
  });
  app.post('/api/v1/admin/orders/:orderId/quote', async (request,reply)=>{
    const a=await privileged(request,reply,authenticate,true); if(!a)return;
    const ip=z.object({orderId:z.string().regex(/^MH-\d{4}-[A-Z2-9]{8}$/)}).safeParse(request.params); const p=quoteInput.safeParse(request.body);
    if(!ip.success||!p.success)return invalid(reply);
    if(!isQuoteExpiryValid(p.data.expiresAt))return invalid(reply,'Quote expiry must be in the future and within 30 days.');
    const r=await a.client.rpc('admin_send_buy_offer',{p_order_ref:ip.data.orderId,p_unit_rate:p.data.unitRate,p_currency:p.data.currency,p_expires_at:p.data.expiresAt,p_actor:a.actor});
    if(failed(reply,r.error,409))return;
    return {ok:true,data:r.data};
  });
  app.post('/api/v1/admin/orders/:orderId/buy-offer/accept', async (request,reply)=>{
    const a=await privileged(request,reply,authenticate,true); if(!a)return;
    const ip=z.object({orderId:z.string().regex(/^MH-\d{4}-[A-Z2-9]{8}$/)}).safeParse(request.params); if(!ip.success)return invalid(reply);
    const r=await a.client.rpc('accept_buy_offer',{p_order_ref:ip.data.orderId,p_actor_type:'admin',p_phone_hash:null,p_actor:a.actor});
    if(failed(reply,r.error,409))return;
    return {ok:true,data:r.data};
  });
  app.post('/api/v1/orders/quote-decision', {config:{rateLimit:{max:8,timeWindow:'15 minutes'}}}, async(request,reply)=>{
    const p=decisionInput.safeParse(request.body); if(!p.success)return invalid(reply,'Order details could not be verified.');
    const phone=p.data.whatsapp.replace(/[\s().-]/g,'');
    if(!/^\+?[1-9]\d{7,14}$/.test(phone))return reply.code(404).send({ok:false,error:'Order details could not be verified.'});
    const hash=phoneDigest(phone.startsWith('+')?phone:`+${phone}`);
    const r=await getClient().rpc('customer_decide_buy_quote',{p_order_ref:p.data.orderId,p_phone_hash:hash,p_accept:p.data.accept});
    if(r.error)return reply.code(409).send({ok:false,error:'The quote is expired or no longer available.'});
    return {ok:true,data:r.data};
  });
}
