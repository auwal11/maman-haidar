MAMAN HAIDAR — COMPLETE LIVE OTC EXCHANGE PLATFORM IMPLEMENTATION

## Current implementation flow and safety constraints

The current customer request flow is quote-first and manual. BUY and SELL forms collect an enabled asset, quantity and WhatsApp contact; network confirmation is coordinated per order after submission. BUY request creation does not require a destination wallet. Both sides support private, order-specific expiring quote cards and customer accept/decline actions. Acceptance is not proof of payment, asset receipt or delivery.

For BUY, only an accepted unexpired quote plus administrator confirmation of a supported network permits the admin to explicitly attach an active matching-currency bank account. Customer tracking receives bank instructions only from the resulting order-specific immutable snapshot; it must never expose bank values earlier. SELL wallet instructions remain hidden until separately approved for that specific order. A payment receipt or customer transfer reference is never verification.

A database INSERT trigger creates the admin notification row in the same transaction as each new order. Admin dashboard orders, statistics and unread notification counts are refreshed through authenticated API polling; browser code does not access private Supabase tables or subscribe to Supabase Realtime. Use additive migrations only, preserve existing admin/auth and historic migrations, and seed no production configuration/financial values. The new migration is additive; validate it safely in a non-production project first, then review backups, compatibility and deployment readiness before any production application. Do not apply or deploy it to production until those checks pass.

These constraints supersede any conflicting requirements below that demand network/destination-wallet input at BUY request creation, implicit bank attachment on quote acceptance, or browser realtime access. Production migration and deployment remain controlled actions after safe validation. Other broad platform lifecycle requirements remain future scope unless implemented and tested; this document is not evidence they are complete.

---

PRIMARY OBJECTIVE

Turn the existing MAMAN HAIDAR website into a fully functional, production-ready digital asset OTC exchange platform.

I do NOT want another frontend demo, prototype, static dashboard, mockup or simulated application.

I want the complete real system to work from beginning to end:

Customer Request → Supabase Database → Live Admin Dashboard → Admin Processing → Customer Instructions → Payment/Asset Verification → Payout or Crypto Delivery → Completed Transaction → Permanent Transaction Records.

Every important action must work with the actual application backend and existing Supabase project.

All customer requests, order updates, administrator actions, quotations, uploaded evidence, payment records and completed transactions must be stored in the real database.

Do not use mock data, fake orders, localStorage-based order storage, simulated success messages or hardcoded statistics.

---

1. FIRST: INSPECT THE EXISTING PROJECT

Before modifying anything:

1. Inspect the entire existing repository.
2. Inspect the existing frontend and backend architecture.
3. Inspect the current Supabase project configuration.
4. Inspect existing database tables, relationships, RLS policies and migrations.
5. Inspect the existing authentication implementation.
6. Inspect the current admin login and dashboard.
7. Inspect the existing customer BUY, SELL, market rates and order tracking pages.
8. Identify which features already work and which are incomplete.

Prepare an implementation plan based on the existing system.

Do not replace working components unnecessarily.

CRITICAL: EXISTING ADMIN ACCOUNT

An administrator has already been created inside Supabase and can successfully log in.

Preserve this exact existing Supabase project and administrator account.

DO NOT:

- Delete the existing administrator.
- Reset the existing administrator password.
- Create a duplicate admin account.
- Replace the existing Supabase project.
- Break the working login.
- Remove existing user records.
- Disable existing security policies without proper replacement.

Connect the existing admin login to the complete live dashboard.

Verify that this administrator can continue logging in and access all authorized administrative functions.

If the existing database schema needs changes, use safe, additive migrations. Never perform destructive migrations without an explicit requirement and verified backup.

---

2. REAL SUPABASE DATABASE INTEGRATION

Supabase must be the actual production database, not merely an authentication provider.

Use the existing Supabase project.

All core features must read and write actual database records.

Required data areas:

- Admin profiles and permissions.
- Digital asset records.
- Supported networks.
- Published SELL rates.
- Customer orders.
- Private BUY quotations.
- Order-specific wallet instructions.
- Order-specific bank instructions.
- Uploaded receipts and evidence.
- Crypto transaction references.
- Bank payment and payout verification.
- Transaction accounting.
- Order status history.
- Administrator notes.
- Append-only audit logs.
- System settings and notification events.

Use appropriate relational structure, foreign keys, indexes, constraints and timestamps.

Enable Row Level Security on sensitive tables.

Keep sensitive operations on the trusted backend.

Never expose Supabase secret keys in browser code.

Use the environment keys already configured for the project. Prefer the new Supabase "SUPABASE_SECRET_KEY" on the backend and "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY" on the frontend where applicable.

Never hardcode secrets into source files or GitHub.

---

3. CUSTOMER REQUEST SYSTEM

Customers must be able to place BUY or SELL requests without creating an account.

The customer form must collect the required information and submit it to the real backend.

SELL request form

Collect:

- Digital asset.
- Network.
- Quantity.
- Customer WhatsApp number.
- Optional customer note.
- Required confirmations.

Validate all input on the server.

Generate a unique, unpredictable order ID, for example:

"MH-2026-ABC123"

Do not use predictable sequential IDs as the only customer lookup credential.

After successful submission:

1. Save the request in Supabase.
2. Save its initial status.
3. Generate and return the unique order ID.
4. Record the submission timestamp.
5. Create the initial order timeline event.
6. Notify the admin dashboard in real time.
7. Show the customer a genuine successful submission screen.
8. Display the order ID and tracking instructions.

Never show success before the database confirms that the request was saved.

The customer's order must immediately appear in the admin's incoming order queue.

BUY request form

Collect:

- Digital asset.
- Network.
- Desired quantity.
- Customer WhatsApp number.
- Destination wallet address.
- Optional note.
- Required confirmations.

Save the real request in Supabase.

Do not display a global BUY rate.

The admin must issue a private quotation for that particular order.

---

4. LIVE ADMIN DASHBOARD

Connect the existing working administrator login to a complete operational dashboard.

The dashboard must display actual records from Supabase.

Dashboard overview

Display real database statistics:

- Total orders.
- New requests.
- Orders awaiting customer action.
- Orders being processed.
- Pending crypto verification.
- Pending bank verification.
- Pending payouts.
- Completed transactions.
- Cancelled or rejected orders.
- Actual BUY volume.
- Actual SELL volume.
- Actual realized profit.

Do not generate fake numbers.

Every statistic must be derived from real records using correct status and accounting rules.

Incoming Orders

Every new customer request must automatically appear in the incoming orders list.

Use authenticated API polling for fresh orders, stats and unread counts. Browser access to private tables and direct Supabase Realtime subscriptions are not allowed; polling is the supported reliable refresh mechanism.

The administrator should not need to refresh the page manually to see new orders.

Each order card must display:

- Order ID.
- BUY or SELL.
- Asset.
- Network.
- Quantity.
- Customer WhatsApp number.
- Submission time.
- Current status.
- Relevant financial information.
- Available administrative actions.

Allow the admin to:

- Open order details.
- Contact customer on WhatsApp.
- Add internal notes.
- Review submitted information.
- Issue or update a quotation.
- Attach a wallet to a SELL order.
- Attach bank details to an accepted BUY order.
- Verify crypto receipt.
- Verify bank payment.
- Record payouts.
- Record crypto delivery.
- Complete, reject or cancel orders when permitted.

All administrative actions must be validated and recorded on the server.

---

5. COMPLETE SELL TRANSACTION LIFECYCLE

Implement the following real workflow.

STEP 1 — Customer submits SELL request

Customer selects an asset, network and quantity and enters a WhatsApp number.

The request is saved in Supabase.

Status: "NEW"

The order appears immediately in the admin dashboard.

STEP 2 — Admin reviews request

Admin opens the order and reviews the asset, network, quantity and availability.

Admin contacts the customer through a WhatsApp click-to-chat link.

The prefilled message must include the appropriate order ID and contextual information.

Opening WhatsApp must not be represented as a message already sent.

Status may become: "UNDER_REVIEW"

STEP 3 — Admin confirms price and terms

Admin records the agreed SELL rate, currency, quantity, fees and expected payout amount.

Save a permanent quotation/rate snapshot against the order.

The admin confirms the terms with the customer.

Do not silently change the agreed rate later.

STEP 4 — Admin assigns wallet

Admin selects an available receiving wallet and explicitly attaches it to this particular order.

Save an immutable snapshot containing:

- Asset.
- Network.
- Wallet address.
- Memo/tag, if required.
- Network instructions.
- Admin who authorized it.
- Confirmation timestamp.

Only after successful server-side assignment should the customer see the wallet instructions on the tracking page.

CRITICAL SECURITY RULE: Never reveal a receiving wallet immediately after order creation or before an administrator authorizes that exact order.

Changing a wallet in the wallet manager must never modify wallet instructions already attached to previous orders.

Status: "AWAITING_CUSTOMER_TRANSFER"

STEP 5 — Customer sends crypto

The customer views the authorized wallet instructions in the secure tracking page.

The customer can submit a transaction hash or reference.

Save the submitted reference and timestamp.

Do not treat a submitted transaction hash as proof of payment.

Status: "CRYPTO_SUBMITTED"

STEP 6 — Admin verifies crypto receipt

Admin independently verifies the transaction against the relevant blockchain and correct receiving wallet/network.

Support recording:

- Verified amount.
- Asset.
- Network.
- Transaction hash.
- Verification method.
- Verification timestamp.
- Administrator responsible.
- Supporting evidence.

Where a genuine blockchain API/provider is configured, integrate it securely.

Otherwise, provide an explicit manual verification workflow.

Never display "CRYPTO_RECEIVED" or "VERIFIED" merely because a customer submitted a hash.

Status: "CRYPTO_RECEIVED" only after authorized verification.

STEP 7 — Admin processes customer payout

Admin records the actual payout details:

- Naira amount.
- Payout bank/account reference.
- Payout method.
- Transaction reference.
- Actual payout time.
- Administrator who processed it.
- Proof of payout, where available.

Admin must confirm that the payout was actually made.

Status: "PAYOUT_PROCESSING" then "PAYOUT_COMPLETED".

STEP 8 — Complete SELL transaction

Once the crypto receipt and customer payout are both properly verified:

Admin can mark the SELL order as completed.

Status: "COMPLETED"

Store the permanent transaction record, accounting details, evidence and complete timeline.

The customer must see the latest status on the tracking page.

---

6. COMPLETE BUY TRANSACTION LIFECYCLE

Keep BUY operations separate from SELL operations.

STEP 1 — Customer submits BUY request

Customer provides the asset, network, desired quantity, WhatsApp number and destination wallet.

Save the request in Supabase.

Status: "NEW"

The admin receives the request in the live dashboard.

STEP 2 — Admin reviews and contacts customer

Admin checks the request and contacts the customer through WhatsApp.

Status: "UNDER_REVIEW"

STEP 3 — Admin issues private quotation

Admin prepares an order-specific quote containing:

- Asset.
- Network.
- Quantity.
- Rate.
- Naira amount.
- Applicable fees.
- Total payable.
- Quote expiration time.
- Terms and conditions.

Save the exact quote as a permanent order snapshot.

The quote must only be visible to the relevant customer and authorized administrators.

Customer must explicitly accept or decline it.

An expired quote must not be silently accepted.

Status: "AWAITING_QUOTE_ACCEPTANCE"

STEP 4 — Customer accepts quotation

Save the customer's acceptance and timestamp.

Only after acceptance can the order proceed to payment instructions.

Status: "QUOTE_ACCEPTED"

STEP 5 — Admin attaches bank details

Admin selects the authorized receiving bank account and attaches a permanent snapshot to that order:

- Bank name.
- Account name.
- Account number.
- Amount payable.
- Currency.
- Order ID.
- Admin who attached the details.
- Timestamp.

The customer sees these details through the secure tracking page.

Do not change historical order instructions when the bank account manager is updated.

Status: "AWAITING_BANK_PAYMENT"

STEP 6 — Customer submits payment evidence

Customer uploads payment receipt or reference.

Store the evidence in a private Supabase Storage bucket.

Save the upload metadata and link it to the order.

A customer-uploaded receipt does not prove that funds have arrived.

Status: "PAYMENT_SUBMITTED"

STEP 7 — Admin verifies actual bank payment

Admin checks the actual receiving bank account and independently confirms whether the expected funds arrived.

Record:

- Actual amount received.
- Currency.
- Bank reference.
- Payment date.
- Verification timestamp.
- Admin responsible.
- Evidence or notes.

Do not mark the bank payment as confirmed just because the customer uploads a receipt.

Status: "PAYMENT_CONFIRMED" only after actual verification.

STEP 8 — Admin sends the digital asset

After confirmed payment, admin processes the crypto delivery.

Record:

- Asset.
- Network.
- Destination wallet.
- Quantity sent.
- Transaction hash.
- Network fee, if applicable.
- Send timestamp.
- Administrator responsible.
- Supporting evidence.

Where blockchain integration is configured, allow genuine verification.

Otherwise, provide a manual verification process.

Never generate fake transaction hashes or claim that crypto was sent when it was not.

Status: "CRYPTO_DELIVERY_PROCESSING" then "CRYPTO_SENT".

STEP 9 — Complete BUY transaction

Once the crypto delivery has been properly verified:

Admin marks the order completed.

Status: "COMPLETED"

Store the final transaction, accounting record, delivery evidence and full timeline.

The customer sees the completed status in order tracking.

---

7. LIVE CUSTOMER ORDER TRACKING

Implement a real tracking system connected to the database.

Customers do not need accounts.

Require:

- Order ID.
- WhatsApp phone number associated with the order.

Verify both securely on the backend.

Do not allow customers to view orders using an Order ID alone.

Use rate limiting and generic failure messages.

Do not reveal whether a particular order ID exists.

The tracking page must show:

- Order ID.
- BUY or SELL.
- Asset.
- Quantity.
- Current status.
- Order timeline.
- Relevant approved instructions.
- Customer-facing admin updates.
- Relevant uploaded evidence.
- Next action required from the customer.

For SELL orders, wallet details must remain hidden until the admin attaches and authorizes them.

For BUY orders, bank details must remain hidden until the quotation is accepted and the admin attaches the bank details.

Use live status updates so customers can see new approved information without repeatedly refreshing the page.

Never expose internal administrator notes, private accounting data, other customer information or sensitive administrative details.

---

8. WHATSAPP INTEGRATION

Implement WhatsApp click-to-chat throughout the system.

Admin must be able to contact each customer from the order details page.

Generate a valid WhatsApp link using the customer's normalized phone number and an appropriate prefilled message.

Include:

- Business identity.
- Order ID.
- BUY/SELL context.
- The relevant message.

Create reusable message templates for:

- Request received.
- Request under review.
- Quote issued.
- Quote accepted.
- Wallet instructions confirmed.
- Bank instructions confirmed.
- Payment reminder.
- Crypto verification update.
- Payout completed.
- Transaction completed.
- Order cancelled or rejected.

Opening a WhatsApp link does not mean that a message was sent.

Do not pretend that automated WhatsApp delivery is active unless the actual WhatsApp Business API is configured and tested.

Build the architecture to support that API later without breaking the manual click-to-chat workflow.

---

9. LIVE ASSET, NETWORK, WALLET AND RATE MANAGEMENT

The administrator must control supported assets from the dashboard.

Allow admin to:

- Add assets.
- Edit assets.
- Enable and disable assets.
- Add networks.
- Enable and disable networks.
- Add and update receiving wallets.
- Set memo/tag requirements.
- Publish or hide SELL rates.
- Mark assets as Ask Before Sending.
- Set minimum and maximum quantities where applicable.

Publicly show only published SELL rates.

BUY quotations must remain private and order-specific.

Never invent wallet addresses, network details or market rates.

Each order must preserve the exact rate and instructions agreed for it.

---

10. ACCOUNTING AND COMPLETED TRANSACTIONS

Create a real transaction/accounting system.

For every completed order, record:

- Order ID.
- Transaction type: BUY or SELL.
- Asset and network.
- Quantity received or sent.
- Agreed rate.
- Actual Naira amount.
- Actual fees.
- Actual cost, where applicable.
- Adjustments.
- Actual realized profit.
- Completion time.
- Responsible administrator.
- Evidence references.

Do not calculate profit from a hypothetical fixed spread.

Use actual recorded amounts, costs, fees and adjustments.

Separate BUY profit from SELL profit.

Pending or unverified orders must not be counted as realized profit.

Allow authorized admin users to filter transaction records by date, asset, transaction type and status.

Support export to CSV.

Keep completed transaction records and historical accounting immutable through normal order-editing interfaces. Corrections must be made through auditable adjustment entries.

---

11. REALTIME AND NOTIFICATIONS

Use authenticated server/API polling for updates; do not expose private tables to browser subscriptions.

Required live events:

- New customer request appears in admin queue.
- Admin changes an order status.
- Admin attaches wallet instructions.
- Admin issues a private BUY quotation.
- Customer accepts or declines a quote.
- Admin attaches bank instructions.
- Customer submits a transaction hash.
- Customer uploads a payment receipt.
- Admin verifies crypto or bank payment.
- Admin records payout or crypto delivery.
- Admin completes an order.

Create genuine in-app notifications for administrators.

Customers should see relevant changes on their tracking page.

Use secure subscriptions and do not expose private tables to unauthenticated clients.

Use a reliable fallback refresh/revalidation mechanism if realtime connectivity is unavailable.

---

12. SECURITY AND DATA INTEGRITY

This is a real financial transaction platform.

Implement:

- Server-side authorization for every sensitive action.
- Existing Supabase authentication.
- Admin role checks.
- Strict RLS.
- Server-side request validation.
- Rate limiting.
- Secure order lookup.
- Private receipt/evidence storage.
- Safe file type and size validation.
- Append-only audit logs.
- Idempotency for critical requests.
- Atomic database operations where necessary.
- Concurrency protection for status transitions.
- Input sanitization.
- Secure error handling.
- Protection against unauthorized status changes.
- Protection against duplicate payouts or crypto-delivery records.

Customers must never be able to:

- Change order status to completed.
- Confirm their own bank payment.
- Confirm their own crypto receipt.
- Assign themselves a receiving wallet.
- View another customer's order.
- Read internal admin notes.
- Access private BUY quotes belonging to another order.
- Modify immutable financial snapshots.

Only authorized admin operations can perform these actions.

Every important status transition must record who performed it, when, the previous status and the new status.

Do not store wallet seed phrases, private keys, bank passwords, exchange passwords or unrelated OTPs.

---

13. STATUS MANAGEMENT AND CUSTOMER COMMUNICATION

Create separate, clear status workflows for BUY and SELL.

Every status transition must:

1. Be permitted by the relevant workflow.
2. Be validated on the backend.
3. Be saved in Supabase.
4. Create an order timeline event.
5. Create an audit record.
6. Update the customer-facing tracking page.
7. Trigger the appropriate in-app notification.

Do not allow invalid transitions.

For example:

- A SELL order cannot become payout-completed before crypto receipt is verified.
- A BUY order cannot become payment-confirmed solely through receipt upload.
- A BUY order cannot be completed before crypto delivery is verified.

Rejected and cancelled orders must retain their histories and reasons.

---

14. DESIGN AND USER EXPERIENCE

Retain the approved MAMAN HAIDAR design system.

Use the exact visual direction from the supplied reference video and screenshots.

Preserve:

- Emerald and warm alabaster colour palette.
- Copper accents.
- Large, readable mobile typography.
- Clear BUY and SELL buttons.
- Consistent card layouts.
- The approved button loading states.
- Success, error and disabled states.
- Professional admin dashboard.
- Mobile-first responsive layout.

Do not allow the new backend functionality to break the approved visual design.

Test on ordinary Android screen sizes.

---

15. REAL INTEGRATIONS AND CLEAR LIMITATIONS

Do not simulate integrations.

The platform must be ready to use actual configured services.

However:

- Blockchain verification requires a real RPC/API provider or independent manual verification.
- Automatic bank verification requires a supported bank/payment provider and credentials.
- Automatic WhatsApp messages require approved WhatsApp Business API credentials.
- Automatic crypto delivery requires properly configured wallet infrastructure and explicit authorization.

Until a real integration is configured, provide a secure manual admin workflow.

Do not claim automated verification, payment receipt, crypto transfer or WhatsApp delivery when only a manual action has occurred.

Do not invent API credentials, bank details or wallet information.

If required credentials are missing, identify exactly which integration is not configured and keep the rest of the system operational.

---

16. END-TO-END TESTING

Do not stop after making the pages look functional.

Run real end-to-end tests against the existing Supabase project using clearly identified test records and test funds only.

Test the complete SELL lifecycle:

Customer submits SELL request → Admin receives it live → Admin contacts customer → Admin records agreed quote → Admin attaches wallet → Customer sees wallet in tracking → Customer submits test transaction reference → Admin verifies using the configured test/manual process → Admin records test payout → Admin completes order → Customer sees completion → Transaction appears in accounting.

Test the complete BUY lifecycle:

Customer submits BUY request → Admin receives it live → Admin issues quote → Customer accepts → Admin attaches bank details → Customer submits test receipt → Admin independently verifies test payment → Admin records test crypto delivery → Admin completes order → Customer sees completion → Transaction appears in accounting.

Also test:

- Existing administrator can log in.
- Unauthorized visitors cannot access the dashboard.
- Customer cannot access another customer's order.
- Wallet details stay hidden before authorization.
- Bank details stay hidden before quote acceptance and attachment.
- Expired quotations cannot be accepted.
- Invalid status transitions are rejected.
- Duplicate submissions do not create duplicate transactions.
- Polling refreshes dashboard records, statistics and unread counts without manual refresh.
- Private evidence files cannot be accessed by unauthorized users.
- Historical rate and wallet snapshots remain unchanged.

Never conduct a real money transfer or send real crypto as part of testing.

Clearly distinguish test records from actual business transactions.

---

17. DEPLOYMENT AND FINAL DELIVERY

Inspect the current Vercel and Render deployment configuration.

Preserve working deployment settings.

Verify the actual production environment variables.

Apply database migrations safely.

Deploy only the completed and verified implementation through the existing authorized deployment process.

Do not claim deployment or successful integration unless verified.

At completion, provide a clear report containing:

1. Features fully implemented.
2. Existing Supabase tables reused.
3. New tables and migrations added.
4. Existing admin login verification result.
5. Customer BUY workflow test result.
6. Customer SELL workflow test result.
7. Live admin notification result.
8. Customer tracking test result.
9. Accounting test result.
10. Security and RLS test results.
11. Build, lint and type-check results.
12. Deployment status.
13. Missing API credentials or external integrations.
14. Any remaining limitations.

FINAL NON-NEGOTIABLE REQUIREMENT

I want a real, working MAMAN HAIDAR business platform.

Not just a website that looks complete.

Not a dashboard displaying sample orders.

Not buttons that show fake success messages.

Every customer request must reach the real administrator.

Every authorized administrative action must be saved in the real database.

Every customer must be able to track their own order securely.

Every completed transaction must have a permanent record and supporting evidence.

BUILD AND VERIFY THE COMPLETE CUSTOMER-TO-ADMIN-TO-COMPLETED-TRANSACTION WORKFLOW.