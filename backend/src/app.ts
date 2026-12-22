import cookieParser from 'cookie-parser'
import cors from 'cors'
import express, { type ErrorRequestHandler } from 'express'
import { rateLimit } from 'express-rate-limit'
import helmet from 'helmet'
import { env } from './config/env.js'
import { publicRouter } from './routes/public.js'
import { adminAuthRouter } from './routes/admin-auth.js'
import { adminRouter } from './routes/admin.js'
import { customerRouter } from './routes/customer.js'
import { adminNoticesRouter, noticesRouter } from './routes/notices.js'
import { requireAdmin } from './middleware/auth.js'

const app = express()
const allowedOrigins = new Set([env.FRONTEND_ORIGIN])
if (env.NODE_ENV !== 'production') allowedOrigins.add('http://localhost:5173')

app.set('trust proxy', 1)
app.disable('x-powered-by')
app.use(helmet())
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.has(origin)) return callback(null, true)
    return callback(new Error('Origin is not allowed'))
  },
  credentials: true,
  methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'X-CSRF-Token', 'X-Order-Access-Token', 'X-Inquiry-Access-Token'],
  maxAge: 600,
}))
app.use(express.json({ limit: '32kb' }))
app.use(cookieParser())
const readRateLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 1800, standardHeaders: 'draft-8', legacyHeaders: false, skip: (request) => !['GET', 'HEAD'].includes(request.method) })
const writeRateLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 180, standardHeaders: 'draft-8', legacyHeaders: false, skip: (request) => ['GET', 'HEAD', 'OPTIONS'].includes(request.method) })
app.use(readRateLimit, writeRateLimit)

app.get('/health', (_request, response) => {
  response.status(200).json({ status: 'ok' })
})

app.use('/api/public', publicRouter)
app.use('/api/admin/auth', adminAuthRouter)
app.use('/api/admin', requireAdmin, adminRouter)
app.use('/api/admin', requireAdmin, adminNoticesRouter)
app.use('/api', noticesRouter)
app.use('/api', customerRouter)

app.use((_request, response) => {
  response.status(404).json({ error: 'NOT_FOUND' })
})

const errors: ErrorRequestHandler = (error, _request, response, _next) => {
  if (error instanceof Error && error.message === 'Origin is not allowed') {
    response.status(403).json({ error: 'ORIGIN_NOT_ALLOWED' })
    return
  }
  if (error instanceof SyntaxError) {
    response.status(400).json({ error: 'INVALID_JSON' })
    return
  }
  response.status(503).json({ error: 'SERVICE_TEMPORARILY_UNAVAILABLE' })
}
app.use(errors)

export default app
