import { sql } from 'drizzle-orm'
import {
  boolean,
  index,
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

export const orderMessages = pgTable('order_messages', {
  id: uuid('id').defaultRandom().primaryKey(),
  orderId: uuid('order_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
  sender: text('sender').notNull(),
  messageType: text('message_type').notNull().default('TEXT'),
  body: text('body').notNull(),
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
