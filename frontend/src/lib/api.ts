export type OrderType = 'BUY' | 'SELL'
export type OrderStatus = 'NEW' | 'QUOTED' | 'PRICE_AGREED' | 'INSTRUCTIONS_ASSIGNED' | 'INCOMING_VERIFIED' | 'COMPLETED' | 'CANCELLED'
export type PublicAsset = { symbol: string; name: string; sellRateNgn: string | null; homepageMarket: boolean }
export type PublicSettings = { whatsappSupportUrl: string | null }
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
  createdAt: string
  updatedAt: string
}
export type CreatedOrder = Pick<CustomerOrderSummary, 'orderCode' | 'type' | 'symbol' | 'name' | 'quantity' | 'status' | 'sellRateSnapshotNgn' | 'initialEstimatedTotalNgn'>
export type OrderMessage = { id: string; sender: 'ADMIN' | 'CUSTOMER' | 'SYSTEM'; message_type?: string; messageType?: string; body: string; created_at?: string; createdAt?: string }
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
}
export type AdminAsset = { id: string; symbol: string; name: string; is_active: boolean; sell_rate_ngn: string | null; sell_rate_published: boolean; homepage_market: boolean }
export type AdminWallet = { id: string; token_symbol: string; label: string; address: string; is_active: boolean }
export type AdminBankAccount = { id: string; bank_name: string; account_name: string; account_number: string; is_active: boolean }
export type AdminOffer = { id: string; offered_by: string; unit_rate_ngn: string; total_ngn: string; note: string | null; status: string; created_at: string }
export type AdminOrderDetail = { order: AdminOrder; offers: AdminOffer[]; messages: OrderMessage[]; events: Array<{ id: string; event_type: string; actor_type: string; created_at: string }>; financial: { completed_total_ngn: string } | null }
export type AdminOverview = {
  kpis: { new: number; pendingBuy: number; pendingSell: number; total: number; completed: number }
  actionRequired: Array<{ order_code: string; order_type: OrderType; token_symbol: string; quantity: string; status: OrderStatus; created_at: string }>
}
export type AdminSettings = Record<string, string>
export type AssetInput = { symbol?: string; name?: string; isActive?: boolean; sellRateNgn?: string | null; sellRatePublished?: boolean; homepageMarket?: boolean }
export type WalletInput = { tokenSymbol?: string; label?: string; address?: string; isActive?: boolean }
export type BankInput = { bankName?: string; accountName?: string; accountNumber?: string; isActive?: boolean }
export type Report = { range: string; buy_volume_ngn: string; sell_volume_ngn: string; completed_count: number; total_completed_volume_ngn: string }
export type AdminNotificationSnapshot = { order_code: string; order_type: OrderType; token_symbol: string; quantity: string; status: OrderStatus; updated_at: string; latest_customer_message_id: string | null; latest_payment_note_id: string | null; latest_customer_offer_id: string | null }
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

function csrfCookie(): string | null {
  if (typeof document === 'undefined') return null
  const value = document.cookie.split('; ').find((part) => part.startsWith(`${CSRF_COOKIE}=`))?.slice(CSRF_COOKIE.length + 1)
  return value ? decodeURIComponent(value) : null
}

async function request<T>(path: string, options: { method?: string; body?: unknown; customerToken?: string; adminMutation?: boolean } = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (options.body !== undefined) headers['Content-Type'] = 'application/json'
  if (options.customerToken) headers['X-Order-Access-Token'] = options.customerToken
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
  createOrder: (input: { type: OrderType; symbol: string; quantity: string; whatsapp: string }) => request<{ order: CreatedOrder; accessToken: string; expiresIn: number }>('/orders', { method: 'POST', body: input }),
  lookupOrder: (orderCode: string, whatsapp: string) => request<{ accessToken: string; expiresIn: number }>('/customer/orders/lookup', { method: 'POST', body: { orderCode, whatsapp } }),
  customerOrder: (orderCode: string, token: string) => request<{ order: CustomerOrderSummary }>(`/customer/orders/${encodeURIComponent(orderCode)}`, { customerToken: token }),
  customerMessages: (orderCode: string, token: string) => request<{ messages: OrderMessage[] }>(`/customer/orders/${encodeURIComponent(orderCode)}/messages`, { customerToken: token }),
  customerMessage: (orderCode: string, token: string, body: string, type: 'TEXT' | 'TRANSACTION_REFERENCE' = 'TEXT') => request<{ message: { id: string; created_at: string } }>(`/customer/orders/${encodeURIComponent(orderCode)}/messages`, { method: 'POST', body: { body, type }, customerToken: token }),
  customerOffer: (orderCode: string, token: string, unitRateNgn: string) => request<{ offer: AdminOffer }>(`/customer/orders/${encodeURIComponent(orderCode)}/offers`, { method: 'POST', body: { unitRateNgn }, customerToken: token }),
  customerAcceptOffer: (orderCode: string, token: string, offerId: string) => request<{ status: OrderStatus }>(`/customer/orders/${encodeURIComponent(orderCode)}/accept-offer`, { method: 'POST', body: { offerId }, customerToken: token }),
  customerCancel: (orderCode: string, token: string) => request<{ status: OrderStatus }>(`/customer/orders/${encodeURIComponent(orderCode)}/cancel`, { method: 'POST', body: {}, customerToken: token }),
  adminLogin: (email: string, password: string) => request<AdminSession>('/admin/auth/login', { method: 'POST', body: { email, password } }),
  adminMe: () => request<{ admin: { id: string; email: string } }>('/admin/auth/me'),
  adminLogout: () => request<void>('/admin/auth/logout', { method: 'POST', body: {}, adminMutation: true }),
  adminOverview: () => request<AdminOverview>('/admin/overview'),
  adminNotifications: () => request<{ orders: AdminNotificationSnapshot[] }>('/admin/notifications'),
  adminOrders: (status?: string) => request<{ orders: AdminOrder[] }>(`/admin/orders${status ? `?status=${encodeURIComponent(status)}` : ''}`),
  adminOrder: (orderCode: string) => request<AdminOrderDetail>(`/admin/orders/${encodeURIComponent(orderCode)}`),
  adminOffer: (orderCode: string, unitRateNgn: string) => request<{ offer: AdminOffer }>(`/admin/orders/${encodeURIComponent(orderCode)}/offers`, { method: 'POST', body: { unitRateNgn }, adminMutation: true }),
  adminAcceptOffer: (orderCode: string, offerId: string) => request<{ status: OrderStatus }>(`/admin/orders/${encodeURIComponent(orderCode)}/accept-offer`, { method: 'POST', body: { offerId }, adminMutation: true }),
  assignInstructions: (orderCode: string, input: { walletId?: string; bankAccountId?: string }) => request(`/admin/orders/${encodeURIComponent(orderCode)}/assign-instructions`, { method: 'POST', body: input, adminMutation: true }),
  verifyIncoming: (orderCode: string, verificationReference: string, note: string) => request(`/admin/orders/${encodeURIComponent(orderCode)}/verify-incoming`, { method: 'POST', body: { verificationReference, note }, adminMutation: true }),
  confirmFulfillment: (orderCode: string, completedTotalNgn: string) => request(`/admin/orders/${encodeURIComponent(orderCode)}/confirm-fulfillment`, { method: 'POST', body: { completedTotalNgn }, adminMutation: true }),
  adminCancel: (orderCode: string, reason: string) => request(`/admin/orders/${encodeURIComponent(orderCode)}/cancel`, { method: 'POST', body: { reason }, adminMutation: true }),
  adminMessage: (orderCode: string, body: string) => request(`/admin/orders/${encodeURIComponent(orderCode)}/messages`, { method: 'POST', body: { body }, adminMutation: true }),
  adminAssets: () => request<{ assets: AdminAsset[] }>('/admin/assets'),
  saveAsset: (input: AssetInput) => request('/admin/assets', { method: 'POST', body: input, adminMutation: true }),
  updateAsset: (id: string, input: AssetInput) => request(`/admin/assets/${encodeURIComponent(id)}`, { method: 'PATCH', body: input, adminMutation: true }),
  adminWallets: () => request<{ wallets: AdminWallet[] }>('/admin/wallets'),
  saveWallet: (input: WalletInput) => request('/admin/wallets', { method: 'POST', body: input, adminMutation: true }),
  updateWallet: (id: string, input: WalletInput) => request(`/admin/wallets/${encodeURIComponent(id)}`, { method: 'PATCH', body: input, adminMutation: true }),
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
