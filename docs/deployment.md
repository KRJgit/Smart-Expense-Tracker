# Smart Expense Tracker — Production Deployment Guide (Vercel + Supabase)

## 1. Prerequisites
1. A **Supabase** project (PostgreSQL 15+, Auth, Storage).
2. A **Vercel** account connected to your GitHub repository.
3. Optional integration keys (Google OAuth, AI provider, OCR provider, Resend, Exchange Rate API, Sentry, Bank AA).

## 2. Database Setup (Supabase)
Run the SQL migrations in `supabase/migrations/` in exact order using the Supabase CLI or SQL Editor:
1. `202612030001_core_extensions_and_enums.sql`
2. `202612030002_users_workspaces_and_rls_helpers.sql`
3. `202612030003_accounts_and_transactions.sql`
4. `202612030004_budgets_savings_shared_debts_subs_investments.sql`
5. `202612030005_ai_integrations_notifications_sync_security.sql`

Then run `supabase/seed.sql` to populate supported currencies (`INR`, `USD`, `EUR`, etc.) and default categories.

## 3. Supabase Auth & OAuth Configuration
- In **Authentication -> URL Configuration**:
  - **Site URL:** `https://your-production-domain.vercel.app`
  - **Redirect URLs:** `https://your-production-domain.vercel.app/auth/callback` and `http://localhost:3000/auth/callback`
- In **Authentication -> Providers -> Google**: Enable Google and enter `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.

## 4. Vercel Environment Variables
Add all required keys from `.env.example` in **Vercel Project Settings -> Environment Variables**:
- `NEXT_PUBLIC_APP_URL` = `https://your-production-domain.vercel.app`
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (Server-only, never `NEXT_PUBLIC_`)
- `ENCRYPTION_KEY` (`openssl rand -hex 32`)
- Optional keys: `AI_PROVIDER`, `AI_API_KEY`, `OCR_PROVIDER`, `OCR_API_KEY`, `RESEND_API_KEY`, `SENTRY_DSN`, `CRON_SECRET`.

## 5. Production Verification Checklist
1. Verify `GET /api/health` returns `supabaseConfigured: true`.
2. Register a test user, verify email confirmation, and complete `/onboarding`.
3. Create an account, expense, split transaction, and transfer; confirm balances reconcile.
4. Upload a receipt to `/receipts` and confirm private signed URL generation.
5. Export CSV, XLSX, and PDF reports on `/reports`.
