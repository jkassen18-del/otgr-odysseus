# Odysseus

**Odysseus** is the ticketing and service-management product from **Off the Ground Running (OTGR)**. It is being built as a secure, multi-tenant workspace for teams to manage customer requests and service operations.

The initial foundation uses Cloudflare Workers for the application/API and Cloudflare D1 for relational data. The interface combines Linear's operational density with Vercel's precise, high-contrast developer aesthetic. The adopted tokens, component rules and implementation constraints are documented in [Odysseus Interface System](docs/design-system.md).

## Current foundation

- Cloudflare Worker application with a responsive service dashboard.
- Existing Cloudflare Access JWT verification and membership-based sign-in (temporary compatibility path).
- Tenant-scoped ticket reads and writes.
- D1 schema for organizations, users, memberships, customers, tickets, events and comments.
- Email-verified organization registration, password sign-in, hashed server-side sessions and workspace switching, with Cloudflare Access retained as a compatibility path.
- Additive identity schema for invitations, passwordless sign-in, password reset, custom roles and rate-limit state; those flows remain staged for subsequent implementation.
- Ticket creation with validation, role checks and an audit event.
- Separate staging and production Workers and D1 databases.
- GitHub Actions for pull-request validation, staging deployment and manually approved production deployment.
- Security headers, prepared SQL statements, bounded request payloads and same-origin checks.

## Stack

- Cloudflare Workers runtime
- Cloudflare D1 (SQLite)
- JavaScript ES modules
- Node.js 22 for local checks
- Wrangler 4.135.0 for local development and deployment

The runtime application has no third-party JavaScript dependencies at this stage.

## Local development

Prerequisite: Node.js 22.

1. Start the local Worker and D1 emulator:

   npx wrangler@4.135.0 dev

2. Apply all pending migrations to the local database:

   npx wrangler@4.135.0 d1 migrations apply odysseus-local --local

3. Run the checks:

   npm run check
   npm test

Standalone registration and password sign-in are available when Resend is configured. Existing Cloudflare Access authentication remains as a compatibility fallback. Apply migrations locally before testing; public email flows require `RESEND_API_KEY`, `AUTH_EMAIL_FROM` and `APP_BASE_URL`. See the deployment, security and identity documents before configuring identity.

## Deployment

- Pull requests run build and test checks; a successful post-merge validation creates a numbered release.
- Staging and production deployments are manually dispatched and gated by their respective GitHub Environments.
- Staging: https://staging-odysseus.offthegroundrunning.co.za
- Production: https://odysseus.offthegroundrunning.co.za
- D1 migrations run before deployment; each environment has a separate persistent database and no demo data is seeded.

Read [Deployment](docs/deployment.md), [First Workspace Bootstrap](docs/first-workspace.md), [Security Architecture](docs/security-architecture.md) and [Identity Architecture](docs/identity-architecture.md) before deploying.

Required GitHub Actions secrets:

- CLOUDFLARE_API_TOKEN
- CLOUDFLARE_ACCOUNT_ID

Worker configuration:

- `APP_BASE_URL` is declared per environment in `wrangler.jsonc`.
- `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD` are required only for the Cloudflare Access compatibility path.
- `RESEND_API_KEY` must be configured as a Worker secret before public registration can send email.
- `AUTH_EMAIL_FROM` must be configured as a verified sender identity.

Never commit credentials or real customer data.

## Product direction

The first milestone is a secure application foundation and ticket lifecycle. Subsequent work can add customer records, queues, assignment, SLA policies, automation, reporting, notifications, approvals and deeper integrations without compromising tenant boundaries.

## Engineering standards

This repository retains the OTGR engineering guide, specialist skills, agent instructions, issue/PR templates, Dependabot and security policy. Follow [AGENTS.md](AGENTS.md) and the existing skills catalogue for implementation and review.
