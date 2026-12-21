import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import bcrypt from 'bcryptjs'

process.env.ADMIN_JWT_SECRET ??= 'test-only-admin-jwt-secret-with-32-chars'

const { default: app } = await import('../src/app.js')
const { pool } = await import('../src/db/pool.js')

test('admin and customer API security and transactional order flow', { timeout: 30_000 }, async (t) => {
  if (!pool) { t.skip('DATABASE_URL is not configured'); return }
  const suffix = randomUUID().replaceAll('-', '').slice(0, 10).toUpperCase()
  const symbol = `TST${suffix}`
  const email = `api-${suffix.toLowerCase()}@example.test`
  let orderCodes: string[] = []
  let assetId = '', walletId = '', bankId = '', adminId = ''
  let previousSupportSetting: string | null = null
  let hadSupportSetting = false
  const server = app.listen(0)
  await new Promise<void>((resolve) => server.once('listening', resolve))
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const base = `http://127.0.0.1:${address.port}`
  let cookie = ''
  let csrf = ''
  const call = async (path: string, options: { method?: string; body?: unknown; token?: string; admin?: boolean; csrf?: boolean | string; origin?: string } = {}) => {
    const headers: Record<string, string> = { origin: options.origin ?? 'http://localhost:5173' }
    if (options.body !== undefined) headers['content-type'] = 'application/json'
    if (options.admin && cookie) headers.cookie = cookie
    if (options.csrf) headers['x-csrf-token'] = options.csrf === true ? csrf : options.csrf
    if (options.token) headers['x-order-access-token'] = options.token
    return fetch(`${base}${path}`, { method: options.method ?? 'GET', headers, body: options.body === undefined ? undefined : JSON.stringify(options.body) })
  }
  const adminPost = (path: string, body: unknown, sendCsrf = true) => call(path, { method: 'POST', body, admin: true, csrf: sendCsrf })
  const customerPost = (path: string, body: unknown, token: string) => call(path, { method: 'POST', body, token })
  const createOrder = async (type: 'BUY' | 'SELL') => {
    const response = await call('/api/orders', { method: 'POST', body: { type, symbol, quantity: '2', whatsapp: '08012345678' } })
    assert.equal(response.status, 201)
    const data = await response.json() as { order: { orderCode: string; sellRateSnapshotNgn: string | null; initialEstimatedTotalNgn: string | null }; accessToken: string }
    orderCodes.push(data.order.orderCode)
    assert.match(data.order.orderCode, /^MH-\d{4}-[A-F0-9]{8}$/)
    if (type === 'SELL') {
      assert.equal(data.order.sellRateSnapshotNgn, '100.00')
      assert.equal(data.order.initialEstimatedTotalNgn, '200.00')
    } else {
      assert.equal(data.order.sellRateSnapshotNgn, null)
      assert.equal(data.order.initialEstimatedTotalNgn, null)
    }
    return data
  }
  try {
    const adminResult = await pool.query('INSERT INTO admins(email,password_hash,is_active) VALUES($1,$2,true) RETURNING id', [email, await bcrypt.hash('correct-test-password', 4)])
    adminId = adminResult.rows[0].id
    assetId = (await pool.query('INSERT INTO assets(symbol,name,is_active,sell_rate_ngn,sell_rate_published,homepage_market) VALUES($1,$2,true,100,true,true) RETURNING id', [symbol, 'API test asset'])).rows[0].id
    walletId = (await pool.query('INSERT INTO wallets(token_symbol,label,address,is_active) VALUES($1,$2,$3,true) RETURNING id', [symbol, 'Test wallet', '0x-test-wallet'])).rows[0].id
    bankId = (await pool.query('INSERT INTO bank_accounts(bank_name,account_name,account_number,is_active) VALUES($1,$2,$3,true) RETURNING id', ['Test Bank', 'Test Beneficiary', '0000000000'])).rows[0].id
    const publicMarket = await (await call('/api/public/assets')).json() as any
    assert.ok(publicMarket.assets.some((asset: any) => asset.symbol === symbol && asset.sellRateNgn === '100.00' && asset.homepageMarket === true))

    assert.equal((await call('/api/admin/overview')).status, 401)
    assert.equal((await call('/api/admin/settings', { method: 'PATCH', body: { settings: { business_name: 'Blocked' } } })).status, 401)
    assert.equal((await call('/api/admin/auth/login', { method: 'POST', origin: 'https://attacker.invalid', body: { email, password: 'correct-test-password' } })).status, 403)
    const login = await call('/api/admin/auth/login', { method: 'POST', body: { email, password: 'correct-test-password' } })
    assert.equal(login.status, 200)
    const loginBody = await login.json() as { csrfToken: string }
    csrf = loginBody.csrfToken
    const cookieParts = login.headers.getSetCookie().map((value) => value.split(';')[0]).filter((value) => value.startsWith('mh_admin=') || value.startsWith('mh_csrf='))
    cookie = cookieParts.join('; ')
    assert.match(cookie, /mh_admin=/)
    assert.match(cookie, /mh_csrf=/)
    assert.equal((await call('/api/admin/auth/me', { admin: true })).status, 200)
    const priorSupport = await pool.query("SELECT setting_value FROM app_settings WHERE setting_key='whatsapp_support_number'")
    hadSupportSetting = priorSupport.rows.length > 0
    previousSupportSetting = priorSupport.rows[0]?.setting_value ?? null
    assert.equal((await call('/api/admin/settings', { method: 'PATCH', body: { settings: { whatsapp_support_number: '+2348012345678' } }, admin: true, csrf: true })).status, 200)
    assert.deepEqual(await (await call('/api/public/settings')).json(), { whatsappSupportUrl: 'https://wa.me/2348012345678' })
    assert.equal((await adminPost('/api/admin/settings', { settings: { business_name: 'Blocked without CSRF' } }, false)).status, 403)
    const invalidCsrf = await call('/api/admin/settings', { method: 'PATCH', body: { settings: { business_name: 'Blocked with invalid CSRF' } }, admin: true, csrf: 'invalid-csrf-token' })
    assert.equal(invalidCsrf.status, 403)
    assert.deepEqual(await invalidCsrf.json(), { error: 'CSRF_VALIDATION_FAILED' })

    const sell = await createOrder('SELL')
    const orderPath = `/api/customer/orders/${sell.order.orderCode}`
    const beforeAssignment = await call(orderPath, { token: sell.accessToken })
    assert.equal(beforeAssignment.status, 200)
    assert.equal((await beforeAssignment.json() as any).order.instructions, null)
    const mismatch = await call('/api/customer/orders/lookup', { method: 'POST', body: { orderCode: sell.order.orderCode, whatsapp: '+2348099999999' } })
    const absent = await call('/api/customer/orders/lookup', { method: 'POST', body: { orderCode: 'MH-2099-AAAAAAAA', whatsapp: '+2348099999999' } })
    assert.equal(mismatch.status, 404)
    assert.deepEqual(await mismatch.json(), await absent.json())
    const matched = await call('/api/customer/orders/lookup', { method: 'POST', body: { orderCode: sell.order.orderCode, whatsapp: '080 1234 5678' } })
    assert.equal(matched.status, 200)
    const lookupToken = (await matched.json() as { accessToken: string }).accessToken
    assert.ok(lookupToken)

    const reference = await customerPost(`${orderPath}/messages`, { type: 'TRANSACTION_REFERENCE', body: 'REF-12345' }, lookupToken)
    assert.equal(reference.status, 201)
    assert.equal((await call(orderPath, { token: lookupToken }).then((r) => r.json()) as any).order.status, 'NEW')
    const firstCustomerOffer = await customerPost(`${orderPath}/offers`, { unitRateNgn: '125.50', totalNgn: '1' }, lookupToken)
    assert.equal(firstCustomerOffer.status, 201)
    const customerOffer = (await firstCustomerOffer.json() as any).offer
    assert.equal(customerOffer.total_ngn, '251.00')
    const adminOffer = await adminPost(`/api/admin/orders/${sell.order.orderCode}/offers`, { unitRateNgn: '130', note: 'admin quote' })
    assert.equal(adminOffer.status, 201)
    const customerView = await call(orderPath, { token: lookupToken })
    const pendingOffer = (await customerView.json() as any).order.pendingOffer
    assert.equal(pendingOffer.id, (await adminOffer.clone().json() as any).offer.id)
    assert.equal(pendingOffer.unitRateNgn, '130.00')
    assert.equal((await customerPost(`${orderPath}/accept-offer`, { offerId: customerOffer.id }, lookupToken)).status, 409)
    const accepted = await customerPost(`${orderPath}/accept-offer`, { offerId: (await adminOffer.json() as any).offer.id }, lookupToken)
    assert.equal(accepted.status, 200)
    assert.equal((await call(orderPath, { token: lookupToken }).then((r) => r.json()) as any).order.status, 'PRICE_AGREED')
    assert.equal((await customerPost(`${orderPath}/cancel`, {}, lookupToken)).status, 409)

    const assigned = await adminPost(`/api/admin/orders/${sell.order.orderCode}/assign-instructions`, { walletId })
    assert.equal(assigned.status, 200)
    const afterAssignment = await call(orderPath, { token: lookupToken })
    assert.equal((await afterAssignment.json() as any).order.instructions.wallet.address, '0x-test-wallet')
    await assert.rejects(pool.query("UPDATE orders SET assigned_wallet_address_snapshot='tampered' WHERE order_code=$1", [sell.order.orderCode]))
    await assert.rejects(pool.query("UPDATE orders SET agreed_unit_rate_ngn=999 WHERE order_code=$1", [sell.order.orderCode]))
    await assert.rejects(pool.query("UPDATE orders SET sell_rate_snapshot_ngn=999 WHERE order_code=$1", [sell.order.orderCode]))

    const fulfillment = await adminPost(`/api/admin/orders/${sell.order.orderCode}/confirm-fulfillment`, { completedTotalNgn: '250', realizedProfitNgn: '-12.34' })
    assert.equal(fulfillment.status, 200)
    assert.equal((await call(orderPath, { token: lookupToken }).then((r) => r.json()) as any).order.status, 'INSTRUCTIONS_ASSIGNED')
    const verified = await adminPost(`/api/admin/orders/${sell.order.orderCode}/verify-incoming`, { verificationReference: 'ADMIN-VERIFIED-REF' })
    assert.equal(verified.status, 200)
    assert.equal((await call(orderPath, { token: lookupToken }).then((r) => r.json()) as any).order.status, 'COMPLETED')

    const buy = await createOrder('BUY')
    const buyPath = `/api/customer/orders/${buy.order.orderCode}`
    const buyQuote = await adminPost(`/api/admin/orders/${buy.order.orderCode}/offers`, { unitRateNgn: '50' })
    assert.equal(buyQuote.status, 201)
    const buyOfferId = (await buyQuote.json() as any).offer.id
    assert.equal((await customerPost(`${buyPath}/accept-offer`, { offerId: buyOfferId }, buy.accessToken)).status, 200)
    assert.equal((await adminPost(`/api/admin/orders/${buy.order.orderCode}/assign-instructions`, { bankAccountId: bankId })).status, 200)
    assert.equal((await call(buyPath, { token: buy.accessToken }).then((r) => r.json()) as any).order.instructions.bankAccount.accountNumber, '0000000000')
    assert.equal((await adminPost(`/api/admin/orders/${buy.order.orderCode}/verify-incoming`, { verificationReference: 'BANK-VERIFIED-REF' })).status, 200)
    assert.equal((await adminPost(`/api/admin/orders/${buy.order.orderCode}/confirm-fulfillment`, { completedTotalNgn: '99', realizedProfitNgn: '0.00' })).status, 200)

    const customerCancel = await createOrder('BUY')
    assert.equal((await customerPost(`/api/customer/orders/${customerCancel.order.orderCode}/cancel`, {}, customerCancel.accessToken)).status, 200)
    const adminCancel = await createOrder('BUY')
    assert.equal((await adminPost(`/api/admin/orders/${adminCancel.order.orderCode}/cancel`, {})).status, 400)
    assert.equal((await adminPost(`/api/admin/orders/${adminCancel.order.orderCode}/cancel`, { reason: 'Test order cancelled' })).status, 200)

    const report = await call('/api/admin/reports?range=all', { admin: true })
    assert.equal(report.status, 200)
    const totals = await report.json() as any
    assert.equal(Number(totals.buy_volume_ngn), 99)
    assert.equal(Number(totals.sell_volume_ngn), 250)
    assert.equal(totals.completed_count, 2)
    assert.equal(Number(totals.realized_profit_ngn), -12.34)
    const logout = await call('/api/admin/auth/logout', { method: 'POST', admin: true, csrf: false })
    assert.equal(logout.status, 403)
    assert.equal((await call('/api/admin/auth/logout', { method: 'POST', admin: true, csrf: true })).status, 204)
    assert.equal((await call('/api/admin/overview', { admin: true })).status, 401)
  } finally {
    const cleanup = await pool.connect()
    try {
      await cleanup.query('BEGIN')
      await cleanup.query("DELETE FROM order_financials WHERE order_id IN (SELECT id FROM orders WHERE token_symbol=$1 AND token_name_snapshot='API test asset')", [symbol])
      await cleanup.query("DELETE FROM orders WHERE token_symbol=$1 AND token_name_snapshot='API test asset'", [symbol])
      if (hadSupportSetting) await cleanup.query("UPDATE app_settings SET setting_value=$1 WHERE setting_key='whatsapp_support_number'", [previousSupportSetting])
      else await cleanup.query("DELETE FROM app_settings WHERE setting_key='whatsapp_support_number'")
      if (assetId) await cleanup.query('DELETE FROM assets WHERE id=$1', [assetId])
      if (walletId) await cleanup.query('DELETE FROM wallets WHERE id=$1', [walletId])
      if (bankId) await cleanup.query('DELETE FROM bank_accounts WHERE id=$1', [bankId])
      if (adminId) { await cleanup.query('DELETE FROM admin_sessions WHERE admin_id=$1', [adminId]); await cleanup.query('DELETE FROM admins WHERE id=$1', [adminId]) }
      await cleanup.query('COMMIT')
    } catch (error) {
      await cleanup.query('ROLLBACK')
      throw error
    } finally {
      cleanup.release()
      server.closeAllConnections()
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
      await pool.end()
    }
  }
})
