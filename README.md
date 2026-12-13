# Odysseus

**Odysseus** is a multi-tenant service-management platform from **Off the Ground Running (OTGR)**. It provides organisations with a workspace for customer requests, ticket operations and service workflows.

Odysseus is being developed as a customer-operated product. Customers must own and configure their hosting, database, identity, email, storage, domain and secrets. OTGR's Cloudflare account and Resend credentials are not customer prerequisites.

The interface combines Linear's operational density with Vercel's precise, high-contrast developer aesthetic. The adopted tokens, component rules and implementation constraints are documented in [Odysseus Interface System](docs/design-system.md).

## Current product foundation

- Multi-tenant organisations, users and memberships.
- Email/password and passwordless authentication, password recovery and secure server-side sessions.
- Workspace switching and organisation invitations, including invitation revocation and acceptance.
- Tenant-scoped ticket creation, detail views, status and priority changes, assignment, comments and internal notes.
- Ticket activity events and role-aware access checks.
- Cloudflare Access retained only as an OTGR compatibility path.
- Cloudflare Worker runtime with D1 for OTGR development and deployment.
- Node.js 22 container runtime with libSQL for customer-managed hosting.
- Explicit database-provider registry for the currently implemented D1 and libSQL adapters.
- Pull-request build and test gates, post-merge validation, versioned releases and manually approved environment deployments.
- Security headers, prepared SQL statements, bounded request payloads and same-origin checks.

The platform architecture document tracks what is implemented and what remains planned. Do not treat a documented extension point as an available provider.

## Current provider support

| Capability | Implemented | Notes |
|---|---|---|
| Runtime | Cloudflare Workers, Node.js 22 | Fetch-standard application handler |
| Database | Cloudflare D1, libSQL | Both use the current D1-compatible query contract |
| PostgreSQL | No | Requires a real adapter and PostgreSQL-specific migrations |
| Identity | Native Odysseus accounts | Cloudflare Access is legacy OTGR compatibility |
| OIDC / Entra ID / Cognito | No | Planned provider integrations |
| Email | Resend | SMTP and other providers are planned |
| Object storage | No provider adapter yet | R2, S3-compatible and Azure Blob planned |
| Background jobs | No provider abstraction yet | Provider-independent scheduling and retries planned |

**Important:** The existing D1-compatible database contract does not make SQLite migrations portable to PostgreSQL. PostgreSQL support requires dialect-aware migrations and runtime integration tests. Azure SQL Database is a separate SQL dialect and is not covered by PostgreSQL support.

## Stack

- Standard Fetch API application core
- Cloudflare Workers + D1 runtime
- Node.js 22 container runtime + libSQL adapter
- JavaScript ES modules
- Wrangler 4.135.0 for Cloudflare development and deployment
- Node.js built-in test runner

## Local development

Prerequisite: Node.js 22.

Install dependencies:

```sh
npm install
```

Run the Cloudflare Worker and local D1 emulator:

```sh
npx wrangler@4.135.0 dev
```

Apply local D1 migrations:

```sh
npx wrangler@4.135.0 d1 migrations apply odysseus-local --local
```

Run checks:

```sh
npm run check
npm test
npm run build
```

### Node.js container runtime

Set `DATABASE_PROVIDER=libsql` and configure `DATABASE_URL`. For a local file database, use a persistent mounted volume, for example `file:/var/lib/odysseus/odysseus.db`. Then apply migrations and start the server:

```sh
npm run migrate:libsql
npm start
```

Optional settings include `DATABASE_AUTH_TOKEN`, `APP_BASE_URL` and `PORT`. The Node runtime currently supports libSQL only. Do not configure PostgreSQL until its adapter and migration support are implemented.

See [Platform Architecture](docs/platform-architecture.md) for runtime boundaries, provider status and deployment requirements.

## Release and deployment

1. Open a pull request targeting `main`. The **Build** and **Test** checks must pass before merge.
2. After merge, GitHub runs Build and Test again. If both pass, the workflow creates the next patch-versioned GitHub release and attaches a source archive.
3. Open **Actions → Deploy Odysseus → Run workflow**. Select `staging` or `production`, add a deployment comment and start the run.
4. GitHub pauses at the selected Environment's protection rules. Approve or reject the deployment.
5. After approval, the workflow checks out the published release, applies that environment's D1 migrations, deploys the Worker, checks `/healthz` and publishes the environment URL in the workflow summary.

- Staging: https://staging-odysseus.offthegroundrunning.co.za
- Production: https://odysseus.offthegroundrunning.co.za

See [Deployment](docs/deployment.md) for required GitHub Environment configuration and safeguards.

Cloudflare deployment secrets are configured separately in the `staging` and `production` GitHub Environments:

- `CLOUDFLARE_API_TOKEN`
- `CLOUDFLARE_ACCOUNT_ID`

Worker configuration:

- `APP_BASE_URL` is declared per environment in `wrangler.jsonc`.
- `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD` are only for the Cloudflare Access compatibility path.
- `RESEND_API_KEY` must be configured as a Worker secret before public authentication emails can be sent.
- `AUTH_EMAIL_FROM` must be a verified sender identity.

Never commit credentials or real customer data.

## Product roadmap

The next platform milestone is provider independence: PostgreSQL and dialect-aware migrations, customer-configurable OIDC, selectable email providers, object storage adapters and background-job infrastructure.

Subsequent product milestones include workspace administration (departments, teams, queues and granular permissions), configurable ticket forms and workflows, SLA management, approvals, customer portal, knowledge base, reporting and integrations.

## Engineering standards

Follow [AGENTS.md](AGENTS.md), [.github/copilot-instructions.md](.github/copilot-instructions.md), scoped repository instructions and the relevant skills before making changes. Preserve tenant boundaries in backend authorization and migrations. Never deploy, publish or change production data without explicit authorisation.
