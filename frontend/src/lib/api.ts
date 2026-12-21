export type PublicAsset = {
  symbol: string
  name: string
  sellRateNgn: string | null
}

export type PublicSettings = {
  whatsappSupportUrl: string | null
}

const apiBase = import.meta.env.VITE_API_URL || '/api'

async function request<T>(path: string): Promise<T> {
  const response = await fetch(`${apiBase}${path}`, {
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) throw new Error(`API request failed: ${response.status}`)
  return response.json() as Promise<T>
}

export const fetchPublicAssets = () => request<{ assets: PublicAsset[] }>('/public/assets')
export const fetchPublicSettings = () => request<PublicSettings>('/public/settings')

const ORDER_TOKEN_KEY = 'maman-haidar:customer-order-token'
let inMemoryOrderToken: string | null = null

export function saveCustomerOrderToken(token: string): void {
  inMemoryOrderToken = token
  if (typeof window !== 'undefined') {
    window.sessionStorage.setItem(ORDER_TOKEN_KEY, token)
  }
}

export function getCustomerOrderToken(): string | null {
  if (inMemoryOrderToken) return inMemoryOrderToken
  if (typeof window === 'undefined') return null
  inMemoryOrderToken = window.sessionStorage.getItem(ORDER_TOKEN_KEY)
  return inMemoryOrderToken
}

export function clearCustomerOrderToken(): void {
  inMemoryOrderToken = null
  if (typeof window !== 'undefined') {
    window.sessionStorage.removeItem(ORDER_TOKEN_KEY)
  }
}

export function shouldPauseChatPolling(): boolean {
  return typeof document !== 'undefined' && document.visibilityState !== 'visible'
}
