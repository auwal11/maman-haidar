# Order workflows

## SELL

A guest submits an asset, network, decimal quantity and WhatsApp number. The API validates the configured asset/network and stores a secure random `MH-YYYY-XXXXXXXX` reference, idempotency key, contact ciphertext and keyed lookup hash. Only an explicitly published SELL rate is eligible for a rate snapshot; no BUY price is public. Initial response and tracking response carry no wallet address. The API exposes wallet instructions only when an approved row exists in the particular order's wallet snapshot. A customer transaction reference can be submitted only after the approved-wallet/transfer stage, and the message explicitly says this is not proof of receipt.

## BUY

A guest submits the desired asset, network, quantity, WhatsApp contact and destination wallet. No global BUY rate or bank information is returned. A per-order quote-issue/acceptance interface is not yet implemented in the current API; therefore a production BUY payment workflow must not be represented as complete. The schema has quote and bank snapshot tables for the next implementation phase. Receipt uploads must never automatically set payment to confirmed.

## Tracking and status

Tracking requires both the order reference and matching phone number; generic failures avoid indicating whether an order exists, and the endpoint has a tighter rate limit. Customer timelines only include rows marked customer-visible. Internal notes and phone values are not included in order responses. Shared state machines reject arbitrary BUY/SELL transitions. In production, financial state changes should also be guarded by atomic database RPCs and dedicated role permissions.
