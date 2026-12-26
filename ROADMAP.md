# Bazaar Roadmap

Order matters; there are no dates. Tick the boxes as you go.

There are two tracks. The **app track** builds the product. The **AWS track** is done by hand and moves from one EC2 server to RDS, S3, CloudFront, ECS and automated deployments. Each AWS step needs something from the app track first, and the checkpoints below show where.

**Current phase:** Phase 5 (Polish and hardening) is complete (wishlist skipped). Next: the AWS track, starting with D1 EC2.

---

## App track

### Phase 0: Foundation

Goal: a working local setup and agent workflow before any feature.

- [x] `.opencode` agents, skills and commands finished and smoke-tested
- [x] `AGENTS.md` Commands section filled in
- [x] Django project in `server/`, with PostgreSQL settings read from environment variables
- [x] Custom user model created before the first migration (changing it later is painful)
- [x] Next.js project in `client/` with TypeScript, Tailwind, shadcn/ui, TanStack Query and Zustand
- [x] Docker Compose starts PostgreSQL, server and client locally
- [x] Test runners set up on both sides, with one passing test each
- [x] GitHub Actions runs lint and tests on pull requests
- [x] UI mockup saved in the repo and referenced by `frontend-engineer.md`

Done when: one command starts everything, and CI is green.

### Phase 1: Accounts, auth and roles

Goal: people can sign up, log in, and are limited by role.

- [x] Decide the role model and JWT storage (see Open decisions)
- [x] Register, login, token refresh and logout endpoints
- [x] `IsAuthenticated` as the default permission, plus role and ownership permission classes
- [x] Admin onboards sellers in the Django admin
- [x] Frontend: login and register pages, auth state, user menu, protected routes
- [x] Tests for each role: anonymous, buyer, seller, another seller, admin

Done when: a buyer can become a seller only through the admin, and the role tests pass.

### Phase 2: Catalog

Goal: sellers list products and buyers can browse them.

- [x] Categories and products (name, description, price, stock, images, seller)
- [x] Sellers create, edit and delete only their own products
- [x] Public product list and detail, with pagination, search and category filter
- [x] Image upload (local storage for now)
- [x] Frontend: home page (hero, category row, Top Picks), product list, product detail, search, "Become a Seller" page

Done when: a seller adds a product and a buyer finds it from the home page.

> **Checkpoint:** after this phase, start AWS step D1.

### Phase 3: Cart and checkout

Goal: buy products without ever selling the same last item twice.

- [x] Decide where the cart lives (see Open decisions)
- [x] `place_order` in one transaction with row locking (`checkout-concurrency` skill)
- [x] Orders and order items, with statuses
- [x] Concurrency test: the last item bought twice, run on PostgreSQL
- [x] Frontend: cart, checkout, order confirmation, order history
- [x] Wire the product card's Add button (currently a link to the product detail page) to the cart, so its accessible name matches the action
- [x] Run `/audit-checkout`

Done when: the concurrency test passes and the audit has no open findings.

### Phase 4: Seller tools

Goal: sellers can run their shop.

- [x] Inventory view with stock levels and low-stock marker
- [x] Update stock safely (same locking rules as checkout)
- [x] Orders received by a seller, with status updates
- [x] Purchase orders (confirm what this means first, see Open decisions)
- [x] Delivery Fee Configuration & History (Control Panel): admin-managed global delivery fee with optional free-delivery threshold, append-only history, checkout totals linked to the settings row used, storefront estimates read live settings
- [x] Seller dashboard overview (`GET /api/seller/overview/`) and vendor staff management (My Staff tab: add, edit permissions, remove; RBAC for `manage_products` and `manage_orders`)

Done when: a seller can see and manage everything they sell.

### Phase 5: Polish and hardening

- [x] Loading, error and empty states on every page
- [x] Responsive layout and an accessibility pass
- [x] Basic API throttling
- [x] Deferred catalog hardening: same-origin check on catalog writes, normalizing uploaded image filenames and cleaning up orphaned media files, and capping product description length
- [x] Run `/analyse` and `/review` over the whole project, then close the gaps
- [x] Update `README.md` to match what was built

---

## AWS track (manual)

Keep a short note for each step on what you did and what went wrong. It is the point of the project.

| Step | What | Needs first |
|---|---|---|
| D1 | **EC2.** Set a billing alert first. Run the app and PostgreSQL with Docker Compose on one server. Set up security groups and environment variables. | Phase 2 |
| D2 | **RDS.** Move PostgreSQL to RDS. Dump and restore the data, then point the app at it. | D1 |
| D3 | **S3.** Store product images in S3 instead of local disk. Use an IAM role or user with only the permissions it needs. | Image upload (Phase 2), D1 |
| D4 | **CloudFront.** Put it in front of S3 for images, and the frontend if it fits. | D3 |
| D5 | **ECS.** Run the containers on ECS from images in a registry. Decide the launch type then. | Stable Dockerfiles, D2 |
| D6 | **Automated deployments.** GitHub Actions builds, pushes and deploys. | Tests in CI (Phase 0), D5 |

Rules for every step: no secrets in the repo, least-privilege access, and remember to turn off or delete what you are not using.

> **Media note:** Django serves product images from `/media/` only when `DEBUG=1`. At D1 the server runs with `DEBUG=0`, so images need another local serving approach (for example nginx or WhiteNoise) or keep `DEBUG` on temporarily. S3 at D3 replaces local disk for good.

---

## Open decisions

Decide these before the phase that needs them.

- **Role model** (Phase 1): decided. Roles are flags on `accounts.User`: seller is `is_seller`, admin is `is_staff`; any authenticated user is a buyer. A seller can also add non-seller accounts as vendor staff (`VendorStaff`) with `manage_products` and/or `manage_orders` permissions; overview and staff management remain owner-only. See "Auth and roles" in `AGENTS.md`.
- **JWT storage in the browser** (Phase 1): decided. Tokens live only in httpOnly cookies (`access_token`, `refresh_token`), never in JavaScript-readable storage or response bodies. See "Auth and roles" in `AGENTS.md`.
- **Cart location** (Phase 3): decided. The cart lives in the browser in Zustand (persisted to `localStorage`); checkout sends only product ids and quantities, and the server recomputes every price and total inside the locked transaction.
- **Order statuses** (Phase 3): decided. `pending`, `confirmed`, `shipped`, `delivered`, `cancelled`. Checkout creates `pending` items; sellers progress their own `OrderItem`s through allowed transitions; `Order.status` is derived from the items (least advanced non-cancelled status, or `cancelled` when all are cancelled). Cancelling restores stock.
- **"Purchase orders"** (Phase 4): decided. In Bazaar a purchase order is a buyer's order seen from the seller's side; the seller orders view with status updates covers it. No separate model.
- **Payments** (Phase 3): decided. Cash on delivery only, so no payment gateway. The mockup's Razorpay line becomes "Secure Checkout · Cash on Delivery".

## Not now

Redis or other caching, a payment gateway, email or push notifications, and anything that needs new infrastructure beyond the AWS track. Add them only when a phase clearly needs them.

## Commands by phase

| Phase | Useful commands |
|---|---|
| 0 | `/analyse`, `/implement` |
| 1 to 4 | `/new-endpoint`, `/new-page`, `/implement`, `/test` |
| 3 | `/audit-checkout` |
| 5 | `/analyse`, `/review`, `/debug` |

---