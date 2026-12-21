import bcrypt from 'bcryptjs'
import { eq } from 'drizzle-orm'
import { db, pool } from '../src/db/pool.js'
import { admins } from '../src/db/schema.js'

const email = process.env.INITIAL_ADMIN_EMAIL?.trim().toLowerCase()
const password = process.env.INITIAL_ADMIN_PASSWORD

if (!db || !pool) throw new Error('DATABASE_URL is required to bootstrap the first admin')
if (!email || !password || password.length < 14) {
  throw new Error('Set INITIAL_ADMIN_EMAIL and an INITIAL_ADMIN_PASSWORD of at least 14 characters for this one-time command')
}

const existing = await db.select({ id: admins.id }).from(admins).where(eq(admins.email, email)).limit(1)
if (existing.length > 0) throw new Error('An admin with that email already exists; no account was changed')

const passwordHash = await bcrypt.hash(password, 12)
await db.insert(admins).values({ email, passwordHash })
console.info(`Created initial admin: ${email}. Remove the bootstrap variables immediately.`)
await pool.end()
