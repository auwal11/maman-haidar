import { randomUUID } from 'node:crypto'
import bcrypt from 'bcryptjs'
import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { z } from 'zod'
import { pool } from '../db/pool.js'
import { env } from '../config/env.js'
import { ensureOrigin, issueCsrf, setAuthCookies, signToken, verifyToken, requireAdmin, requireAdminMutation } from '../middleware/auth.js'

export const adminAuthRouter = Router()
const loginLimit = rateLimit({ windowMs: 15 * 60_000, limit: 8, standardHeaders: 'draft-8', legacyHeaders: false })
adminAuthRouter.post('/login', loginLimit, async (req, res) => {
  if (!ensureOrigin(req, res)) return
  const input = z.object({ email: z.string().email().max(254), password: z.string().min(1).max(256) }).safeParse(req.body)
  if (!input.success || !pool || !env.ADMIN_JWT_SECRET) { res.status(input.success ? 503 : 400).json({ error: input.success ? 'AUTH_UNAVAILABLE' : 'INVALID_INPUT' }); return }
  const email = input.data.email.trim().toLowerCase()
  const { rows } = await pool.query('SELECT id,email,password_hash FROM admins WHERE email=$1 AND is_active=true', [email])
  const admin = rows[0]
  const valid = admin ? await bcrypt.compare(input.data.password, admin.password_hash) : false
  if (!valid) { res.status(401).json({ error: 'INVALID_CREDENTIALS' }); return }
  const jti = randomUUID(), expiresAt = new Date(Date.now() + 30 * 60_000)
  await pool.query('INSERT INTO admin_sessions (jti,admin_id,expires_at) VALUES ($1,$2,$3)', [jti, admin.id, expiresAt])
  const csrf = issueCsrf()
  setAuthCookies(res, signToken({ sub: admin.id, jti, scope: 'admin' }, 30 * 60), csrf, 30 * 60_000)
  res.json({ admin: { id: admin.id, email: admin.email }, csrfToken: csrf, expiresAt })
})
adminAuthRouter.get('/me', requireAdmin, (req, res) => res.json({ admin: req.admin }))
adminAuthRouter.post('/logout', requireAdmin, requireAdminMutation, async (req, res) => {
  const claims = verifyToken(req.cookies?.mh_admin)
  if (claims?.jti && pool) await pool.query('UPDATE admin_sessions SET revoked_at=now() WHERE jti=$1 AND revoked_at IS NULL', [claims.jti])
  const secure = env.NODE_ENV === 'production'
  res.clearCookie('mh_admin', { httpOnly: true, secure, sameSite: 'lax', path: '/' })
  res.clearCookie('mh_csrf', { secure, sameSite: 'lax', path: '/' })
  res.status(204).end()
})
