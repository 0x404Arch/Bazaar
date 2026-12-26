# Bazaar: Architecture and System Design

This document describes how Bazaar is built and how it will be deployed. The app track (Phases 0–5) is built, and this describes the design. Where the implementation differs, the code and [README.md](../README.md) / [ROADMAP.md](../ROADMAP.md) are authoritative. Decisions are recorded in [ROADMAP.md](../ROADMAP.md).

## 1. Goals and constraints

| Goal | How the design meets it |
|---|---|
| Never sell the last item twice | Checkout runs in one PostgreSQL transaction with row locks |
| Modular and maintainable | A modular monolith: a separate frontend and one Django backend split into small apps |
| Easy to test | Thin views, business rules in service functions, tests run against a real PostgreSQL container |
| Simple code, few lines | Standard Django, DRF and Next.js patterns. No extra layers or services without a reason |
| Learn AWS step by step | The same containers run locally and on AWS. Each AWS service is added one at a time |
| No Redis for now | Not needed at the current scale. PostgreSQL does the locking |

## 2. System context

Who uses the system and what it talks to.

```mermaid
flowchart LR
    buyer([Buyer])
    seller([Seller])
    staff([Vendor staff])
    admin([Admin])

    subgraph bazaar["Bazaar"]
        client["Next.js client"]
        api["Django REST API"]
        dadmin["Django admin"]
        db[("PostgreSQL")]
    end

    media[("Image storage")]

    buyer --> client
    seller --> client
    staff --> client
    admin --> dadmin
    client -->|"HTTPS JSON with JWT in httpOnly cookies"| api
    api --> db
    dadmin --> db
    api --> media
```

- Buyers and sellers use the same Next.js app. One account can be both.
- A seller can add an existing non-seller account as vendor staff with `manage_products` and/or `manage_orders`; staff use the same app and only the seller tools their permissions allow.
- The admin onboards sellers in the Django admin.
- The browser calls Django through the same-origin Next.js `/api/:path*` rewrite proxy, not directly. Auth tokens live in httpOnly cookies (`access_token`, `refresh_token`), never in response bodies or JavaScript-readable storage.
- Product images live on local disk at first and move to S3 later.

## 3. Runtime view (local, Docker Compose)

The whole project runs in containers. Service names are assumed to be `client`, `server` and `db`.

```mermaid
flowchart LR
    browser([Browser])

    subgraph compose["Docker Compose"]
        client["client<br/>Next.js"]
        server["server<br/>Django and DRF"]
        db[("db<br/>PostgreSQL")]
        vol[("Database volume")]
    end

    browser -->|"pages"| client
    browser -->|"API calls via same-origin /api/:path* proxy"| client
    client -->|"proxied API calls and server-side fetches by service name"| server
    server --> db
    db --- vol
```

| Service | Role | Notes |
|---|---|---|
| `client` | Serves the Next.js app | Server Components call the API over the Compose network. Browser code calls the same-origin Next.js `/api/:path*` proxy, which forwards to Django |
| `server` | Django REST API and the Django admin | No session state kept in the container; basic throttle counters are per-process in `LocMemCache`. Auth tokens live in httpOnly cookies |
| `db` | PostgreSQL | Data lives in a volume. Deleting the volume deletes the data |

## 4. Backend architecture

### Request path

Every API request passes the same layers, in this order.

```mermaid
flowchart TB
    req["HTTP request"] --> urls["URL router"]
    urls --> auth["JWT authentication"]
    auth --> perm["Permission classes<br/>role and ownership"]
    perm --> view["ViewSet<br/>thin"]
    view --> ser["Serializer<br/>validation and output shape"]
    view --> svc["Service functions<br/>business rules and transactions"]
    svc --> models["Models and ORM"]
    ser --> models
    models --> db[("PostgreSQL")]
```

### Django apps

```mermaid
flowchart LR
    orders --> catalog
    orders --> accounts
    catalog --> accounts
```

| App | Responsibility |
|---|---|
| `accounts` | Custom user model, seller flag, vendor staff membership and permissions, register, login and token endpoints |
| `catalog` | Categories, products, images, stock updates, search and filters |
| `orders` | Orders, order items, and the `place_order` checkout service |

Dependencies point one way only (`orders` knows about `catalog`, never the reverse). These apps are implemented in `server/` as `accounts`, `catalog` and `orders`, with project settings in `config`.

### Backend rules

- **Views stay thin.** Business rules live in model methods or small service functions, in one place.
- **Secure by default.** `IsAuthenticated` is the default permission. Public endpoints are marked explicitly.
- **Private lists are filtered in the queryset.** Object-level checks only cover detail routes.
- **Lists are paginated** and use `select_related` / `prefetch_related` to avoid N+1 queries.

## 5. Frontend architecture

```mermaid
flowchart TB
    pages["Pages and layouts<br/>Server Components by default"] --> ui["UI components<br/>shadcn/ui and Tailwind"]
    pages --> cc["Client Components<br/>interactivity only"]
    cc --> query["TanStack Query<br/>server data"]
    cc --> store["Zustand<br/>shared client state, such as the cart"]
    query --> fetchers["API functions<br/>plain fetch"]
    pages -->|"server-side fetch"| fetchers
    fetchers --> api["Django REST API"]
```

### Pages (planned, from the UI mockup)

| Page | Notes |
|---|---|
| Home | Hero, category row, Top Picks, search |
| Product list | Category filter, search, pagination |
| Product detail | Add to cart |
| Cart and checkout | Order confirmation |
| Orders | A buyer's history |
| Login and register | JWT sign-in |
| Become a seller | Entry point for the admin onboarding |
| Seller dashboard | `/seller/overview`, `/seller/products`, `/seller/inventory`, `/seller/orders`, `/seller/staff` (products/inventory need `manage_products`, orders needs `manage_orders`; overview and staff are owner-only) |

### Where state lives

| State | Where |
|---|---|
| Data from the API | TanStack Query (server data) or a Server Component fetch |
| Shared UI state (for example the cart) | Zustand |
| Form and component state | Local `useState` and React Hook Form |

Server data is never copied into Zustand.

## 6. Data model

```mermaid
erDiagram
    USER ||--o{ PRODUCT : sells
    CATEGORY ||--o{ PRODUCT : contains
    USER ||--o{ ORDER : places
    ORDER ||--|{ ORDER_ITEM : contains
    PRODUCT ||--o{ ORDER_ITEM : "ordered as"
    USER ||--o{ VENDOR_STAFF : "seller of"
    USER ||--o| VENDOR_STAFF : "is staff as"

    USER {
        int id PK
        bool is_seller
        bool is_staff
    }
    CATEGORY {
        int id PK
        string name
    }
    PRODUCT {
        int id PK
        int seller_id FK
        int category_id FK
        string name
        string description
        decimal price
        int stock
        string image
    }
    ORDER {
        int id PK
        int buyer_id FK
        string status
        datetime created_at
    }
    ORDER_ITEM {
        int id PK
        int order_id FK
        int product_id FK
        int quantity
        decimal price
    }
    VENDOR_STAFF {
        int id PK
        int seller_id FK
        int user_id FK
        json permissions
        datetime created_at
    }
```

- `is_seller` and `is_staff` are the role flags: any authenticated user is a buyer, `is_seller` marks a seller and `is_staff` marks an admin.
- `VENDOR_STAFF` grants one non-seller account (`user_id`, unique) a subset of `manage_products` and `manage_orders` for one seller (`seller_id`). The server checks the seller's permissions on each request; `/api/seller/overview/` and `/api/seller/staff/` are owner-only.
- `USER.staff_permissions` in `/api/auth/me/` exposes the effective vendor staff permissions for UI gating; it is derived from `VENDOR_STAFF` and is empty for sellers, plain buyers and admins.
- `stock` is a positive integer, so PostgreSQL rejects negative values even if the code has a bug.
- `ORDER_ITEM.price` copies the product price at purchase time, so later price changes do not alter past orders.
- Order statuses are `pending`, `confirmed`, `shipped`, `delivered` and `cancelled`; `Order.status` is derived from its items.

## 7. Key flows

### Authorization

```mermaid
flowchart TD
    r["Request"] --> a{"Valid JWT?"}
    a -- "No" --> pub{"Public endpoint?"}
    pub -- "Yes" --> ok["Allow"]
    pub -- "No" --> e401["401 Unauthorized"]
    a -- "Yes" --> role{"Role allowed?"}
    role -- "No" --> e403["403 Forbidden"]
    role -- "Yes" --> own{"Detail route on someone else's object?"}
    own -- "Yes" --> e403
    own -- "No" --> ok
```

The server is the only real check. The UI hides actions by role for convenience. Seller endpoints additionally allow a vendor staff member whose `VENDOR_STAFF` permissions include the action; overview and staff management also check seller ownership, so staff receive 403 there.

### Login

```mermaid
sequenceDiagram
    actor U as User
    participant C as Next.js client
    participant A as Django API
    participant D as PostgreSQL

    U->>C: Enter username and password
    C->>A: POST login through the Next.js proxy
    A->>D: Look up the user
    D-->>A: User record
    A-->>C: Set-Cookie headers for access_token and refresh_token
    Note over C,A: Both cookies are httpOnly; tokens never appear in the response body or JS-readable storage
    C->>A: Later requests with cookies forwarded by the proxy
    A-->>C: Data for that user and role
```

### Checkout with concurrent buyers

Two buyers order the last item at the same time. Only one succeeds.

```mermaid
sequenceDiagram
    actor A as Buyer A
    actor B as Buyer B
    participant API as Django API
    participant DB as PostgreSQL

    A->>API: Checkout
    B->>API: Checkout
    API->>DB: A begins and locks the product row
    Note over DB: A holds the row lock
    API->>DB: B begins and asks for the same lock
    Note over DB: B waits
    DB-->>API: A reads stock = 1
    API->>DB: A sets stock to 0, creates the order, commits
    Note over DB: Lock released
    DB-->>API: B reads stock = 0
    API->>DB: B rolls back
    API-->>A: Order confirmed
    API-->>B: Out of stock
```

Rules that make this safe:

- The whole checkout is one transaction (`transaction.atomic`).
- Rows are locked with `select_for_update()`, always in the same order (by id) to avoid deadlocks.
- Stock is checked after the lock is taken, never before.
- No payment or email calls happen while locks are held.
- This needs PostgreSQL. SQLite ignores row locks.

## 8. Deployment architecture

### Step 1: one EC2 server

The same containers as local development, on a single instance.

```mermaid
flowchart LR
    users([Users]) --> ec2

    subgraph ec2["EC2 instance"]
        client["client"]
        server["server"]
        db[("db")]
        disk[("Local disk<br/>images and data")]
    end

    server --> db
    server --> disk
```

### Target: managed services

The end state of the AWS track.

```mermaid
flowchart LR
    users([Users]) --> cf["CloudFront"]
    cf --> s3[("S3<br/>product images")]
    cf --> alb["Load balancer"]
    alb --> clientsvc

    subgraph ecs["ECS"]
        clientsvc["client service"]
        serversvc["server service"]
    end

    alb --> serversvc
    serversvc --> rds[("RDS PostgreSQL")]
    serversvc --> s3
    registry["Container registry"] -.-> ecs
```

The load balancer and registry are the usual choices for ECS. Confirm them when you reach that step. Whether CloudFront also fronts the frontend is optional.

### How each AWS step changes the system

| Step | Change | Needs first |
|---|---|---|
| D1 EC2 | Run the Compose stack on one server | Catalog working |
| D2 RDS | Replace the `db` container with managed PostgreSQL | D1 |
| D3 S3 | Move product images from local disk to S3 | Image upload, D1 |
| D4 CloudFront | Serve images through a CDN | D3 |
| D5 ECS | Run the `client` and `server` containers as services | Stable Dockerfiles, D2 |
| D6 Automation | GitHub Actions builds and deploys | Tests in CI, D5 |

### CI/CD pipeline (target)

```mermaid
flowchart LR
    pr["Pull request"] --> lint["Lint and type check"]
    lint --> test["Tests<br/>against PostgreSQL"]
    test --> merge["Merge to main"]
    merge --> build["Build images"]
    build --> push["Push to registry"]
    push --> deploy["Deploy to ECS"]
```

Lint and tests come first, in Phase 0. Build, push and deploy are added in step D6.

## 9. Design decisions

| Decision | Why | Revisit when |
|---|---|---|
| Separate Next.js and Django | Each scales and deploys on its own | Never needed for this size |
| Modular monolith, not microservices | One database transaction is the simplest way to make checkout correct | A module needs to scale separately |
| Row locking in PostgreSQL, not Redis | The data and the lock live in the same place | Contention shows up in measurements |
| Stateless API with JWT; basic throttle counters in per-process `LocMemCache` (no Redis) | Any container can serve any request | Sessions or revocation are needed |
| Images in object storage (S3) | Containers are disposable. Local disk does not work with more than one server container | Before running two `server` containers |
| Same containers everywhere | What runs locally is what runs on AWS | Never |
| AWS set up by hand | The goal is to learn each service | After the learning goals are met |

### Not now

Redis or other caching, background job queues, a payment gateway, email notifications, and multi-region setups. Add them only when a phase needs them.

## 10. Testing strategy

| Layer | What is tested | How |
|---|---|---|
| Backend API | Each endpoint for success, 401, 403, other seller's object and invalid data | DRF `APITestCase` |
| Backend rules | Services and permissions, per role | Django tests against the PostgreSQL container |
| Concurrency | The last item bought twice at once | `TransactionTestCase` with threads |
| Frontend | Components, forms, loading and error states | The runner configured in `client/` |

## 11. Open decisions

All decisions are made. See the "Open decisions" section of [ROADMAP.md](../ROADMAP.md).

---