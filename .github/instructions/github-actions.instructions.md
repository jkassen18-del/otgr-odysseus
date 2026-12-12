---
applyTo: ".github/workflows/**/*.{yml,yaml}"
---

# GitHub Actions Workflow Rules

- Start with least-privilege permissions; keep workflow-level permissions read-only and grant extra scopes only to the job that requires them.
- Use pull_request for untrusted contributions. Never execute pull-request head code in a privileged pull_request_target or workflow_run context.
- Pass untrusted event data through environment variables; never interpolate it directly into shell scripts.
- Pin third-party actions to verified full commit SHAs for security-sensitive pipelines and let Dependabot maintain the pins.
- Set explicit timeout-minutes on every job and use concurrency groups to avoid redundant CI work.
- Cancel superseded CI runs, but do not cancel active deployments. Serialize deployments by environment.
- Do not expose secrets to fork pull requests. Prefer OIDC over long-lived cloud credentials.
- Build once and promote the same immutable artifact across environments; do not rebuild for production after staging validation.
- Keep build, test, security, release and deployment outcomes distinct and visible.
- Validate workflow syntax, expressions, permissions, triggers, artifact trust and rollback behaviour before merge.
