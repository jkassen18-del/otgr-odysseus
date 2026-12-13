# Odysseus

**Odysseus** is the ticketing and service-management product from **Off the Ground Running (OTGR)**. It is being built as a secure, multi-tenant workspace for teams to manage customer requests and service operations.

Odysseus is designed as a customer-operated, multi-tenant service-management product. Cloudflare Workers + D1 remain the OTGR development path, while a Node.js container runtime is being added for deployment on customer-selected infrastructure. The interface combines Linear's operational density with Vercel's precise, high-contrast developer aesthetic. The adopted tokens, component rules and implementation constraints are documented in [Odysseus Interface System](docs/design-system.md).

## Current foundation

- Cloudflare Worker runtime for OTGR development and a portable Node.js container runtime for customer-managed hosting.
- Existing Cloudflare Access JWT verification and membership-based sign-in (temporary compatibility path).
- Tenant-scoped ticket reads, updates, assignments, comments and internal-note visibility.
- D1 schema for organizations, users, memberships, customers, tickets, events and comments.
- Email-verified organization registration, password sign-in, hashed server-side sessions and workspace switching, with Cloudflare Access retained as a compatibility path.
- Additive identity schema for invitations, passwordless sign-in, password reset, custom roles and rate-limit state; those flows remain staged for subsequent implementation.
- Ticket creation with validation, role checks and an audit event.
- Separate OTGR staging and production Workers and D1 databases; customer installations own their runtime, database, domain and secrets.
- Email-verified organization registration, password and passwordless sign-in, password recovery, secure sessions, workspace switching and organization invitations with revocation, with Cloudflare Access retained as a compatibility path.
- Additive identity schema for invitations and custom roles; invitation lifecycle and custom permission enforcement remain staged for subsequent implementation.
- Ticket creation and tenant-scoped detail views, status/priority changes, assignment, comments and internal notes, with audit events.
- Separate staging and production Workers and D1 databases.
- Pull-request build and test gates, post-merge build and test, automatic versioned GitHub releases, and manually reviewed environment deployments.
- Security headers, prepared SQL statements, bounded request payloads and same-origin checks.

## Stack

- Standard Fetch API application core
- Cloudflare Workers + D1 runtime (OTGR development)
- Node.js 22 container runtime + libSQL adapter (portable hosting)
- JavaScript ES modules
- Node.js 22 for local checks
- Wrangler 4.135.0 for local development and deployment

The runtime application has no third-party JavaScript dependencies at this stage.

## Local development

Prerequisite: Node.js 22.

Install the dependencies with `npm install`.

1. Start the local Worker and D1 emulator:

   `npx wrangler@4.135.0 dev`

2. Apply all pending migrations to the local database:

   `npx wrangler@4.135.0 d1 migrations apply odysseus-local --local`

3. Run the checks:

   `npm run check`
   `npm test`
   `npm run build`

For a Node.js container, set `DATABASE_URL` and run `npm run migrate:libsql` before `npm start`. Use a persistent database volume or a remote libSQL database. See [Platform Architecture](docs/platform-architecture.md) for the current runtime and provider boundaries.

Standalone registration and password sign-in are available when Resend is configured. Existing Cloudflare Access authentication remains as a compatibility fallback. Apply migrations locally before testing; public email flows require `RESEND_API_KEY`, `AUTH_EMAIL_FROM` and `APP_BASE_URL`. See the deployment, security and identity documents before configuring identity.

## Release and deployment

1. Open a pull request targeting `main`. The **Build** and **Test** checks must both pass before merge.
2. Configure `main` branch protection to require both checks and disallow direct pushes.
3. After merge, GitHub runs Build and Test again. If both pass, the workflow creates the next patch-versioned GitHub release and attaches a source archive.
4. Open **Actions → Deploy Odysseus → Run workflow**. Select `staging` or `production`, add a deployment comment and start the run.
5. GitHub pauses at the selected Environment's protection rules. Use **Review deployments** to approve or reject the deployment. Production must have required reviewers configured.
6. After approval, the workflow checks out the latest published release, applies that environment's D1 migrations, deploys the Worker, checks `/healthz`, and publishes the environment URL in the workflow run summary.

- Staging: https://staging-odysseus.offthegroundrunning.co.za
- Production: https://odysseus.offthegroundrunning.co.za

See [Deployment](docs/deployment.md) for the required GitHub Environment configuration and operational safeguards.

Required GitHub Actions secrets, configured separately in both the `staging` and `production` Environments:

- `CLOUDFLARE_API_TOKEN`
- `CLOUDFLARE_ACCOUNT_ID`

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
