# Cloudflare deployment

Odysseus runs as a Cloudflare Worker and stores tenant data in Cloudflare D1. Staging and production use separate D1 databases and separate Worker names.

| Environment | Worker | D1 database | Deployment |
|---|---|---|---|
| Local | odysseus-dev | local D1 emulator | Local development |
| Staging | odysseus-staging | odysseus-staging | `https://staging-odysseus.offthegroundrunning.co.za` |
| Production | odysseus-prod | odysseus-prod | `https://odysseus.offthegroundrunning.co.za` |

Both custom hostnames are configured as Cloudflare Worker custom domains in `wrangler.jsonc`. Each environment has its own Worker and D1 database.

## GitHub configuration

Create these repository Actions secrets:

- CLOUDFLARE_API_TOKEN: dedicated token scoped to Workers Scripts edit and D1 edit for this account.
- CLOUDFLARE_ACCOUNT_ID: Cloudflare account identifier.

Do not use a Global API Key. Do not commit either value. Protect the production GitHub Environment and require an independent reviewer where available.

The deployment workflow applies pending D1 migrations before publishing the Worker. Migrations must remain backwards-compatible with the currently deployed code. Use expand/contract migrations for removals and renames.

## Cloudflare Access (compatibility path)

For the existing OTGR workspace, keep the Cloudflare Access self-hosted application and allow policy during the migration. New users can use Odysseus email registration and password sign-in without joining the owner's Access tenant. Configure these Worker variables only when retaining Access compatibility:

- ACCESS_TEAM_DOMAIN: Cloudflare Zero Trust team domain, without the https scheme.
- ACCESS_AUD: Access application's audience tag.

The Worker validates the signed Cf-Access-Jwt-Assertion JWT, including signature, issuer, audience and expiry. It then resolves the verified email to an active Odysseus membership. Authenticated users without a workspace membership are denied. Do not remove this check or make tenant selection client-controlled.

For the existing OTGR workspace only, bootstrap or preserve its organization, user and owner membership using parameterized SQL through the D1 console or a controlled admin process. Use UUIDs and the exact email asserted by Cloudflare Access. New organizations should use the verified public registration flow; do not create an alternate SQL bootstrap for ordinary customers.

## First deployment

1. Add the GitHub secrets above to both GitHub Environments.
2. Retain the Cloudflare Access application and its `ACCESS_TEAM_DOMAIN` / `ACCESS_AUD` variables only for the existing OTGR compatibility path. New standalone accounts authenticate directly with Odysseus sessions.
3. Merge changes to `main`. Pull requests run build and test checks; a successful post-merge validation creates the next numbered release.
4. Start **Deploy to staging** manually from GitHub Actions. It selects the latest numbered release, pauses for the protected staging Environment review, then deploys after approval.
5. Verify `https://staging-odysseus.offthegroundrunning.co.za` and complete the first-workspace bootstrap against the staging database.
6. After staging validation, start **Deploy to production** manually. Review and approve the protected production Environment before it deploys the latest numbered release.

Health endpoint: `/healthz`. It returns service status only and is used by each deployment workflow to verify the actual custom hostname.

## Data and first-time setup

Each environment receives schema migrations before its Worker is deployed. Migrations create application tables; they do not insert demo records. Staging and production D1 databases are separate and persistent. Normal deployments never seed, truncate, copy, or replace workspace data. Create the initial organization, owner identity and membership using the controlled bootstrap procedure in [First Workspace Bootstrap](first-workspace.md). After that, create and manage real customers and tickets in the application.

The custom domains are declared as Cloudflare Worker custom domains in `wrangler.jsonc`; Wrangler provisions or updates the associated Cloudflare DNS/custom-domain configuration during deployment. Ensure the zone `offthegroundrunning.co.za` is active in the configured Cloudflare account.

## Operational safeguards

- Keep staging and production D1 IDs separate.
- Never use production D1 for local development or previews.
- Review every migration before merge; destructive migrations must not run automatically.
- Monitor Worker logs and D1 metrics in Cloudflare.
- Roll back Worker code only after checking schema compatibility. Worker rollback does not reverse D1 data changes.


## Transactional email\n\nConfigure the following for each Worker environment before enabling public registration:\n\n- `RESEND_API_KEY` as a Worker secret.\n- `AUTH_EMAIL_FROM` as a verified sender identity (for example, an address on your authenticated sending subdomain).\n- `APP_BASE_URL` as the exact public origin for that environment; it is declared in `wrangler.jsonc`.\n\nThe application sends email verification through Resend with a bounded request timeout. Do not deploy or test against live recipients until the sender domain's SPF/DKIM records and the Resend account are verified. Use an allowlisted test recipient in staging.\n