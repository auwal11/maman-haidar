import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
const updatedAt = () => timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()

export const admins = pgTable('admins', {
  id: uuid('id').defaultRandom().primaryKey(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
})

export const adminSessions = pgTable('admin_sessions', {
  jti: uuid('jti').defaultRandom().primaryKey(),
  adminId: uuid('admin_id').notNull().references(() => admins.id, { onDelete: 'cascade' }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  createdAt: createdAt(),
})

export const assets = pgTable('assets', {
  id: uuid('id').defaultRandom().primaryKey(),
  symbol: text('symbol').notNull().unique(),
  name: text('name').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  sellRateNgn: numeric('sell_rate_ngn', { precision: 20, scale: 2 }),
  sellRatePublished: boolean('sell_rate_published').notNull().default(false),
  homepageMarket: boolean('homepage_market').notNull().default(false),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
})

export const wallets = pgTable('wallets', {
  id: uuid('id').defaultRandom().primaryKey(),
  tokenSymbol: text('token_symbol').notNull(),
  label: text('label').notNull(),
  address: text('address').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
})

export const bankAccounts = pgTable('bank_accounts', {
  id: uuid('id').defaultRandom().primaryKey(),
  bankName: text('bank_name').notNull(),
  accountName: text('account_name').notNull(),
  accountNumber: text('account_number').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
})

export const orders = pgTable('orders', {
  id: uuid('id').defaultRandom().primaryKey(),
  orderCode: text('order_code').notNull().unique(),
  orderType: text('order_type').notNull(),
  tokenSymbol: text('token_symbol').notNull(),
  tokenNameSnapshot: text('token_name_snapshot').notNull(),
  quantity: numeric('quantity', { precision: 28, scale: 8 }).notNull(),
  whatsappE164: text('whatsapp_e164').notNull(),
  status: text('status').notNull().default('NEW'),
  sellRateSnapshotNgn: numeric('sell_rate_snapshot_ngn', { precision: 20, scale: 2 }),
  initialEstimatedTotalNgn: numeric('initial_estimated_total_ngn', { precision: 20, scale: 2 }),
  agreedUnitRateNgn: numeric('agreed_unit_rate_ngn', { precision: 20, scale: 2 }),
  agreedTotalNgn: numeric('agreed_total_ngn', { precision: 20, scale: 2 }),
  assignedWalletId: uuid('assigned_wallet_id').references(() => wallets.id, { onDelete: 'set null' }),
  assignedWalletLabelSnapshot: text('assigned_wallet_label_snapshot'),
  assignedWalletAddressSnapshot: text('assigned_wallet_address_snapshot'),
  assignedBankAccountId: uuid('assigned_bank_account_id').references(() => bankAccounts.id, { onDelete: 'set null' }),
  assignedBankNameSnapshot: text('assigned_bank_name_snapshot'),
  assignedAccountNameSnapshot: text('assigned_account_name_snapshot'),
  assignedAccountNumberSnapshot: text('assigned_account_number_snapshot'),
  payoutBankName: text('payout_bank_name'),
  payoutAccountNumber: text('payout_account_number'),
  payoutAccountName: text('payout_account_name'),
  cancellationReason: text('cancellation_reason'),
  incomingVerifiedAt: timestamp('incoming_verified_at', { withTimezone: true }),
  incomingVerifiedBy: uuid('incoming_verified_by').references(() => admins.id, { onDelete: 'set null' }),
  fulfillmentConfirmedAt: timestamp('fulfillment_confirmed_at', { withTimezone: true }),
  fulfillmentConfirmedBy: uuid('fulfillment_confirmed_by').references(() => admins.id, { onDelete: 'set null' }),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [
  index('orders_status_created_idx').on(table.status, table.createdAt),
  index('orders_type_status_created_idx').on(table.orderType, table.status, table.createdAt),
  index('orders_whatsapp_code_idx').on(table.whatsappE164, table.orderCode),
])

export const orderOffers = pgTable('order_offers', {
  id: uuid('id').defaultRandom().primaryKey(),
  orderId: uuid('order_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
  offeredBy: text('offered_by').notNull(),
  unitRateNgn: numeric('unit_rate_ngn', { precision: 20, scale: 2 }).notNull(),
  totalNgn: numeric('total_ngn', { precision: 20, scale: 2 }).notNull(),
  note: text('note'),
  status: text('status').notNull().default('PENDING'),
  createdAt: createdAt(),
  acceptedAt: timestamp('accepted_at', { withTimezone: true }),
}, (table) => [
  uniqueIndex('order_offers_one_pending_per_order').on(table.orderId).where(sql`${table.status} = 'PENDING'`),
  index('order_offers_order_created_idx').on(table.orderId, table.createdAt),
])

export type OfficialReceiptSnapshot = {
  receiptNumber: string
  orderCode: string
  type: 'SELL' | 'BUY'
  status: 'PAID'
  issuedAt: string
  assetSymbol: string
  assetName: string
  quantity: string
  agreedUnitRateNgn: string
  agreedTotalNgn: string
  actualCompletedTotalNgn: string
  payoutBank?: { bankName: string; accountNumber: string; accountName: string }
  assignedWallet?: { label: string; address: string }
  assignedBank?: { bankName: string; accountNumber: string; accountName: string }
  destinationNote?: string
  paymentNote?: string
}

export const orderMessages = pgTable('order_messages', {
  id: uuid('id').defaultRandom().primaryKey(),
  orderId: uuid('order_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
  sender: text('sender').notNull(),
  messageType: text('message_type').notNull().default('TEXT'),
  body: text('body').notNull(),
  receiptSnapshotJson: jsonb('receipt_snapshot_json').$type<OfficialReceiptSnapshot | null>(),
  createdAt: createdAt(),
}, (table) => [index('order_messages_order_created_idx').on(table.orderId, table.createdAt)])

export const orderEvents = pgTable('order_events', {
  id: uuid('id').defaultRandom().primaryKey(),
  orderId: uuid('order_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
  actorType: text('actor_type').notNull(),
  actorAdminId: uuid('actor_admin_id').references(() => admins.id, { onDelete: 'set null' }),
  eventType: text('event_type').notNull(),
  details: jsonb('details').notNull().default({}),
  createdAt: createdAt(),
}, (table) => [index('order_events_order_created_idx').on(table.orderId, table.createdAt)])

export const orderFinancials = pgTable('order_financials', {
  orderId: uuid('order_id').primaryKey().references(() => orders.id, { onDelete: 'restrict' }),
  completedTotalNgn: numeric('completed_total_ngn', { precision: 20, scale: 2 }).notNull(),
  realizedProfitNgn: numeric('realized_profit_ngn', { precision: 20, scale: 2 }).notNull(),
  recordedBy: uuid('recorded_by').references(() => admins.id, { onDelete: 'set null' }),
  recordedAt: createdAt(),
}, (table) => [index('order_financials_recorded_idx').on(table.recordedAt)])

export const appSettings = pgTable('app_settings', {
  settingKey: text('setting_key').primaryKey(),
  settingValue: text('setting_value').notNull(),
  updatedAt: updatedAt(),
})

export const adminPushSubscriptions = pgTable('admin_push_subscriptions', {
  id: uuid('id').defaultRandom().primaryKey(),
  endpoint: text('endpoint').notNull().unique(),
  p256dh: text('p256dh').notNull(),
  auth: text('auth').notNull(),
  createdAt: createdAt(),
})

export const publicNotices = pgTable('public_notices', {
  id: uuid('id').defaultRandom().primaryKey(),
  type: text('type').notNull(),
  titleEn: text('title_en').notNull(),
  titleHa: text('title_ha').notNull(),
  summaryEn: text('summary_en').notNull(),
  summaryHa: text('summary_ha').notNull(),
  requirementsJson: jsonb('requirements_json').$type<string[]>().notNull().default([]),
  offerLabel: text('offer_label'),
  customWhatsappNumber: text('custom_whatsapp_number'),
  isActive: boolean('is_active').notNull().default(true),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [
  index('public_notices_active_expiry_sort_idx').on(table.isActive, table.expiresAt, table.sortOrder),
  check('public_notices_type_check', sql`${table.type} IN ('WANTED', 'PROMO', 'ANNOUNCEMENT')`),
  check('public_notices_requirements_check', sql`jsonb_typeof(${table.requirementsJson}) = 'array' AND jsonb_array_length(${table.requirementsJson}) <= 5`),
  check('public_notices_requirements_text_check', sql`NOT jsonb_path_exists(${table.requirementsJson}, '$[*] ? (@.type() != "string")')`),
  check('public_notices_whatsapp_e164_check', sql`${table.customWhatsappNumber} IS NULL OR ${table.customWhatsappNumber} ~ E'^\\\\+[1-9][0-9]{7,14}$'`),
])

export const noticeInquiries = pgTable('notice_inquiries', {
  id: uuid('id').defaultRandom().primaryKey(),
  inquiryCode: text('inquiry_code').notNull().unique(),
  noticeId: uuid('notice_id').references(() => publicNotices.id, { onDelete: 'set null' }),
  noticeTitleEnSnapshot: text('notice_title_en_snapshot').notNull(),
  noticeTitleHaSnapshot: text('notice_title_ha_snapshot').notNull(),
  noticeTypeSnapshot: text('notice_type_snapshot').notNull(),
  offerLabelSnapshot: text('offer_label_snapshot'),
  whatsappOverrideSnapshot: text('whatsapp_override_snapshot'),
  customerName: text('customer_name'),
  customerWhatsapp: text('customer_whatsapp').notNull(),
  status: text('status').notNull().default('OPEN'),
  agreedTermsNote: text('agreed_terms_note'),
  agreedAmountNgn: numeric('agreed_amount_ngn', { precision: 18, scale: 2 }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [
  index('notice_inquiries_status_created_idx').on(table.status, table.createdAt.desc()),
  check('notice_inquiries_status_check', sql`${table.status} IN ('OPEN', 'TERMS_AGREED', 'COMPLETED', 'CLOSED')`),
  check('notice_inquiries_code_check', sql`${table.inquiryCode} ~ '^MH-REQ-[0-9]{4}-[A-F0-9]{8}$'`),
  check('notice_inquiries_type_check', sql`${table.noticeTypeSnapshot} IN ('WANTED', 'PROMO', 'ANNOUNCEMENT')`),
  check('notice_inquiries_name_length_check', sql`${table.customerName} IS NULL OR char_length(${table.customerName}) <= 80`),
  check('notice_inquiries_whatsapp_e164_check', sql`${table.customerWhatsapp} ~ E'^\\\\+[1-9][0-9]{7,14}$'`),
  check('notice_inquiries_amount_nonnegative_check', sql`${table.agreedAmountNgn} IS NULL OR ${table.agreedAmountNgn} >= 0`),
])

export const noticeInquiryMessages = pgTable('notice_inquiry_messages', {
  id: uuid('id').defaultRandom().primaryKey(),
  inquiryId: uuid('inquiry_id').notNull().references(() => noticeInquiries.id, { onDelete: 'cascade' }),
  senderRole: text('sender_role').notNull(),
  messageType: text('message_type').notNull(),
  body: text('body').notNull(),
  createdAt: createdAt(),
}, (table) => [
  index('notice_inquiry_messages_inquiry_created_idx').on(table.inquiryId, table.createdAt.asc()),
  check('notice_inquiry_messages_sender_check', sql`${table.senderRole} IN ('CUSTOMER', 'ADMIN', 'SYSTEM')`),
  check('notice_inquiry_messages_type_check', sql`${table.messageType} IN ('TEXT', 'AGREED_TERMS', 'STATUS_CHANGE')`),
  check('notice_inquiry_messages_body_check', sql`char_length(${table.body}) BETWEEN 1 AND 4000 AND ${table.body} = btrim(${table.body})`),
])
