import { eq } from 'drizzle-orm'
import { Router } from 'express'
import { db } from '../db/pool.js'
import { appSettings, assets } from '../db/schema.js'
import { env } from '../config/env.js'

export const publicRouter = Router()

publicRouter.get('/settings', async (_request, response, next) => {
  try {
    const stored = db
      ? await db.select({ value: appSettings.settingValue }).from(appSettings).where(eq(appSettings.settingKey, 'whatsapp_support_number')).limit(1)
      : []
    const number = (stored.length ? stored[0].value : env.WHATSAPP_SUPPORT_NUMBER)?.trim()
    const digits = number?.replace(/\D/g, '')
    response.json({
      whatsappSupportUrl: number?.startsWith('+') && digits ? `https://wa.me/${digits}` : null,
    })
  } catch (error) {
    next(error)
  }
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
        homepageMarket: assets.homepageMarket,
      })
      .from(assets)
      .where(eq(assets.isActive, true))

    response.json({
      assets: rows.map(({ symbol, name, sellRateNgn, sellRatePublished, homepageMarket }) => ({
        symbol,
        name,
        sellRateNgn: sellRatePublished ? sellRateNgn : null,
        homepageMarket,
      })),
    })
  } catch (error) {
    next(error)
  }
})
