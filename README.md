# Finance Dashboard API

A role-based financial records management backend built with Node.js, Express, TypeScript, PostgreSQL, Redis, and Docker.

---

## Table of Contents

- [Quick Start](#quick-start)
- [Frontend Dashboard](#frontend-dashboard)
- [Architecture](#architecture)
- [Roles & Permissions](#roles--permissions)
- [API Reference](#api-reference)
- [Project Structure](#project-structure)
- [Design Decisions](#design-decisions)
- [Assumptions](#assumptions)
- [Tradeoffs](#tradeoffs)
- [Testing](#testing)
- [Future Improvements](#future-improvements)

---

## Quick Start

### Using Docker (recommended)

```bash
# 1. Clone and enter the project
git clone <repo-url>
cd finance-api

# 2. Start all services (API + PostgreSQL + Redis)
docker-compose up --build

# 3. Run migrations and seed (first time only — in a second terminal)
docker-compose run --rm migrate

# API is now live at:
#   http://localhost:3000
#   http://localhost:3000/docs  (Swagger UI)
```

### Local Development

```bash
# 1. Install dependencies
npm install

# 2. Configure environment
cp .env.example .env
# Edit .env with your local DB and Redis URLs

# 3. Run migrations and generate Prisma client
npm run db:migrate
npm run db:generate

# 4. Seed the database
npm run db:seed

# 5. Start dev server (hot reload)
npm run dev
```

### Seeded Credentials

| Role    | Email                   | Password      |
|---------|-------------------------|---------------|
| Admin   | admin@finance.dev       | Password123!  |
| Analyst | analyst@finance.dev     | Password123!  |
| Viewer  | viewer@finance.dev      | Password123!  |

---

## Frontend Dashboard

A standalone HTML dashboard is included at `frontend/finance-os.html`. It requires no build tools, frameworks, or dependencies — just open it in your browser while the API is running.

### Features

| Section | What it does |
|---------|-------------|
| **Auth** | Sign in, register with role selector, sign out, sign out all devices |
| **Dashboard** | Summary cards, monthly trends chart, category doughnut chart, category breakdown table, recent activity feed |
| **Records** | Paginated table, filters (type, category, date range), add/edit/delete with role-aware UI |
| **Users** | Full user list, create user, edit name/email/role/status, delete (Admin only) |
| **My Profile** | Account details, sign out all devices |

### Role-based UI

The frontend enforces the same RBAC rules as the API:

- **Viewers** — read-only, no add/edit/delete buttons
- **Analysts** — can add and edit their own records, cannot delete
- **Admins** — full access including user management and record deletion

### Usage

```
1. Open frontend/finance-os.html in your browser
2. Sign in with any seeded credential (or register a new account)
3. The app connects to http://localhost:3000 by default
```

> To point the frontend at a different API URL, change the `const API = '...'` line at the top of the script block in `finance-os.html`.

---

## Architecture

```
┌─────────────────────────────────────────────────────┐
│                   HTTP Request                       │
└────────────────────┬────────────────────────────────┘
                     │
          ┌──────────▼──────────┐
          │  Global Middleware   │  helmet, cors, rate-limit, morgan
          └──────────┬──────────┘
                     │
          ┌──────────▼──────────┐
          │    authenticate.ts  │  JWT verify + INACTIVE check
          └──────────┬──────────┘
                     │
          ┌──────────▼──────────┐
          │  requirePermission  │  RBAC — checks ROLE_PERMISSIONS map
          └──────────┬──────────┘
                     │
          ┌──────────▼──────────┐
          │     Controller      │  Validate input (Zod), call service
          └──────────┬──────────┘
                     │
          ┌──────────▼──────────┐
          │      Service        │  Business logic + ABAC ownership check
          └──────────┬──────────┘
                     │
          ┌──────────▼──────────┐
          │     Repository      │  DB queries via Prisma (records module)
          └──────────┬──────────┘
                     │
          ┌──────────▼──────────┐
          │    PostgreSQL        │  Persistent storage
          └─────────────────────┘
                     │
          ┌──────────▼──────────┐
          │       Redis         │  Dashboard result cache (5 min TTL)
          └─────────────────────┘
```

### Layer Responsibilities

| Layer | File | Responsibility |
|-------|------|---------------|
| Middleware | `authenticate.ts` | Verify JWT, check INACTIVE status, attach `req.user` |
| Middleware | `requirePermission.ts` | RBAC — no DB calls, pure permission map lookup |
| Controller | `*.controller.ts` | Parse/validate request, call service, return response |
| Service | `*.service.ts` | Business logic, ABAC ownership checks, audit logging |
| Repository | `*.repository.ts` | Raw Prisma queries (records module only) |
| Cache | `dashboard.cache.ts` | Redis get/set/invalidate for dashboard endpoints |

---

## Roles & Permissions

Permissions are defined in a single map in `src/config/permissions.ts`. Adding a new permission or role is a one-line change there.

```typescript
const ROLE_PERMISSIONS = {
  VIEWER:  ['read'],
  ANALYST: ['read', 'write'],
  ADMIN:   ['read', 'write', 'delete', 'manage_users'],
};
```

### Access Control Matrix

| Action | Viewer | Analyst | Admin |
|--------|--------|---------|-------|
| View records | ✅ | ✅ | ✅ |
| Create records | ❌ | ✅ | ✅ |
| Update records | ❌ | ✅ (own only) | ✅ (any) |
| Delete records (soft) | ❌ | ❌ | ✅ |
| View dashboard | ✅ | ✅ | ✅ |
| Manage users | ❌ | ❌ | ✅ |

### Two-Layer Authorization

The system uses **RBAC + ABAC**:

1. **RBAC** (Route level) — `requirePermission('write')` checks if the role has that permission. Fast, no DB calls.
2. **ABAC** (Service level) — After fetching the record, checks ownership: `record.userId === actor.id`. Admins bypass this.

Why in the service, not middleware? Middleware runs before the record is fetched. Putting ownership logic in the service avoids awkward double-fetches and keeps authorization next to the business logic it protects.

---

## API Reference

Full interactive docs available at `http://localhost:3000/docs` (Swagger UI).

### Auth

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| POST | `/api/auth/register` | None | Register a new user |
| POST | `/api/auth/login` | None | Login and receive token pair |
| POST | `/api/auth/refresh` | None | Rotate refresh token |
| POST | `/api/auth/logout` | None | Invalidate refresh token |
| POST | `/api/auth/logout-all` | Bearer | Logout all devices |
| GET  | `/api/auth/me` | Bearer | Get current user |

### Users (Admin only)

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET    | `/api/users` | List users (filter by role/status/search, paginated) |
| GET    | `/api/users/:id` | Get user by ID |
| POST   | `/api/users` | Create user |
| PATCH  | `/api/users/:id` | Update name/email |
| PATCH  | `/api/users/:id/role` | Change role |
| PATCH  | `/api/users/:id/status` | Activate / deactivate |
| DELETE | `/api/users/:id` | Delete user |

### Financial Records

| Method | Endpoint | Roles | Description |
|--------|----------|-------|-------------|
| GET    | `/api/records` | All | List records (filter + sort + paginate) |
| GET    | `/api/records/:id` | All | Get one record |
| POST   | `/api/records` | Analyst, Admin | Create record |
| PATCH  | `/api/records/:id` | Analyst (own), Admin | Update record |
| DELETE | `/api/records/:id` | Admin | Soft-delete record |

**Query filters for GET /api/records:**
- `type` — INCOME | EXPENSE
- `category` — partial match, case-insensitive
- `dateFrom` / `dateTo` — date range
- `search` — searches category and notes
- `sortBy` — date | amount | createdAt (default: date)
- `sortOrder` — asc | desc (default: desc)
- `page` / `limit` — pagination
- `userId` — Admin only, filter by user

### Dashboard

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/dashboard/summary` | Total income, expenses, net balance, record count |
| GET | `/api/dashboard/by-category` | Totals grouped by category + type |
| GET | `/api/dashboard/trends/monthly` | Monthly income vs expense (ordered ASC) |
| GET | `/api/dashboard/trends/weekly` | Weekly income vs expense (ordered ASC) |
| GET | `/api/dashboard/recent?limit=10` | Most recent records (max 50) |

Dashboard responses are cached in Redis for **5 minutes**. Cache is invalidated explicitly on every record create, update, or delete.

---

## Project Structure

```
src/
├── config/
│   ├── env.ts             # Zod-validated env vars — crashes on startup if invalid
│   ├── permissions.ts     # ROLE_PERMISSIONS map — single source of truth
│   └── redis.ts           # Redis client
├── middleware/
│   ├── authenticate.ts    # JWT verify + INACTIVE user block
│   ├── requirePermission  # RBAC guard (no DB calls)
│   ├── rateLimiter.ts     # Global + stricter auth limiter
│   └── errorHandler.ts    # Maps AppError + ZodError → clean JSON
├── modules/
│   ├── auth/              # login, register, refresh, logout
│   ├── users/             # user CRUD + role/status management
│   ├── records/           # financial records CRUD + filtering
│   └── dashboard/         # aggregation endpoints + Redis cache
├── utils/
│   ├── errors.ts          # AppError subclasses (Forbidden, NotFound, etc.)
│   ├── response.ts        # sendSuccess / sendError helpers
│   └── audit.ts           # diffObjects + writeAuditLog (fire-and-forget)
├── tests/
│   ├── auth.test.ts       # Auth flow, inactive user, token rotation
│   ├── roles.test.ts      # RBAC — viewer/analyst/admin restrictions
│   ├── records.test.ts    # CRUD, ownership, soft-delete exclusion
│   └── dashboard.test.ts  # Aggregation correctness, trend ordering
├── app.ts                 # Express app setup
└── server.ts              # HTTP server + graceful shutdown
frontend/
└── finance-os.html        # Standalone HTML dashboard (no build tools needed)
prisma/
├── schema.prisma          # DB schema with indexes
└── seed.ts                # Test data seeder
```

---

## Design Decisions

### 1. ENUM role with permission map (not a role table)

A separate roles table allows creating roles at runtime. For this system, roles are application concepts that need to map to code logic — a database row can't grant or deny middleware access. Using an ENUM keeps it simple while the `ROLE_PERMISSIONS` map in code provides all the flexibility needed.

**Tradeoff:** Adding a new role requires a code change + DB migration. Acceptable for a system with a stable, small set of roles.

### 2. Ownership check in service, not middleware

Middleware runs before the record is fetched. Doing an ownership check in middleware would mean a redundant DB fetch (once in middleware, once in service). Keeping it in the service layer means the record is fetched once, then checked.

### 3. Refresh tokens stored hashed in DB

Raw refresh tokens are never persisted. Only SHA-256 hashes are stored. On logout, the token is deleted from DB — making reuse impossible. On refresh, token rotation occurs (old deleted, new issued).

### 4. Dashboard aggregation in DB, not JS

All summary calculations (`SUM`, `GROUP BY`, `DATE_TRUNC`) happen in PostgreSQL. The application never fetches a list of records and sums them in memory. This keeps response times fast regardless of record count.

### 5. Audit log as fire-and-forget

`writeAuditLog` catches its own errors and never throws. A failed audit log write must never crash or delay the main request. The tradeoff: in a rare DB failure, some audit entries may be lost. For a production system, this could use a message queue.

### 6. Decimal(12,2) for amounts

JavaScript floats are unsuitable for financial data. All amounts are stored as `Decimal(12,2)` in PostgreSQL and converted to plain numbers (`.toNumber()`) only when building API responses. This prevents float precision bugs like `0.1 + 0.2 = 0.30000000000000004`.

---

## Assumptions

1. **Single currency (USD)** — All records default to USD. The `currency` field is stored but no conversion logic is implemented. Multi-currency would require a conversion service and a base currency for aggregation.

2. **Single organization** — No `organization_id`. All data is visible across the system to Admins. A multi-tenant version would scope all queries by org.

3. **Soft delete is Admin-only** — Analysts can create and update records but cannot delete them. Only Admins can soft-delete. Soft-deleted records are excluded from all queries but remain in the DB for audit purposes.

4. **Amounts must be positive** — Both INCOME and EXPENSE records require a positive amount. The type field (INCOME vs EXPENSE) determines the direction of the transaction.

5. **Analysts see only their own records** — Analysts can only read, create, and update their own records. Admins see all records across all users.

---

## Tradeoffs

| Decision | Chosen | Alternative | Why |
|----------|--------|-------------|-----|
| Role storage | ENUM + permission map in code | Roles table in DB | Simpler for stable role sets; DB roles can't gate middleware |
| Ownership check location | Service layer | Middleware | Avoids double DB fetch; logic stays with business rules |
| Dashboard cache | Redis explicit key deletion | `redis.flushdb()` | Precise invalidation; avoids clearing unrelated cache |
| Refresh token storage | Hashed in DB | Stateless JWT only | Enables logout and reuse prevention |
| Aggregation | DB GROUP BY / DATE_TRUNC | JS reduce | Performance at scale; avoids loading all records into memory |
| Audit log | Fire-and-forget async | Synchronous / transactional | Main request never fails due to audit log issues |

---

## Testing

```bash
# Run all tests
npm test

# Run with coverage
npm test -- --coverage

# Watch mode (dev)
npm run test:watch
```

### Test Coverage

| File | What's tested |
|------|---------------|
| `auth.test.ts` | Register, login, refresh, logout, token rotation, inactive user blocked |
| `roles.test.ts` | Viewer/Analyst/Admin restrictions, self-deactivation prevention |
| `records.test.ts` | Full CRUD, ownership enforcement, soft-delete exclusion from all queries |
| `dashboard.test.ts` | Aggregation math, soft-deleted record exclusion, trend ordering, Decimal→number |

Tests use a real PostgreSQL database (same as development, different DB name in CI). Each test suite cleans up its own data in `beforeEach` and `afterAll`.

---

## Future Improvements

1. **Multi-tenancy** — Add `organizationId` to users and records. Scope all queries to the authenticated user's org.

2. **PII masking** — Mask or redact personally identifiable information (names, emails, notes) in API responses for lower-privileged roles, audit logs, and any data exported to external systems. Implement a field-level masking layer in the serialization step so PII never leaks into logs, caches, or cross-tenant views.

3. **Background jobs** — Precompute dashboard summaries on a cron rather than on-demand + cache. Useful when records table grows large.

4. **Redis pub/sub cache invalidation** — In a multi-instance deployment, cache invalidation needs to propagate across all instances via Redis pub/sub.

5. **Pagination cursors** — Replace page-based pagination with cursor-based for large datasets (avoids offset performance degradation).

6. **CSV/Excel export** — Export filtered records as CSV. Useful for analyst reporting workflows.

7. **Email notifications** — Alert on suspicious activity (e.g., unusually large expense, login from new IP).

8. **Field-level encryption** — Encrypt sensitive fields (amount, notes) at rest for regulated industries.

9. **OpenTelemetry tracing** — Add distributed tracing for visibility into slow DB queries and cache misses.