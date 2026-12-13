# Integrations

Odysseus exposes an integration catalogue and a provider-independent webhook security primitive as the first integration-platform milestone.

## Catalogue

Authenticated workspace members can read `GET /api/v1/integrations/catalog`. The catalogue covers collaboration, CRM, engineering, observability, identity, IT asset management, HRIS, commerce, telephony, analytics, security/compliance and automation.

**Catalogue presence is not a claim that a provider is connected or production-ready.** Every entry currently reports `availability: "catalog"` and `connection: "not_configured"`. Each provider still needs its own reviewed API adapter, OAuth lifecycle or credential handling, event mapping, retry policy and live contract tests.

## Webhook security primitives

`src/integrations/catalog.js` exports:

- `isSafeWebhookUrl(url)`: permits HTTPS destinations and rejects common local/private IPv4 destinations, localhost names and URL userinfo. This is input validation, not a complete SSRF defence. A production dispatcher must also resolve and validate DNS at connection time, re-check redirects, block private/reserved IPv4 and IPv6 ranges, and enforce egress controls.
- `signWebhookPayload(secret, timestamp, rawBody)`: HMAC-SHA256 signing using `timestamp.rawBody`.
- `verifyWebhookRequest(...)`: validates the signature format, payload size and a bounded timestamp tolerance (default five minutes).

Send signatures as `sha256=<lowercase hex>`. Use a unique secret per endpoint and rotate it through the customer's secret manager. Never log secrets or full authorization headers. Webhook consumers must also implement event-id deduplication and durable retry/dead-letter handling before production use.

## Provider implementation contract

A provider is not considered native until it has:

1. A least-privilege credential/OAuth flow and secure secret storage.
2. Tenant-scoped connection ownership and authorization checks.
3. Validated inbound event handling and idempotency.
4. Bounded outbound requests, timeouts, retries with backoff and dead-letter visibility.
5. Redaction of credentials and sensitive customer data in logs.
6. Unit tests plus sandbox/live smoke tests for authentication, pagination, rate limits, error handling and revocation.
7. A documented permission/scope matrix and customer setup guide.

## Smoke tests

Run `npm test` to validate catalogue completeness, signing/verification, replay rejection, payload limits and basic destination URL validation. These are offline tests; they do not authenticate to third-party services or prove live provider connectivity.

Live provider tests must run only when a customer explicitly configures sandbox credentials in the appropriate environment. Do not use production customer accounts or data for smoke tests.
