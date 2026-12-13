# Native integration implementation

## Current state

The integration catalogue in `src/integrations/catalog.js` remains the complete discovery list. The native provider registry in `src/integrations/providers.js` is the first implementation-preparation layer for Microsoft Teams, Slack, GitHub and Linear.

**Prepared does not mean connected.** These descriptors document authentication endpoints, requested permissions and intended capabilities. They do not yet perform OAuth, store credentials, call provider APIs, receive provider webhooks or synchronise tickets.

## Provider preparation

| Provider | Authentication model | Initial capabilities | Credential ownership |
| --- | --- | --- | --- |
| Microsoft Teams | Microsoft Graph OAuth 2.0 | Notifications, message-to-ticket, ticket actions | Tenant secret store |
| Slack | Slack OAuth v2 bot installation | Notifications, message-to-ticket, ticket actions | Tenant secret store |
| GitHub | GitHub App installation | Issue/PR linking, issue-to-ticket, activity sync | Tenant secret store |
| Linear | OAuth 2.0 | Issue creation, status/comments sync, project links | Tenant secret store |

GitHub uses an App installation model rather than broad OAuth scopes. Provider permissions must be narrowed further to the exact webhook and API operations implemented by each adapter.

## Required implementation stages

1. **Connection lifecycle:** tenant-scoped install records, authorization state, PKCE/state validation where supported, callback validation, token exchange, refresh/revocation and health checks.
2. **Credential storage:** encryption using a deployment-provided key-management/secret-store adapter; never persist plaintext access or refresh tokens; redact authorization headers and token responses.
3. **Provider clients:** bounded timeouts, response-size limits, rate-limit handling, retry classification, pagination and provider-specific error mapping.
4. **Ticket mapping:** explicit external-to-internal field mapping, idempotent event handling, loop prevention and audit events.
5. **Inbound events:** verify provider signatures, validate timestamps, deduplicate provider event IDs and persist intake before processing.
6. **Outbound delivery:** durable delivery records, HMAC signatures, retry/backoff, dead-letter inspection and replay controls.
7. **Administration:** test, disable, rotate and remove connections with tenant-scoped authorization and audit history.

## Security gates

- Resolve tenant ownership and authorization on every connection and event operation.
- Do not accept provider callback URLs or webhook destinations from untrusted request data without strict allowlists and egress validation.
- For outbound HTTP, block private/reserved IPv4 and IPv6 addresses after DNS resolution, revalidate every redirect and enforce an explicit egress policy. The current `isSafeWebhookUrl` helper is only preliminary URL validation.
- Never log tokens, client secrets, authorization codes, full webhook payloads containing customer data, or sensitive provider responses.
- Treat provider delivery as at-least-once. Require idempotency keys and unique event constraints.
- Do not mark an integration available or connected until the provider adapter, credential lifecycle, tenant isolation and contract tests are implemented.

## Validation

Run `npm test` for offline contract tests. Live provider smoke tests require explicitly configured sandbox credentials and must never use production customer accounts or data.
