---
description: Read-only analysis of the Bazaar codebase (status, gaps, risks, next steps)
agent: orchestrator
---

Perform a read-only analysis of the Bazaar project.

Focus: $ARGUMENTS

If no focus is given, analyze the whole project.

## How to run it

1. Have explorer investigate `server/` and `client/`. Run them in parallel, since explorer is read-only. Read `infra/` files only to understand them.
2. Compare what exists against the goals in `README.md` and the rules in `AGENTS.md`.
3. Consult oracle only if you find a real architectural question.
4. Use reviewer for a security and maintainability pass, only on code that already exists.
5. Combine the reports into one answer.

## Analyze

- **Structure:** what exists in `client/`, `server/` and `infra/`, and which folders are still empty.
- **Backend:** Django apps, models, migrations, DRF serializers, views and routes, and settings (database, environment variables).
- **Auth and roles:** JWT setup, buyer / seller / admin handling, ownership checks.
- **Stock and checkout:** how stock changes are handled, and whether transactions and row locking are used (see the `checkout-concurrency` skill).
- **Frontend:** Next.js routes and components, state (Zustand, TanStack Query), API calls, and how closely the pages match the UI mockup.
- **Docker, Compose and CI:** configuration and environment setup.
- **Tests:** what exists and what is missing.
- **Security and maintainability concerns.**

## Constraints

- Do not modify, create or delete files.
- Run only read-only commands (listing, searching, `git status`, `git diff`, `git log`). No installs, migrations, builds or containers.
- Do not start implementation.
- Do not assume a library or API supports something without checking the installed version.
- If something does not exist, say "not found". Do not invent implementation details.

## Expected output

1. Current status: what is built and what is empty.
2. Existing architecture, as found in the code, not as planned.
3. Missing components.
4. Gaps against `README.md` and `AGENTS.md`.
5. Risks and unresolved decisions (for example, how roles are modeled or where the JWT is stored).
6. Recommended implementation order.
7. Suggested next command, chosen from `/new-endpoint`, `/new-page`, `/feature` and `/audit-checkout`, with a ready-to-run example.

Keep every finding specific to the actual repository.
