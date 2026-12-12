---
name: engineering-workflow
description: Apply a disciplined AI-assisted software delivery loop for feature work, bug fixes and refactors: inspect, plan, implement, test, review and report. Use for non-trivial coding tasks across languages and frameworks.
---

# Engineering Workflow

Use this skill as the default delivery procedure for non-trivial changes. It complements, rather than replaces, the repository's existing specialist skills.

## 1. Discover

- Read root agent instructions and applicable scoped guidance.
- Inspect Git status, current branch, recent commits and relevant diffs.
- Identify the stack from manifests, lockfiles, source layout and existing CI.
- Find the owning module/package and trace the existing behaviour end to end.
- Search the existing `skills/` library before creating a new tool or procedure.

## 2. Plan

- Restate the desired outcome and observable acceptance criteria.
- Identify affected files, dependencies, API/data contracts and user-visible states.
- Consider normal, invalid, unauthorized, empty, timeout and failure paths.
- Choose the smallest design that fits existing architecture.
- Define verification commands from actual project scripts or CI.
- Ask before irreversible, externally visible, costly or production-impacting actions.

## 3. Implement

- Make one coherent change at a time.
- Preserve compatibility unless a breaking change is approved.
- Validate untrusted input at boundaries; enforce authorization server-side.
- Keep business logic separate from transport, persistence and presentation where the existing architecture allows.
- Add or update tests for behaviour, regressions and important failure paths.
- Avoid unrelated formatting churn, unnecessary dependencies and speculative refactors.

## 4. Verify

Run applicable checks in increasing cost order:

1. Formatting and static validation.
2. Focused unit tests.
3. Type checking and linting.
4. Integration and end-to-end tests.
5. Production build/package.
6. Security and dependency checks.

Do not run a command just because it is listed here; discover the real command for this repository. Record skipped checks and reasons. Never report a check as passing unless it ran and passed.

## 5. Review

- Inspect the complete diff and Git status.
- Check for secrets, generated artifacts, debug code, accidental scope and unsafe permissions.
- Verify migrations, configuration and deployment assumptions.
- Use the reviewer agent for significant changes.

## 6. Report

Summarise the implementation, files changed, tests and exact outcomes, risks, skipped checks and next actions. Clearly distinguish completed work from recommendations.
