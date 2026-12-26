# Bazaar Client / Frontend

The Next.js frontend for Bazaar, a multi-vendor marketplace for local markets. It provides the buyer storefront, account and order views, shopping cart and checkout, plus the seller product and inventory experience.

## Stack

- Next.js 16 App Router
- React 19 and TypeScript
- Tailwind CSS 4
- shadcn/ui and Radix UI
- Zustand for client-side state
- TanStack Query for server state
- Vitest and Testing Library

## Pages

| Route | Purpose |
|---|---|
| `/` | Marketplace landing page |
| `/products` | Product catalog |
| `/products/[id]` | Product details |
| `/cart` | Shopping cart |
| `/checkout` | Checkout |
| `/login` | Sign in |
| `/register` | Create an account |
| `/account` | Account overview |
| `/orders` | Buyer order history |
| `/orders/[id]` | Buyer order details |
| `/become-seller` | Seller onboarding page |
| `/seller/overview` | Seller dashboard overview (owner only) |
| `/seller/products` | Seller product management |
| `/seller/inventory` | Seller inventory |
| `/seller/orders` | Orders received by the seller |
| `/seller/staff` | Vendor staff and permissions (owner only) |
| `/about`, `/contact`, `/help` | Marketplace information pages |

## API and authentication

The browser uses same-origin `/api/*` requests. Next.js rewrites these requests to the Django server and forwards the httpOnly authentication cookies. During Docker Compose development, the rewrite target is `http://server:8000`; local frontend development outside Docker defaults to `http://localhost:8000`.

Configure the server target with:

```bash
API_INTERNAL_URL=http://server:8000
```

Product image requests under `/media/*` are also rewritten to Django. The frontend does not read or store JWT values in JavaScript-accessible storage.

## Project layout

```text
app/                  Next.js routes and layout
features/auth/        Authentication hooks, services and forms
features/cart/        Cart Zustand store
features/products/    Product client features
features/inventory/   Seller inventory features
features/orders/      Buyer and seller order features
features/seller/      Seller dashboard overview and staff management
shared/components/    Shared UI components
shared/hooks/         Shared React hooks
shared/lib/           API and utility helpers
public/               Static images and category assets
test/                 Vitest setup and render helpers
e2e/                  End-to-end test documentation
```

## Development

Run the full Bazaar stack from the repository root after creating `.env` from `.env.example` with `SECRET_KEY` and `POSTGRES_PASSWORD` filled in (see the root [README.md](../README.md#getting-started)):

```bash
docker compose up -d
```

Open [http://localhost:3000](http://localhost:3000). The Docker Compose `client` service runs `npm run dev`.

To run only this frontend:

```bash
cd client
npm install
npm run dev
```

The Docker and standalone development servers listen on port `3000`.

## Scripts

```bash
npm run dev       # Start Next.js development mode
npm run build     # Create a production build
npm run start     # Serve the production build
npm test          # Run Vitest once
npm run lint      # Run ESLint
npm run typecheck # Generate Next.js types and run TypeScript
```

Use Docker from the repository root for the same checks:

```bash
docker compose exec client npm test
docker compose exec client npm run lint
docker compose exec client npm run typecheck
docker compose exec client npm run build
```

---