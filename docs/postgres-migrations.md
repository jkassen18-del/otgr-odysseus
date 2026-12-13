# PostgreSQL schema migrations

Odysseus maintains separate migration histories for Cloudflare D1/libSQL and PostgreSQL. Never point the libSQL migration runner at PostgreSQL, and never place PostgreSQL DDL in the existing `migrations/` directory.

## Files and commands

- PostgreSQL DDL: `migrations-postgres/NNNN_description.sql`
- Runner: `scripts/migrate-postgres.mjs`
- Static validation: `scripts/check-postgres-migrations.mjs`
- Real-engine tests: `test/postgres-migrations.test.js`
- Run checks: `npm run check`
- Run PostgreSQL tests: `npm run test:postgres`
- Apply migrations: `npm run migrate:postgres`

The migration runner requires `DATABASE_PROVIDER=postgres` explicitly and a PostgreSQL `DATABASE_URL`. It uses the configured PostgreSQL TLS options, a PostgreSQL advisory lock to serialize concurrent deploys, a configurable lock timeout, SHA-256 checksums and one transaction per migration. A migration's schema changes and history row commit together. If a migration fails, the transaction rolls back and the runner exits non-zero.

## Configuration

Provide these values through the host's secret/configuration manager. Do not commit production credentials.

```dotenv
DATABASE_PROVIDER=postgres
DATABASE_URL=postgresql://odysseus:replace-me@db.example.net:5432/odysseus
DATABASE_SSL=require
DATABASE_SSL_REJECT_UNAUTHORIZED=true
DATABASE_POOL_MAX=10
DATABASE_CONNECTION_TIMEOUT_MS=5000
DATABASE_MIGRATION_LOCK_TIMEOUT_MS=5000
```

Use `DATABASE_SSL=disable` only for local development or an explicitly trusted private network. Keep certificate validation enabled for managed services and production.

## Adding a migration

1. Add the next contiguous four-digit version in `migrations-postgres/`.
2. Treat every applied migration as immutable. Add a new migration to change an existing schema.
3. Keep D1/libSQL SQL in `migrations/`; the two histories must remain independent.
4. Avoid SQLite-only syntax. Use PostgreSQL types and semantics; preserve case-insensitive uniqueness with explicit lower-case expression indexes where required.
5. Run `npm run check`, `npm test` and `npm run test:postgres`.
6. Review the generated schema diff and CI results. Independent QA must sign off before merge.

The CI integration suite runs against PostgreSQL 16 (minimum supported) and PostgreSQL 18 (current supported) using disposable service databases. It checks fresh creation, upgrading an installation that has applied migrations 0001–0004, ticket-counter backfill, opaque timestamp-plus-UUID marker semantics, repeatability, case-insensitive email uniqueness and tenant-boundary foreign keys. The application integration suite also exercises login/rate limiting, workspace switching, tenant-scoped ticket/customer/report queries, boolean internal comments, concurrent ticket numbering, invitation acceptance/revocation and the Node.js runtime. The marker columns `auth_challenges.consumed_at`, `signup_intents.consumed_at` and `organization_invitations.accepted_at` are intentionally PostgreSQL TEXT because the application stores opaque ISO-timestamp-plus-UUID markers in them; they are not timestamp values.

## Existing installations and production safety

This phase creates a PostgreSQL schema from scratch and tests migration upgrades within that PostgreSQL history. It does not copy records from D1/libSQL, infer a customer's source database, or migrate production data. Existing SQLite/libSQL installations require a separately designed, explicitly approved data-transfer process with validation and rollback planning.

PostgreSQL is not yet an enabled production deployment target. The application query portability and real-workflow phase (OFF-19) is in progress on a branch stacked on the OFF-18 migration PR. PostgreSQL must remain a non-production target until that work passes independent QA and the PR stack is merged.
