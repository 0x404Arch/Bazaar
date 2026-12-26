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
- Infra: `docker-compose.yml` at the repo root, Dockerfiles in `server/` and `client/`, GitHub Actions in `.github/`. `infra/` is reserved for AWS and deployment configuration, set up manually by the developer.

## Auth and roles

- Roles are flags on `accounts.User`: buyer is any authenticated user, seller is `is_seller`, admin is `is_staff`. One account can be both buyer and seller. The admin onboards sellers by ticking `is_seller` in Django admin.
- Vendor staff: a seller can grant an existing non-seller account a `VendorStaff` membership (one per account) with `manage_products` and/or `manage_orders`. The membership's seller is the `seller` FK, and the account's effective `staff_permissions` appear in `/api/auth/me/` (empty for sellers, plain buyers and admins). Staff can use the seller product/inventory/order endpoints their permissions allow for that seller; `/api/seller/overview/` and `/api/seller/staff/` stay owner-only.
- Auth is JWT via `djangorestframework-simplejwt`. Access and refresh tokens live only in httpOnly cookies (`access_token`, `refresh_token`), `SameSite=Lax`, path `/`, and `Secure` when `COOKIE_SECURE=1` (production). No tokens in JavaScript-accessible storage or response bodies.
- The browser talks to Django through the same-origin Next.js `/api/:path*` rewrite proxy, which forwards the `Cookie` header. Because cookie auth replaces DRF's session/header auth, DRF's CSRF check does not apply; the guards are same-origin through the Next proxy, `SameSite=Lax`, and `Secure` in production.
- Authentication loads the user from the database per request, so admin role changes take effect immediately (tokens carry no role claims).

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

Run these from the repo root, after `docker compose up -d`.

- Backend tests: `docker compose exec server python manage.py test`
- Backend lint/format: `docker compose exec server ruff check .` and `docker compose exec server ruff format --check .` (format with `docker compose exec server ruff format .`)
- Backend migrations: `docker compose exec server python manage.py makemigrations` and `docker compose exec server python manage.py migrate`
- Frontend dev server: `docker compose up -d` (or `docker compose up client` for just the frontend)
- Frontend tests: `docker compose exec client npm test`
- Frontend lint / typecheck / build: `docker compose exec client npm run lint`, `docker compose exec client npm run typecheck`, `docker compose exec client npm run build`