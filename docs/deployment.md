# Cloudflare deployment

Odysseus runs as a Cloudflare Worker and stores tenant data in Cloudflare D1. Staging and production use separate D1 databases and separate Worker names.

| Environment | Worker | D1 database | Deployment |
|---|---|---|---|
| Local | odysseus-dev | local D1 emulator | Local development |
| Staging | odysseus-staging | odysseus-staging | Automatically after a push to main |
| Production | odysseus-prod | odysseus-prod | Manual workflow dispatch with a protected environment |

## GitHub configuration

Create these repository Actions secrets:

- CLOUDFLARE_API_TOKEN: dedicated token scoped to Workers Scripts edit and D1 edit for this account.
- CLOUDFLARE_ACCOUNT_ID: Cloudflare account identifier.

Do not use a Global API Key. Do not commit either value. Protect the production GitHub Environment and require an independent reviewer where available.

The deployment workflow applies pending D1 migrations before publishing the Worker. Migrations must remain backwards-compatible with the currently deployed code. Use expand/contract migrations for removals and renames.

## Cloudflare Access (required)

Before exposing the Worker URL to users, create a Cloudflare Access self-hosted application for the Worker hostname and configure an allow policy for approved users. Configure these Worker variables separately for staging and production:

- ACCESS_TEAM_DOMAIN: Cloudflare Zero Trust team domain, without the https scheme.
- ACCESS_AUD: Access application's audience tag.

The Worker validates the signed Cf-Access-Jwt-Assertion JWT, including signature, issuer, audience and expiry. It then resolves the verified email to an active Odysseus membership. Authenticated users without a workspace membership are denied. Do not remove this check or make tenant selection client-controlled.

To bootstrap the first workspace, create an organization, user and owner membership using parameterized SQL through the D1 console or a controlled admin process. Use UUIDs and the exact email asserted by Cloudflare Access. Do not create a public self-registration endpoint.

## First deployment

1. Add the GitHub secrets above.
2. Configure the Access variables and Access application policies.
3. Merge the foundation branch to main; CI runs and staging deploys automatically.
4. Test the staging health endpoint and sign-in policy.
5. Create the production environment in GitHub and require reviewers.
6. Run Deploy Odysseus to Cloudflare with target production after staging validation.

Health endpoint: /healthz. It returns service status only.

## Custom domain

The first deployment targets the Cloudflare workers.dev hostname. Attach odysseus.offthegroundrunning.co.za as a custom domain only after the application hostname and Access policy are confirmed. DNS and custom-domain changes are intentionally separate from the initial code deployment.

## Operational safeguards

- Keep staging and production D1 IDs separate.
- Never use production D1 for local development or previews.
- Review every migration before merge; destructive migrations must not run automatically.
- Monitor Worker logs and D1 metrics in Cloudflare.
- Roll back Worker code only after checking schema compatibility. Worker rollback does not reverse D1 data changes.
