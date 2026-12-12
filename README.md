# Odysseus

**Odysseus** is the ticketing and service-management product from **Off the Ground Running (OTGR)**. It is being built as a secure, multi-tenant workspace for teams to manage customer requests and service operations.

The initial foundation uses Cloudflare Workers for the application/API and Cloudflare D1 for relational data. The interface follows a restrained, Linear/Vercel-inspired design direction: compact navigation, clear hierarchy, calm surfaces and fast workflows.

## Current foundation

- Cloudflare Worker application with a responsive service dashboard.
- Cloudflare Access JWT verification and membership-based sign-in.
- Tenant-scoped ticket reads and writes.
- D1 schema for organizations, users, memberships, customers, tickets, events and comments.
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

2. Apply the initial migration to the local database:

   npx wrangler@4.135.0 d1 migrations apply odysseus-local --local

3. Run the checks:

   npm run check
   npm test

Local application requests require Cloudflare Access configuration and a seeded local workspace membership. See the deployment and security documents before configuring identity.

## Deployment

- Pushes to main deploy to staging after CI.
- Production is a manual workflow dispatch and should use a protected GitHub Environment.
- D1 migrations are applied before each Worker deployment.
- Staging and production use distinct D1 databases.

Read [Deployment](docs/deployment.md), [First Workspace Bootstrap](docs/first-workspace.md) and [Security Architecture](docs/security-architecture.md) before deploying.

Required GitHub Actions secrets:

- CLOUDFLARE_API_TOKEN
- CLOUDFLARE_ACCOUNT_ID

Required Worker variables in both environments:

- ACCESS_TEAM_DOMAIN
- ACCESS_AUD

Never commit credentials or real customer data.

## Product direction

The first milestone is a secure application foundation and ticket lifecycle. Subsequent work can add customer records, queues, assignment, SLA policies, automation, reporting, notifications, approvals and deeper integrations without compromising tenant boundaries.

## Engineering standards

This repository retains the OTGR engineering guide, specialist skills, agent instructions, issue/PR templates, Dependabot and security policy. Follow [AGENTS.md](AGENTS.md) and the existing skills catalogue for implementation and review.
