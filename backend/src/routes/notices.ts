import { randomBytes } from 'node:crypto'
import { Router, type NextFunction, type Request, type Response } from 'express'
import { z } from 'zod'
import { pool } from '../db/pool.js'
import { requireAdminMutation, signToken, verifyToken } from '../middleware/auth.js'
import { lookupLimit, orderLimit } from './customer.js'
import { notifyNewInquiry, notifyInquiryMessage } from '../services/notifications.js'
import { normalizeWhatsAppNumber } from '../services/phone.js'

export const noticesRouter = Router()
const wrap = (handler: (request: Request, response: Response, next: NextFunction) => unknown) =>
  (request: Request, response: Response, next: NextFunction) => Promise.resolve(handler(request, response, next)).catch(next)
const unavailable = (response: Response) => response.status(503).json({ error: 'DATABASE_UNAVAILABLE' })
const uuid = z.string().uuid()
const phone = z.string().regex(/^\+[1-9][0-9]{7,14}$/)
const plainText = (max: number) => z.string().trim().min(1).max(max).refine((value) => !/<[^>]*>/.test(value) && !/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(value))
const noticeType = z.enum(['WANTED', 'PROMO', 'ANNOUNCEMENT'])
const noticeInput = z.object({
  type: noticeType,
  titleEn: plainText(120),
  titleHa: plainText(120),
  summaryEn: plainText(600),
  summaryHa: plainText(600),
  requirements: z.array(plainText(180)).max(5).default([]),
  offerLabel: z.string().trim().max(80).nullable().optional(),
  customWhatsappNumber: phone.nullable().optional(),
  isActive: z.boolean().default(true),
  expiresAt: z.string().datetime({ offset: true }).nullable().optional(),
  sortOrder: z.number().int().min(-10000).max(10000).default(0),
}).strict()
const publicInquiryInput = z.object({
  customerName: plainText(80).optional(),
  customerWhatsapp: z.string().trim().min(7).max(40),
  message: plainText(4000).optional(),
}).strict()

function requireInquiry(request: Request, response: Response, next: NextFunction) {
  const claims = verifyToken(request.get('x-inquiry-access-token'))
  if (!claims || claims.scope !== 'inquiry' || claims.inquiryCode !== request.params.inquiryCode || claims.sub !== request.params.inquiryCode) {
    response.status(403).json({ error: 'INQUIRY_ACCESS_DENIED' })
    return
  }
  request.customerInquiryCode = claims.inquiryCode
  next()
}

function createInquiryToken(inquiryCode: string) {
  return signToken({ sub: inquiryCode, inquiryCode, scope: 'inquiry' }, 7 * 24 * 60 * 60)
}

function newInquiryCode() {
  const year = new Date().getUTCFullYear()
  return `MH-REQ-${year}-${randomBytes(4).toString('hex').toUpperCase()}`
}

noticesRouter.get('/public/notices', wrap(async (_request, response) => {
  if (!pool) return unavailable(response)
  const { rows } = await pool.query(
    `SELECT id,type,title_en,title_ha,summary_en,summary_ha,requirements_json,offer_label,custom_whatsapp_number,expires_at
     FROM public_notices
     WHERE is_active=true AND (expires_at IS NULL OR expires_at > now())
     ORDER BY sort_order ASC,created_at DESC`,
  )
  response.json({ notices: rows })
}))

noticesRouter.post('/notices/:noticeId/inquiries', orderLimit, wrap(async (request, response) => {
  if (!pool) return unavailable(response)
  const parsed = publicInquiryInput.safeParse(request.body)
  if (!parsed.success || !uuid.safeParse(request.params.noticeId).success) return response.status(400).json({ error: 'INVALID_INQUIRY' })
  const normalizedPhone = normalizeWhatsAppNumber(parsed.data.customerWhatsapp)
  if (!normalizedPhone) return response.status(400).json({ error: 'INVALID_WHATSAPP' })
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const notice = await client.query(
      `SELECT id,type,title_en,title_ha,offer_label,custom_whatsapp_number
       FROM public_notices WHERE id=$1 AND is_active=true AND (expires_at IS NULL OR expires_at > now()) FOR SHARE`,
      [request.params.noticeId],
    )
    const selected = notice.rows[0]
    if (!selected) {
      await client.query('ROLLBACK')
      return response.status(404).json({ error: 'NOTICE_NOT_AVAILABLE' })
    }
    const inquiryCode = newInquiryCode()
    const inserted = await client.query(
      `INSERT INTO notice_inquiries
       (inquiry_code,notice_id,notice_title_en_snapshot,notice_title_ha_snapshot,notice_type_snapshot,offer_label_snapshot,whatsapp_override_snapshot,customer_name,customer_whatsapp)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)
       RETURNING id,inquiry_code,notice_title_en_snapshot,notice_title_ha_snapshot,notice_type_snapshot,offer_label_snapshot,status,created_at`,
      [inquiryCode,selected.id,selected.title_en,selected.title_ha,selected.type,selected.offer_label,selected.custom_whatsapp_number,parsed.data.customerName ?? null,normalizedPhone],
    )
    const inquiry = inserted.rows[0]
    if (parsed.data.message) {
      await client.query(
        `INSERT INTO notice_inquiry_messages(inquiry_id,sender_role,message_type,body) VALUES($1,'CUSTOMER','TEXT',$2)`,
        [inquiry.id,parsed.data.message],
      )
    }
    await client.query('COMMIT')
    response.status(201).json({ inquiry, customerToken: createInquiryToken(inquiryCode) })
    void notifyNewInquiry({ inquiryCode, noticeType: selected.type }).catch(() => undefined)
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw error
  } finally {
    client.release()
  }
}))

noticesRouter.post('/customer/inquiries/lookup', lookupLimit, wrap(async (request, response) => {
  if (!pool) return unavailable(response)
  const parsed = z.object({ inquiryCode:z.string().regex(/^MH-REQ-\d{4}-[A-F0-9]{8}$/), customerWhatsapp:z.string().trim().min(7).max(40) }).strict().safeParse(request.body)
  if (!parsed.success) return response.status(404).json({ error: 'INQUIRY_NOT_FOUND' })
  const normalizedPhone = normalizeWhatsAppNumber(parsed.data.customerWhatsapp)
  if (!normalizedPhone) return response.status(404).json({ error: 'INQUIRY_NOT_FOUND' })
  const { rows } = await pool.query(
    `SELECT inquiry_code,notice_title_en_snapshot,notice_title_ha_snapshot,notice_type_snapshot,offer_label_snapshot,status,created_at
     FROM notice_inquiries WHERE inquiry_code=$1 AND customer_whatsapp=$2`,
    [parsed.data.inquiryCode,normalizedPhone],
  )
  if (!rows[0]) return response.status(404).json({ error: 'INQUIRY_NOT_FOUND' })
  response.json({ inquiry: rows[0], customerToken: createInquiryToken(parsed.data.inquiryCode) })
}))

noticesRouter.get('/customer/inquiries/:inquiryCode', orderLimit, requireInquiry, wrap(async (request, response) => {
  if (!pool) return unavailable(response)
  const { rows } = await pool.query(
    `SELECT inquiry_code,notice_title_en_snapshot,notice_title_ha_snapshot,notice_type_snapshot,offer_label_snapshot,status,agreed_terms_note,agreed_amount_ngn::text,created_at,updated_at
     FROM notice_inquiries WHERE inquiry_code=$1`,
    [request.customerInquiryCode],
  )
  if (!rows[0]) return response.status(404).json({ error: 'INQUIRY_NOT_FOUND' })
  const messages = await pool.query(
    `SELECT id,sender_role,message_type,body,created_at FROM notice_inquiry_messages WHERE inquiry_id=(SELECT id FROM notice_inquiries WHERE inquiry_code=$1) ORDER BY created_at ASC,id ASC LIMIT 100`,
    [request.customerInquiryCode],
  )
  response.json({ inquiry: rows[0], messages: messages.rows })
}))

noticesRouter.get('/customer/inquiries/:inquiryCode/messages', orderLimit, requireInquiry, wrap(async (request, response) => {
  if (!pool) return unavailable(response)
  const afterId = request.query.afterId
  if (afterId !== undefined && (typeof afterId !== 'string' || !uuid.safeParse(afterId).success)) return response.status(400).json({ error: 'INVALID_CURSOR' })
  const { rows } = await pool.query(
    `SELECT m.id,m.sender_role,m.message_type,m.body,m.created_at
     FROM notice_inquiry_messages m JOIN notice_inquiries i ON i.id=m.inquiry_id
     WHERE i.inquiry_code=$1 AND ($2::uuid IS NULL OR (m.created_at,m.id) > (SELECT c.created_at,c.id FROM notice_inquiry_messages c WHERE c.id=$2 AND c.inquiry_id=i.id))
     ORDER BY m.created_at ASC,m.id ASC LIMIT 100`,
    [request.customerInquiryCode, afterId ?? null],
  )
  response.json({ messages: rows })
}))

noticesRouter.post('/customer/inquiries/:inquiryCode/messages', orderLimit, requireInquiry, wrap(async (request, response) => {
  if (!pool) return unavailable(response)
  const parsed = z.object({ body: plainText(4000) }).strict().safeParse(request.body)
  if (!parsed.success) return response.status(400).json({ error: 'INVALID_MESSAGE' })
  const { rows } = await pool.query(
    `WITH eligible AS (
       SELECT id FROM notice_inquiries WHERE inquiry_code=$1 AND status IN ('OPEN','TERMS_AGREED') FOR UPDATE
     ), created AS (
       INSERT INTO notice_inquiry_messages(inquiry_id,sender_role,message_type,body)
       SELECT id,'CUSTOMER','TEXT',$2 FROM eligible
       RETURNING id,inquiry_id,sender_role,message_type,body,created_at
     ), refreshed AS (
       UPDATE notice_inquiries i SET updated_at=now() FROM created c WHERE i.id=c.inquiry_id
     )
     SELECT id,sender_role,message_type,body,created_at FROM created`,
    [request.customerInquiryCode,parsed.data.body],
  )
  if (!rows[0]) return response.status(409).json({ error: 'INQUIRY_CLOSED' })
  response.status(201).json({ message: rows[0] })
  void notifyInquiryMessage({ inquiryCode: request.customerInquiryCode! }).catch(() => undefined)
}))

export const adminNoticesRouter = Router()
adminNoticesRouter.use((request, response, next) => {
  if (['POST', 'PATCH', 'DELETE'].includes(request.method)) requireAdminMutation(request, response, next)
  else next()
})

adminNoticesRouter.get('/notices', wrap(async (_request, response) => {
  if (!pool) return unavailable(response)
  const { rows } = await pool.query('SELECT * FROM public_notices ORDER BY sort_order ASC,created_at DESC')
  response.json({ notices: rows })
}))
adminNoticesRouter.post('/notices', wrap(async (request, response) => {
  if (!pool) return unavailable(response)
  const parsed = noticeInput.safeParse(request.body)
  if (!parsed.success) return response.status(400).json({ error: 'INVALID_NOTICE' })
  const n = parsed.data
  const { rows } = await pool.query(
    `INSERT INTO public_notices(type,title_en,title_ha,summary_en,summary_ha,requirements_json,offer_label,custom_whatsapp_number,is_active,expires_at,sort_order)
     VALUES($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10,$11) RETURNING *`,
    [n.type,n.titleEn,n.titleHa,n.summaryEn,n.summaryHa,JSON.stringify(n.requirements),n.offerLabel ?? null,n.customWhatsappNumber ?? null,n.isActive,n.expiresAt ?? null,n.sortOrder],
  )
  response.status(201).json({ notice: rows[0] })
}))
adminNoticesRouter.patch('/notices/:noticeId', wrap(async (request, response) => {
  if (!pool) return unavailable(response)
  if (!uuid.safeParse(request.params.noticeId).success) return response.status(400).json({ error: 'INVALID_NOTICE_ID' })
  const parsed = noticeInput.partial().strict().safeParse(request.body)
  if (!parsed.success || !Object.keys(parsed.data).length) return response.status(400).json({ error: 'INVALID_NOTICE' })
  const columns: Record<string, string> = { type:'type',titleEn:'title_en',titleHa:'title_ha',summaryEn:'summary_en',summaryHa:'summary_ha',requirements:'requirements_json',offerLabel:'offer_label',customWhatsappNumber:'custom_whatsapp_number',isActive:'is_active',expiresAt:'expires_at',sortOrder:'sort_order' }
  const values: unknown[] = []
  const sets = Object.entries(parsed.data).map(([key, value]) => {
    values.push(key === 'requirements' ? JSON.stringify(value) : value ?? null)
    return `${columns[key]}=$${values.length}${key === 'requirements' ? '::jsonb' : ''}`
  })
  values.push(request.params.noticeId)
  const { rows } = await pool.query(`UPDATE public_notices SET ${sets.join(',')},updated_at=now() WHERE id=$${values.length} RETURNING *`, values)
  if (!rows[0]) return response.status(404).json({ error: 'NOTICE_NOT_FOUND' })
  response.json({ notice: rows[0] })
}))
adminNoticesRouter.delete('/notices/:noticeId', wrap(async (request, response) => {
  if (!pool) return unavailable(response)
  if (!uuid.safeParse(request.params.noticeId).success) return response.status(400).json({ error: 'INVALID_NOTICE_ID' })
  const { rows } = await pool.query('DELETE FROM public_notices WHERE id=$1 RETURNING id', [request.params.noticeId])
  if (!rows[0]) return response.status(404).json({ error: 'NOTICE_NOT_FOUND' })
  response.status(204).end()
}))

adminNoticesRouter.get('/inquiries', wrap(async (request, response) => {
  if (!pool) return unavailable(response)
  const parsed = z.object({ status:z.enum(['OPEN','TERMS_AGREED','COMPLETED','CLOSED']).optional(),limit:z.coerce.number().int().min(1).max(100).default(50) }).safeParse(request.query)
  if (!parsed.success) return response.status(400).json({ error: 'INVALID_FILTER' })
  const values: unknown[] = []
  const statusClause = parsed.data.status ? (values.push(parsed.data.status), `WHERE i.status=$${values.length}`) : ''
  values.push(parsed.data.limit)
  const { rows } = await pool.query(
    `SELECT i.id,i.inquiry_code,i.notice_title_en_snapshot,i.notice_title_ha_snapshot,i.notice_type_snapshot,i.status,i.customer_name,i.customer_whatsapp,i.created_at,i.updated_at,
       (SELECT m.body FROM notice_inquiry_messages m WHERE m.inquiry_id=i.id ORDER BY m.created_at DESC,m.id DESC LIMIT 1) AS latest_message,
       (SELECT count(*)::int FROM notice_inquiry_messages m WHERE m.inquiry_id=i.id AND m.sender_role='CUSTOMER') AS customer_message_count
     FROM notice_inquiries i ${statusClause} ORDER BY i.updated_at DESC LIMIT $${values.length}`,
    values,
  )
  response.json({ inquiries: rows })
}))
adminNoticesRouter.get('/inquiries/:inquiryCode', wrap(async (request, response) => {
  if (!pool) return unavailable(response)
  const { rows } = await pool.query('SELECT * FROM notice_inquiries WHERE inquiry_code=$1', [request.params.inquiryCode])
  if (!rows[0]) return response.status(404).json({ error: 'INQUIRY_NOT_FOUND' })
  const messages = await pool.query('SELECT id,sender_role,message_type,body,created_at FROM notice_inquiry_messages WHERE inquiry_id=$1 ORDER BY created_at ASC,id ASC LIMIT 500', [rows[0].id])
  response.json({ inquiry: rows[0], messages: messages.rows })
}))
adminNoticesRouter.get('/inquiries/:inquiryCode/messages', wrap(async (request, response) => {
  if (!pool) return unavailable(response)
  const afterId = request.query.afterId
  if (afterId !== undefined && (typeof afterId !== 'string' || !uuid.safeParse(afterId).success)) return response.status(400).json({ error: 'INVALID_CURSOR' })
  const { rows } = await pool.query(
    `SELECT m.id,m.sender_role,m.message_type,m.body,m.created_at
     FROM notice_inquiry_messages m JOIN notice_inquiries i ON i.id=m.inquiry_id
     WHERE i.inquiry_code=$1 AND ($2::uuid IS NULL OR (m.created_at,m.id) > (SELECT c.created_at,c.id FROM notice_inquiry_messages c WHERE c.id=$2 AND c.inquiry_id=i.id))
     ORDER BY m.created_at ASC,m.id ASC LIMIT 100`,
    [request.params.inquiryCode, afterId ?? null],
  )
  response.json({ messages: rows })
}))
adminNoticesRouter.post('/inquiries/:inquiryCode/messages', wrap(async (request, response) => {
  if (!pool) return unavailable(response)
  const parsed = z.object({ body:plainText(4000) }).strict().safeParse(request.body)
  if (!parsed.success) return response.status(400).json({ error: 'INVALID_MESSAGE' })
  const { rows } = await pool.query(
    `WITH eligible AS (
       SELECT id FROM notice_inquiries WHERE inquiry_code=$1 AND status IN ('OPEN','TERMS_AGREED') FOR UPDATE
     ), created AS (
       INSERT INTO notice_inquiry_messages(inquiry_id,sender_role,message_type,body)
       SELECT id,'ADMIN','TEXT',$2 FROM eligible
       RETURNING id,inquiry_id,sender_role,message_type,body,created_at
     ), refreshed AS (
       UPDATE notice_inquiries i SET updated_at=now() FROM created c WHERE i.id=c.inquiry_id
     )
     SELECT id,sender_role,message_type,body,created_at FROM created`,
    [request.params.inquiryCode,parsed.data.body],
  )
  if (!rows[0]) return response.status(409).json({ error: 'INQUIRY_CLOSED_OR_NOT_FOUND' })
  response.status(201).json({ message: rows[0] })
}))
adminNoticesRouter.post('/inquiries/:inquiryCode/record-terms', wrap(async (request, response) => {
  if (!pool) return unavailable(response)
  const parsed = z.object({ agreed_terms_note:plainText(2000), agreed_amount_ngn:z.string().regex(/^\d{1,16}(?:\.\d{1,2})?$/).optional() }).strict().safeParse(request.body)
  if (!parsed.success) return response.status(400).json({ error: 'INVALID_TERMS' })
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const inquiry = await client.query('SELECT id,status FROM notice_inquiries WHERE inquiry_code=$1 FOR UPDATE', [request.params.inquiryCode])
    if (!inquiry.rows[0] || !['OPEN','TERMS_AGREED'].includes(inquiry.rows[0].status)) {
      await client.query('ROLLBACK')
      return response.status(409).json({ error: 'TERMS_CANNOT_BE_RECORDED' })
    }
    await client.query("UPDATE notice_inquiries SET status='TERMS_AGREED',agreed_terms_note=$2,agreed_amount_ngn=$3,updated_at=now() WHERE id=$1", [inquiry.rows[0].id,parsed.data.agreed_terms_note,parsed.data.agreed_amount_ngn ?? null])
    const messageBody = parsed.data.agreed_amount_ngn ? `${parsed.data.agreed_terms_note} · NGN ${parsed.data.agreed_amount_ngn}` : parsed.data.agreed_terms_note
    const message = await client.query("INSERT INTO notice_inquiry_messages(inquiry_id,sender_role,message_type,body) VALUES($1,'ADMIN','AGREED_TERMS',$2) RETURNING id,sender_role,message_type,body,created_at", [inquiry.rows[0].id,messageBody])
    await client.query('COMMIT')
    response.json({ status: 'TERMS_AGREED', message: message.rows[0] })
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw error
  } finally { client.release() }
}))
adminNoticesRouter.post('/inquiries/:inquiryCode/status', wrap(async (request, response) => {
  if (!pool) return unavailable(response)
  const parsed = z.object({ status:z.enum(['COMPLETED','CLOSED']) }).strict().safeParse(request.body)
  if (!parsed.success) return response.status(400).json({ error: 'INVALID_STATUS' })
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const inquiry = await client.query('SELECT id,status FROM notice_inquiries WHERE inquiry_code=$1 FOR UPDATE', [request.params.inquiryCode])
    const row = inquiry.rows[0]
    if (!row || row.status === 'COMPLETED' || row.status === 'CLOSED') {
      await client.query('ROLLBACK')
      return response.status(409).json({ error: 'INQUIRY_ALREADY_CLOSED_OR_NOT_FOUND' })
    }
    await client.query('UPDATE notice_inquiries SET status=$2,updated_at=now() WHERE id=$1', [row.id,parsed.data.status])
    const message = await client.query("INSERT INTO notice_inquiry_messages(inquiry_id,sender_role,message_type,body) VALUES($1,'ADMIN','STATUS_CHANGE',$2) RETURNING id,sender_role,message_type,body,created_at", [row.id,`Inquiry ${parsed.data.status.toLowerCase()}.`])
    await client.query('COMMIT')
    response.json({ status: parsed.data.status, message: message.rows[0] })
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw error
  } finally { client.release() }
}))
