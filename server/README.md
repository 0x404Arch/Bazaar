# Bazaar Server / Backend

The Django REST Framework backend for Bazaar. It provides authentication, the product catalog, seller inventory, buyer and seller order APIs, media uploads, and the Django admin.

## Stack

- Django 5.2
- Django REST Framework 3.18
- Simple JWT 5.5
- PostgreSQL 17
- Pillow for product images
- Ruff for linting and formatting

## Apps

| App | Responsibility |
|---|---|
| `accounts` | Custom user model, cookie JWT authentication, roles and registration |
| `catalog` | Categories, products, search and filtering, seller inventory |
| `orders` | Checkout, order snapshots, delivery settings and order status |
| `config` | Django settings, URL routing and the customized admin |

## Roles

The custom `accounts.User` model extends Django's `AbstractUser`.

- Any authenticated user is a buyer.
- `is_seller=True` grants seller permissions.
- `is_staff=True` grants Django admin access.
- Admins enable sellers by changing `is_seller` in Django admin.
- One account can be both a buyer and a seller.

Role changes take effect immediately because the server loads the user from the database for each request.

## API routes

All API routes are prefixed with `/api/`.

Interactive API documentation is available at [http://localhost:8000/api/schema/swagger-ui/](http://localhost:8000/api/schema/swagger-ui/).

| Route | Purpose |
|---|---|
| `/api/auth/register/` | Register an account |
| `/api/auth/login/` | Sign in and set JWT cookies |
| `/api/auth/refresh/` | Refresh the access cookie |
| `/api/auth/logout/` | Delete authentication cookies |
| `/api/auth/me/` | Get the current user |
| `/api/categories/` | List marketplace categories |
| `/api/categories/<id>/` | Retrieve one category |
| `/api/products/` | Browse or manage products |
| `/api/products/<id>/` | Retrieve, update or delete a product (owner seller) |
| `/api/products/mine/` | List the signed-in seller's products |
| `/api/products/<id>/stock/` | Update a seller product's stock |
| `/api/delivery-settings/` | Read public delivery pricing |
| `/api/orders/` | Create, list or retrieve the buyer's own orders |
| `/api/orders/<id>/` | Retrieve one of the buyer's own orders |
| `/api/seller/overview/` | Seller dashboard overview counts and aggregates (owner seller only) |
| `/api/seller/staff/` | List or add the owner's vendor staff |
| `/api/seller/staff/<id>/` | Update permissions for or remove one vendor staff member |
| `/api/seller/orders/` | List orders containing the seller's items; detail `<id>/status/` action updates status |
| `/api/seller/orders/<id>/status/` | Update a seller item's order status |

The Django admin is available at `/admin/`.

Uploaded product images are stored under generated names (`products/<uuid>.<ext>`), never the client filename. The extension comes from the detected image format (JPEG, PNG, GIF or WEBP). If the detected format is not one of those and the client filename extension is not `jpg`, `jpeg`, `png`, `gif` or `webp`, the stored name has no extension (`products/<uuid>`); when it is one of those, that extension is used as a fallback. Old image files are deleted when a product image is replaced or cleared, or when the product is deleted. Cleanup runs on model saves and deletes, so raw bulk updates/queries and a crash between commit and file deletion are not covered.

## Authentication

JWT access and refresh tokens are stored only in httpOnly cookies:

- `access_token`: 15-minute lifetime
- `refresh_token`: 7-day lifetime
- `SameSite=Lax`
- `Secure` when `COOKIE_SECURE=1`
- Available to both the frontend and Django through the root path

DRF authentication reads the access cookie. Public endpoints are explicitly configured to allow anonymous access.

The Next.js frontend proxies browser `/api/*` requests to this server through Docker's internal network, so Django receives the same-origin Cookie header.

## Roles

The custom `accounts.User` model extends Django's `AbstractUser`.

- Any authenticated user is a buyer.
- `is_seller=True` grants seller permissions.
- `is_staff=True` grants Django admin access.
- Admins enable sellers by changing `is_seller` in Django admin.
- One account can be both a buyer and a seller.
- A seller can add an existing non-seller account as vendor staff with `VendorStaff` (one membership per account) and a subset of `manage_products` and/or `manage_orders`. Staff can use the matching seller endpoints for their seller only; overview and staff management remain owner-only.
- `/api/auth/me/` includes `staff_permissions`, the effective permissions of the current vendor staff membership (empty for sellers, buyers without a membership and admins).

Role changes take effect immediately because the server loads the user from the database for each request.

## Rate limits

DRF throttles across scopes:

- `anon`: 60/min per DRF `get_ident` key (`X-Forwarded-For` if sent, else `REMOTE_ADDR`); best-effort and spoofable
- `user`: 120/min per authenticated user pk (best-effort)
- `register`: 5/min per submitted username
- `login`: 10/min per submitted username
- `refresh`: 30/min per refresh token cookie

`anon` is keyed by DRF's `get_ident`: the `X-Forwarded-For` header if present, otherwise `REMOTE_ADDR`. The Next.js proxy fills `X-Forwarded-For` with the browser address when absent but forwards a client-supplied one unchanged, so this is best-effort per forwarded IP, not a security boundary, and not one bucket shared by all anonymous visitors. `user` is keyed on the authenticated user's pk, not the IP. Register and login are keyed on the submitted username (trimmed, lowercased), and refresh on a hash of the refresh cookie, so one shared bucket does not lock out every user and spoofing `X-Forwarded-For` cannot bypass those limits. Login, register and refresh set their own `throttle_classes`, which replaces `DEFAULT_THROTTLE_CLASSES`, so they have no global ceiling beyond their per-username/per-token scopes; rotating usernames or tokens gets a fresh bucket. A trade-off is that 10 failed logins per minute can temporarily lock out a username. Requests with a missing, blank or non-string username share one bounded bucket instead of bypassing the limit, and a refresh request without the refresh cookie is not throttled. Counters live in per-process `LocMemCache`: they reset on restart and are not shared across workers. Tests use `DummyCache`.

## Same-origin writes

Unsafe API methods (anything except GET, HEAD and OPTIONS) require the `Origin` header's hostname to be listed in `ALLOWED_HOSTS`. List explicit hostnames only: `*` and leading-dot wildcards are not expanded by this check, and the browser-facing hostname must be included. Safe methods and requests with no `Origin` header pass.

## Checkout and stock

Checkout is designed to prevent overselling. `place_order()` runs in one database transaction:

1. Locks product rows in a stable ID order.
2. Verifies the requested stock is available.
3. Uses database prices, not client-supplied prices.
4. Applies the current delivery settings.
5. Creates the order and item snapshots.
6. Decrements stock.

Stock updates and seller status changes also use database transactions and row locks. PostgreSQL is required for this behavior; SQLite does not provide the required row-lock semantics.

Cancellation restores stock for cancelled items. Delivery settings are append-only, allowing each order to retain the exact fee configuration used at checkout.

## Development

Run the full stack from the repository root. Create a `.env` and fill in `SECRET_KEY` and `POSTGRES_PASSWORD` first (see the root [README.md](../README.md#getting-started); `openssl rand -hex 32` generates a value): Compose refuses to start without them.

```bash
docker compose up -d
```

PostgreSQL starts on `127.0.0.1:5432`, the backend on `http://localhost:8000`, and Django migrations run automatically when the server container starts.

Create an admin account:

```bash
docker compose exec server python manage.py createsuperuser
```

Run migrations manually after model changes:

```bash
docker compose exec server python manage.py makemigrations
docker compose exec server python manage.py migrate
```

## Environment variables

| Variable | Default |
|---|---|
| `SECRET_KEY` | Required; no default (`openssl rand -hex 32`) |
| `DEBUG` | `0` |
| `ALLOWED_HOSTS` | `localhost,127.0.0.1,server` |
| `POSTGRES_DB` | `bazaar` |
| `POSTGRES_USER` | `bazaar` |
| `POSTGRES_PASSWORD` | Required; no default (`openssl rand -hex 32`) |
| `POSTGRES_HOST` | `db` |
| `POSTGRES_PORT` | `5432` |
| `COOKIE_SECURE` | `1` in Compose; in `settings.py` with the variable unset, `0` when `DEBUG=1` and `1` otherwise |

These values are supplied by Docker Compose from the repository-root `.env`; `.env.example` holds the local-development values. `SECRET_KEY` and `POSTGRES_PASSWORD` have no default and Compose refuses to start without them. Never commit `.env`.

## Tests and quality checks

```bash
docker compose exec server python manage.py test
docker compose exec server ruff check .
docker compose exec server ruff format --check .
```

Format source files when needed:

```bash
docker compose exec server ruff format .
```

---