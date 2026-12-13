# Identity and multi-tenant architecture

**Status:** Phase 2 foundation implemented: email-verified organization registration, password sign-in, server-side sessions, sign-out and active-workspace switching. Passwordless sign-in, password reset, invitation lifecycle and granular custom-role enforcement remain pending.

## Product decisions

- Organizations may register independently or onboard members by invitation.
- A person has one Odysseus user identity and may hold memberships in multiple organizations.
- Email/password and passwordless email sign-in are supported product requirements.
- Cloudflare Access remains a temporary compatibility authentication method for the existing OTGR workspace and a separate option for restricted infrastructure administration.
- Ordinary customer access must not depend on the owner's Cloudflare Access tenant.
- Tenant identity and authorization are resolved on the Worker. A request body, query parameter, URL path or browser state is never authoritative for the active organization.

## Phase 1 database foundation

Migrations `0002_identity_multitenancy.sql` and `0003_workspace_sessions.sql` are additive and leave the existing Access-based user and membership records intact. The latter stores the active organization on the session and records workspace switches.

| Table | Responsibility |
|---|---|
| `auth_credentials` | Per-user password verifier metadata; plaintext passwords are never stored. |
| `auth_sessions` | Hashed opaque session tokens, expiry, revocation and the active organization. |
| `auth_challenges` | Hashed, expiring, purpose-bound email verification, passwordless and password-reset codes. |
| `signup_intents` | Pending organization registrations held until email ownership is verified. |
| `organization_invitations` | Organization-scoped, expiring invitations with constrained membership roles. |
| `custom_roles` | Organization-owned role definitions. |
| `role_permissions` | Permission keys assigned to organization-owned custom roles. |
| `auth_rate_limits` | Hashed account/source rate-limit keys and temporary lockout metadata, pruned after seven days. |

The migration adds `users.email_verified_at` and an optional `memberships.custom_role_id`. Existing built-in membership roles remain supported.

## Required authentication behavior

### Password authentication

1. Normalize and validate the email address.
2. Verify the password using a salted, deliberately expensive password hash (PBKDF2-HMAC-SHA-256 via Web Crypto, with parameters stored alongside the verifier).
3. Reject unverified identities and apply rate limits to both account and source dimensions.
4. Issue a cryptographically random opaque session token. Store only its SHA-256 hash.
5. Return the token only in a Secure, HttpOnly, SameSite=Lax cookie; never expose it to browser JavaScript.
6. Rotate sessions on authentication and revoke them on logout, password reset and relevant account security events.

### Passwordless authentication and email verification

- Use cryptographically generated, short-lived, single-use codes or high-entropy links.
- Store only a keyed/hash verifier, bind each challenge to its purpose and email, cap verification attempts, and consume it atomically.
- Passwordless request responses must not reveal whether an email has an account.
- Do not create a usable organization membership until the registration email has been verified.
- Email delivery must use a configured transactional provider; missing provider configuration must fail closed rather than display or log codes.

### Organization registration

- Validate organization name and normalized slug; enforce uniqueness at the database boundary.
- Keep the registration in `signup_intents` until the verification challenge succeeds.
- On successful verification, create the user, organization and owner membership atomically, then establish a session.
- Never accept a client-supplied owner role or organization ID as authorization.

### Invitations and workspace switching

- Invitations are bound to one organization, normalized email, inviter and allowed role; tokens are single-use and expire.
- Acceptance requires a verified matching email. It creates a membership only for the organization referenced by the verified invitation.
- A user may have multiple memberships. The selected organization must be revalidated against an active membership on every session/workspace switch.
- The active organization is server-side session state, not an unchecked client-supplied tenant identifier.

## Tenant authorization invariants

1. Resolve the user from a valid server-side session or the temporary verified Access assertion.
2. Resolve the active organization from server-side session state and confirm an active membership.
3. Derive role and permissions from database records for that membership.
4. Scope every tenant-owned read and write by the resolved organization ID.
5. Use composite foreign keys for tenant-owned relationships wherever practical.
6. Never trust hidden UI controls as authorization; enforce every permission in the Worker.
7. Customer-facing identities and public comments must remain separate from internal memberships and internal comments.

## Rollout sequence

1. **Schema foundation:** additive identity, challenge, invitation, session, role and rate-limit tables.
2. **Authentication baseline (implemented):** registration intent, email verification, password login, session lookup, sign-out and the initial sign-in/registration UI.
3. **Workspace context (implemented):** multi-membership lookup, active workspace switching and an audit record for each switch.
4. **Authentication lifecycle (implemented):** passwordless request/verify and password reset, including session revocation after reset.
5. **Remaining identity:** invitation lifecycle, session management UI, security notifications and granular custom permission enforcement.
5. **Invitation lifecycle:** owner/admin invitation creation, email delivery, acceptance and revocation.
6. **Authorization and polish:** granular custom permissions, full account/workspace settings and expanded integration tests.
7. **Compatibility transition:** retain Access fallback until the new path is verified in staging; then remove Access as a requirement for ordinary routes while keeping any infrastructure-only Access application separate.

Each stage requires tests for authentication, authorization, expiry, replay, rate limiting and cross-organization isolation. Apply migrations to local or disposable test D1 first. Staging and production migrations and deployments require explicit approval.

## Email configuration

The application will use a transactional email adapter. Production configuration must be supplied as Worker secrets/variables (never committed):

- `RESEND_API_KEY` — provider API key secret.
- `AUTH_EMAIL_FROM` — verified sender identity.
- `APP_BASE_URL` — canonical public application origin used to construct links.

The sender domain must have provider-required SPF/DKIM configuration. Do not enable email-based sign-in until provider delivery, bounce handling and rate limits have been verified in staging.


## Implemented API surface\n\n| Method + path | Purpose |\n|---|---|\n| `POST /api/v1/auth/register` | Create a pending organization registration and send an email verification link. |\n| `POST /api/v1/auth/verify-email` | Consume a single-use verification link, create the owner membership and establish a session. |\n| `POST /api/v1/auth/login` | Verify an email/password credential and issue a server-side session cookie. |
| `POST /api/v1/auth/passwordless/request` | Request a non-enumerating, short-lived sign-in link. |
| `POST /api/v1/auth/passwordless/verify` | Consume a one-time sign-in challenge and issue a session. |
| `POST /api/v1/auth/password-reset/request` | Request a non-enumerating password reset link. |
| `POST /api/v1/auth/password-reset/verify` | Replace the password verifier and revoke existing sessions. |
| `GET /api/v1/auth/invitations` | List invitations for the active workspace (owner/admin only). |
| `POST /api/v1/auth/invitations` | Create and email a role-constrained workspace invitation. |
| `POST /api/v1/auth/invitations/accept` | Accept an email-bound invitation and create or join the user account. |
| `POST /api/v1/auth/invitations/revoke` | Revoke a pending workspace invitation (owner/admin only). |
| `POST /api/v1/auth/passwordless/request` | Request a non-enumerating, short-lived sign-in link. |
| `POST /api/v1/auth/passwordless/verify` | Consume a one-time sign-in challenge and issue a session. |
| `POST /api/v1/auth/password-reset/request` | Request a non-enumerating password reset link. |
| `POST /api/v1/auth/password-reset/verify` | Replace the password verifier and revoke existing sessions. |\n| `POST /api/v1/auth/logout` | Revoke the current session and clear the browser cookie. |\n| `GET /api/v1/workspaces` | List active memberships for the authenticated user. |\n| `POST /api/v1/workspaces/active` | Switch the session to an organization where the user has an active membership. |\n\nThe registration flow returns a service error until transactional email and the canonical application origin are configured. It returns a generic accepted response for an already-registered email address. Existing Access-only users do not yet have a password-claim flow; keep Access compatibility enabled for those accounts until that flow is implemented. Authentication POSTs require an exact `Origin` match, and login/registration/verification attempts are rate-limited using hashed keys.\n

## Cloudflare runtime gate

Password credentials use PBKDF2-HMAC-SHA-256 with 310,000 iterations through Web Crypto. Keep this work factor unless a security review approves a change. Before enabling password registration or login in a deployed environment, measure the actual Worker CPU time for both verifier creation and verification on the target account plan. Cloudflare Workers Free has a 10 ms CPU budget per request; Paid has a 30-second default. If the target is Free, treat password authentication as blocked until the measured KDF fits that budget or an alternative architecture is explicitly approved. Do not lower the iteration count merely to make a deployment pass.
