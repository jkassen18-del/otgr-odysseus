# First workspace bootstrap

Odysseus does not expose public self-registration. After the first staging deployment and the initial D1 migration:

1. Configure Cloudflare Access for the staging Worker hostname.
2. Add the ACCESS_TEAM_DOMAIN and ACCESS_AUD Worker variables.
3. Copy scripts/bootstrap-workspace.sql.example to a temporary local file.
4. Replace every placeholder with generated UUIDs, the organization name/slug and the exact email identity that Cloudflare Access will assert.
5. Execute the completed SQL file against the staging database only.
6. Sign in through the Cloudflare Access application and verify the workspace loads.

Example command for staging:

    npx wrangler@4.135.0 d1 execute odysseus-staging --remote --file=./scripts/bootstrap-workspace.sql

Do not commit the completed bootstrap file. Keep the owner email under control of the organization. Repeat separately for production only after the staging identity and membership have been verified.

The initial release deliberately does not provide an unauthenticated setup route or a hidden administrator bypass.
