# Smart Expense Tracker — Database Schema & Entity Relationship Diagram

## 1. Design Standards
- **Engine:** PostgreSQL 15+ (Supabase)
- **Primary Keys:** UUID (`gen_random_uuid()`)
- **Monetary Types:** `NUMERIC(19, 4)` for ledger amounts; `NUMERIC(19, 8)` for exchange rates; `NUMERIC(19, 6)` for investment units
- **Audit Timestamps:** `created_at` and `updated_at` (`TIMESTAMPTZ`) maintained via `set_updated_at()` triggers
- **Security:** Row Level Security (`ENABLE ROW LEVEL SECURITY`) enabled on all 58 tables; tenant isolation enforced via `is_workspace_member(workspace_id)` and `has_workspace_role(workspace_id, allowed_roles)`

---

## 2. Entity Relationship Diagram

```mermaid
erDiagram
    profiles ||--o{ workspace_members : joins
    workspaces ||--o{ workspace_members : has
    workspaces ||--o{ workspace_invitations : issues
    workspaces ||--o{ accounts : owns
    accounts ||--o{ account_balance_history : logs
    accounts ||--o{ transactions : records
    categories ||--o{ transactions : classifies
    transactions ||--o{ transaction_splits : divides_into
    transactions ||--o{ transaction_attachments : attaches
    transactions ||--o{ transaction_tags : tagged_with
    tags ||--o{ transaction_tags : labels
    workspaces ||--o{ budgets : sets
    budgets ||--o{ budget_categories : allocates
    budgets ||--o{ budget_alerts : triggers
    workspaces ||--o{ savings_goals : tracks
    savings_goals ||--o{ savings_contributions : receives
    workspaces ||--o{ shared_expenses : manages
    shared_expenses ||--o{ expense_participants : splits_among
    workspaces ||--o{ debts : tracks
    debts ||--o{ debt_repayments : settles
    workspaces ||--o{ subscriptions : monitors
    workspaces ||--o{ bills : schedules
    workspaces ||--o{ investment_holdings : holds
    investment_holdings ||--o{ investment_transactions : records
    workspaces ||--o{ ai_conversations : hosts
    ai_conversations ||--o{ ai_messages : contains
    workspaces ||--o{ sync_operations : queues
    sync_operations ||--o{ sync_conflicts : detects
```

---

## 3. Complete 58-Table Catalog

### User & Workspace Management (7 tables)
1. `profiles` — User profile, locale, preferred currency (`INR` default), financial month start, onboarding state
2. `workspaces` — Multi-tenant financial container (`personal`, `family`, `business`)
3. `workspace_members` — Active/invited/suspended membership with role (`owner`, `admin`, `accountant`, `member`, `viewer`)
4. `workspace_invitations` — SHA-256 hashed invitation tokens with expiration and role assignment
5. `user_preferences` — Theme, Indian lakh/crore numbering toggle, date format, dashboard widget order
6. `notification_preferences` — Delivery channels, alert toggles, quiet hours
7. `user_sessions` — Active device metadata and session revocation tracking

### Financial Accounts (4 tables)
8. `accounts` — Cash, savings, current, bank, credit/debit cards, wallets, UPI, investment, custom
9. `account_balances` — Available vs ledger balance snapshot
10. `account_balance_history` — Immutable chronological balance trail linked to transactions
11. `account_connections` — Authorised external bank/Account Aggregator linkages

### Transactions & Ledger (13 tables)
12. `transactions` — Core ledger (`expense`, `income`, `transfer`, `refund`, `reimbursement`, `debt_*`, `lending`, `borrowing`) with idempotency key and versioning
13. `transaction_splits` — Multi-category split rows enforced by deferred constraint trigger `verify_transaction_splits_total()`
14. `transaction_transfers` — Linked outgoing/incoming pair (`from_account_id <> to_account_id`)
15. `transaction_attachments` — Private Supabase Storage receipt references and OCR extraction state
16. `transaction_tags` — Many-to-many transaction-to-tag mapping
17. `tags` — Workspace user-defined tags
18. `categories` — System default and custom categories/subcategories
19. `merchants` — Normalized merchant profiles, aliases, and default category mappings
20. `recurring_transactions` — Schedules (`daily` to `yearly` / `custom`) with pause/resume
21. `recurring_occurrences` — Unique `(recurring_id, occurrence_date)` idempotency guard
22. `transaction_imports` — CSV/XLSX import batch metadata and column mappings
23. `import_rows` — Per-row preview, validation error, duplicate candidate reference
24. `transaction_reconciliation` — Statement balance vs ledger balance checkpoints

### Budgets & Savings (5 tables)
25. `budgets` — Monthly/custom budgets with alert threshold arrays
26. `budget_categories` — Category allocations per budget
27. `budget_alerts` — Deduplicated `(budget_id, threshold_percent, period_key)` triggers
28. `savings_goals` — Goal targets, target dates, linked savings account
29. `savings_contributions` — Contribution history linked to transfers without double-counting income

### Shared Finance (3 tables)
30. `shared_expenses` — Family/business shared expense headers
31. `expense_participants` — Per-member owed and settled amounts
32. `expense_settlements` — Settlement payments between workspace members

### Debt Management (2 tables)
33. `debts` — Borrowed (`owed_by_me`) and lent (`owed_to_me`) principal & interest terms
34. `debt_repayments` — Principal vs interest breakdown per repayment

### Subscriptions & Bills (3 tables)
35. `subscriptions` — Active, paused, cancelled, and auto-detected suggested subscriptions
36. `bills` — Upcoming, paid, and overdue bills
37. `bill_reminders` — Scheduled deduplicated reminders

### Investments (4 tables)
38. `investment_accounts` — Broker/demat/fund accounts
39. `investment_holdings` — Asset type, units, cost basis, valuation source disclaimer
40. `investment_transactions` — Buy, sell, dividend, and fee history
41. `investment_prices` — Historical/delayed market price cache

### Currency (2 tables)
42. `currencies` — Supported currencies (`INR`, `USD`, `EUR`, `GBP`, `AED`, `SGD`, `JPY`, `CAD`, `AUD`, `CHF`)
43. `exchange_rates` — Historical conversion rate cache

### AI Intelligence (4 tables)
44. `ai_conversations` — Workspace-scoped assistant threads
45. `ai_messages` — Message and tool-call audit log
46. `ai_insights` — Anomalies, trends, saving tips, monthly summaries, forecasts
47. `ai_categorisation_feedback` — User correction signals for merchant categorization

### Integrations (4 tables)
48. `integration_connections` — Encrypted OAuth tokens (AES-256-GCM; never client-selectable)
49. `integration_sync_logs` — Sync run diagnostics
50. `email_import_logs` — Read-only receipt email extraction review log
51. `bank_sync_logs` — Authorised bank connector sync metrics

### Notifications, Privacy & Offline Sync (7 tables)
52. `notifications` — In-app notification inbox
53. `audit_logs` — Append-only financial & security audit trail
54. `consent_records` — Explicit user consent & revocation history
55. `data_export_jobs` — Background PDF/CSV/XLSX export jobs
56. `deletion_requests` — Account deletion tracking
57. `sync_operations` — Idempotent offline sync operation log
58. `sync_conflicts` — Version conflict snapshots for explicit user resolution
