# Smart Expense Tracker — Security & Privacy Architecture

## 1. Authentication & Session Security
- Managed through **Supabase Auth** with SSR cookie management (`@supabase/ssr`) and Next.js middleware session refresh.
- Google OAuth callback validates the authorization `code` server-side and sanitizes `next` redirect paths against open-redirect attacks.
- Client-side `getServerEnv()` and `createSupabaseAdminClient()` throw immediately if invoked in a browser context.

## 2. Authorization & Multi-Tenant Isolation
- **Row Level Security (RLS)** is enabled on all **58 PostgreSQL tables** and private Supabase Storage buckets (`receipts`, `exports`).
- Helper predicates `is_workspace_member(ws_id)` and `has_workspace_role(ws_id, allowed_roles[])` enforce active membership and role hierarchy (`owner`, `admin`, `accountant`, `member`, `viewer`).
- Every API Route Handler verifies `supabase.auth.getUser()` and `requireWorkspaceRole(...)` server-side—never trusting client-supplied `userId` or unverified `workspaceId`.

## 3. Financial Data Integrity
- Monetary arithmetic uses `decimal.js` (`ROUND_HALF_UP`) in TypeScript and `NUMERIC(19, 4)` in PostgreSQL.
- Balance-mutating endpoints require/accept `idempotency_key` enforced by a `UNIQUE (workspace_id, idempotency_key)` database index.
- Split transactions are guarded by both Zod validation and a PostgreSQL deferred constraint trigger (`verify_transaction_splits_total()`).
- Deletions perform signed balance reversals and record chronological entries in `account_balance_history`.

## 4. Secrets, Encryption & Storage
- Integration OAuth tokens in `integration_connections` are encrypted with **AES-256-GCM** using `ENCRYPTION_KEY` (`src/lib/security/encryption.ts`).
- `integration_connections` has no client-accessible `SELECT` policy so encrypted tokens remain strictly server-side.
- Receipt uploads restrict MIME types (`image/jpeg`, `image/png`, `image/webp`, `application/pdf`), cap file size at 15 MB, store files in private buckets prefixed by `workspace_id`, and serve temporary 5-minute signed URLs.
- HTTP security headers (`HSTS`, `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`) are enforced in `next.config.ts`.

## 5. Offline Device Security & Privacy
- Logout calls `clearOfflineUserData()` to wipe all cached financial records and outbox operations from IndexedDB.
- Full user data JSON export (`POST /api/profile/export`) and permanent account deletion (`POST /api/profile/delete`) are built in.
- Every sensitive mutation records an entry in `audit_logs` without logging raw passwords, bank credentials, or OAuth tokens.
