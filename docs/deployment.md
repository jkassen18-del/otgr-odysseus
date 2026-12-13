# Cloudflare deployment

Odysseus runs as a Cloudflare Worker and stores tenant data in Cloudflare D1. Staging and production use separate Worker names and separate D1 databases.

| Environment | Worker | D1 database | URL |
|---|---|---|---|
| Staging | odysseus-staging | odysseus-staging | https://staging-odysseus.offthegroundrunning.co.za |
| Production | odysseus-prod | odysseus-prod | https://odysseus.offthegroundrunning.co.za |

Both custom hostnames are configured as Cloudflare Worker custom domains in `wrangler.jsonc`.

## Release lifecycle

### 1. Pull request validation

Every pull request targeting `main` runs two independent required checks:

- **Build** — validates JavaScript and migration files, builds the Worker using the repository-pinned Wrangler version, and scans the source tree for accidentally committed credentials.
- **Test** — runs the Node.js test suite.

Configure branch protection or a repository ruleset for `main` to require both **Build** and **Test** status checks. Also enable **Require a pull request before merging** and disable direct pushes where practical. This repository workflow cannot enforce those repository-level settings by itself.

### 2. Post-merge validation and release

A push to `main` runs Build and Test again. Only after both jobs pass does the release job:

1. Determine the next patch version from the latest semantic-version GitHub release (the first release uses `package.json`'s version).
2. Create a version tag and GitHub release against the exact merged commit.
3. Generate release notes and attach a source archive.

A failed build or test does not create a release. Deployments always use a published release tag, not an arbitrary branch head.

### 3. Request a deployment

Open **GitHub → Actions → Deploy Odysseus → Run workflow**.

The dispatch form contains:

- **Environment:** `staging` or `production`.
- **Comment:** a required reason or change summary recorded in the deployment run summary.

Starting the workflow creates a GitHub deployment associated with the selected Environment. The workflow resolves the latest published release and waits at the Environment protection gate before executing deployment steps.

### 4. Review and approve

Configure GitHub Environments under **Settings → Environments**:

- Create an Environment named exactly `staging`.
- Create an Environment named exactly `production`.
- Add `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` as Environment secrets in both environments.
- Configure required reviewers for `production`. Add staging reviewers too if staging deployments should require approval.
- Prevent self-review for production where the repository's GitHub plan/settings support it.

When protection rules require approval, the run pauses and GitHub displays **Review deployments**. An authorised reviewer can approve or reject the selected target. A rejected or unapproved deployment does not run the migration or publish the Worker.

The Cloudflare API token should be dedicated to this deployment and scoped to the required account's Workers Scripts and D1 permissions. Never use a Global API Key.

### 5. Deployment execution

After approval, the workflow:

1. Checks out the latest published release tag.
2. Applies pending migrations to the selected environment's D1 database using Wrangler's remote migration command.
3. Deploys the Worker using the matching Wrangler environment.
4. Retries the environment's `/healthz` endpoint and fails if it cannot be reached.
5. Publishes the release tag, commit, requester, deployment comment and live URL in the GitHub Actions run summary. The GitHub deployment also links to the environment URL.

The deploy workflow is serialised per environment so two staging deployments or two production deployments cannot overlap. Staging and production may deploy independently.

## Cloudflare Access compatibility

For the existing OTGR workspace, keep the Cloudflare Access self-hosted application and allow policy during the migration. New users can use Odysseus email registration and password sign-in without joining the owner's Access tenant. Configure these Worker variables only when retaining Access compatibility:

- `ACCESS_TEAM_DOMAIN`: Cloudflare Zero Trust team domain, without the https scheme.
- `ACCESS_AUD`: Access application's audience tag.

The Worker validates the signed `Cf-Access-Jwt-Assertion` JWT, including signature, issuer, audience and expiry. It then resolves the verified email to an active Odysseus membership. Authenticated users without a workspace membership are denied. Do not remove this check or make tenant selection client-controlled.

## Database and migration safeguards

Each environment has a separate persistent D1 database. Migrations run before Worker publication and must remain backwards-compatible with the currently deployed code. Use expand/contract migrations for removals and renames.

- Never point staging at production D1 or use production D1 for local development.
- Review every migration before merge; destructive migrations must not run automatically.
- Normal deployments never seed, truncate, copy or replace workspace data.
- Worker rollback does not reverse D1 data changes. Verify schema compatibility before rolling back Worker code.
- Production migrations and deployments are executed only after the protected production Environment approval.

## Transactional email

Configure the following as Worker secrets/variables for each environment before enabling public registration:

- `RESEND_API_KEY` as a Worker secret.
- `AUTH_EMAIL_FROM` as a verified sender identity.
- `APP_BASE_URL` as the exact public origin for that environment; it is declared in `wrangler.jsonc`.

Do not deploy or test against live recipients until the sender domain's SPF/DKIM records and the Resend account are verified. Use an allowlisted test recipient in staging.
