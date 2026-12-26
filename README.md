# Bazaar

**Local markets. Online.**

Bazaar is a multi-vendor online marketplace where local sellers list products and nearby buyers shop from them. One account can both buy and sell. Sellers list products with prices, descriptions, images and stock, and checkout is built so the same last item is never sold twice.

![Bazaar Landing Page](<docs/landingpage.png>)

## Features

- Sign up and log in with JWT, with role-based access
- Sellers create and manage their own products, images and stock
- Browse by category, search, and view product details
- Cart and checkout that stays correct when many buyers order at once
- Buyer order history
- Seller received orders with status updates
- Seller inventory with a low-stock marker
- Admin-managed delivery fee with an optional free-delivery threshold and append-only history, with checkout totals linked to the settings row used and storefront estimates from live settings
- Admin onboarding of sellers through the Django admin

## Roles

| Role | Can do |
|---|---|
| Buyer | Browse products, build a cart, place and view their own orders |
| Seller | Everything a buyer can, plus manage their own products, stock and received orders |
| Admin | Onboard sellers and manage the platform through the Django admin |

> One account can be both buyer and seller. Only the admin is an admin.

## Tech stack

| Area | Technology |
|---|---|
| Frontend | Next.js, React, TypeScript, Tailwind CSS, shadcn/ui, Zustand, TanStack Query |
| Backend | Django, Django REST Framework, Django admin |
| Database | PostgreSQL (no Redis for now) |
| Auth | JWT with role-based access |
| Infrastructure | AWS, Docker, Docker Compose, GitHub Actions |

## Project structure

```
bazaar/
├── client/        Next.js frontend
├── server/        Django backend (API and admin)
├── infra/         AWS and deployment configuration (done by hand)
├── docs/          UI mockup and design files
├── .github/       GitHub Actions workflows (lint and tests on PRs)
├── .opencode/     AI agents, skills and commands (see below)
├── docker-compose.yml  Runs PostgreSQL, server and client locally
├── .env.example   Environment variables to copy into .env
├── AGENTS.md      Rules every AI agent follows
├── ROADMAP.md     Build and AWS plan
└── README.md
```

## Getting started

The whole project runs in containers. You only need Docker and Docker Compose.

```bash
# clone the repository
git clone https://github.com/0x404Arch/Bazaar
cd Bazaar

# create your local .env, then fill in SECRET_KEY and POSTGRES_PASSWORD
cp .env.example .env

# generate a value for each secret (run twice) and paste the values into .env
openssl rand -hex 32

# start PostgreSQL, the backend and the frontend
docker compose up -d

# database migrations run automatically when the server container starts

# create an admin user for the Django admin
docker compose exec server python manage.py createsuperuser
```

Database settings, `SECRET_KEY`, `DEBUG`, `ALLOWED_HOSTS` and `COOKIE_SECURE` come from environment variables. Other settings (throttle rates, JWT lifetimes, page size) live in `server/config/settings.py`. `docker-compose.yml` has no secret defaults: Compose refuses to start when `SECRET_KEY` or `POSTGRES_PASSWORD` is missing from `.env`. `DEBUG` defaults to `0` and `COOKIE_SECURE` defaults to `1`; `.env.example` sets the local-development values, which are not for production (production needs `DEBUG=0` and `COOKIE_SECURE=1`). Never commit `.env`.

If an existing local `postgres_data` volume was initialized with an old password, either run `docker compose down -v` once (local development data is disposable) or keep the old value as `POSTGRES_PASSWORD` in your `.env`.

An existing local `.env` that still has the old placeholder `SECRET_KEY=dev-insecure-secret-key-change-in-production` must be updated with a newly generated key; settings now reject it and the server will crash-loop otherwise.

- Backend: http://localhost:8000 (Django admin at http://localhost:8000/admin/)
- Frontend: http://localhost:3000
- PostgreSQL: `127.0.0.1:5432` on your machine only (the `server` container reaches it as host `db` on the Compose network)

The Django admin overview is available to superusers and summarizes orders, delivered revenue, customers, sellers and product stock. It includes date filters, 14-day charts, recent orders, top sellers and low-stock alerts; other staff accounts only see the models allowed by their permissions.

### Tests

```bash
# backend (runs against the PostgreSQL container)
docker compose exec server python manage.py test

# backend lint and format
docker compose exec server ruff check .
docker compose exec server ruff format --check .

# frontend (scripts defined in client/package.json)
docker compose exec client npm test
docker compose exec client npm run lint
docker compose exec client npm run typecheck
docker compose exec client npm run build
```

The workflow in `.github/workflows/ci.yml` runs the same checks plus a migration drift check (`makemigrations --check --dry-run`) on every pull request.

## Checkout and concurrency

When two buyers order the last item at the same moment, only one order may succeed. Checkout runs in a single database transaction. It locks the product rows, checks stock, decrements it and creates the order. PostgreSQL is required for this: SQLite ignores row locks, so development and tests run against the PostgreSQL container. A concurrency test that buys the last item twice guards this behavior.

## Rate limits and hardening

- Basic API throttling: anonymous 60 requests/min, authenticated users 120/min, login 10/min per submitted username, register 5/min per submitted username, and token refresh 30/min per refresh token. Counters live in per-process `LocMemCache` (no Redis) and are best-effort behind the Next.js proxy.
- Same-origin check on unsafe API writes: the `Origin` hostname must be in `ALLOWED_HOSTS` (no wildcards).
- Uploaded product images are stored as `products/<uuid>.<ext>`. Old image files are deleted when a product image is replaced or cleared, or when the product is deleted (on model saves and deletes, not raw bulk updates or crashes).
- Product descriptions are capped at 2000 characters.

## AWS learning path

The AWS steps are done by hand, one at a time:

1. **EC2**: run the app and PostgreSQL with Docker Compose on one server
2. **RDS**: move the database to a managed PostgreSQL instance
3. **S3**: store product images
4. **CloudFront**: serve images (and the frontend) through a CDN
5. **ECS**: run the containers on a managed service
6. **Automated deployments**: build, push and deploy with GitHub Actions

Each step and what it depends on is in [ROADMAP.md](ROADMAP.md).

## Working with AI agents

This repo is set up for [OpenCode](https://opencode.ai). The configuration lives in `.opencode/`.

- `AGENTS.md` holds the project rules every agent follows.
- **Agents** (`.opencode/agents/`): an orchestrator that delegates to explorer, oracle, programmer, frontend-engineer, tester and reviewer.
- **Skills** (`.opencode/skills/`): short, on-demand guides for checkout concurrency, DRF endpoints, role permissions and TanStack Query hooks.
- **Commands** (`.opencode/commands/`):

| Command | Use it to |
|---|---|
| `/implement <task>` | Build an approved feature or task |
| `/feature <feature>` | Build a feature end to end with the agent team |
| `/new-endpoint <endpoint>` | Add a REST API endpoint |
| `/new-page <page>` | Build a UI page or component |
| `/debug <bug>` | Reproduce, find the root cause and fix a bug |
| `/analyse [focus]` | Get a read-only status, gaps and risks report |
| `/review [target]` | Review current changes |
| `/test [scope]` | Run and extend tests |
| `/audit-checkout` | Audit checkout and stock code for race conditions |

Agents run commands through `docker compose`, and the exact commands are listed in `AGENTS.md`.

## Roadmap

The phase-by-phase plan, the AWS steps and the open decisions are in [ROADMAP.md](ROADMAP.md).

---