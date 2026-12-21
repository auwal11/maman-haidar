import { eq } from 'drizzle-orm'
import { Router } from 'express'
import { db } from '../db/pool.js'
import { assets } from '../db/schema.js'
import { env } from '../config/env.js'

export const publicRouter = Router()

publicRouter.get('/settings', (_request, response) => {
  const number = env.WHATSAPP_SUPPORT_NUMBER?.trim()
  const digits = number?.replace(/\D/g, '')
  response.json({
    whatsappSupportUrl: number?.startsWith('+') && digits ? `https://wa.me/${digits}` : null,
  })
})

publicRouter.get('/assets', async (_request, response, next) => {
  if (!db) {
    response.status(503).json({ error: 'MARKET_UNAVAILABLE' })
    return
  }

  try {
    const rows = await db
      .select({
        symbol: assets.symbol,
        name: assets.name,
        sellRateNgn: assets.sellRateNgn,
        sellRatePublished: assets.sellRatePublished,
      })
      .from(assets)
      .where(eq(assets.isActive, true))

    response.json({
      assets: rows.map(({ symbol, name, sellRateNgn, sellRatePublished }) => ({
        symbol,
        name,
        sellRateNgn: sellRatePublished ? sellRateNgn : null,
      })),
    })
  } catch (error) {
    next(error)
  }
})
