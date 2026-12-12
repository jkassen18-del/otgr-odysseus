# Parallel test sharding

The template provides a language-agnostic reusable workflow at
`.github/workflows/reusable-test-shards.yml` and a deterministic Python planner
at `scripts/sharding/plan_shards.py`. The reusable workflow does not install a
runtime or guess a test framework: the calling workflow owns setup and passes
the test command used by the project.

## Call it from a project workflow

Create a caller workflow after adding the project's normal setup/install steps.
A reusable workflow runs as a separate workflow job, so put setup steps in the
reusable workflow only when you deliberately extend it for that project's stack.
For most projects, use the example below as a starting point and add a
project-specific reusable workflow or composite action for setup.

```yaml
name: Tests

on:
  pull_request:
  push:
    branches: [main]

permissions:
  contents: read

jobs:
  test:
    uses: ./.github/workflows/reusable-test-shards.yml
    with:
      shard-count: 4
      max-parallel: 4
      setup-command: "npm ci"
      # Replace with the command and shard syntax supported by your test runner.
      # {shard} and {total} are 1-based; {tests} is a shell-escaped list of targets.
      test-command: "npm test -- --shard={shard}/{total}"
      timeout-minutes: 20
      retries: 1
```

The example command is illustrative, not a universal npm flag. Verify the
runner's native sharding syntax before using it. A test runner that accepts
explicit file arguments can instead use a command such as
`pytest {tests}`, with `test-files` supplied as a JSON array.

## Static and duration-balanced planning

- **Static/equal-count:** provide `test-files` as a JSON array and omit
  `durations-file`. Targets are distributed deterministically by estimated
  duration when history exists, otherwise equally weighted.
- **Historical balancing:** provide `durations-file` containing a JSON object
  from test target to duration in seconds. The planner uses longest-processing-
  time-first bin packing to reduce the slowest shard's expected runtime.
- **Runner-native sharding:** omit `test-files` and use `{shard}` /
  `{total}` in `test-command`; the test runner partitions its own suite.
  This is often the simplest option when the framework supports reliable native
  sharding.

Example duration file:

```json
{
  "tests/unit/auth.test.ts": 18.2,
  "tests/unit/billing.test.ts": 11.7,
  "tests/integration/api.test.ts": 42.1
}
```

The planner is deterministic and requires no external service. Update the
duration file from CI timing data when practical; stale or missing timings
reduce balancing quality. It does not collect timings automatically.

## Inputs and behaviour

| Input | Default | Purpose |
|---|---:|---|
| `shard-count` | 4 | Number of shards in the matrix |
| `max-parallel` | 4 | Maximum concurrent shard jobs in this workflow |
| `setup-command` | empty | Optional per-shard install or test-environment setup command |
| `test-command` | required | Project command; supports `{shard}`, `{total}`, `{tests}` |
| `test-files` | `[]` | JSON array of targets to distribute |
| `durations-file` | empty | Optional historical duration JSON |
| `working-directory` | `.` | Test command working directory |
| `artifact-path` | empty | Optional report/coverage path to upload per shard |
| `aggregate-setup-command` | empty | Optional install command for merge/report tooling |
| `aggregate-command` | empty | Optional command to merge reports/coverage after artifacts download |
| `runner` | `ubuntu-latest` | Hosted runner label |
| `timeout-minutes` | 20 | Per-shard timeout |
| `retries` | 0 | Additional attempts after failure (bounded 0–3 recommended) |

The workflow sets `fail-fast: false` so every shard can report its outcome.
Each shard can upload a separate artifact. The aggregate job downloads reports
and fails the reusable workflow if any shard fails. Coverage formats differ by
language, so the workflow exposes optional `aggregate-setup-command` and
`aggregate-command` inputs plus `SHARD_ARTIFACTS_DIR` for a project-specific
merge tool rather than pretending a generic merge is safe. The aggregation job
checks out the caller repository before running those commands.

Retries can hide flaky tests if overused. Keep them low, retain the original
failure output in logs, and track flaky tests instead of treating retries as a
fix. A timeout still applies to each shard attempt.

## Choosing shard counts and concurrency

Start with 2–4 shards for a small suite, 4–8 for a medium suite, and increase
only when measured wall-clock time improves. These are starting points, not
rules. Set `max-parallel` below the account's practical runner capacity when
other workflows need capacity. Matrix jobs multiply across dimensions: 8 shards
across 3 operating systems creates 24 jobs, not 8. A caller can add an OS or
runtime matrix around the reusable-workflow job and pass the selected runner
through its `runner` input; each combination then runs the full shard plan.
Avoid multiplying OS/runtime matrices unless that coverage is required.

A matrix's `max-parallel` limits only that matrix; it does not reserve runner
slots or guarantee account-wide capacity. Use workflow-level concurrency to
cancel superseded pull-request runs, but serialize deployments separately and
never cancel an active production deployment. Keep job timeouts and artifact
retention short enough for the suite.

## Local planner tests

Run:

```sh
python3 -m unittest discover -s scripts/sharding -p 'test_*.py'
python3 scripts/sharding/plan_shards.py --shards 4 --tests-json '["tests/a.py","tests/b.py"]'
```

The planner accepts test targets as opaque strings. Your test command must
understand the resulting `{tests}` arguments; paths containing spaces are
shell-escaped for Bash. Use runner-native sharding when the framework has a
better-supported mechanism.
