---
description: Investigate and fix a Bazaar bug or unexpected behavior
agent: orchestrator
---

Investigate the following bug or unexpected behavior.

Bug report:
$ARGUMENTS

If the report is too vague to start (no clear symptom, page or endpoint), ask one question before starting.

## How to run it

1. Have explorer find the affected code and trace the flow. For a bug that crosses `client/` and `server/`, trace the API call between them.
2. Have tester reproduce it with a failing test. If it cannot be reproduced, say so. Do not guess at a cause.
3. Find the root cause. Consult oracle only if the cause is a design problem rather than a code mistake. If the fix needs a design change, stop and ask me before implementing.
4. Send the fix to programmer (backend) or frontend-engineer (UI). Give them the root cause and the failing test.
5. Have tester re-run the tests, then reviewer review the fix.

If the bug involves stock, orders or checkout, use the `checkout-concurrency` skill. If it involves who can see or change something, use `rbac-permissions`.

## Investigation

Determine:

- Expected behavior.
- Actual behavior.
- Reproduction steps.
- Relevant logs and error messages.
- Affected files and functions.
- Root cause.
- When the issue occurs, and when it does not.
- Side effects the fix could have.

## Fix guidelines

- Fix the root cause, not the symptom.
- Make the smallest correct change. No unrelated refactoring.
- Keep existing behavior outside the affected area unchanged.
- Add a regression test that fails before the fix and passes after it.
- Do not add dependencies.
- Do not delete or reset the database or its data to work around a bug.

## Validation

Use the commands from `AGENTS.md`.

1. Run the new regression test, then the rest of the tests for the affected side (backend, frontend or both).
2. Run lint, and the type check or build where relevant.
3. Confirm the original problem is gone.

If a needed command is not in `AGENTS.md`, say so instead of guessing.

## Expected output

- Root cause.
- Files affected.
- Fix implemented.
- Regression test added.
- Validation: commands run and their real results.
- Remaining risks.

Do not say the bug is fixed unless the original behavior was verified. If it was not, say what was and was not checked.
