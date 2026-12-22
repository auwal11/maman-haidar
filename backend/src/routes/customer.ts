import { randomBytes } from 'node:crypto'
import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { z } from 'zod'
import { pool } from '../db/pool.js'
import { normalizeWhatsAppNumber } from '../services/phone.js'
import { calculateNairaTotal, isValidNairaMoneyInput, NAIRA_FORMAT_ERROR } from '../services/money.js'
import { acceptLatestPendingOffer, OfferConflictError } from '../services/offers.js'
import { cancelOrder, CancellationConflictError } from '../services/cancellation.js'
import { customerToken, requireCustomer } from '../middleware/auth.js'
import { notifyNewOrder } from '../services/notifications.js'

export const customerRouter = Router()
export const lookupLimit = rateLimit({ windowMs: 15 * 60_000, limit: 5, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'LOOKUP_FAILED' } })
export const orderLimit = rateLimit({ windowMs: 15 * 60_000, limit: 12, standardHeaders: 'draft-8', legacyHeaders: false })
const fail = (res: any, error: unknown) => {
  if (error instanceof OfferConflictError || error instanceof CancellationConflictError) { res.status(409).json({ error: error.message }); return }
  if (error instanceof RangeError || error instanceof TypeError) { res.status(400).json({ error: error.message }); return }
  throw error
}
customerRouter.post('/orders', orderLimit, async (req, res) => {
  const parsed = z.object({ type: z.enum(['BUY','SELL']), symbol: z.string().trim().min(1).max(20), quantity: z.union([z.string(),z.number()]), whatsapp: z.string().min(1).max(40) }).safeParse(req.body)
  if (!parsed.success || !pool) { res.status(parsed.success ? 503 : 400).json({ error: parsed.success ? 'DATABASE_UNAVAILABLE' : 'INVALID_INPUT' }); return }
  const phone = normalizeWhatsAppNumber(parsed.data.whatsapp)
  if (!phone) { res.status(400).json({ error: 'INVALID_WHATSAPP_NUMBER' }); return }
  try {
    const quantity = String(parsed.data.quantity)
    if (!/^\d+(\.\d{1,8})?$/.test(quantity) || Number(quantity) <= 0) throw new TypeError('Quantity must be positive')
    const { rows } = await pool.query('SELECT symbol,name,sell_rate_ngn::text,sell_rate_published FROM assets WHERE upper(symbol)=upper($1) AND is_active=true', [parsed.data.symbol])
    const asset = rows[0]
    if (!asset) { res.status(400).json({ error: 'ASSET_UNAVAILABLE' }); return }
    const rate = parsed.data.type === 'SELL' && asset.sell_rate_published ? asset.sell_rate_ngn : null
    const total = rate ? calculateNairaTotal(rate, quantity) : null
    const year = new Date().getUTCFullYear()
    let orderCode = ''
    let row: any
    for (let attempt=0; attempt<4; attempt++) {
      orderCode = `MH-${year}-${randomBytes(4).toString('hex').toUpperCase()}`
      try {
        const result = await pool.query(`INSERT INTO orders (order_code,order_type,token_symbol,token_name_snapshot,quantity,whatsapp_e164,sell_rate_snapshot_ngn,initial_estimated_total_ngn) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id,status,created_at`, [orderCode,parsed.data.type,asset.symbol,asset.name,quantity,phone,rate,total])
        row = result.rows[0]; break
      } catch (error: any) { if (error.code !== '23505' || attempt===3) throw error }
    }
    await pool.query("INSERT INTO order_events(order_id,actor_type,event_type,details) VALUES($1,'CUSTOMER','ORDER_CREATED',$2::jsonb)",[row.id,JSON.stringify({type: parsed.data.type})])
    const accessToken = customerToken(orderCode)
    void notifyNewOrder({ orderCode, type: parsed.data.type, token: asset.symbol, quantity }).catch(() => {})
    res.status(201).json({ order: { orderCode, type: parsed.data.type, symbol: asset.symbol, name: asset.name, quantity, status: row.status, sellRateSnapshotNgn: rate, initialEstimatedTotalNgn: total }, accessToken, expiresIn: 604800 })
  } catch (error) { fail(res,error) }
})
customerRouter.post('/customer/orders/lookup', lookupLimit, async (req,res) => {
  const input = z.object({orderCode:z.string().regex(/^MH-\d{4}-[A-F0-9]{8}$/),whatsapp:z.string().min(1).max(40)}).safeParse(req.body)
  if (!input.success || !pool) { res.status(input.success?503:400).json({error:'LOOKUP_FAILED'}); return }
  const phone=normalizeWhatsAppNumber(input.data.whatsapp)
  if (!phone) { res.status(404).json({error:'ORDER_NOT_FOUND'}); return }
  const {rows}=await pool.query('SELECT order_code FROM orders WHERE order_code=$1 AND whatsapp_e164=$2',[input.data.orderCode,phone])
  if (!rows[0]) { res.status(404).json({error:'ORDER_NOT_FOUND'}); return }
  res.json({accessToken:customerToken(input.data.orderCode),expiresIn:900})
})
const orderPath = '/customer/orders/:orderCode'
customerRouter.get(orderPath, requireCustomer, async (req,res) => {
  const {rows}=await pool!.query(`SELECT order_code,order_type,token_symbol,token_name_snapshot,quantity::text,status,sell_rate_snapshot_ngn::text,initial_estimated_total_ngn::text,agreed_unit_rate_ngn::text,agreed_total_ngn::text,assigned_wallet_label_snapshot,assigned_wallet_address_snapshot,assigned_bank_name_snapshot,assigned_account_name_snapshot,assigned_account_number_snapshot,payout_bank_name,payout_account_number,payout_account_name,created_at,updated_at FROM orders WHERE order_code=$1`,[String(req.params.orderCode)])
  const o=rows[0]; if(!o){res.status(404).json({error:'ORDER_NOT_FOUND'});return}
  const instructions = o.status==='INSTRUCTIONS_ASSIGNED'||o.status==='INCOMING_VERIFIED'||o.status==='COMPLETED'
  const offers = await pool!.query(`SELECT id,offered_by,unit_rate_ngn::text,total_ngn::text,note,status,created_at FROM order_offers WHERE order_id=(SELECT id FROM orders WHERE order_code=$1) ORDER BY created_at,id`,[String(req.params.orderCode)])
  const allOffers = offers.rows.map((offer:any)=>({id:offer.id,offeredBy:offer.offered_by,unitRateNgn:offer.unit_rate_ngn,totalNgn:offer.total_ngn,note:offer.note,status:offer.status,createdAt:offer.created_at}))
  const p = allOffers.find((offer:any)=>offer.status==='PENDING')
  res.json({order:{orderCode:o.order_code,type:o.order_type,symbol:o.token_symbol,name:o.token_name_snapshot,quantity:o.quantity,status:o.status,sellRateSnapshotNgn:o.sell_rate_snapshot_ngn,initialEstimatedTotalNgn:o.initial_estimated_total_ngn,agreedUnitRateNgn:o.agreed_unit_rate_ngn,agreedTotalNgn:o.agreed_total_ngn,pendingOffer:p??null,offers:allOffers,requiredNextAction:nextAction(o),instructions:instructions?(o.order_type==='SELL'?{wallet:{label:o.assigned_wallet_label_snapshot,address:o.assigned_wallet_address_snapshot}}:{bankAccount:{bankName:o.assigned_bank_name_snapshot,accountName:o.assigned_account_name_snapshot,accountNumber:o.assigned_account_number_snapshot}}):null,payoutBank:o.payout_bank_name?{bankName:o.payout_bank_name,accountNumber:o.payout_account_number,accountName:o.payout_account_name}:null,createdAt:o.created_at,updatedAt:o.updated_at}})
})
customerRouter.post(`${orderPath}/payout-bank`,requireCustomer,async(req,res)=>{
 const p=z.object({bankName:z.string().trim().min(1).max(150),accountNumber:z.string().trim().min(4).max(50).regex(/^[0-9 ]+$/),accountName:z.string().trim().min(1).max(200)}).strict().safeParse(req.body)
 if(!p.success){res.status(400).json({error:'INVALID_INPUT'});return}
 const accountNumber=p.data.accountNumber.replace(/ /g,'')
 if(accountNumber.length<4||accountNumber.length>30){res.status(400).json({error:'INVALID_INPUT'});return}
 const c=await pool!.connect()
 try{
  await c.query('BEGIN')
  const q=await c.query("SELECT id,order_type,status FROM orders WHERE order_code=$1 FOR UPDATE",[String(req.params.orderCode)])
  const order=q.rows[0]
  if(!order||order.order_type!=='SELL'){await c.query('ROLLBACK');res.status(404).json({error:'ORDER_NOT_FOUND'});return}
  if(!['INSTRUCTIONS_ASSIGNED','INCOMING_VERIFIED'].includes(order.status)){await c.query('ROLLBACK');res.status(409).json({error:'PAYOUT_BANK_UNAVAILABLE'});return}
  const saved=await c.query('UPDATE orders SET payout_bank_name=$2,payout_account_number=$3,payout_account_name=$4,updated_at=now() WHERE id=$1 RETURNING payout_bank_name,payout_account_number,payout_account_name',[order.id,p.data.bankName,accountNumber,p.data.accountName])
  await c.query("INSERT INTO order_events(order_id,actor_type,event_type,details) VALUES($1,'CUSTOMER','PAYOUT_BANK_SUBMITTED','{}'::jsonb)",[order.id])
  await c.query('COMMIT')
  res.json({payoutBank:{bankName:saved.rows[0].payout_bank_name,accountNumber:saved.rows[0].payout_account_number,accountName:saved.rows[0].payout_account_name}})
 }catch(error){await c.query('ROLLBACK');fail(res,error)}finally{c.release()}
})
function nextAction(o:any){ if(o.status==='NEW')return 'WAIT_FOR_QUOTE'; if(o.status==='QUOTED')return 'REVIEW_OFFER'; if(o.status==='PRICE_AGREED')return 'WAIT_FOR_INSTRUCTIONS'; if(o.status==='INSTRUCTIONS_ASSIGNED')return o.order_type==='SELL'?'SEND_ASSET':'SEND_PAYMENT'; if(o.status==='INCOMING_VERIFIED')return 'WAIT_FOR_FULFILLMENT'; return o.status==='COMPLETED'?'DONE':'NONE' }
customerRouter.get(`${orderPath}/messages`,requireCustomer,async(req,res)=>{const {rows}=await pool!.query('SELECT id,sender,message_type,body,receipt_snapshot_json,created_at FROM order_messages WHERE order_id=(SELECT id FROM orders WHERE order_code=$1) ORDER BY created_at,id',[String(req.params.orderCode)]);res.json({messages:rows})})
customerRouter.post(`${orderPath}/messages`,requireCustomer,async(req,res)=>{const p=z.object({body:z.string().trim().min(1).max(4000),type:z.enum(['TEXT','TRANSACTION_REFERENCE']).default('TEXT')}).safeParse(req.body);if(!p.success){res.status(400).json({error:'INVALID_INPUT'});return}const {rows}=await pool!.query("INSERT INTO order_messages(order_id,sender,message_type,body) SELECT id,'CUSTOMER',$2,$3 FROM orders WHERE order_code=$1 AND status NOT IN ('COMPLETED','CANCELLED') RETURNING id,created_at",[String(req.params.orderCode),p.data.type,p.data.body]);if(!rows[0]){res.status(409).json({error:'ORDER_CLOSED'});return}res.status(201).json({message:rows[0]})})
customerRouter.post(`${orderPath}/offers`,requireCustomer,async(req,res)=>{const p=z.object({unitRateNgn:z.union([z.string(),z.number()]),note:z.string().max(500).optional()}).safeParse(req.body);if(!p.success){res.status(400).json({error:'INVALID_INPUT'});return}if(!isValidNairaMoneyInput(p.data.unitRateNgn)){res.status(400).json({error:NAIRA_FORMAT_ERROR});return}const client=await pool!.connect();try{await client.query('BEGIN');const q=await client.query('SELECT id,quantity::text,status,order_type,sell_rate_snapshot_ngn::text AS sell_rate_snapshot_ngn FROM orders WHERE order_code=$1 FOR UPDATE',[String(req.params.orderCode)]);const o=q.rows[0];if(!o||['CANCELLED','COMPLETED','INSTRUCTIONS_ASSIGNED','INCOMING_VERIFIED'].includes(o.status))throw new TypeError('Order cannot receive offers');if(o.order_type==='SELL'&&o.sell_rate_snapshot_ngn!==null)throw new OfferConflictError('Fixed-rate SELL orders use the locked market rate and cannot accept offers');const unit=String(p.data.unitRateNgn);const total=calculateNairaTotal(unit,o.quantity);await client.query("UPDATE order_offers SET status='SUPERSEDED' WHERE order_id=$1 AND status='PENDING'",[o.id]);const r=await client.query("INSERT INTO order_offers(order_id,offered_by,unit_rate_ngn,total_ngn,note) VALUES($1,'CUSTOMER',$2,$3,$4) RETURNING id,unit_rate_ngn::text,total_ngn::text,status,created_at",[o.id,unit,total,p.data.note??null]);await client.query("UPDATE orders SET status='QUOTED',updated_at=now() WHERE id=$1",[o.id]);await client.query("INSERT INTO order_events(order_id,actor_type,event_type,details) VALUES($1,'CUSTOMER','OFFER_CREATED',$2::jsonb)",[o.id,JSON.stringify({offerId:r.rows[0].id})]);await client.query('COMMIT');res.status(201).json({offer:r.rows[0]})}catch(e){await client.query('ROLLBACK');fail(res,e)}finally{client.release()}})
customerRouter.post(`${orderPath}/accept-offer`,requireCustomer,async(req,res)=>{const p=z.object({offerId:z.string().uuid()}).safeParse(req.body);if(!p.success){res.status(400).json({error:'INVALID_INPUT'});return}try{res.json(await acceptLatestPendingOffer({orderCode:String(String(req.params.orderCode)),offerId:p.data.offerId,acceptedBy:'CUSTOMER'}))}catch(e){fail(res,e)}})
customerRouter.post(`${orderPath}/cancel`,requireCustomer,async(req,res)=>{try{await cancelOrder({orderCode:String(String(req.params.orderCode)),actor:'CUSTOMER'});res.json({status:'CANCELLED'})}catch(e){fail(res,e)}})
