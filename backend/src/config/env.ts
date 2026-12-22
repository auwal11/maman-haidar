import dotenv from 'dotenv'
import { z } from 'zod'

dotenv.config({ path: '.env' })
dotenv.config({ path: '../.env.development.local' })

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().min(1).optional(),
  ADMIN_JWT_SECRET: z.string().min(32).optional(),
  FRONTEND_ORIGIN: z.string().url().default('http://localhost:5173'),
  WHATSAPP_SUPPORT_NUMBER: z.string().optional(),
  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  VAPID_SUBJECT: z.string().optional(),
  TELEGRAM_BOT_TOKEN: z.string().optional(),
  TELEGRAM_CHAT_ID: z.string().optional(),
})

const parsed = envSchema.safeParse(process.env)
if (!parsed.success) throw new Error(`Invalid backend configuration: ${parsed.error.issues.map((issue) => issue.path.join('.')).join(', ')}`)
if (parsed.data.NODE_ENV === 'production' && !parsed.data.DATABASE_URL) throw new Error('DATABASE_URL must be configured in production')
if (parsed.data.NODE_ENV === 'production' && !parsed.data.ADMIN_JWT_SECRET) throw new Error('ADMIN_JWT_SECRET must be configured in production and contain at least 32 characters')

export const env = parsed.data
