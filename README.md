# Smart Expense Tracker

A production-ready personal, family, and business financial management platform built with Next.js App Router, TypeScript, Tailwind CSS, Supabase PostgreSQL (RLS), Dexie.js offline-first sync, and a tool-constrained AI financial assistant.

## Key Capabilities
- **Multi-Tenant Workspaces:** Separate **Personal**, **Family**, and **Business** ledgers enforced by PostgreSQL Row Level Security (`owner`, `admin`, `accountant`, `member`, `viewer`).
- **Financial Data Integrity:** Exact decimal arithmetic (`decimal.js` + PostgreSQL `NUMERIC(19,4)`), atomic balance RPCs, idempotency keys, transfer exclusion from income/expenses, refund gross-vs-net tracking, and deferred SQL split-sum constraints.
- **India & Global Ready:** First-class `INR (₹)` formatting, Indian `DD/MM/YYYY` and `UPI` bank statement parsing, and multi-currency conversion.
- **Offline-First PWA:** IndexedDB persistence via Dexie.js, offline transaction queueing, exponential backoff retry, version conflict detection (`409`), and automatic device cache wipe on logout.
- **Analytics, Imports & Exports:** Interactive Recharts cash flow and category charts, `.csv`/`.xlsx` statement imports with duplicate review, private receipt storage with OCR adapter, and CSV/XLSX/PDF report generation.
- **Controlled AI Intelligence:** Natural-language Q&A backed exclusively by authorized workspace financial query tools, plus merchant auto-categorization and anomaly detection.

## Local Development

```bash
cp .env.example .env.local
npm install
npm run dev
```

Open `http://localhost:3000`. Without Supabase credentials, you can inspect the landing page, health endpoint (`/api/health`), or launch the clearly labelled **Demo Sandbox** from `/login`.

## Quality Checks

```bash
npm run typecheck
npm run lint
npm run test
npm run build
```

## Documentation
- [Project Plan](docs/project-plan.md)
- [System Architecture](docs/architecture.md)
- [Database Schema & ER Diagram](docs/database-schema.md)
- [API Reference](docs/api-reference.md)
- [Security Architecture](docs/security.md)
- [Deployment Guide (Vercel + Supabase)](docs/deployment.md)
- [User Guide](docs/user-guide.md)
