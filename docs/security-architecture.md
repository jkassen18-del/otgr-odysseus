# Security architecture

## Trust boundaries

1. The Worker authenticates a person using a valid Odysseus session or, during migration, a cryptographically verified Cloudflare Access JWT.
2. The Worker resolves the user and active organization from server-side identity/session state.
3. The Worker verifies an active membership and resolves permissions from server-side records.
4. Every tenant-owned D1 query includes the resolved organization ID.
5. D1 composite foreign keys prevent cross-organization ticket/customer/event references where defined.
6. The browser never supplies a trusted user ID, organization ID, role or ownership decision.

## Current authentication state

The Worker now accepts either a valid Odysseus session cookie or, as a compatibility fallback, a cryptographically verified Cloudflare Access JWT. Public organization registration is email-verified through Resend; password login issues a hashed server-side session. Passwordless sign-in and password reset are implemented with purpose-bound, expiring, single-use challenges. Invitation routes remain unimplemented.

Cloudflare Access must remain available for the existing OTGR workspace until the new authentication path has passed staging verification. Ordinary users must not be required to belong to the owner's Cloudflare Access tenant once the migration is complete. Infrastructure-only Access policies may remain separate.

## Identity controls and remaining rollout requirements

- Store salted password verifiers and KDF parameters; never store plaintext passwords.
- Store only hashes of opaque session tokens and email challenge tokens.
- Use Secure, HttpOnly, SameSite cookies with bounded expiry and server-side revocation.
- Enforce exact `Origin` checks on cookie-authenticated authentication, workspace-switch and ticket-mutation POST requests.
- Make email challenges purpose-bound, short-lived, single-use and attempt-limited.
- Apply rate limits to login, registration, passwordless requests, verification and password reset. Passwordless and reset request responses do not reveal account existence.
- Require verified email ownership before creating an active membership or accepting an invitation.
- Bind invitation acceptance to the verified invitee email, organization and allowed role. Store only invitation token hashes, enforce expiry/revocation/single use, and audit creation, acceptance and revocation.
- Rotate/revoke sessions after password changes, resets and security-sensitive membership changes.
- Do not log passwords, session tokens, one-time codes or full authentication request bodies.

## Tenant authorization invariants

- Resolve identity and active organization on the server for every request.
- Confirm active membership for the selected organization on every workspace switch and request.
- Derive permissions from membership and organization-owned role records; do not trust role values sent by the client.
- Scope every tenant-owned read and write by the resolved organization ID.
- Use composite foreign keys for tenant-owned relationships wherever practical.
- Keep customer-facing identities and public comments separate from internal memberships and internal comments.
- Never rely on hidden UI controls as an authorization boundary.

## Existing application controls

- Cloudflare Access JWT verification using the Access JWKS endpoint and RS256.
- Explicit audience, issuer, expiry and not-before validation.
- Server-side membership and role checks.
- Tenant-scoped ticket reads and writes.
- Prepared SQL statements for request-derived values.
- Request body size, field length, enum and media-type validation.
- Same-origin check for state-changing requests.
- No permissive CORS.
- no-store, CSP, HSTS, frame denial, MIME sniffing and referrer policy headers.
- D1 constraints, foreign keys and tenant-scoped indexes.
- Health endpoint returns no tenant or user information.

## Roles

- Existing built-in roles: owner, admin, agent and viewer.
- Existing behavior: owner/admin/agent may create tickets; viewer is read-only.
- Custom roles and granular permission enforcement are schema foundations only and must not be presented as operational until the Worker authorization layer and tests are implemented.

## Rollout and verification

1. Apply additive migrations to local or disposable D1 and verify existing seeded Access membership behavior.
2. Implement and test session/password/email challenge services and auth endpoints.
3. Implement invitations, multi-membership workspace switching and permission checks.
4. Verify cross-organization isolation, expiry, replay prevention, CSRF/origin enforcement and rate limits.
5. Enable the new path in staging only after provider delivery and security tests pass.
6. Remove Cloudflare Access as a prerequisite for ordinary user routes only after successful staging validation and explicit rollout approval.

Production migrations, deployments, credential changes and infrastructure changes require explicit approval. Worker rollback does not reverse D1 schema changes; use additive expand/contract migrations and verify rollback compatibility.
