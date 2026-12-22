import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import type { NextFunction, Request, Response } from 'express'
import { pool } from '../db/pool.js'
import { env } from '../config/env.js'

type JwtClaims = { sub: string; jti?: string; orderCode?: string; inquiryCode?: string; exp: number; scope: string }
declare global { namespace Express { interface Request { admin?: { id: string; email: string }; customerOrderCode?: string; customerInquiryCode?: string } } }
const secret = () => env.ADMIN_JWT_SECRET ?? 'development-only-secret-please-change'
const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')
export function signToken(claims: Omit<JwtClaims, 'exp'>, ttlSeconds: number) {
  const head = encode({ alg: 'HS256', typ: 'JWT' })
  const body = encode({ ...claims, exp: Math.floor(Date.now() / 1000) + ttlSeconds })
  const content = `${head}.${body}`
  return `${content}.${createHmac('sha256', secret()).update(content).digest('base64url')}`
}
export function verifyToken(token: string | undefined): JwtClaims | null {
  if (!token) return null
  try {
    const [head, body, signature] = token.split('.')
    if (!head || !body || !signature) return null
    const content = `${head}.${body}`
    const expected = createHmac('sha256', secret()).update(content).digest()
    const actual = Buffer.from(signature, 'base64url')
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null
    const claims = JSON.parse(Buffer.from(body, 'base64url').toString()) as JwtClaims
    return claims.exp > Math.floor(Date.now() / 1000) ? claims : null
  } catch { return null }
}
export function ensureOrigin(request: Request, response: Response) {
  const origin = request.get('origin')
  if (!origin || (origin !== env.FRONTEND_ORIGIN && !(env.NODE_ENV !== 'production' && origin === 'http://localhost:5173'))) {
    response.status(403).json({ error: 'ORIGIN_NOT_ALLOWED' }); return false
  }
  return true
}
export async function requireAdmin(request: Request, response: Response, next: NextFunction) {
  const claims = verifyToken(request.cookies?.mh_admin)
  if (!claims || claims.scope !== 'admin' || !claims.jti || !pool) { response.status(401).json({ error: 'UNAUTHORIZED' }); return }
  try {
    const { rows } = await pool.query(
      `SELECT a.id, a.email FROM admin_sessions s JOIN admins a ON a.id=s.admin_id WHERE s.jti=$1 AND s.admin_id=$2 AND s.revoked_at IS NULL AND s.expires_at > now() AND a.is_active=true`,
      [claims.jti, claims.sub],
    )
    if (!rows[0]) { response.status(401).json({ error: 'UNAUTHORIZED' }); return }
    request.admin = rows[0] as { id: string; email: string }
    next()
  } catch (error) { next(error) }
}
export function requireAdminMutation(request: Request, response: Response, next: NextFunction) {
  if (!ensureOrigin(request, response)) return
  const cookie = request.cookies?.mh_csrf
  const header = request.get('x-csrf-token')
  if (!cookie || !header || cookie.length !== header.length || !timingSafeEqual(Buffer.from(cookie), Buffer.from(header))) {
    response.status(403).json({ error: 'CSRF_VALIDATION_FAILED' }); return
  }
  next()
}
export function issueCsrf() { return randomBytes(32).toString('base64url') }
export function setAuthCookies(response: Response, token: string, csrf: string, maxAge: number) {
  const secure = env.NODE_ENV === 'production'
  response.cookie('mh_admin', token, { httpOnly: true, secure, sameSite: 'lax', path: '/', maxAge })
  response.cookie('mh_csrf', csrf, { httpOnly: false, secure, sameSite: 'lax', path: '/', maxAge })
}
export function customerToken(orderCode: string) { return signToken({ sub: orderCode, orderCode, scope: 'customer' }, 7 * 24 * 60 * 60) }
export function requireCustomer(request: Request, response: Response, next: NextFunction) {
  const claims = verifyToken(request.get('x-order-access-token'))
  if (!claims || claims.scope !== 'customer' || claims.orderCode !== request.params.orderCode) { response.status(401).json({ error: 'ORDER_ACCESS_REQUIRED' }); return }
  request.customerOrderCode = claims.orderCode
  next()
}
