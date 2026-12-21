import { Pool } from 'pg'
import { drizzle } from 'drizzle-orm/node-postgres'
import * as schema from './schema.js'
import { env } from '../config/env.js'

export const pool = env.DATABASE_URL
  ? new Pool({ connectionString: env.DATABASE_URL, max: 5, idleTimeoutMillis: 30_000 })
  : null

export const db = pool ? drizzle(pool, { schema }) : null
