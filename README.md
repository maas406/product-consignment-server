# Product Consignment Server

REST API backend for a **Product Consignment Management** system. Built with **Bun / Node.js**, **Express 5**, **TypeScript**, **Prisma ORM**, and **PostgreSQL**.

Consignors list products and dispatch consignment batches to consignees. Consignees accept/reject stock, request returns, and settle sales in cash. The server tracks consignments, payments, returns, stock movements, notifications, reports, and audit activity, and can also serve a prebuilt frontend SPA.

---

## Features

- **JWT authentication & role-based access control** with two roles: `CONSIGNOR` and `CONSIGNEE`.
- **Consignment workflow** with guarded status transitions: `REQUESTED` → `ACCEPTED` / `REJECTED` → `COMPLETED`.
- **Bidirectional consignment requests** — consignees can request stock, consignors can dispatch it.
- **Cash payment recording** — only consignors can record payments received from a consignee; balances and payment status are derived automatically.
- **Product returns** — either party can request returns; consignors approve/reject/complete them, and approved returns restock inventory with a `StockMovement` audit entry inside a transaction.
- **Inventory management** — stock overview, movement history, and manual stock adjustments for consignors.
- **Products & categories** — catalog with search, filters, pagination, primary image uploads (max 5 MB, jpg/jpeg/png/webp).
- **Reports** — role-aware dashboard metrics, consignment reports, and payment reports.
- **Notifications & activity logs** — per-user notifications and a paginated audit trail.
- **Security & validation** — Helmet, CORS, Zod request validation, bcrypt password hashing, centralized error handling, Winston logging.
- **Static SPA serving** — optionally serves a built frontend from `public/` (or `CLIENT_DIST_DIR`) with non-API fallback to `index.html`.

---

## Tech Stack

| Area | Technology |
| --- | --- |
| Runtime | Bun (also runs on Node.js) |
| Framework | Express 5 |
| Language | TypeScript |
| Database | PostgreSQL |
| ORM | Prisma v6 |
| Auth | jsonwebtoken, bcryptjs |
| Validation | Zod |
| Uploads | Multer |
| Logging/Security | Winston, Morgan, Helmet, CORS |

---

## Requirements

- [Bun](https://bun.sh/) (recommended) or Node.js 20+
- PostgreSQL 14+ (or Docker)

---

## Getting Started

### 1. Install dependencies

```bash
bun install
# or
npm install
```

### 2. Configure environment

Create a `.env` file in the project root (see [Environment Variables](#environment-variables)):

```env
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/p-consignment"
JWT_SECRET="change-me-in-production"
```

The database is available via Docker Compose (Postgres 16 on port 5432):

```bash
docker compose up -d db
```

### 3. Generate the Prisma client and sync the schema

```bash
bun run prisma:generate
bun run prisma:push
```

For production, use migrations instead of `db push`:

```bash
bunx prisma migrate deploy
```

### 4. Seed demo data (optional)

```bash
bun run db:seed
```

Creates two demo users (password `Admin@123` for both):

| Role | Email |
| --- | --- |
| Consignor | `consignor@demo.com` |
| Consignee | `consignee@demo.com` |

It also creates a `Fashion` category, a demo product (`WATCH-001`), and one requested consignment (`CSG-1001`).

### 5. Run the server

```bash
bun run dev
```

The API starts on `http://localhost:3000` (configurable via `PORT`) and exposes `GET /healthz`.

### Production build

```bash
bun run build
bun run start
```

`bun run build` compiles TypeScript to `dist/`; `bun run start` runs `dist/index.js`.

---

## Environment Variables

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `DATABASE_URL` | Yes | local Postgres URL | PostgreSQL connection string |
| `JWT_SECRET` | Recommended | dev fallback | Secret used to sign JWTs |
| `JWT_EXPIRES_IN` | No | `7d` | JWT expiry duration |
| `PORT` | No | `3000` | HTTP port |
| `NODE_ENV` | No | `development` | Runtime environment |
| `CLIENT_DIST_DIR` | No | `public` | Directory containing the built frontend SPA |

`.env.local` is also loaded and overrides `.env` values. Never commit real secrets.

---

## Available Scripts

| Script | Description |
| --- | --- |
| `bun run dev` | Start in watch mode (`src/index.ts`) |
| `bun run build` | Compile TypeScript to `dist/` |
| `bun run start` | Run the compiled server |
| `bun run prisma:generate` | Generate the Prisma client |
| `bun run prisma:push` | Push the schema to the database |
| `bun run db:seed` | Seed demo data (`prisma/seed.ts`) |

---

## Project Structure

```text
.
├── prisma/
│   ├── schema.prisma          # Data model (User, Product, Consignment, Payment, Return, ...)
│   ├── migrations/            # SQL migrations
│   └── seed.ts                # Demo data seeder
├── public/                    # Prebuilt frontend SPA (served if present)
├── uploads/                   # Uploaded product images (served at /uploads)
├── src/
│   ├── config/                # env, Prisma client, Winston logger
│   ├── controllers/           # HTTP handlers
│   ├── middleware/            # auth/authorize, validation, upload, error handler
│   ├── routes/                # Express route definitions (mounted at /api)
│   ├── services/              # Business logic and Prisma transactions
│   ├── utils/                 # errors, JWT helpers, response helpers
│   ├── validators/            # Zod schemas
│   └── index.ts               # App bootstrap, middleware, static/SPA serving
├── compose.yaml               # PostgreSQL service for local development
├── Dockerfile
└── package.json
```

---

## API Overview

Base path: `/api`. All responses are JSON except uploaded images.

### Authentication

Send the JWT as a bearer token on protected routes:

```http
Authorization: Bearer <token>
```

### Response format

```json
// Success
{ "success": true, "message": "...", "data": { ... }, "meta": { "page": 1, "limit": 10, "total": 42, "totalPages": 5 } }

// Error
{ "success": false, "message": "...", "errors": null }
```

Paginated endpoints accept `page` and `limit` query parameters. Limits default to 10 or 100 depending on the resource.

### Health

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/healthz` | Service health check |

### Auth — `/api/auth`

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| `POST` | `/register` | Public | Register as `CONSIGNOR` or `CONSIGNEE` |
| `POST` | `/login` | Public | Login, returns JWT and user |
| `GET` | `/me` | Authenticated | Current user profile, bank details |
| `PUT` | `/profile` | Authenticated | Update profile and payout bank details |
| `PUT` | `/change-password` | Authenticated | Change password (`oldPassword`, `newPassword`) |
| `DELETE` | `/me` | Authenticated | Delete own account |

### Users — `/api/users`

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/` | Authenticated | List users (`role`, `status`, `search`, `page`, `limit`) |
| `GET` | `/:id` | Authenticated | Get user details |

### Categories — `/api/categories`

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/` | Public | List categories |
| `GET` | `/:id` | Public | Get category |
| `POST` | `/` | Authenticated | Create category |
| `PUT` | `/:id` | Authenticated | Update category |
| `DELETE` | `/:id` | Authenticated | Delete category |

### Products — `/api/products`

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/` | Public | List products (`search`, `status`, `categoryId`, `page`, `limit`); consignors see only their own |
| `GET` | `/:id` | Public | Get product details |
| `POST` | `/` | Consignor | Create product (`multipart/form-data`, optional `image`) |
| `PUT` | `/:id` | Consignor (owner) | Update product |
| `DELETE` | `/:id` | Consignor (owner) | Delete product |
| `POST` | `/:id/images` | Consignor | Upload an additional image (`image`, optional `isPrimary`) |

### Consignments — `/api/consignments`

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/` | Authenticated | List own consignments (`status`, `page`, `limit`) |
| `GET` | `/:id` | Authenticated | Get consignment details |
| `POST` | `/request` | Consignee | Request a consignment from a consignor |
| `POST` | `/` | Consignor | Dispatch a consignment (`consigneeId`, `items[]`, `notes?`) |
| `PUT` | `/:id/status` | Participant | Update status (`ACCEPTED`, `REJECTED`, `COMPLETED`) |

### Payments — `/api/payments`

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| `POST` | `/` | Consignor | Record a cash payment from a consignee (`payerId`, `amount`, `category?`, `consignmentId?`, `notes?`) |
| `GET` | `/` | Authenticated | Payment history scoped to the user (`page`, `limit`) |
| `GET` | `/summary` | Authenticated | Totals: sales value, cash paid, outstanding balance, payment status |

### Returns — `/api/returns`

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| `POST` | `/` | Authenticated | Request a return (`productId`, `consignmentId?`, `quantity`, `reason`) |
| `GET` | `/` | Authenticated | List returns scoped to the user (`status`, `page`, `limit`) |
| `PUT` | `/:id/status` | Consignor | Approve/reject/complete (`APPROVED`, `REJECTED`, `COMPLETED`); approval restocks stock |

### Inventory — `/api/inventory`

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/overview` | Authenticated | Inventory overview (consignor-scoped when applicable) |
| `GET` | `/movements` | Authenticated | Stock movement history (`productId`, `page`, `limit`) |
| `POST` | `/:id/adjust` | Consignor | Adjust stock (`quantity`, `reason?`) |

### Reports — `/api/reports`

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/dashboard` | Authenticated | Role-aware dashboard metrics |
| `GET` | `/consignments` | Authenticated | Consignment report (`status`, `startDate`, `endDate`) |
| `GET` | `/payments` | Authenticated | Payments report (`startDate`, `endDate`) |

### Notifications — `/api/notifications`

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/` | Authenticated | Latest notifications for the current user |
| `PUT` | `/read-all` | Authenticated | Mark all notifications as read |
| `PUT` | `/:id/read` | Authenticated | Mark one notification as read |

### Activity Logs — `/api/activity-logs`

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/` | Authenticated | Paginated audit trail (`page`, `limit`) |

---

## Business Rules

- **Roles**: `CONSIGNOR` (owns products, dispatches stock, records payments, processes returns) and `CONSIGNEE` (receives stock, requests consignments, records returns).
- **Consignment transitions**: only valid transitions are allowed (`REQUESTED` → `ACCEPTED`/`REJECTED` → `COMPLETED`). Accepting a dispatch decrements product stock and records a `StockMovement`.
- **Payments**: only consignors can create payments, and only against consignments in a payable (accepted/completed) state. Unit prices always come from the product record, never the client.
- **Returns**: consignors approve/reject/complete returns. Approving a pending return restocks inventory and writes an audit movement in a single transaction.
- **Stock status**: products automatically move to `OUT_OF_STOCK` at zero quantity and back to `AVAILABLE` when restocked.
- **Uploads**: images are stored in `uploads/` and exposed at `/uploads/...`; allowed types are jpg/jpeg/png/webp up to 5 MB.
- **Scoping**: consignors only see their own products; consignments, payments, and returns are filtered by the authenticated user's role and participation.

---

## Docker

A PostgreSQL service is defined in `compose.yaml`:

```bash
docker compose up -d db    # start the database only
```

The app `server` service is currently commented out. The `Dockerfile` builds a Node 22 Alpine image, but note it expects a `package-lock.json` and defaults to `bun run dev`/port 3000 — adjust it for a production build if you containerize the API. See `README.Docker.md` for general Docker guidance.

---

## Data Model

Core Prisma models (`prisma/schema.prisma`):

- `User` / `Profile` — accounts, roles, status, bank/payout details
- `Category` — product categorization (many-to-many with products)
- `Product` / `ProductImage` — catalog, stock, pricing, images
- `Consignment` / `ConsignmentItem` — dispatch batches and line items
- `Payment` — cash settlements/advances between consignee and consignor
- `Return` — return requests and processing
- `StockMovement` — inventory audit trail
- `Notification` — per-user notifications
- `ActivityLog` — system-wide audit log

---

## Notes

- The server can also serve a prebuilt SPA. Place the client build in `public/` (or set `CLIENT_DIST_DIR`); all non-`/api` GET routes fall back to `index.html`. If no build is present, the API runs standalone.
- `public/` is git-ignored in this repo, so copy the client build in at deploy time.
- The seeding command creates demo credentials; never use them in production.
