# Security architecture

## Trust boundaries

1. Cloudflare Access authenticates the person at the edge.
2. The Worker verifies the Access JWT cryptographically and checks issuer, audience, expiry and identity.
3. The Worker resolves the verified email to an active workspace membership.
4. Every tenant-owned D1 query includes the server-derived organization ID.
5. D1 composite foreign keys prevent cross-organization ticket/customer/event references.

The browser never supplies a trusted user ID, organization ID, role or ownership decision.

## Current controls

- Cloudflare Access JWT verification using the Access JWKS endpoint and RS256.
- Explicit audience, issuer, expiry and not-before validation.
- No self-service account creation.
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

- owner, admin and agent may create tickets.
- viewer is read-only.
- Every role is restricted to records belonging to its active workspace.

## Before broad production use

- Add Cloudflare WAF and rate-limiting rules for authentication and write endpoints.
- Add audit retention/export controls and operational alerting.
- Add invitation and membership administration with owner-only authorization.
- Add automated security scanning, SBOM/provenance and integration tests against disposable D1.
- Review CSP if external scripts, fonts or assets are introduced.
- Add explicit user selection and authorization rules before supporting multiple workspace memberships.
- Add CSRF tokens if authentication moves from Access's injected assertion header to cookie-based sessions.
- Establish backup and restore drills for production D1.

The foundation fails closed when Access configuration, signing keys or membership records are missing.
