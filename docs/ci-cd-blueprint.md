# CI/CD Blueprint for New Projects

This is a reusable design, not a universal executable build. A template cannot safely guess the build system, commands, test services, artifact format or deployment provider of a repository created from it.

## Recommended delivery path

1. Pull request validation: install from the committed lockfile, format/lint, type-check, unit/integration tests, build, dependency review and static security checks.
2. Merge to the default branch: repeat required checks on the merge commit; build once and create an immutable artifact.
3. Release: generate release notes and version/tag from the project's chosen versioning policy; attach checksums, SBOM and provenance where applicable.
4. Deploy: promote the same artifact to staging, run smoke/health checks, then require a protected environment approval for production.
5. After deploy: verify health, publish deployment metadata and keep a documented rollback/roll-forward path.

Do not rebuild separately for each environment. Promote the exact artifact that passed validation.

## GitHub Free runner capacity

GitHub documents up to 20 concurrent standard GitHub-hosted jobs for GitHub Free, with a separate 5-job macOS cap. This is an account-level ceiling, not a target every workflow should consume. A workflow cannot raise the plan limit. GitHub Free currently includes $12 USD of monthly compute usage for eligible private/internal standard-runner usage, 500 MB shared artifact/package storage and 10 GB cache storage per repository. Standard hosted runners in public repositories are free.

Use the matrix strategy setting max-parallel: 20 only when a project genuinely needs that many independent jobs. It limits parallel jobs from that matrix; it does not reserve or guarantee all account slots. Start with a small matrix and increase parallelism only when the extra coverage is useful.

Use concurrency groups to cancel superseded pull-request checks. Never cancel an in-progress deployment; serialize deployments per environment instead.

## Parallel test sharding

Use the reusable workflow and duration-balanced planner in
[Test Sharding](test-sharding.md) when a project's test suite benefits from
parallel execution. Start with a small shard count, cap `max-parallel`, and
avoid multiplying shard, OS and runtime dimensions without a clear coverage
reason. See that guide for static, runner-native and historical-duration
strategies, retry limits, artifact handling and local planner tests.

## Keep usage efficient

- Prefer Linux runners unless Windows/macOS validation is required.
- Cache package-manager downloads using lockfile-based keys; do not cache build outputs blindly.
- Avoid running the same expensive suite on every push and pull-request event.
- Use path filters in monorepos and run only affected packages where correctness permits.
- Set explicit job timeouts and avoid unnecessary matrix combinations.
- Upload only useful artifacts and keep retention short for temporary CI output.
- Run scheduled deep scans separately from fast PR gates when appropriate.
- Check current account usage and billing settings before enabling large matrices or repeated workflows.

## Security baseline

- Set repository Actions default token permissions to read-only.
- Grant additional permissions per job, not globally.
- Pin third-party actions to verified full commit SHAs in high-assurance workflows.
- Use OIDC for supported cloud deployments instead of long-lived cloud keys.
- Protect production with GitHub Environments and required reviewers where available.
- Never use pull_request_target to check out and execute untrusted pull-request code.
- Treat build artifacts from untrusted workflows as untrusted input.

## Project-specific implementation checklist

Before enabling a build/deploy workflow, identify and document the runtime/version, package manager and lockfile, install/lint/typecheck/test/build commands, test services, artifact digest, scanners, release strategy, deployment targets, environment secrets/permissions, smoke checks, rollback strategy and migration order.

Then create a workflow that runs the same commands developers use locally. Keep generic template validation separate from application build and release pipelines.