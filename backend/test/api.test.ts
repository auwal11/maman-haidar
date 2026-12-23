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
  const noticeIds: string[] = []
  const inquiryCodes: string[] = []
  let assetId = '', askAssetId = '', walletId = '', createdWalletId = '', bankId = '', adminId = ''
  const askSymbol = `ASK${suffix}`
  let previousSupportSetting: string | null = null
  let hadSupportSetting = false
  const server = app.listen(0)
  await new Promise<void>((resolve) => server.once('listening', resolve))
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const base = `http://127.0.0.1:${address.port}`
  let cookie = ''
  let csrf = ''
  let rateLimitTestIp = 1
  const call = async (path: string, options: { method?: string; body?: unknown; token?: string; inquiryToken?: string; admin?: boolean; csrf?: boolean | string; origin?: string; rateLimitIp?: string } = {}) => {
    const headers: Record<string, string> = { origin: options.origin ?? 'http://localhost:5173' }
    if (options.body !== undefined) headers['content-type'] = 'application/json'
    if (options.admin && cookie) headers.cookie = cookie
    if (options.csrf) headers['x-csrf-token'] = options.csrf === true ? csrf : options.csrf
    if (options.token) headers['x-order-access-token'] = options.token
    if (options.inquiryToken) headers['x-inquiry-access-token'] = options.inquiryToken
    if (options.rateLimitIp) headers['x-forwarded-for'] = options.rateLimitIp
    else if (/^\/api\/(?:notices|customer\/inquiries|public\/notices)/.test(path)) headers['x-forwarded-for'] = `203.0.113.${rateLimitTestIp++}`
    return fetch(`${base}${path}`, { method: options.method ?? 'GET', headers, body: options.body === undefined ? undefined : JSON.stringify(options.body) })
  }
  const adminPost = (path: string, body: unknown, sendCsrf = true) => call(path, { method: 'POST', body, admin: true, csrf: sendCsrf })
  const customerPost = (path: string, body: unknown, token: string) => call(path, { method: 'POST', body, token })
  const createOrder = async (type: 'BUY' | 'SELL', orderSymbol = symbol) => {
    const response = await call('/api/orders', { method: 'POST', body: { type, symbol: orderSymbol, quantity: '2', whatsapp: '08012345678' } })
    assert.equal(response.status, 201)
    const data = await response.json() as { order: { orderCode: string; sellRateSnapshotNgn: string | null; initialEstimatedTotalNgn: string | null }; accessToken: string }
    orderCodes.push(data.order.orderCode)
    assert.match(data.order.orderCode, /^MH-\d{4}-[A-F0-9]{8}$/)
    if (type === 'SELL' && orderSymbol === symbol) {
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
    askAssetId = (await pool.query('INSERT INTO assets(symbol,name,is_active,sell_rate_ngn,sell_rate_published,homepage_market) VALUES($1,$2,true,NULL,false,false) RETURNING id', [askSymbol, 'API ask-before-sending asset'])).rows[0].id
    walletId = (await pool.query('INSERT INTO wallets(token_symbol,label,address,is_active) VALUES($1,$2,$3,true) RETURNING id', [symbol, 'Test wallet', '0x-test-wallet'])).rows[0].id
    bankId = (await pool.query('INSERT INTO bank_accounts(bank_name,account_name,account_number,is_active) VALUES($1,$2,$3,true) RETURNING id', ['Test Bank', 'Test Beneficiary', '0000000000'])).rows[0].id
    const publicMarket = await (await call('/api/public/assets')).json() as any
    assert.ok(publicMarket.assets.some((asset: any) => asset.symbol === symbol && asset.sellRateNgn === '100.00' && asset.homepageMarket === true))

    assert.equal((await call('/api/admin/overview')).status, 401)
    assert.equal((await call('/api/admin/notifications')).status, 401)
    assert.equal((await call('/api/admin/settings',  { method: 'PATCH', body: { settings: { business_name: 'Blocked' } } })).status, 401)
    assert.equal((await call('/api/admin/push/subscribe', { method: 'POST', body: {} })).status, 401)
    assert.equal((await call('/api/admin/push/test', { method: 'POST', csrf: true })).status, 401)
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
    const subscribeWithoutCsrf = await call('/api/admin/push/subscribe', { method: 'POST', body: { endpoint: 'https://push.example.test/subscription', keys: { p256dh: 'abcdefghijklmnop', auth: 'abcdefgh' } }, admin: true })
    assert.equal(subscribeWithoutCsrf.status, 403)
    const testPushWithoutCsrf = await call('/api/admin/push/test', { method: 'POST', admin: true })
    assert.equal(testPushWithoutCsrf.status, 403)
    const deletePushWithoutCsrf = await call('/api/admin/push/subscribe', { method: 'DELETE', body: { endpoint: 'https://push.example.test/subscription' }, admin: true })
    assert.equal(deletePushWithoutCsrf.status, 403)
    const baselineResponse = await call('/api/admin/reports?range=all', { admin: true })
    assert.equal(baselineResponse.status, 200)
    const baselineTotals = await baselineResponse.json() as any

    assert.equal((await call('/api/admin/wallets')).status, 401)
    assert.equal((await call('/api/admin/wallets', { method: 'POST', body: { tokenSymbol: symbol, network: 'TRC20', address: 'T-wallet-address' } })).status, 401)
    const invalidWallet = await adminPost('/api/admin/wallets', { tokenSymbol: symbol, network: 'TRC20', address: '   ' })
    assert.equal(invalidWallet.status, 400)
    const createdWallet = await adminPost('/api/admin/wallets', { tokenSymbol: ` ${symbol.toLowerCase()} `, network: ' TRC20 ', address: '  T-manual-wallet-address  ' })
    assert.equal(createdWallet.status, 201)
    const createdWalletItem = (await createdWallet.json() as any).item
    createdWalletId = createdWalletItem.id
    assert.equal(createdWalletItem.token_symbol, symbol)
    assert.equal(createdWalletItem.network, 'TRC20')
    assert.equal(createdWalletItem.label, '')
    assert.equal(createdWalletItem.address, 'T-manual-wallet-address')
    assert.equal(createdWalletItem.is_active, true)
    const listedWallets = await call('/api/admin/wallets', { admin: true })
    assert.equal(listedWallets.status, 200)
    assert.ok((await listedWallets.json() as any).wallets.some((item: any) => item.id === createdWalletId && item.network === 'TRC20'))
    const updatedWallet = await call(`/api/admin/wallets/${createdWalletId}`, { method: 'PATCH', body: { label: 'Treasury', network: 'TON', isActive: false }, admin: true, csrf: true })
    assert.equal(updatedWallet.status, 200)
    const updatedWalletItem = (await updatedWallet.json() as any).item
    assert.equal(updatedWalletItem.label, 'Treasury')
    assert.equal(updatedWalletItem.network, 'TON')
    assert.equal(updatedWalletItem.is_active, false)
    const emptyWalletPatch = await call(`/api/admin/wallets/${createdWalletId}`, { method: 'PATCH', body: {}, admin: true, csrf: true })
    assert.equal(emptyWalletPatch.status, 400)
    assert.deepEqual(await emptyWalletPatch.json(), { error: 'NO_WRITABLE_FIELDS' })
    const removedWalletId = createdWalletId
    assert.equal((await call(`/api/admin/wallets/${removedWalletId}`, { method: 'DELETE', admin: true, csrf: true })).status, 204)
    assert.equal((await call(`/api/admin/wallets/${removedWalletId}`, { method: 'DELETE', admin: true, csrf: true })).status, 404)
    createdWalletId = ''

    const manualSell = await createOrder('SELL')
    const manualAssignInvalid = await adminPost(`/api/admin/orders/${manualSell.order.orderCode}/assign-instructions`, { walletLabel: 'Missing address' })
    assert.equal(manualAssignInvalid.status, 400)
    const manualAssign = await adminPost(`/api/admin/orders/${manualSell.order.orderCode}/assign-instructions`, { walletLabel: '  Manual treasury  ', walletAddress: '  T-override-wallet-address  ' })
    assert.equal(manualAssign.status, 200)
    const manualOrder = (await call(`/api/customer/orders/${manualSell.order.orderCode}`, { token: manualSell.accessToken }).then((response) => response.json()) as any).order
    assert.equal(manualOrder.instructions.wallet.label, 'Manual treasury')
    assert.equal(manualOrder.instructions.wallet.address, 'T-override-wallet-address')
    const manualSnapshot = await pool.query('SELECT assigned_wallet_id, assigned_wallet_label_snapshot, assigned_wallet_address_snapshot FROM orders WHERE order_code=$1', [manualSell.order.orderCode])
    assert.equal(manualSnapshot.rows[0].assigned_wallet_id, null)
    assert.equal(manualSnapshot.rows[0].assigned_wallet_label_snapshot, 'Manual treasury')
    assert.equal(manualSnapshot.rows[0].assigned_wallet_address_snapshot, 'T-override-wallet-address')

    const sell = await createOrder('SELL')
    const updatedSymbol = `NEW${suffix}`
    const symbolUpdate = await call(`/api/admin/assets/${assetId}`, { method: 'PATCH', body: { symbol: ` ${updatedSymbol.toLowerCase()} ` }, admin: true, csrf: true })
    assert.equal(symbolUpdate.status, 200)
    assert.equal((await symbolUpdate.json() as any).item.symbol, updatedSymbol)
    const invalidSymbol = await call(`/api/admin/assets/${assetId}`, { method: 'PATCH', body: { symbol: 'INVALID SYMBOL!' }, admin: true, csrf: true })
    assert.equal(invalidSymbol.status, 400)
    assert.deepEqual(await invalidSymbol.json(), { error: 'INVALID_SYMBOL' })
    const duplicateSymbol = await call(`/api/admin/assets/${assetId}`, { method: 'PATCH', body: { symbol: askSymbol }, admin: true, csrf: true })
    assert.equal(duplicateSymbol.status, 409)
    assert.deepEqual(await duplicateSymbol.json(), { error: 'SYMBOL_ALREADY_EXISTS' })
    const unchangedSnapshot = await call(`/api/customer/orders/${sell.order.orderCode}`, { token: sell.accessToken })
    assert.equal((await unchangedSnapshot.json() as any).order.symbol, symbol)
    const restoreSymbol = await call(`/api/admin/assets/${assetId}`, { method: 'PATCH', body: { symbol }, admin: true, csrf: true })
    assert.equal(restoreSymbol.status, 200)
    const orderPath = `/api/customer/orders/${sell.order.orderCode}`
    const tokenClaims = JSON.parse(Buffer.from(sell.accessToken.split('.')[1], 'base64url').toString()) as { exp: number }
    assert.ok(tokenClaims.exp - Math.floor(Date.now() / 1000) >= 7 * 24 * 60 * 60 - 1)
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
    const fixedCustomerOffer = await customerPost(`${orderPath}/offers`, { unitRateNgn: '125' }, lookupToken)
    assert.ok([400, 409].includes(fixedCustomerOffer.status))
    assert.match((await fixedCustomerOffer.json() as any).error, /fixed-rate SELL.*locked market rate/i)
    const fixedAdminOffer = await adminPost(`/api/admin/orders/${sell.order.orderCode}/offers`, { unitRateNgn: '125' })
    assert.ok([400, 409].includes(fixedAdminOffer.status))
    assert.match((await fixedAdminOffer.json() as any).error, /fixed-rate SELL.*locked market rate/i)
    const fixedAccept = await customerPost(`${orderPath}/accept-offer`, { offerId: randomUUID() }, lookupToken)
    assert.ok([400, 409].includes(fixedAccept.status))
    assert.match((await fixedAccept.json() as any).error, /fixed-rate SELL.*locked market rate/i)
    const fixedAdminAccept = await adminPost(`/api/admin/orders/${sell.order.orderCode}/accept-offer`, { offerId: randomUUID() })
    assert.ok([400, 409].includes(fixedAdminAccept.status))
    assert.match((await fixedAdminAccept.json() as any).error, /fixed-rate SELL.*locked market rate/i)
    const reference = await customerPost(`${orderPath}/messages`, { type: 'TRANSACTION_REFERENCE', body: 'Sent 1,000 SIDRA from my wallet' }, lookupToken)
    assert.equal(reference.status, 201)
    assert.equal((await call(orderPath, { token: lookupToken }).then((r) => r.json()) as any).order.status, 'NEW')
    const alertSnapshot = await call('/api/admin/notifications', { admin: true })
    assert.equal(alertSnapshot.status, 200)
    const snapshotBody = await alertSnapshot.json() as { orders: Array<{ order_code: string; latest_payment_note_id: string | null }> }
    assert.ok(snapshotBody.orders.some((item) => item.order_code === sell.order.orderCode && item.latest_payment_note_id))
    assert.doesNotMatch(JSON.stringify(snapshotBody), /accessToken|customerToken|whatsapp_e164/i)
    const assigned = await adminPost(`/api/admin/orders/${sell.order.orderCode}/assign-instructions`, { walletId })
    assert.equal(assigned.status, 200)
    const afterAssignment = await call(orderPath, { token: lookupToken })
    const assignedOrder = (await afterAssignment.json() as any).order
    assert.equal(assignedOrder.instructions.wallet.address, '0x-test-wallet')
    assert.equal(assignedOrder.agreedUnitRateNgn, '100.00')
    assert.equal(assignedOrder.agreedTotalNgn, '200.00')
    await assert.rejects(pool.query("UPDATE orders SET assigned_wallet_address_snapshot='tampered' WHERE order_code=$1", [sell.order.orderCode]))
    await assert.rejects(pool.query("UPDATE orders SET agreed_unit_rate_ngn=999 WHERE order_code=$1", [sell.order.orderCode]))
    await assert.rejects(pool.query("UPDATE orders SET sell_rate_snapshot_ngn=999 WHERE order_code=$1", [sell.order.orderCode]))
    const invalidNaira = await adminPost(`/api/admin/orders/${sell.order.orderCode}/confirm-fulfillment`, { completedTotalNgn: '38.000' })
    assert.equal(invalidNaira.status, 400)
    assert.deepEqual(await invalidNaira.json(), { error: 'Enter a whole Naira amount or up to 2 decimal places (do not use \'.\' for thousands)' })
    const legacyProfitInput = await adminPost(`/api/admin/orders/${sell.order.orderCode}/confirm-fulfillment`, { completedTotalNgn: '38', realizedProfitNgn: '-12.34' })
    assert.equal(legacyProfitInput.status, 400)
    const prematureFulfillment = await adminPost(`/api/admin/orders/${sell.order.orderCode}/confirm-fulfillment`, { completedTotalNgn: '38' })
    assert.equal(prematureFulfillment.status, 400)
    const verified = await adminPost(`/api/admin/orders/${sell.order.orderCode}/verify-incoming`, { verificationReference: 'ADMIN-VERIFIED-REF' })
    assert.equal(verified.status, 200)
    assert.equal((await call(orderPath, { token: lookupToken }).then((r) => r.json()) as any).order.status, 'INCOMING_VERIFIED')
    const preCompletionMessages = await call(`${orderPath}/messages`, { token: lookupToken }).then((response) => response.json()) as any
    assert.equal(preCompletionMessages.messages.some((message: any) => message.message_type === 'OFFICIAL_RECEIPT'), false)
    const missingPayout = await adminPost(`/api/admin/orders/${sell.order.orderCode}/confirm-fulfillment`, { completedTotalNgn: '38' })
    assert.equal(missingPayout.status, 400)
    const unrelatedCustomer = await createOrder('BUY')
    const reminderText = 'Remind customer to submit payout bank details'
    assert.equal((await adminPost(`/api/admin/orders/${sell.order.orderCode}/messages`, { body: reminderText })).status, 201)
    assert.equal((await adminPost(`/api/admin/orders/${sell.order.orderCode}/messages`, { body: reminderText })).status, 200)
    const reminderMessages = await call(`${orderPath}/messages`, { token: lookupToken }).then((response) => response.json()) as any
    assert.equal(reminderMessages.messages.filter((message: any) => message.body === reminderText).length, 1)
    assert.equal((await customerPost(`${orderPath}/payout-bank`, { bankName: 'Customer Bank', accountNumber: '0123 456 789', accountName: 'Test Customer' }, unrelatedCustomer.accessToken)).status, 401)
    const payoutBank = await customerPost(`${orderPath}/payout-bank`, { bankName: 'Customer Bank', accountNumber: ' 0123 456 789 ', accountName: 'Test Customer' }, lookupToken)
    assert.equal(payoutBank.status, 200)
    assert.deepEqual((await payoutBank.json() as any).payoutBank, { bankName: 'Customer Bank', accountNumber: '0123456789', accountName: 'Test Customer' })
    const repeatPayoutBank = await customerPost(`${orderPath}/payout-bank`, { bankName: 'Customer Bank', accountNumber: '0123456789', accountName: 'Test Customer' }, lookupToken)
    assert.equal(repeatPayoutBank.status, 200)
    const savedPayoutOrder = await call(orderPath, { token: lookupToken }).then((response) => response.json()) as any
    assert.deepEqual(savedPayoutOrder.order.payoutBank, { bankName: 'Customer Bank', accountNumber: '0123456789', accountName: 'Test Customer' })
    assert.equal((await customerPost(`${orderPath}/payout-bank`, { bankName: 'Customer Bank', accountNumber: '01234-56789', accountName: 'Test Customer' }, lookupToken)).status, 400)
    const fulfillment = await adminPost(`/api/admin/orders/${sell.order.orderCode}/confirm-fulfillment`, { completedTotalNgn: '38', payoutBankOverride: { bankName: 'Override Bank', accountNumber: '9999999999', accountName: 'Override Name' } })
    assert.equal(fulfillment.status, 200)
    assert.equal((await call(orderPath, { token: lookupToken }).then((r) => r.json()) as any).order.status, 'COMPLETED')
    const fixedDetails = await call(`/api/admin/orders/${sell.order.orderCode}`, { admin: true })
    assert.equal(fixedDetails.status, 200)
    const sellDetail = await fixedDetails.json() as any
    assert.doesNotMatch(JSON.stringify(sellDetail), /realized_profit_ngn|realizedProfitNgn/i)
    const sellReceiptMessage = sellDetail.messages.find((message: any) => message.message_type === 'OFFICIAL_RECEIPT')
    assert.ok(sellReceiptMessage)
    assert.equal(sellReceiptMessage.receipt_snapshot_json.payoutBank.bankName, 'Customer Bank')
    assert.equal(sellReceiptMessage.receipt_snapshot_json.payoutBank.accountNumber, '0123456789')
    assert.equal(sellReceiptMessage.receipt_snapshot_json.payoutBank.accountName, 'Test Customer')
    assert.equal(sellReceiptMessage.receipt_snapshot_json.actualCompletedTotalNgn, '38')
    assert.equal(sellReceiptMessage.receipt_snapshot_json.type, 'SELL')
    assert.equal((await call(orderPath + '/messages', { token: lookupToken }).then((response) => response.json()) as any).messages.filter((message: any) => message.message_type === 'OFFICIAL_RECEIPT').length, 1)
    await assert.rejects(pool.query("UPDATE order_messages SET receipt_snapshot_json='{}'::jsonb WHERE id=$1", [sellReceiptMessage.id]), /immutable/i)

    const askSell = await createOrder('SELL', askSymbol)
    assert.equal(askSell.order.sellRateSnapshotNgn, null)
    const askPath = `/api/customer/orders/${askSell.order.orderCode}`
    const askOfferResponse = await customerPost(`${askPath}/offers`, { unitRateNgn: '125.50' }, askSell.accessToken)
    assert.equal(askOfferResponse.status, 201)
    const createdAskOffer = await askOfferResponse.json() as any
    assert.equal(createdAskOffer.offer.total_ngn, '251.00')
    const customerOfferHistory = await call(askPath, { token: askSell.accessToken })
    assert.equal(customerOfferHistory.status, 200)
    assert.equal((await customerOfferHistory.json() as any).order.offers[0].id, createdAskOffer.offer.id)
    const askInvalidRate = await customerPost(`${askPath}/offers`, { unitRateNgn: '38.000' }, askSell.accessToken)
    assert.equal(askInvalidRate.status, 400)
    assert.deepEqual(await askInvalidRate.json(), { error: 'Enter a whole Naira amount or up to 2 decimal places (do not use \'.\' for thousands)' })
    const askAdminCounter = await adminPost(`/api/admin/orders/${askSell.order.orderCode}/offers`, { unitRateNgn: '130', note: 'admin quote' })
    assert.equal(askAdminCounter.status, 201)
    const askAccept = await customerPost(`${askPath}/accept-offer`, { offerId: (await askAdminCounter.json() as any).offer.id }, askSell.accessToken)
    assert.equal(askAccept.status, 200)
    assert.equal((await call(askPath, { token: askSell.accessToken }).then((r) => r.json()) as any).order.status, 'PRICE_AGREED')
    assert.equal((await adminPost(`/api/admin/orders/${askSell.order.orderCode}/assign-instructions`, { walletId })).status, 200)
    const assignedPayout = await customerPost(`${askPath}/payout-bank`, { bankName: 'Assigned Stage Bank', accountNumber: '0123 456 789', accountName: 'Assigned Stage Customer' }, askSell.accessToken)
    assert.equal(assignedPayout.status, 200)
    assert.equal((await call(askPath, { token: askSell.accessToken }).then((response) => response.json()) as any).order.payoutBank.accountNumber, '0123456789')

    const buy = await createOrder('BUY')
    assert.equal((await call(`/api/customer/orders/${buy.order.orderCode}`, { token: sell.accessToken })).status, 401)
    assert.equal((await call(`${orderPath}/messages`, { token: buy.accessToken })).status, 401)
    const buyPath = `/api/customer/orders/${buy.order.orderCode}`
    const buyQuote = await adminPost(`/api/admin/orders/${buy.order.orderCode}/offers`, { unitRateNgn: '50' })
    assert.equal(buyQuote.status, 201)
    const buyOfferId = (await buyQuote.json() as any).offer.id
    assert.equal((await customerPost(`${buyPath}/accept-offer`, { offerId: buyOfferId }, buy.accessToken)).status, 200)
    assert.equal((await adminPost(`/api/admin/orders/${buy.order.orderCode}/assign-instructions`, { bankAccountId: bankId })).status, 200)
    assert.equal((await call(buyPath, { token: buy.accessToken }).then((r) => r.json()) as any).order.instructions.bankAccount.accountNumber, '0000000000')
    assert.equal((await adminPost(`/api/admin/orders/${buy.order.orderCode}/verify-incoming`, { verificationReference: 'BANK-VERIFIED-REF' })).status, 200)
    const buyDeliveryNote = await customerPost(`${buyPath}/messages`, { type: 'TEXT', body: JSON.stringify({ kind: 'DELIVERY_NOTE', note: 'Customer wallet ending 7890' }) }, buy.accessToken)
    assert.equal(buyDeliveryNote.status, 201)
    const buyFulfillment = await adminPost(`/api/admin/orders/${buy.order.orderCode}/confirm-fulfillment`, { completedTotalNgn: '99' })
    assert.equal(buyFulfillment.status, 200)
    const buyDetails = await call(`/api/admin/orders/${buy.order.orderCode}`, { admin: true }).then((response) => response.json()) as any
    const buyReceiptMessage = buyDetails.messages.find((message: any) => message.message_type === 'OFFICIAL_RECEIPT')
    assert.ok(buyReceiptMessage)
    assert.equal(buyReceiptMessage.receipt_snapshot_json.type, 'BUY')
    assert.equal(buyReceiptMessage.receipt_snapshot_json.assignedBank.accountNumber, '0000000000')
    assert.equal(buyReceiptMessage.receipt_snapshot_json.destinationNote, 'Customer wallet ending 7890')
    assert.doesNotMatch(JSON.stringify(buyReceiptMessage.receipt_snapshot_json), /realized_profit_ngn|realizedProfitNgn/i)

    const customerCancel = await createOrder('BUY')
    assert.equal((await customerPost(`/api/customer/orders/${customerCancel.order.orderCode}/cancel`, {}, customerCancel.accessToken)).status, 200)
    const adminCancel = await createOrder('BUY')
    assert.equal((await adminPost(`/api/admin/orders/${adminCancel.order.orderCode}/cancel`, {})).status, 400)
    assert.equal((await adminPost(`/api/admin/orders/${adminCancel.order.orderCode}/cancel`, { reason: 'Test order cancelled' })).status, 200)

    const report = await call('/api/admin/reports?range=all', { admin: true })
    assert.equal(report.status, 200)
    const totals = await report.json() as any
    assert.deepEqual(Object.keys(totals).sort(), ['buy_volume_ngn', 'completed_count', 'sell_volume_ngn', 'total_completed_volume_ngn'].sort())
    assert.equal(Number(totals.buy_volume_ngn) - Number(baselineTotals.buy_volume_ngn), 99)
    assert.equal(Number(totals.sell_volume_ngn) - Number(baselineTotals.sell_volume_ngn), 38)
    assert.equal(totals.completed_count - baselineTotals.completed_count, 2)
    assert.equal(Number(totals.total_completed_volume_ngn) - Number(baselineTotals.total_completed_volume_ngn), 137)
    assert.doesNotMatch(JSON.stringify(totals), /realized_profit_ngn|realizedProfitNgn/i)

    const noticePayload = (isActive = true, expiresAt: string | null = null) => ({ type:'WANTED',titleEn:`Test notice ${suffix}`,titleHa:`San gwaji ${suffix}`,summaryEn:'A test notice for the private inquiry flow.',summaryHa:'Sanarwa ta gwaji.',requirements:['Verified profile'],offerLabel:'₦11,000 / week',customWhatsappNumber:'+2348011111111',isActive,expiresAt,sortOrder:0 })
    assert.equal((await call('/api/admin/notices')).status, 401)
    assert.equal((await call('/api/admin/notices', { method:'POST',body:noticePayload() })).status, 401)
    assert.equal((await adminPost('/api/admin/notices', noticePayload(), false)).status, 403)
    const activeNoticeResponse = await adminPost('/api/admin/notices', noticePayload())
    assert.equal(activeNoticeResponse.status, 201)
    const activeNotice = (await activeNoticeResponse.json() as any).notice
    noticeIds.push(activeNotice.id)
    const inactiveNoticeResponse = await adminPost('/api/admin/notices', noticePayload(false))
    assert.equal(inactiveNoticeResponse.status, 201)
    const inactiveNoticeId = (await inactiveNoticeResponse.json() as any).notice.id
    noticeIds.push(inactiveNoticeId)
    const expiredNoticeResponse = await adminPost('/api/admin/notices', noticePayload(true, '2020-01-01T00:00:00.000Z'))
    assert.equal(expiredNoticeResponse.status, 201)
    const expiredNoticeId = (await expiredNoticeResponse.json() as any).notice.id
    noticeIds.push(expiredNoticeId)
    const publicNoticesResponse = await call('/api/public/notices')
    assert.equal(publicNoticesResponse.status, 200)
    const publicNotices = await publicNoticesResponse.json() as any
    assert.ok(publicNotices.notices.some((notice: any) => notice.id === activeNotice.id))
    assert.ok(!publicNotices.notices.some((notice: any) => [inactiveNoticeId,expiredNoticeId].includes(notice.id)))
    assert.ok(publicNotices.notices.find((notice: any) => notice.id === activeNotice.id).custom_whatsapp_number)
    assert.doesNotMatch(JSON.stringify(publicNotices), /customer_whatsapp|inquiry_code|messages/i)

    const createInquiry = async (customerWhatsapp = '080 1234 5678') => {
      const result = await call(`/api/notices/${activeNotice.id}/inquiries`, { method:'POST',body:{customerName:'Test Customer',customerWhatsapp,message:'I would like to know more.'} })
      assert.equal(result.status, 201)
      const data = await result.json() as any
      inquiryCodes.push(data.inquiry.inquiry_code)
      assert.equal(data.inquiry.notice_title_en_snapshot, activeNotice.title_en)
      assert.equal(data.inquiry.notice_title_ha_snapshot, activeNotice.title_ha)
      assert.equal(data.inquiry.notice_type_snapshot, activeNotice.type)
      assert.equal(data.inquiry.offer_label_snapshot, activeNotice.offer_label)
      assert.doesNotMatch(JSON.stringify(data.inquiry), /whatsapp/i)
      const claims = JSON.parse(Buffer.from(data.customerToken.split('.')[1], 'base64url').toString()) as any
      assert.equal(claims.scope, 'inquiry')
      assert.equal(claims.inquiryCode, data.inquiry.inquiry_code)
      assert.ok(claims.exp - Math.floor(Date.now()/1000) >= 7*24*60*60-1)
      return { inquiry:data.inquiry, token:data.customerToken }
    }
    const inquiryA = await createInquiry()
    const inquiryB = await createInquiry()
    const inquiryAlertsResponse = await call('/api/admin/notifications', { admin:true })
    assert.equal(inquiryAlertsResponse.status, 200)
    const inquiryAlerts = await inquiryAlertsResponse.json() as any
    assert.ok(inquiryAlerts.inquiries.some((item:any) => item.inquiry_code === inquiryA.inquiry.inquiry_code && item.latest_customer_message_id))
    assert.doesNotMatch(JSON.stringify(inquiryAlerts.inquiries), /customer_whatsapp|customer_name|token/i)
    const lookupWrong = await call('/api/customer/inquiries/lookup', { method:'POST',body:{inquiryCode:inquiryA.inquiry.inquiry_code,customerWhatsapp:'+2348099999999'},rateLimitIp:'203.0.113.42' })
    assert.equal(lookupWrong.status, 404)
    const lookupRight = await call('/api/customer/inquiries/lookup', { method:'POST',body:{inquiryCode:inquiryA.inquiry.inquiry_code,customerWhatsapp:'08012345678'},rateLimitIp:'203.0.113.42' })
    assert.equal(lookupRight.status, 200)
    const lookupRightBody = await lookupRight.json() as any
    assert.ok(lookupRightBody.customerToken)
    const lookupClaims = JSON.parse(Buffer.from(lookupRightBody.customerToken.split('.')[1], 'base64url').toString()) as any
    assert.equal(lookupClaims.scope, 'inquiry')
    assert.equal(lookupClaims.inquiryCode, inquiryA.inquiry.inquiry_code)
    assert.ok(lookupClaims.exp - Math.floor(Date.now()/1000) >= 7*24*60*60-1)
    assert.doesNotMatch(JSON.stringify(lookupRightBody), /customer_whatsapp|whatsapp_override_snapshot|messages/i)
    const inquiryPath = `/api/customer/inquiries/${inquiryA.inquiry.inquiry_code}`
    assert.equal((await call(inquiryPath, { inquiryToken:inquiryB.token })).status, 403)
    assert.equal((await call(inquiryPath, { inquiryToken:sell.accessToken })).status, 403)
    assert.equal((await call(`/api/customer/orders/${sell.order.orderCode}`, { token:inquiryA.token })).status, 401)
    const inquiryDetails = await call(inquiryPath, { inquiryToken:inquiryA.token })
    assert.equal(inquiryDetails.status, 200)
    const inquiryThread = await inquiryDetails.json() as any
    assert.equal(inquiryThread.messages[0].body, 'I would like to know more.')
    assert.doesNotMatch(JSON.stringify(inquiryThread), /customer_whatsapp|whatsapp_override_snapshot/i)
    const inquiryMessage = await call(`${inquiryPath}/messages`, { method:'POST',body:{body:'One more question.'},inquiryToken:inquiryA.token })
    assert.equal(inquiryMessage.status, 201)
    const inquiryCursor = (await inquiryMessage.json() as any).message.id
    assert.equal((await call(`${inquiryPath}/messages?afterId=${inquiryCursor}`, { inquiryToken:inquiryA.token }).then((result) => result.status)), 200)
    const adminInquiryReply = await adminPost(`/api/admin/inquiries/${inquiryA.inquiry.inquiry_code}/messages`, { body:'We can help.' })
    assert.equal(adminInquiryReply.status, 201)
    const adminIncrementalMessages = await call(`/api/admin/inquiries/${inquiryA.inquiry.inquiry_code}/messages?afterId=${inquiryCursor}`, { admin:true })
    assert.equal(adminIncrementalMessages.status, 200)
    assert.equal((await adminIncrementalMessages.json() as any).messages[0].body, 'We can help.')
    const inquiryAdminDetails = await call(`/api/admin/inquiries/${inquiryA.inquiry.inquiry_code}`, { admin:true })
    assert.equal(inquiryAdminDetails.status, 200)
    const termsNoCsrf = await call(`/api/admin/inquiries/${inquiryA.inquiry.inquiry_code}/record-terms`, { method:'POST',body:{agreed_terms_note:'Weekly package',agreed_amount_ngn:'38'},admin:true,csrf:false })
    assert.equal(termsNoCsrf.status, 403)
    const invalidTerms = await adminPost(`/api/admin/inquiries/${inquiryA.inquiry.inquiry_code}/record-terms`, { agreed_terms_note:'Weekly package',agreed_amount_ngn:'38.000' })
    assert.equal(invalidTerms.status, 400)
    const validTerms = await adminPost(`/api/admin/inquiries/${inquiryA.inquiry.inquiry_code}/record-terms`, { agreed_terms_note:'Weekly package',agreed_amount_ngn:'38.00' })
    const validTermsBody = await validTerms.json() as any
    assert.equal(validTerms.status, 200, JSON.stringify(validTermsBody))
    assert.equal(validTermsBody.status, 'TERMS_AGREED')
    assert.equal((await adminPost(`/api/admin/inquiries/${inquiryA.inquiry.inquiry_code}/status`, { status:'COMPLETED' })).status, 200)
    assert.equal((await call(`${inquiryPath}/messages`, { method:'POST',body:{body:'Too late.'},inquiryToken:inquiryA.token })).status, 409)
    assert.equal((await adminPost(`/api/admin/inquiries/${inquiryB.inquiry.inquiry_code}/status`, { status:'CLOSED' })).status, 200)
    assert.equal((await call(`/api/customer/inquiries/${inquiryB.inquiry.inquiry_code}/messages`, { method:'POST',body:{body:'Too late.'},inquiryToken:inquiryB.token })).status, 409)
    const adminInquiryList = await call('/api/admin/inquiries?status=COMPLETED', { admin:true })
    assert.equal(adminInquiryList.status, 200)
    assert.ok((await adminInquiryList.json() as any).inquiries.some((item:any) => item.inquiry_code === inquiryA.inquiry.inquiry_code))

    const editableNotice = await adminPost('/api/admin/notices', { ...noticePayload(),titleEn:`Editable ${suffix}` })
    assert.equal(editableNotice.status, 201)
    const editableNoticeId = (await editableNotice.json() as any).notice.id
    noticeIds.push(editableNoticeId)
    assert.equal((await call(`/api/admin/notices/${editableNoticeId}`, { method:'PATCH',body:{titleEn:`Updated ${suffix}`},admin:true,csrf:true })).status, 200)
    assert.equal((await call(`/api/admin/notices/${editableNoticeId}`, { method:'DELETE',admin:true,csrf:true })).status, 204)
    noticeIds.splice(noticeIds.indexOf(editableNoticeId),1)
    const reportAfterNotices = await call('/api/admin/reports?range=all', { admin:true })
    assert.deepEqual(await reportAfterNotices.json(), totals)

    const overview = await call('/api/admin/overview', { admin: true })
    assert.doesNotMatch(JSON.stringify(await overview.json()), /realized_profit_ngn|realizedProfitNgn/i)
    const logout = await call('/api/admin/auth/logout', { method: 'POST', admin: true, csrf: false })
    assert.equal(logout.status, 403)
    assert.equal((await call('/api/admin/auth/logout', { method: 'POST', admin: true, csrf: true })).status, 204)
    assert.equal((await call('/api/admin/overview', { admin: true })).status, 401)
  } finally {
    const cleanup = await pool.connect()
    try {
      await cleanup.query('BEGIN')
      await cleanup.query('DELETE FROM order_financials WHERE order_id IN (SELECT id FROM orders WHERE order_code=ANY($1::text[]))', [orderCodes])
      await cleanup.query('DELETE FROM orders WHERE order_code=ANY($1::text[])', [orderCodes])
      if (inquiryCodes.length) await cleanup.query('DELETE FROM notice_inquiries WHERE inquiry_code=ANY($1::text[])', [inquiryCodes])
      if (noticeIds.length) await cleanup.query('DELETE FROM public_notices WHERE id=ANY($1::uuid[])', [noticeIds])
      if (hadSupportSetting) await cleanup.query("UPDATE app_settings SET setting_value=$1 WHERE setting_key='whatsapp_support_number'", [previousSupportSetting])
      else await cleanup.query("DELETE FROM app_settings WHERE setting_key='whatsapp_support_number'")
      if (assetId) await cleanup.query('DELETE FROM assets WHERE id=$1', [assetId])
      if (askAssetId) await cleanup.query('DELETE FROM assets WHERE id=$1', [askAssetId])
      if (walletId) await cleanup.query('DELETE FROM wallets WHERE id=$1', [walletId])
      if (createdWalletId) await cleanup.query('DELETE FROM wallets WHERE id=$1', [createdWalletId])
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
