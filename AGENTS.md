# Bazaar

Multi-vendor marketplace for local markets. Built as a project for learning AWS deployment.

## Product

- Three kinds of users: buyer, seller, admin.
- One account can both buy and sell. Sellers are onboarded by the admin. Only the admin is an admin.
- Sellers manage products (price, description, images, stock) and monitor inventory. Buyers create orders.
- Checkout must never oversell: the same last item cannot be sold twice.

## Stack

- Frontend (`client/`): Next.js, React, TypeScript, Tailwind CSS, Zustand, TanStack Query, shadcn/ui
- Backend (`server/`): Django, Django REST Framework, Django admin, PostgreSQL. No Redis for now.
- Auth: JWT with role-based access
- Infra (`infra/`): Docker, Docker Compose, GitHub Actions. AWS is set up manually by the developer.

## Rules for every agent

1. Write the simplest code that works, with the fewest lines. Anyone should be able to read it.
2. Do not add abstractions, layers or dependencies without a stated reason.
3. Do not guess. Check that a file, package, setting or API exists before using it. For version-specific APIs (Django, DRF, Next.js, etc.), check the docs for the installed version.
4. If you are unsure, say so. Never invent an answer.
5. Match the patterns already in the codebase.
6. Authorization is enforced on the server. Client-side role checks are only for UX.
7. Anything that changes stock or orders runs in one database transaction with row locking.
8. Secrets come from environment variables. Never commit them.
9. New behavior needs tests.
10. Never say tests, lint or build passed unless you ran them and saw the output.
11. Stay inside the task. No unrelated refactors.
12. Do not edit `infra/` or AWS configuration unless explicitly asked.

## Commands

Fill these in as the project is set up, so agents run the real commands instead of guessing.

- Backend tests: TODO
- Backend lint/format: TODO
- Frontend dev server: TODO
- Frontend tests: TODO
- Frontend lint / typecheck / build: TODO