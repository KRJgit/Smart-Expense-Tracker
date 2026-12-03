# Smart Expense Tracker — API Reference

All API routes return a consistent envelope:

```json
{
  "success": true,
  "data": {},
  "meta": { "page": 1, "pageSize": 25, "total": 100 }
}
```

Errors return:

```json
{
  "success": false,
  "error": { "code": "ERROR_CODE", "message": "Human readable explanation", "details": {} }
}
```

## Authentication & Profile
- `GET /api/health` — Returns service health and integration configuration flags (no secret leakage).
- `GET /api/profile` — Fetch authenticated user's profile, preferences, and notification settings.
- `PATCH /api/profile` — Update profile, regional settings, onboarding data, initial account, and goals.
- `GET / PATCH /api/profile/preferences` — Manage UI theme, Indian lakh/crore numbering, and widgets.
- `POST /api/profile/export` — Export user profile and workspace membership JSON.
- `POST /api/profile/delete` — Permanently delete account (requires exact `"DELETE MY ACCOUNT"` confirmation).

## Workspaces & Collaboration
- `GET / POST /api/workspaces` — List active workspaces or create a `personal`, `family`, or `business` workspace.
- `GET / PATCH / DELETE /api/workspaces/[id]` — Manage workspace details (`owner`/`admin` only for mutations).
- `GET / PATCH / DELETE /api/workspaces/[id]/members` — Manage member roles (`admin`, `accountant`, `member`, `viewer`).
- `GET / POST / DELETE /api/workspaces/[id]/invitations` — Create/revoke SHA-256 hashed workspace invitations.
- `POST /api/workspaces/invitations/accept` — Accept an invitation token after verifying email ownership.

## Accounts & Ledger
- `GET / POST /api/accounts` — List or create accounts (`cash`, `savings`, `current`, `bank`, `credit_card`, `debit_card`, `wallet`, `upi`, `investment`, `custom`).
- `GET / PATCH /api/accounts/[id]` — Fetch account details + balance history or update/archive account.
- `POST /api/accounts/[id]/reconcile` — Reconcile statement balance against ledger with optional atomic adjustment.
- `GET / POST /api/categories` — Fetch system & custom categories or create custom categories.
- `GET / POST /api/transactions` — Paginated, filtered ledger query; atomic creation with split-sum validation, multi-currency conversion, and `idempotencyKey`.
- `GET / PATCH / DELETE /api/transactions/[id]` — Fetch, version-checked update (`409` on conflict), or soft-delete with financial balance reversal.
- `POST /api/transactions/transfer` — Atomic paired transfer (`fromAccountId <> toAccountId`) excluded from income/expense KPIs.
- `POST /api/transactions/bulk` — Bulk categorization or reimbursable flagging.

## Budgets, Savings, Debts, Subscriptions & Investments
- `GET / POST /api/budgets` — Budgets with live split-aware and refund-aware utilization metrics.
- `GET / POST /api/savings/goals` — Savings goals and contributions.
- `GET / POST /api/shared-expenses` — Equal, percentage, or exact shared splits and settlements.
- `GET / POST /api/debts` — Borrowing/lending records and principal/interest repayment splits.
- `GET / POST /api/subscriptions` — Recurring subscriptions and monthly/annual run-rate calculations.
- `GET / POST /api/recurring` — Recurring transaction schedules.
- `GET / POST /api/investments` — Investment holdings with explicit `valuationSource` attribution.

## Reports, Imports, Receipts, AI & Sync
- `GET /api/reports/summary` — Live computed KPIs, cash flow series, net worth, budgets, and categories.
- `GET /api/reports/export` — Downloadable `csv`, `xlsx`, or `pdf` report with period metadata.
- `POST /api/imports` — Multipart `.csv`/`.xlsx` preview with India UPI parsing & duplicate detection; JSON commit.
- `GET / POST /api/receipts` — Private Storage upload with MIME/size validation, 5-minute signed URLs, and OCR adapter.
- `GET / POST /api/integrations` — Provider configuration status, Bank AA / Email / Sheets connectors, and disconnect.
- `POST /api/ai/chat` — Rate-limited, tool-constrained AI financial analysis.
- `GET / POST /api/ai/categorise` — Anomaly detection (`GET`), merchant auto-categorization & feedback (`POST`).
- `GET / PATCH /api/notifications` — Notification inbox and read-state updates.
- `POST /api/sync` — Idempotent offline operation processor with version-conflict (`409`) detection.
