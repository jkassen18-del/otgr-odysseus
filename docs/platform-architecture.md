# Platform architecture and deployment portability

## Product requirement

Odysseus is a multi-tenant service-management product, not a Cloudflare application. An organization must be able to operate its own installation, data, identity configuration, email delivery, secrets, domain and hosting environment. OTGR's Cloudflare account, Access tenant, D1 databases and Resend credentials are not customer prerequisites.

Cloudflare remains a supported deployment and development target. It is not the product's mandatory control plane.

## Architecture boundary

The application is being separated into four concerns:

1. **Product core** — HTTP routes, tenant authorization, ticketing, workspace rules and business workflows.
2. **Identity providers** — native Odysseus credentials first; customer-configured OIDC/OAuth providers and enterprise SSO are extension points. Cloudflare Access is a legacy OTGR compatibility provider only.
3. **Infrastructure adapters** — database, email, object storage, background jobs, cache and observability.
4. **Runtime adapters** — Cloudflare Workers and standard Node.js hosting.

The browser must never be coupled to an infrastructure provider. Tenant identity and authorization remain server-side regardless of provider.

## Runtime support

### Cloudflare

The existing Worker entry point and D1 binding remain supported. This is the OTGR development and deployment path.

### Node.js container

The Node HTTP adapter wraps the existing Fetch-standard application handler. The container can run on Azure Container Apps, Azure App Service (container), AWS ECS/Fargate, AWS App Runner, Kubernetes, or a customer's own VM/container platform.

The Node runtime currently uses a libSQL adapter that exposes the D1-compatible query surface required by the existing application. This is an initial portability bridge, not a claim that every SQL engine is supported.

## Database configuration

For the Node runtime:

- DATABASE_URL — libSQL URL. Use file:/var/lib/odysseus/odysseus.db for a persistent local volume or a remote libSQL/Turso URL.
- DATABASE_AUTH_TOKEN — optional database authentication token.
- APP_BASE_URL — canonical externally visible HTTPS origin.
- PORT — optional HTTP listen port; defaults to 3000.

Use a persistent volume for a local database file. Do not use ephemeral container storage for production data. Back up and restore the database using the chosen database provider's supported procedures.

Cloudflare D1 continues to be configured through wrangler.jsonc; it does not require DATABASE_URL.

## Identity and email

Native email/password authentication remains available independently of Cloudflare Access. ACCESS_TEAM_DOMAIN and ACCESS_AUD are optional and exist only for compatibility with the OTGR workspace during migration.

Transactional email is currently implemented with Resend. The next provider-adapter stage must make email delivery selectable per installation and add customer-configured OIDC/OAuth identity providers. No customer may be required to use OTGR's sender domain or identity tenant.

## Migration compatibility

The Node adapter currently targets SQLite/libSQL compatibility with the existing migrations. PostgreSQL, MySQL and managed cloud database engines are not yet implemented. They must be added through explicit database adapters and dialect-aware migrations rather than by pretending the D1 SQL is portable.

## Security requirements for every deployment

- Supply secrets through the host's secret manager, never source control.
- Set APP_BASE_URL to the exact public HTTPS origin.
- Terminate TLS at the platform ingress or reverse proxy.
- Keep the database private; do not expose it to the public internet.
- Use a persistent, backed-up database.
- Restrict outbound email credentials to the installation's sender identity.
- Keep tenant authorization in the application core; never delegate tenant isolation to the hosting provider.
- Configure trusted reverse-proxy behavior before relying on forwarded client IP headers for rate limiting.

## Current implementation status

| Capability | Status |
|---|---|
| Cloudflare Worker + D1 runtime | Existing |
| Node.js HTTP runtime adapter | Added |
| Node.js libSQL/D1-compatible adapter | Added |
| Container image definition | Added |
| libSQL migration runner | Added |
| PostgreSQL adapter | Not implemented |
| Customer-selectable email providers | Not implemented |
| Customer-configured OIDC/OAuth | Not implemented |
| S3-compatible object storage adapter | Not implemented |
| Queue/background-job adapters | Not implemented |
| Azure/AWS deployment templates | Next deployment packaging stage |

This document deliberately distinguishes working adapters from future extension points.
