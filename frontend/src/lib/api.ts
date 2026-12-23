export type OrderType = 'BUY' | 'SELL'
export type OrderStatus = 'NEW' | 'QUOTED' | 'PRICE_AGREED' | 'INSTRUCTIONS_ASSIGNED' | 'INCOMING_VERIFIED' | 'COMPLETED' | 'CANCELLED'
export type PublicAsset = { symbol: string; name: string; sellRateNgn: string | null; homepageMarket: boolean }
export type PublicSettings = { whatsappSupportUrl: string | null }
export type PublicNotice = { id: string; type: 'WANTED' | 'PROMO' | 'ANNOUNCEMENT'; title_en: string; title_ha: string; summary_en: string; summary_ha: string; requirements_json: string[]; offer_label: string | null; custom_whatsapp_number: string | null; expires_at: string | null }
export type InquiryStatus = 'OPEN' | 'TERMS_AGREED' | 'COMPLETED' | 'CLOSED'
export type InquiryMessage = { id: string; sender_role: 'CUSTOMER' | 'ADMIN' | 'SYSTEM'; message_type: 'TEXT' | 'AGREED_TERMS' | 'STATUS_CHANGE'; body: string; created_at: string }
export type Inquiry = { inquiry_code: string; notice_title_en_snapshot: string; notice_title_ha_snapshot: string; notice_type_snapshot: PublicNotice['type']; offer_label_snapshot: string | null; status: InquiryStatus; created_at: string; updated_at?: string; agreed_terms_note?: string | null; agreed_amount_ngn?: string | null }
export type TrackedInquiry = { inquiryCode: string; customerToken: string; noticeTitleEn: string; noticeTitleHa: string; noticeType: PublicNotice['type']; offerLabel: string | null; createdAt: string; status?: InquiryStatus }
export type TrackedOrder = { orderCode: string; customerToken: string; type: OrderType; symbol: string; quantity: string; createdAt: string; status?: OrderStatus }
export type CustomerOrderOffer = { id: string; offeredBy: 'ADMIN' | 'CUSTOMER'; unitRateNgn: string; totalNgn: string; note: string | null; status: string; createdAt: string }
export type CustomerOrderSummary = {
  orderCode: string
  type: OrderType
  symbol: string
  name: string
  quantity: string
  status: OrderStatus
  sellRateSnapshotNgn: string | null
  initialEstimatedTotalNgn: string | null
  agreedUnitRateNgn: string | null
  agreedTotalNgn: string | null
  pendingOffer: CustomerOrderOffer | null
  offers?: CustomerOrderOffer[]
  requiredNextAction: string
  instructions: null | { wallet: { label: string; address: string } } | { bankAccount: { bankName: string; accountName: string; accountNumber: string } }
  payoutBank: { bankName: string; accountNumber: string; accountName: string } | null
  createdAt: string
  updatedAt: string
}
export type CreatedOrder = Pick<CustomerOrderSummary, 'orderCode' | 'type' | 'symbol' | 'name' | 'quantity' | 'status' | 'sellRateSnapshotNgn' | 'initialEstimatedTotalNgn'>
export type OfficialReceiptSnapshot = { receiptNumber: string; orderCode: string; type: OrderType; status: 'PAID'; issuedAt: string; assetSymbol: string; assetName: string; quantity: string; agreedUnitRateNgn: string; agreedTotalNgn: string; actualCompletedTotalNgn: string; payoutBank?: { bankName: string; accountNumber: string; accountName: string }; assignedWallet?: { label: string; address: string }; assignedBank?: { bankName: string; accountNumber: string; accountName: string }; destinationNote?: string; paymentNote?: string }
export type OrderMessage = { id: string; sender: 'ADMIN' | 'CUSTOMER' | 'SYSTEM'; message_type?: string; messageType?: string; body: string; receipt_snapshot_json?: OfficialReceiptSnapshot | null; created_at?: string; createdAt?: string }
export type AdminOrder = {
  id: string
  order_code: string
  order_type: OrderType
  token_symbol: string
  token_name_snapshot: string
  quantity: string
  status: OrderStatus
  whatsapp_e164: string
  sell_rate_snapshot_ngn: string | null
  initial_estimated_total_ngn: string | null
  agreed_unit_rate_ngn: string | null
  agreed_total_ngn: string | null
  created_at: string
  updated_at: string
  assigned_wallet_label_snapshot?: string | null
  assigned_wallet_address_snapshot?: string | null
  assigned_bank_name_snapshot?: string | null
  assigned_account_name_snapshot?: string | null
  assigned_account_number_snapshot?: string | null
  payout_bank_name?: string | null
  payout_account_number?: string | null
  payout_account_name?: string | null
}
export type AdminAsset = { id: string; symbol: string; name: string; is_active: boolean; sell_rate_ngn: string | null; sell_rate_published: boolean; homepage_market: boolean }
export type AdminWallet = { id: string; token_symbol: string; network: string; label: string; address: string; is_active: boolean }
export type AdminBankAccount = { id: string; bank_name: string; account_name: string; account_number: string; is_active: boolean }
export type AdminOffer = { id: string; offered_by: string; unit_rate_ngn: string; total_ngn: string; note: string | null; status: string; created_at: string }
export type AdminOrderDetail = { order: AdminOrder; offers: AdminOffer[]; messages: OrderMessage[]; events: Array<{ id: string; event_type: string; actor_type: string; created_at: string }>; financial: { completed_total_ngn: string } | null }
export type AdminOverview = {
  kpis: { new: number; pendingBuy: number; pendingSell: number; total: number; completed: number }
  actionRequired: Array<{ order_code: string; order_type: OrderType; token_symbol: string; quantity: string; status: OrderStatus; created_at: string }>
}
export type AdminSettings = Record<string, string>
export type AssetInput = { symbol?: string; name?: string; isActive?: boolean; sellRateNgn?: string | null; sellRatePublished?: boolean; homepageMarket?: boolean }
export type WalletInput = { tokenSymbol?: string; network?: string; label?: string; address?: string; isActive?: boolean }
export type BankInput = { bankName?: string; accountName?: string; accountNumber?: string; isActive?: boolean }
export type Report = { range: string; buy_volume_ngn: string; sell_volume_ngn: string; completed_count: number; total_completed_volume_ngn: string }
export type AdminNotificationSnapshot = { order_code: string; order_type: OrderType; token_symbol: string; quantity: string; status: OrderStatus; updated_at: string; latest_customer_message_id: string | null; latest_payment_note_id: string | null; latest_customer_offer_id: string | null }
export type AdminInquiryNotificationSnapshot = { inquiry_code: string; notice_type: string; notice_title: string; updated_at: string; latest_customer_message_id: string | null }
export type AdminSession = { admin: { id: string; email: string }; csrfToken?: string; expiresAt?: string }

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code: string) {
    super(message)
    this.name = 'ApiError'
  }
}

const apiBase = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '')
const CSRF_COOKIE = 'mh_csrf'
const TRACKED_ORDERS_KEY = 'maman-haidar:tracked-orders'
const TRACKED_INQUIRIES_KEY = 'maman-haidar:tracked-inquiries'

function csrfCookie(): string | null {
  if (typeof document === 'undefined') return null
  const value = document.cookie.split('; ').find((part) => part.startsWith(`${CSRF_COOKIE}=`))?.slice(CSRF_COOKIE.length + 1)
  return value ? decodeURIComponent(value) : null
}

async function request<T>(path: string, options: { method?: string; body?: unknown; customerToken?: string; inquiryToken?: string; adminMutation?: boolean } = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (options.body !== undefined) headers['Content-Type'] = 'application/json'
  if (options.customerToken) headers['X-Order-Access-Token'] = options.customerToken
  if (options.inquiryToken) headers['X-Inquiry-Access-Token'] = options.inquiryToken
  if (options.adminMutation) {
    const csrf = csrfCookie()
    if (csrf) headers['X-CSRF-Token'] = csrf
  }
  let response: Response
  try {
    response = await fetch(`${apiBase}${path}`, {
      method: options.method ?? 'GET',
      credentials: 'include',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    })
  } catch {
    throw new ApiError('NETWORK_UNAVAILABLE', 0, 'NETWORK_UNAVAILABLE')
  }
  const payload = await response.json().catch(() => null) as Record<string, unknown> | null
  if (!response.ok) {
    const code = typeof payload?.error === 'string' ? payload.error : `HTTP_${response.status}`
    throw new ApiError(code, response.status, code)
  }
  return payload as T
}

export const api = {
  publicAssets: () => request<{ assets: PublicAsset[] }>('/public/assets'),
  publicSettings: () => request<PublicSettings>('/public/settings'),
  publicNotices: () => request<{ notices: PublicNotice[] }>('/public/notices'),
  createInquiry: (noticeId: string, input: { customerName?: string; customerWhatsapp: string; message?: string }) => request<{ inquiry: Inquiry; customerToken: string }>(`/notices/${encodeURIComponent(noticeId)}/inquiries`, { method: 'POST', body: input }),
  lookupInquiry: (inquiryCode: string, customerWhatsapp: string) => request<{ inquiry: Inquiry; customerToken: string }>('/customer/inquiries/lookup', { method: 'POST', body: { inquiryCode, customerWhatsapp } }),
  customerInquiry: (code: string, token: string) => request<{ inquiry: Inquiry; messages: InquiryMessage[] }>(`/customer/inquiries/${encodeURIComponent(code)}`, { inquiryToken: token }),
  customerInquiryMessages: (code: string, token: string, afterId?: string) => request<{ messages: InquiryMessage[] }>(`/customer/inquiries/${encodeURIComponent(code)}/messages${afterId ? `?afterId=${encodeURIComponent(afterId)}` : ''}`, { inquiryToken: token }),
  customerInquiryMessage: (code: string, token: string, body: string) => request<{ message: InquiryMessage }>(`/customer/inquiries/${encodeURIComponent(code)}/messages`, { method: 'POST', body: { body }, inquiryToken: token }),
  adminNotices: () => request<{ notices: Array<PublicNotice & { is_active: boolean; sort_order: number }> }>('/admin/notices'),
  saveNotice: (input: Record<string, unknown>, id?: string) => request<{ notice: PublicNotice }>(id ? `/admin/notices/${encodeURIComponent(id)}` : '/admin/notices', { method: id ? 'PATCH' : 'POST', body: input, adminMutation: true }),
  deleteNotice: (id: string) => request<void>(`/admin/notices/${encodeURIComponent(id)}`, { method: 'DELETE', adminMutation: true }),
  adminInquiries: (status?: string, limit = 50) => request<{ inquiries: Array<Inquiry & { customer_name: string | null; customer_whatsapp: string; latest_message: string | null }> }>(`/admin/inquiries?${new URLSearchParams({ ...(status ? { status } : {}), limit: String(limit) })}`),
  adminInquiry: (code: string) => request<{ inquiry: Inquiry & { customer_name: string | null; customer_whatsapp: string }; messages: InquiryMessage[] }>(`/admin/inquiries/${encodeURIComponent(code)}`),
  adminInquiryMessages: (code: string, afterId?: string) => request<{ messages: InquiryMessage[] }>(`/admin/inquiries/${encodeURIComponent(code)}/messages${afterId ? `?afterId=${encodeURIComponent(afterId)}` : ''}`),
  adminInquiryMessage: (code: string, body: string) => request<{ message: InquiryMessage }>(`/admin/inquiries/${encodeURIComponent(code)}/messages`, { method: 'POST', body: { body }, adminMutation: true }),
  adminInquiryTerms: (code: string, note: string, amount?: string) => request<{ status: InquiryStatus; message: InquiryMessage }>(`/admin/inquiries/${encodeURIComponent(code)}/record-terms`, { method: 'POST', body: { agreed_terms_note: note, ...(amount ? { agreed_amount_ngn: amount } : {}) }, adminMutation: true }),
  adminInquiryStatus: (code: string, status: 'COMPLETED' | 'CLOSED') => request<{ status: InquiryStatus; message: InquiryMessage }>(`/admin/inquiries/${encodeURIComponent(code)}/status`, { method: 'POST', body: { status }, adminMutation: true }),
  createOrder: (input: { type: OrderType; symbol: string; quantity: string; whatsapp: string }) => request<{ order: CreatedOrder; accessToken: string; expiresIn: number }>('/orders', { method: 'POST', body: input }),
  lookupOrder: (orderCode: string, whatsapp: string) => request<{ accessToken: string; expiresIn: number }>('/customer/orders/lookup', { method: 'POST', body: { orderCode, whatsapp } }),
  customerOrder: (orderCode: string, token: string) => request<{ order: CustomerOrderSummary }>(`/customer/orders/${encodeURIComponent(orderCode)}`, { customerToken: token }),
  customerMessages: (orderCode: string, token: string) => request<{ messages: OrderMessage[] }>(`/customer/orders/${encodeURIComponent(orderCode)}/messages`, { customerToken: token }),
  saveCustomerPayoutBank: (orderCode: string, token: string, input: { bankName: string; accountNumber: string; accountName: string }) => request<{ payoutBank: { bankName: string; accountNumber: string; accountName: string } }>(`/customer/orders/${encodeURIComponent(orderCode)}/payout-bank`, { method: 'POST', body: input, customerToken: token }),
  customerMessage: (orderCode: string, token: string, body: string, type: 'TEXT' | 'TRANSACTION_REFERENCE' = 'TEXT') => request<{ message: { id: string; created_at: string } }>(`/customer/orders/${encodeURIComponent(orderCode)}/messages`, { method: 'POST', body: { body, type }, customerToken: token }),
  customerOffer: (orderCode: string, token: string, unitRateNgn: string) => request<{ offer: AdminOffer }>(`/customer/orders/${encodeURIComponent(orderCode)}/offers`, { method: 'POST', body: { unitRateNgn }, customerToken: token }),
  customerAcceptOffer: (orderCode: string, token: string, offerId: string) => request<{ status: OrderStatus }>(`/customer/orders/${encodeURIComponent(orderCode)}/accept-offer`, { method: 'POST', body: { offerId }, customerToken: token }),
  customerCancel: (orderCode: string, token: string) => request<{ status: OrderStatus }>(`/customer/orders/${encodeURIComponent(orderCode)}/cancel`, { method: 'POST', body: {}, customerToken: token }),
  adminLogin: (email: string, password: string) => request<AdminSession>('/admin/auth/login', { method: 'POST', body: { email, password } }),
  adminMe: () => request<{ admin: { id: string; email: string } }>('/admin/auth/me'),
  adminLogout: () => request<void>('/admin/auth/logout', { method: 'POST', body: {}, adminMutation: true }),
  adminOverview: () => request<AdminOverview>('/admin/overview'),
  adminNotifications: () => request<{ orders: AdminNotificationSnapshot[]; inquiries: AdminInquiryNotificationSnapshot[] }>('/admin/notifications'),
  adminOrders: (status?: string) => request<{ orders: AdminOrder[] }>(`/admin/orders${status ? `?status=${encodeURIComponent(status)}` : ''}`),
  adminOrder: (orderCode: string) => request<AdminOrderDetail>(`/admin/orders/${encodeURIComponent(orderCode)}`),
  adminOffer: (orderCode: string, unitRateNgn: string) => request<{ offer: AdminOffer }>(`/admin/orders/${encodeURIComponent(orderCode)}/offers`, { method: 'POST', body: { unitRateNgn }, adminMutation: true }),
  adminAcceptOffer: (orderCode: string, offerId: string) => request<{ status: OrderStatus }>(`/admin/orders/${encodeURIComponent(orderCode)}/accept-offer`, { method: 'POST', body: { offerId }, adminMutation: true }),
  assignInstructions: (orderCode: string, input: { walletId?: string; bankAccountId?: string; walletLabel?: string; walletAddress?: string }) => request(`/admin/orders/${encodeURIComponent(orderCode)}/assign-instructions`, { method: 'POST', body: input, adminMutation: true }),
  verifyIncoming: (orderCode: string, verificationReference: string, note: string) => request(`/admin/orders/${encodeURIComponent(orderCode)}/verify-incoming`, { method: 'POST', body: { verificationReference, note }, adminMutation: true }),
  confirmFulfillment: (orderCode: string, input: { completedTotalNgn: string; note?: string; deliveryNote?: string; payoutBankOverride?: { bankName: string; accountNumber: string; accountName: string } }) => request<{ status: OrderStatus; receipt: OfficialReceiptSnapshot }>(`/admin/orders/${encodeURIComponent(orderCode)}/confirm-fulfillment`, { method: 'POST', body: input, adminMutation: true }),
  adminCancel: (orderCode: string, reason: string) => request(`/admin/orders/${encodeURIComponent(orderCode)}/cancel`, { method: 'POST', body: { reason }, adminMutation: true }),
  adminMessage: (orderCode: string, body: string) => request(`/admin/orders/${encodeURIComponent(orderCode)}/messages`, { method: 'POST', body: { body }, adminMutation: true }),
  adminAssets: () => request<{ assets: AdminAsset[] }>('/admin/assets'),
  saveAsset: (input: AssetInput) => request('/admin/assets', { method: 'POST', body: input, adminMutation: true }),
  updateAsset: (id: string, input: AssetInput) => request(`/admin/assets/${encodeURIComponent(id)}`, { method: 'PATCH', body: input, adminMutation: true }),
  adminWallets: () => request<{ wallets: AdminWallet[] }>('/admin/wallets'),
  saveWallet: (input: WalletInput) => request('/admin/wallets', { method: 'POST', body: input, adminMutation: true }),
  updateWallet: (id: string, input: WalletInput) => request(`/admin/wallets/${encodeURIComponent(id)}`, { method: 'PATCH', body: input, adminMutation: true }),
  deleteWallet: (id: string) => request<void>(`/admin/wallets/${encodeURIComponent(id)}`, { method: 'DELETE', adminMutation: true }),
  adminBanks: () => request<{ bankAccounts: AdminBankAccount[] }>('/admin/bank-accounts'),
  saveBank: (input: BankInput) => request('/admin/bank-accounts', { method: 'POST', body: input, adminMutation: true }),
  updateBank: (id: string, input: BankInput) => request(`/admin/bank-accounts/${encodeURIComponent(id)}`, { method: 'PATCH', body: input, adminMutation: true }),
  adminSettings: () => request<{ settings: AdminSettings }>('/admin/settings'),
  saveSettings: (settings: AdminSettings) => request<{ settings: AdminSettings }>('/admin/settings', { method: 'PATCH', body: { settings }, adminMutation: true }),
  report: (range: 'today' | '7d' | '30d' | 'all') => request<Report>(`/admin/reports?range=${range}`),
  pushConfig: () => request<{ enabled: boolean; publicKey: string | null }>('/admin/push/config'),
  pushSubscribe: (subscription: PushSubscriptionJSON) => request('/admin/push/subscribe', { method: 'POST', body: subscription, adminMutation: true }),
  pushUnsubscribe: (endpoint: string) => request<void>('/admin/push/subscribe', { method: 'DELETE', body: { endpoint }, adminMutation: true }),
  pushTest: () => request('/admin/push/test', { method: 'POST', body: {}, adminMutation: true }),
}

export function getTrackedInquiries(): TrackedInquiry[] {
  if (typeof window === 'undefined') return []
  try {
    const value = JSON.parse(window.localStorage.getItem(TRACKED_INQUIRIES_KEY) ?? '[]') as TrackedInquiry[]
    return Array.isArray(value) ? value.filter((item) => item && typeof item.inquiryCode === 'string' && typeof item.customerToken === 'string') : []
  } catch { return [] }
}
export function saveTrackedInquiry(inquiry: TrackedInquiry): void {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(TRACKED_INQUIRIES_KEY, JSON.stringify([inquiry, ...getTrackedInquiries().filter((item) => item.inquiryCode !== inquiry.inquiryCode)]))
}
export function removeTrackedInquiry(code: string): void {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(TRACKED_INQUIRIES_KEY, JSON.stringify(getTrackedInquiries().filter((item) => item.inquiryCode !== code)))
}
export function getTrackedOrders(): TrackedOrder[] {
  if (typeof window === 'undefined') return []
  try {
    const value = JSON.parse(window.localStorage.getItem(TRACKED_ORDERS_KEY) ?? '[]') as TrackedOrder[]
    return Array.isArray(value) ? value.filter((order) => order && typeof order.orderCode === 'string' && typeof order.customerToken === 'string') : []
  } catch { return [] }
}
export function saveTrackedOrder(order: TrackedOrder): void {
  if (typeof window === 'undefined') return
  const orders = getTrackedOrders().filter((saved) => saved.orderCode !== order.orderCode)
  window.localStorage.setItem(TRACKED_ORDERS_KEY, JSON.stringify([order, ...orders]))
}
export function removeTrackedOrder(orderCode: string): void {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(TRACKED_ORDERS_KEY, JSON.stringify(getTrackedOrders().filter((order) => order.orderCode !== orderCode)))
}
export function shouldPauseChatPolling(): boolean {
  return typeof document !== 'undefined' && document.visibilityState !== 'visible'
}
export function isColdStart(error: unknown): boolean {
  return error instanceof ApiError && [0, 502, 503, 504].includes(error.status)
}
