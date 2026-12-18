---
description: Implement an approved Bazaar feature or task across backend and frontend
agent: orchestrator
---

Implement the following approved feature or task.

Task:
$ARGUMENTS

## Before starting

1. Check that the task is clear and approved: it is spelled out in this request, or a plan or decision from earlier in this conversation covers it.
2. If it contains a real design choice that nobody has decided yet, have oracle give a recommendation, then stop and ask me before implementing.
3. If the request is too vague to build, ask one question.

## How to run it

1. Have explorer map the affected code, if you do not already know it.
2. Route the work:
   - Backend (Django, DRF, PostgreSQL) goes to programmer.
   - UI (Next.js) goes to frontend-engineer, after the API contract exists.
   - If the task needs both, run programmer first and pass its API contract to frontend-engineer.
3. Tell the implementer which skills apply:
   - `drf-endpoint` for new or changed endpoints.
   - `rbac-permissions` for roles and ownership.
   - `checkout-concurrency` for stock, orders and checkout.
   - `tanstack-query-hook` for client data fetching.
4. Have tester write and run tests for the new behavior, then reviewer review the change.

## Rules

- Follow the existing structure and patterns of the codebase.
- Implement only what was asked. No unrelated refactors or extra features.
- Authorization is enforced on the server.
- Anything that changes stock or orders runs in one transaction with row locking.
- Keep views thin and UI components simple. Business logic does not belong in JSX.
- No new dependencies without a stated reason.
- No hardcoded secrets. Use environment variables.
- Do not change `infra/` or AWS configuration. Do not add Redis, background jobs or a payment gateway unless the task asks for it.
- Include tests with the feature.

## Validation

Use the commands from `AGENTS.md`.

1. Format the changed files.
2. Run the tests for the affected side (backend, frontend or both).
3. Run lint, and the type check or build where relevant.
4. If models changed, confirm the migration is included and looks right.
5. Fix any regression the change introduced.

If a needed command is not in `AGENTS.md`, say so instead of guessing.

## Expected output

- Summary of changes.
- Files created or modified.
- API contract, if the API changed.
- Design decisions.
- Tests executed and their real results.
- Known limitations.
- Remaining work.

Do not say a test passed unless it was actually run.
