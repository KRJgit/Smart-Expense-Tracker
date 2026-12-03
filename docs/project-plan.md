# Smart Expense Tracker — Project Plan

## 1. Environment Inspection Summary

Inspected on: 2026-12-03  
Workspace: `c:\Projects\Smart Expense Tracker`

### Existing Project State
- The workspace directory was completely empty (no `package.json`, no source files, no Git repository, no `.env` files).
- Operating System: Windows (`win32`).
- Installed tools discovered during initial scan:
  - Docker Desktop (`Docker version 29.10.1, build c48360f`)
  - `winget` (`v1.30.310`)
  - VS Code, WSL (`docker-desktop` distro)
- Missing local development tools being installed via `winget`:
  - Node.js LTS (`OpenJS.NodeJS.LTS` v26.14.0) + `npm` / `corepack` (`pnpm`)
  - Git (`Git.Git` v2.56.1)
- Preconfigured environment variables / cloud credentials found: **None**.

---

## 2. Missing Credentials & External Services

All core application code, relational schema, SQL migrations, RLS policies, unit/integration/E2E tests, offline-first IndexedDB sync engine, and integration adapters can be built and verified locally. Live third-party operations and cloud deployment require the following user-supplied credentials and authorizations:

| Service / Integration | Required Variables / Access | Purpose | Impact if Unconfigured |
|---|---|---|---|
| **Supabase** | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_URL` | PostgreSQL DB, Auth, Storage, RLS | Cloud persistence/auth disabled; local tests run against mock/in-memory or local Supabase/Docker Postgres |
| **Google OAuth** | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (configured in Supabase Auth) | Sign in with Google | Email/password auth works; Google OAuth shows setup instructions |
| **AI Provider** | `AI_PROVIDER`, `AI_API_KEY` (OpenAI / Gemini / Anthropic) | Conversational assistant, insights, auto-categorization | Falls back to deterministic rule-based categorizer & local query analytics |
| **OCR Provider** | `OCR_PROVIDER`, `OCR_API_KEY` | Receipt image/PDF text extraction | Manual receipt review/entry remains functional; OCR adapter reports unconfigured status |
| **Exchange Rates** | `EXCHANGE_RATE_API_KEY` | Live multi-currency conversion rates | Uses cached/stored historical rates or user-entered conversion rates |
| **Bank Data / AA** | `BANK_PROVIDER`, `BANK_PROVIDER_CLIENT_ID`, `BANK_PROVIDER_CLIENT_SECRET` | Authorised bank/UPI Account Aggregator sync | Optional; CSV/XLSX statement import and manual accounts work fully |
| **Transactional Email** | `RESEND_API_KEY` | Invitations, budget/bill alerts, digests | In-app notifications work; email adapter reports unconfigured status |
| **Google Sheets** | `GOOGLE_SHEETS_CLIENT_ID`, `GOOGLE_SHEETS_CLIENT_SECRET` | Export selected reports to Google Sheets | CSV, XLSX, and PDF exports work natively |
| **Sentry** | `SENTRY_DSN` | Production error monitoring | Structured server/client logging works without Sentry |
| **App Encryption** | `ENCRYPTION_KEY` (32-byte hex/base64) | AES-256-GCM encryption for integration OAuth tokens | Generated locally for dev; required in Vercel prod env |
| **Vercel** | Vercel CLI login / project link | Production hosting & cron jobs | Local production build verified (`next build`); deployment requires user auth |
| **GitHub** | Repository URL & push permissions | Source control & CI/CD | Local Git repo initialized and committed; push requires remote URL + auth |

---

## 3. Architectural Principles & Technical Decisions

1. **Multi-Tenant Workspace Model (`personal` | `family` | `business`)**:
   - Every tenant-owned record references `workspace_id`.
   - Access is enforced via PostgreSQL Row Level Security (`is_workspace_member(workspace_id)`, `has_workspace_role(workspace_id, roles)`) and server-side guards. Client-supplied workspace IDs are always verified against authenticated membership.
2. **Financial Data Integrity**:
   - Exact monetary arithmetic using integer minor units (e.g., paise/cents) in TypeScript domain math via `decimal.js` / `bigint`-safe minor-unit arithmetic and PostgreSQL `NUMERIC(19, 4)` in the database. Never rely on IEEE-754 binary floats for ledger calculations.
   - Idempotency keys (`idempotency_key`) on all balance-mutating API endpoints and offline sync operations.
   - Atomic PostgreSQL RPCs/functions (`create_transaction_atomic`, `create_transfer_atomic`, `reverse_transaction_atomic`, `reconcile_account_atomic`) so account balances and ledger entries update atomically.
   - Transfers create linked debit/credit entries and are excluded from income/expense aggregations.
   - Refunds link to `linked_transaction_id` and adjust net spending without deleting historical gross expense records.
   - Split transactions enforce `SUM(splits.amount) = parent.amount` in both Zod validation and a PostgreSQL deferred constraint trigger.
3. **India-Ready First-Class Support**:
   - `INR` (`₹`) as a first-class currency alongside USD, EUR, GBP, AED, SGD, JPY, etc., with `en-IN` lakh/crore formatting option and `DD/MM/YYYY` date support.
   - UPI transaction pattern parsing in CSV/XLSX bank statement importers.
4. **Offline-First PWA**:
   - Dexie.js IndexedDB stores cached accounts, categories, transactions, budgets, drafts, and a persistent `sync_operations` outbox.
   - Server remains authoritative for final balances and permissions; conflicts are surfaced to the user for explicit resolution rather than silently overwritten.
   - Logout wipes all user-specific IndexedDB tables.
5. **Security & Privacy**:
   - No `NEXT_PUBLIC_*` secret leakage; service-role key stays strictly server-side.
   - Private Supabase Storage buckets (`receipts`, `exports`) accessed only via short-lived signed URLs.
   - AES-256-GCM encryption for stored third-party integration tokens.
   - Full `audit_logs` trail for financial mutations, membership changes, exports, and integrations.

---

## 4. Development & Verification Methodology

- Each phase produces working code, updated documentation, and automated tests.
- Quality gates run continuously:
  - `tsc --noEmit` (strict TypeScript)
  - `eslint` + `prettier --check`
  - `vitest` (unit, domain, financial integrity, and API integration tests)
  - `playwright` (end-to-end user flows)
  - `next build` (production bundle verification)
