# Smart Expense Tracker — Feature Roadmap

## Phase Breakdown (0–13)

| Phase | Scope | Key Deliverables | Verification Gate |
|---|---|---|---|
| **Phase 0** | Environment inspection & planning | `project-plan.md`, `architecture.md`, `feature-roadmap.md`, `dependency-plan.md` | Environment audited; plan documented |
| **Phase 1** | Project foundation & design system | Next.js App Router, strict TS, Tailwind, shadcn/ui tokens, light/dark themes, responsive shell, env validation | `tsc`, `eslint`, `prettier`, `next build` |
| **Phase 2** | Database & authentication | 58+ table Postgres migrations, RLS policies, Supabase Auth, Google OAuth, workspace creation, onboarding wizard | Migration validation, auth & RLS tests |
| **Phase 3** | Accounts & transaction engine | Accounts, categories, merchants, tags, expenses, income, transfers, split transactions, refunds, search/filters, ledger integrity | Unit & financial integrity tests |
| **Phase 4** | Dashboard & analytics | Live KPIs, cash flow charts, category breakdown, period comparisons, analytics center, reports | Calculation & component tests |
| **Phase 5** | Budgeting & savings | Monthly/category/household/business budgets, utilization engine, 50/75/90/100% alerts, savings goals & contributions | Budget & savings math tests |
| **Phase 6** | Family & business workspaces | Invitations, RBAC (`owner`, `admin`, `accountant`, `member`, `viewer`), shared expenses, split participants, settlements | Permission & cross-tenant isolation tests |
| **Phase 7** | Advanced finance modules | Recurring transactions (idempotent), debts & lending (principal/interest), subscriptions & bills, investment portfolio | Domain math & workflow tests |
| **Phase 8** | Imports, OCR & integrations | CSV/XLSX parser & mapper, duplicate detection, India UPI patterns, receipt OCR adapter, Bank AA adapter, Email receipt adapter, Google Sheets & PDF/CSV/XLSX exports | Parser, duplicate detection & export tests |
| **Phase 9** | AI financial intelligence | Provider abstraction, constrained financial query tools, auto-categorization, anomaly detection, monthly summaries, conversational UI | AI tool authorization & safety tests |
| **Phase 10** | Offline-first PWA & sync | Manifest, service worker, Dexie.js cache, offline mutations, persistent outbox, backoff retry, conflict UI, logout wipe | Sync queue & conflict resolution tests |
| **Phase 11** | QA, security & integrity audit | Full unit, integration, security, financial integrity & Playwright E2E suite, `npm audit`, security review doc | 100% passing suite & security checklist |
| **Phase 12** | Production deployment | Vercel configuration, Supabase production setup, live verification, `deployment.md` | Live production URL verified |
| **Phase 13** | GitHub publication | Clean commit history, GitHub Actions CI, `README.md`, secret scan, push to user's GitHub repo | Remote push verified |
