import app from './app.js'
import { env } from './config/env.js'
import { pool } from './db/pool.js'

const server = app.listen(env.PORT, '0.0.0.0', () => {
  console.info(`API listening on port ${env.PORT}`)
})

async function shutdown() {
  server.close()
  await pool?.end()
}

process.on('SIGTERM', () => void shutdown())
process.on('SIGINT', () => void shutdown())
