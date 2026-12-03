# Smart Expense Tracker — System Architecture

## 1. Layered Architecture

The codebase follows a strict 4-layer modular architecture under `src/`:

```
┌────────────────────────────────────────────────────────────────────┐
│                        PRESENTATION LAYER                          │
│  src/app/** (Pages, Layouts) · src/components/** · hooks · stores  │
└─────────────────────────────────┬──────────────────────────────────┘
                                  │ calls Server Actions / API Routes / Query Hooks
┌─────────────────────────────────▼──────────────────────────────────┐
│                        APPLICATION LAYER                           │
│  src/features/*/services/** · use-cases · sync · notifications     │
└──────────────┬──────────────────────────────────┬──────────────────┘
               │ uses domain rules                │ calls adapters
┌──────────────▼──────────────┐    ┌──────────────▼──────────────────┐
│        DOMAIN LAYER         │    │      INFRASTRUCTURE LAYER       │
│  src/lib/financial/**       │    │  src/lib/supabase/**            │
│  src/lib/currency/**        │    │  src/lib/ai/** · ocr/**         │
│  src/lib/validation/**      │    │  src/lib/email/** · bank/**     │
│  src/types/domain.ts        │    │  src/lib/storage/** · sentry/** │
└─────────────────────────────┘    └─────────────────────────────────┘
```

### Layer Responsibilities

1. **Presentation Layer (`src/app`, `src/components`, `src/hooks`, `src/stores`)**:
   - Next.js App Router pages and layouts (`(auth)`, `(dashboard)`, `onboarding`).
   - Apple-inspired minimalist UI built on Tailwind CSS + shadcn/ui + Lucide icons + Recharts.
   - Client state via Zustand (active workspace, UI preferences, offline status, sync queue state) and server state via TanStack Query.
   - Forms validated with React Hook Form + Zod.
2. **Application Layer (`src/features/*`)**:
   - Feature-scoped workflows: `transactions`, `accounts`, `budgets`, `savings`, `workspaces`, `debts`, `subscriptions`, `investments`, `imports`, `receipts`, `ai-assistant`, `analytics`, `reports`, `notifications`, `synchronisation`.
   - Enforces authorization checks, idempotency, audit logging, and coordinates domain math with infrastructure persistence.
3. **Domain Layer (`src/lib/financial`, `src/lib/currency`, `src/lib/validation`, `src/types`)**:
   - Pure, framework-free, side-effect-free TypeScript functions and types.
   - Exact decimal arithmetic using `decimal.js` (`ROUND_HALF_EVEN` / `ROUND_HALF_UP` explicitly defined per rule).
   - Ledger rules: net vs gross spend, transfer exclusion, split reconciliation, credit card payment handling, budget utilization, debt principal/interest separation, net worth computation.
4. **Infrastructure Layer (`src/lib/supabase`, `src/lib/ai`, `src/lib/security`, `src/lib/exports`, `src/lib/offline`)**:
   - Supabase SSR/browser/admin clients (`admin` client strictly server-only).
   - Pluggable provider adapters (AI, OCR, Exchange Rates, Bank/AA, Email, Google Sheets) returning structured `{ configured: boolean, status, data, error }` states so unconfigured integrations never fake success.
   - Dexie.js IndexedDB store and Service Worker registration for offline-first PWA operation.
   - Token encryption (`AES-256-GCM`), rate limiting, and audit logger.

---

## 2. Multi-Tenant Data & Security Boundaries

- **Contexts**: `personal`, `family`, `business`.
- **Roles**: `owner`, `admin`, `accountant`, `member`, `viewer` (read-only).
- **Enforcement**:
  1. Middleware verifies Supabase session for protected routes.
  2. API Route Handlers & Server Actions authenticate user via `supabase.auth.getUser()` (never trusting unverified JWT claims or client-supplied `user_id`/`workspace_id`).
  3. Authorization helper `requireWorkspaceRole(workspaceId, allowedRoles)` verifies active membership.
  4. PostgreSQL Row Level Security provides defense-in-depth at the database layer.

---

## 3. Financial Integrity & Ledger Model

- **Balances**: Stored as `NUMERIC(19, 4)` in PostgreSQL.
- **Ledger Rules**:
  - `expense`: decreases asset account balance (or increases credit card liability).
  - `income`: increases asset account balance.
  - `transfer`: creates two linked rows (`transfer_out` on source, `transfer_in` on destination) inside one atomic DB transaction; excluded from income/expense KPIs.
  - `credit_card_payment`: modeled as a transfer from bank/cash account to credit card account so expenditure already logged on the card is not double-counted.
  - `refund`: linked to `linked_transaction_id`; restores account balance and reduces net category/budget spending without erasing the original expense.
  - `reimbursement`: tracks recoverable business/shared expenditure separately from personal net spend.
  - `debt_received` / `debt_repaid` / `lending` / `borrowing`: adjusts account balances and debt principal/interest balances without distorting operating income/expenses.
- **Idempotency**: Every balance-changing mutation accepts an `idempotency_key` unique per `(workspace_id, idempotency_key)`.

---

## 4. Offline-First & Sync Architecture

- **Local Store (`Dexie.js`)**:
  - Tables: `accounts`, `categories`, `transactions`, `budgets`, `drafts`, `syncOperations`, `syncConflicts`, `meta`.
- **Write Path**:
  - When online: executes API call directly, updates React Query cache + Dexie cache.
  - When offline: writes optimistic local record with `syncStatus: 'pending'` and enqueues an operation (`opId`, `localId`, `workspaceId`, `entityType`, `action`, `payload`, `baseVersion`, `createdAt`, `retryCount`).
- **Sync Engine**:
  - Processes queue FIFO with exponential backoff on network failure.
  - Server checks `base_version` (`updated_at` / `version` column) and `idempotency_key`.
  - Version mismatch returns HTTP `409 Conflict` with server snapshot; client records a `syncConflict` for user resolution (Keep Server / Keep Local / Merge).
  - Logout clears all IndexedDB user data immediately.
