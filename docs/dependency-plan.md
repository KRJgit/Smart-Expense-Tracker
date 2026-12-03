# Smart Expense Tracker — Dependency Plan

## Core Runtime Dependencies

| Package | Purpose | Justification |
|---|---|---|
| `next`, `react`, `react-dom` | App Router framework & UI runtime | Required stack |
| `typescript` | Strict static typing | Required stack |
| `@supabase/supabase-js`, `@supabase/ssr` | Auth, PostgreSQL, Storage, SSR cookies | Required stack |
| `tailwindcss`, `tailwind-merge`, `clsx`, `class-variance-authority` | Styling & design token primitives | Required stack |
| `lucide-react` | Minimalist iconography | Required stack |
| `recharts` | Responsive financial charts | Required stack |
| `react-hook-form`, `@hookform/resolvers`, `zod` | Type-safe form handling & schema validation | Required stack |
| `@tanstack/react-query` | Server state caching & optimistic updates | Required stack |
| `zustand` | Lightweight client state (workspace, UI, offline status) | Required stack |
| `decimal.js` | Exact base-10 financial arithmetic | Prevents IEEE-754 float errors |
| `date-fns` | Timezone-aware & period date calculations | Lightweight, tree-shakeable |
| `dexie`, `dexie-react-hooks` | IndexedDB local-first storage & reactive queries | Required stack |
| `papaparse` | Streaming/robust CSV statement parsing & export | Industry-standard CSV parser |
| `exceljs` | Secure XLSX import parsing & styled XLSX export | Active maintenance, no high-severity `xlsx` CVEs |
| `jspdf`, `jspdf-autotable` | Client/server PDF financial report generation | Clean tabular financial PDFs without headless browser overhead |
| `sonner` | Minimalist toast notifications | Standard shadcn/ui toast library |
| `next-themes` | Light/dark theme switching | SSR-safe theme management |
| `resend` | Transactional email adapter | Required stack (optional runtime key) |
| `@sentry/nextjs` | Error & performance monitoring | Required stack (optional runtime DSN) |
| `@radix-ui/*` | Accessible primitives for shadcn/ui dialogs, popovers, selects, tabs | Required for WCAG AA & keyboard nav |

## Development & Testing Dependencies

| Package | Purpose |
|---|---|
| `vitest`, `@vitejs/plugin-react` | Fast unit, domain, financial integrity & API integration tests |
| `@testing-library/react`, `@testing-library/jest-dom`, `jsdom` | Component & hook testing |
| `fake-indexeddb` | Testing Dexie.js offline sync queue in Node/Vitest |
| `@playwright/test` | End-to-end browser testing across desktop & mobile viewports |
| `eslint`, `eslint-config-next`, `prettier`, `prettier-plugin-tailwindcss` | Code quality & formatting |
| `@types/node`, `@types/react`, `@types/react-dom`, `@types/papaparse` | TypeScript definitions |

## Dependency Hygiene Rules
- Exact lockfile pinning (`package-lock.json` or `pnpm-lock.yaml`).
- Zero unnecessary wrapper libraries.
- `npm audit` / `pnpm audit` checked during Phase 11 before production release.
