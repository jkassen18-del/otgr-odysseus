---
applyTo: "**/*.{test,spec}.{js,jsx,ts,tsx,py,go,cs,java}"
---

# Test File Rules

- Follow the existing test framework, naming, fixtures and directory conventions.
- Test observable behaviour rather than implementation details.
- Cover successful behaviour, invalid input, authorization boundaries and important failure paths.
- Add regression coverage for every fixed bug where practical.
- Keep tests deterministic: isolate external services, control time/randomness and clean up created state.
- Do not weaken or delete an assertion merely to make a failing test pass.
- Use focused tests during development, then run the project's full relevant suite.
- Never claim tests passed unless the command ran successfully; report skipped suites and environment limitations.
