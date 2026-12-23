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

| Route | Purpose |
|---|---|
| `/api/auth/register/` | Register an account |
| `/api/auth/login/` | Sign in and set JWT cookies |
| `/api/auth/refresh/` | Refresh the access cookie |
| `/api/auth/logout/` | Delete authentication cookies |
| `/api/auth/me/` | Get the current user |
| `/api/categories/` | List marketplace categories |
| `/api/products/` | Browse or manage products |
| `/api/products/mine/` | List the signed-in seller's products |
| `/api/products/<id>/stock/` | Update a seller product's stock |
| `/api/delivery-settings/` | Read public delivery pricing |
| `/api/orders/` | Create or list the buyer's orders |
| `/api/orders/<id>/` | Retrieve one of the buyer's orders |
| `/api/seller/orders/` | List orders containing the seller's items |
| `/api/seller/orders/<id>/status/` | Update a seller item's order status |

The Django admin is available at `/admin/`.

## Authentication

JWT access and refresh tokens are stored only in httpOnly cookies:

- `access_token`: 15-minute lifetime
- `refresh_token`: 7-day lifetime
- `SameSite=Lax`
- `Secure` when `COOKIE_SECURE=1`
- Available to both the frontend and Django through the root path

DRF authentication reads the access cookie. Public endpoints are explicitly configured to allow anonymous access.

The Next.js frontend proxies browser `/api/*` requests to this server through Docker's internal network, so Django receives the same-origin Cookie header.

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

Run the full stack from the repository root:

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

| Variable | Development default |
|---|---|
| `SECRET_KEY` | Development-only insecure key |
| `DEBUG` | `1` |
| `ALLOWED_HOSTS` | `localhost,127.0.0.1,server` |
| `POSTGRES_DB` | `bazaar` |
| `POSTGRES_USER` | `bazaar` |
| `POSTGRES_PASSWORD` | `bazaar` |
| `POSTGRES_HOST` | `db` |
| `POSTGRES_PORT` | `5432` |
| `COOKIE_SECURE` | `0` |

These values are supplied by Docker Compose with development defaults. Override them through a repository-root `.env` for local configuration; never commit secrets.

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