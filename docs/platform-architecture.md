# Platform architecture and deployment portability

## Product requirement

Odysseus is a multi-tenant service-management product, not a Cloudflare application. An organisation must be able to operate its own installation, data, identity configuration, email delivery, secrets, domain and hosting environment. OTGR's Cloudflare account, Access tenant, D1 databases and Resend credentials are not customer prerequisites.

Cloudflare remains a supported deployment and development target. It is not the product's mandatory control plane.

## Architecture boundary

The application is being separated into four concerns:

1. **Product core** — HTTP routes, tenant authorization, ticketing, workspace rules and business workflows.
2. **Identity providers** — native Odysseus credentials first; customer-configured OIDC/OAuth providers and enterprise SSO are planned extension points. Cloudflare Access is a legacy OTGR compatibility provider only.
3. **Infrastructure adapters** — database, email, object storage, background jobs, cache and observability.
4. **Runtime adapters** — Cloudflare Workers and standard Node.js hosting.

The browser must never be coupled to an infrastructure provider. Tenant identity and authorization remain server-side regardless of provider.

## Runtime support

### Cloudflare

The existing Worker entry point and D1 binding remain supported. This is the OTGR development and deployment path.

### Node.js container

The Node HTTP adapter wraps the existing Fetch-standard application handler. The container can run on Azure Container Apps, Azure App Service (container), AWS ECS/Fargate, AWS App Runner, Kubernetes, or a customer's own VM/container platform.

The Node runtime supports the existing libSQL path and PostgreSQL pool selection through `DATABASE_PROVIDER=postgres`. The separate PostgreSQL schema migration set and transactional runner pass PostgreSQL 16 and 18 CI tests. OFF-19 is porting shared application queries and adding real-engine workflow coverage. Integration tests exposed an important schema semantic: authentication and invitation flows store opaque timestamp-plus-UUID markers in `consumed_at` and `accepted_at`; PostgreSQL migration 0006 therefore keeps those fields as TEXT, matching SQLite semantics. PostgreSQL remains unavailable as a production target until both phases are independently reviewed and merged.

## Database provider boundary

The provider registry lives in `src/adapters/database-provider.js`. It currently resolves three adapter implementations:

- `d1` — validates and returns the Cloudflare D1 binding.
- `libsql` — wraps a libSQL client using `createD1CompatibleDatabase`.
- `postgres` — wraps a node-postgres Pool using `createPostgresDatabase`, including safe positional parameter conversion and transactional batches.

The PostgreSQL adapter/runtime wiring is an implementation foundation only. The existing application SQL and migration set still contain SQLite-specific syntax, so a PostgreSQL deployment must not be treated as production-ready until the dialect-specific migration and full real-engine compatibility phase is complete.

The application currently consumes the D1-compatible query contract: `prepare()`, bound statements, `first()`, `all()`, `run()` and `batch()`. The registry makes provider selection explicit and prevents an unknown provider from silently falling back to another database.

This is not yet a dialect-neutral repository layer. The shared application contract uses `?` placeholders; PostgreSQL converts these safely in its adapter. Application-level SQLite assumptions include `COLLATE NOCASE` and integer-style boolean comparisons/bindings. The D1/libSQL migration history remains SQLite-specific, while PostgreSQL has a separate native history. A PostgreSQL implementation must not be added by simply pointing the existing adapter at a PostgreSQL URL.

### PostgreSQL requirements before support can be claimed

1. Keep PostgreSQL-specific query execution and transaction semantics covered by unit and real-engine tests.
2. Convert placeholders and result handling safely, without fragile global SQL replacement.
3. Add a PostgreSQL migration set or a deliberate dialect-aware migration system. **Implemented:** isolated `migrations-postgres/` history and checksum-protected runner; see `docs/postgres-migrations.md`.
4. Cover differences in timestamps, booleans, JSON, collations, partial indexes, conflict handling and generated identifiers.
5. Run the complete existing product and tenant-isolation test suite against PostgreSQL.
6. Document backup, connection pooling, TLS and secret configuration for managed PostgreSQL services.

Azure Database for PostgreSQL and AWS RDS/Aurora PostgreSQL can be supported by a tested PostgreSQL adapter. Azure SQL Database is a separate SQL dialect and requires a separate implementation.

## Database configuration

For the Node runtime:

- `DATABASE_PROVIDER=libsql` (default) — existing libSQL provider.
- `DATABASE_PROVIDER=postgres` — node-postgres pool adapter foundation; not production-ready until PostgreSQL migrations and query compatibility are complete.
- `DATABASE_URL` — libSQL URL or PostgreSQL connection URI, according to the selected provider.
- `DATABASE_AUTH_TOKEN` — optional libSQL authentication token.
- PostgreSQL pool settings: `DATABASE_POOL_MAX`, `DATABASE_IDLE_TIMEOUT_MS`, `DATABASE_CONNECTION_TIMEOUT_MS`.
- PostgreSQL TLS: `DATABASE_SSL=disable|require` (default `require` for PostgreSQL); when requiring TLS, certificate validation remains enabled unless explicitly set otherwise with `DATABASE_SSL_REJECT_UNAUTHORIZED=false`. Do not disable certificate validation in production.
- `APP_BASE_URL` — canonical externally visible HTTPS origin.
- `PORT` — optional HTTP listen port; defaults to 3000.

Use a persistent volume for a local database file. Do not use ephemeral container storage for production data. Back up and restore the database using the chosen database provider's supported procedures.

Cloudflare D1 continues to be configured through `wrangler.jsonc`; it does not require `DATABASE_URL`.

## Identity and email

Native email/password and passwordless authentication are implemented independently of Cloudflare Access. `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD` are optional and exist only for compatibility with the OTGR workspace during migration.

Transactional email is currently implemented directly with Resend. A selectable email-provider interface and customer-configured SMTP support are not implemented yet. The next identity stage must add customer-configured OIDC/OAuth providers, including Microsoft Entra ID and AWS Cognito where appropriate. No customer may be required to use OTGR's sender domain or identity tenant.

## Storage and background processing

Ticket attachments do not yet have a provider-independent object-storage adapter. R2, S3-compatible storage and Azure Blob Storage are planned targets.

Background jobs, schedules, retries and dead-letter handling do not yet have a provider abstraction. Do not couple future business workflows directly to Cloudflare Queues or Cron.

## Migration compatibility

The existing `migrations/` set remains SQLite/D1-oriented and the Node migration runner applies it to libSQL. PostgreSQL has a separate `migrations-postgres/` history and `npm run migrate:postgres` runner. The runner serializes execution with a PostgreSQL advisory lock, stores SHA-256 checksums, and commits each schema migration and its version row in one transaction. PostgreSQL migration execution is covered against PostgreSQL 16 and 18 in CI. No cross-engine data transfer is included. MySQL, Azure SQL and other engines remain future, separate dialect implementations. See `docs/postgres-migrations.md`.

## Security requirements for every deployment

- Supply secrets through the host's secret manager, never source control.
- Set `APP_BASE_URL` to the exact public HTTPS origin.
- Terminate TLS at the platform ingress or reverse proxy.
- Keep the database private; do not expose it to the public internet.
- Use a persistent, backed-up database.
- Restrict outbound email credentials to the installation's sender identity.
- Keep tenant authorization in the application core; never delegate tenant isolation to the hosting provider.
- Configure trusted reverse-proxy behavior before relying on forwarded client IP headers for rate limiting.

## Current implementation status

| Capability | Status |
|---|---|
| Cloudflare Worker + D1 runtime | Implemented |
| Node.js HTTP runtime adapter | Implemented |
| Database provider registry (D1, libSQL, PostgreSQL adapter foundation) | Implemented |
| Node.js libSQL/D1-compatible adapter | Implemented |
| Node.js PostgreSQL pool adapter and configuration | Implemented — application compatibility in progress |
| Container image definition | Implemented |
| libSQL migration runner | Implemented |
| PostgreSQL dialect-specific schema migrations and migration runner | Implemented — real PostgreSQL 16/18 CI tests |
| PostgreSQL application query portability, boolean/aggregate semantics, atomic ticket numbering and opaque marker semantics | In progress — OFF-19 |
| PostgreSQL real-engine auth, workspace, invitation, ticket, reporting and runtime tests | In progress — OFF-19 stacked on OFF-18 |
| Customer-selectable email providers / SMTP | Not implemented |
| Customer-configured OIDC / Entra ID / Cognito | Not implemented |
| S3-compatible / Azure Blob storage adapters | Not implemented |
| Provider-independent jobs and schedules | Not implemented |
| Azure/AWS deployment templates | Not implemented |

This document deliberately distinguishes working adapters from future extension points.
