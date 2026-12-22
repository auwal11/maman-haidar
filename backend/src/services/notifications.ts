import webpush from 'web-push'
import { env } from '../config/env.js'
import { pool } from '../db/pool.js'

type PushPayload = {
  title: string
  body: string
  url: string
  orderCode?: string
  type?: string
  token?: string
  quantity?: string
}

type PushSubscription = {
  id: string
  endpoint: string
  p256dh: string
  auth: string
}

export const isWebPushEnabled = Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY && env.VAPID_SUBJECT)

function configureWebPush() {
  if (isWebPushEnabled) {
    webpush.setVapidDetails(env.VAPID_SUBJECT!, env.VAPID_PUBLIC_KEY!, env.VAPID_PRIVATE_KEY!)
  }
}

async function sendToAdminSubscriptions(payload: PushPayload) {
  const database = pool
  if (!database || !isWebPushEnabled) return { sent: 0, failed: 0 }
  configureWebPush()
  const { rows } = await database.query<PushSubscription>(
    'SELECT id,endpoint,p256dh,auth FROM admin_push_subscriptions',
  )
  const results = await Promise.allSettled(rows.map(async (row) => {
    try {
      await webpush.sendNotification({ endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } }, JSON.stringify(payload))
      return 'sent' as const
    } catch (error) {
      const statusCode = (error as { statusCode?: number }).statusCode
      if (statusCode === 404 || statusCode === 410) {
        await database.query('DELETE FROM admin_push_subscriptions WHERE id=$1', [row.id])
      }
      throw error
    }
  }))
  return {
    sent: results.filter((result) => result.status === 'fulfilled').length,
    failed: results.filter((result) => result.status === 'rejected').length,
  }
}

async function sendTelegram(payload: PushPayload) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return
  const message = `${payload.title}\n${payload.body}\n${payload.url}`
  const response = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text: message }),
    signal: AbortSignal.timeout(8_000),
  })
  if (!response.ok) throw new Error(`Telegram notification failed with status ${response.status}`)
}

export async function notifyNewOrder(input: { orderCode: string; type: string; token: string; quantity: string }) {
  const payload: PushPayload = {
    title: 'New customer order',
    body: `${input.orderCode} · ${input.type} ${input.quantity} ${input.token}`,
    orderCode: input.orderCode,
    type: input.type,
    token: input.token,
    quantity: input.quantity,
    url: `/admin?order=${encodeURIComponent(input.orderCode)}`,
  }
  const outcomes = await Promise.allSettled([sendToAdminSubscriptions(payload), sendTelegram(payload)])
  if (outcomes.some((result) => result.status === 'rejected')) {
    throw new Error('One or more optional order notifications failed')
  }
}

export async function notifyNewInquiry(input: { inquiryCode: string; noticeType: string }) {
  const payload: PushPayload = {
    title: 'New notice inquiry',
    body: `${input.noticeType} inquiry · ${input.inquiryCode}`,
    url: `/admin?inquiry=${encodeURIComponent(input.inquiryCode)}`,
    type: 'NOTICE_INQUIRY',
  }
  const outcomes = await Promise.allSettled([sendToAdminSubscriptions(payload), sendTelegram(payload)])
  if (outcomes.some((result) => result.status === 'rejected')) throw new Error('One or more optional inquiry notifications failed')
}

export async function notifyInquiryMessage(input: { inquiryCode: string }) {
  const payload: PushPayload = {
    title: 'New customer inquiry message',
    body: 'A customer has replied to an active inquiry.',
    url: `/admin?inquiry=${encodeURIComponent(input.inquiryCode)}`,
    type: 'NOTICE_INQUIRY_MESSAGE',
  }
  const outcomes = await Promise.allSettled([sendToAdminSubscriptions(payload), sendTelegram(payload)])
  if (outcomes.some((result) => result.status === 'rejected')) throw new Error('One or more optional inquiry notifications failed')
}

export async function sendAdminPushTest() {
  return sendToAdminSubscriptions({ title: 'Maman Haidar push test', body: 'Admin notifications are working.', url: '/admin' })
}
