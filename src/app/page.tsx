import Link from 'next/link';
import {
  ArrowRight,
  BarChart3,
  Lock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Users,
  Wallet,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

const FEATURES = [
  {
    icon: Wallet,
    title: 'Multi-Context Ledgers',
    description:
      'Separate Personal, Family, and Business workspaces with role-based permissions and strict tenant isolation.',
  },
  {
    icon: ShieldCheck,
    title: 'True Accounting Integrity',
    description:
      'Transfers never inflate income, refunds preserve gross spend history, and split entries reconcile atomically.',
  },
  {
    icon: BarChart3,
    title: 'Deep Financial Analytics',
    description:
      'Cash flow comparisons, category velocity, budget utilization, net worth tracking, and PDF/CSV/XLSX exports.',
  },
  {
    icon: RefreshCw,
    title: 'Offline-First PWA Sync',
    description:
      'Log expenses offline in IndexedDB with idempotent outbox queuing, exponential retry, and conflict resolution.',
  },
  {
    icon: Sparkles,
    title: 'Controlled AI Intelligence',
    description:
      'Natural-language queries backed strictly by verified database tools—never fabricated numbers.',
  },
  {
    icon: Users,
    title: 'India & Global Ready',
    description:
      'First-class INR (₹) formatting, UPI statement parsing, and exact decimal multi-currency conversion.',
  },
];

export default function HomePage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border bg-surface/80 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <Wallet className="h-4 w-4" />
            </div>
            <span className="text-base font-semibold tracking-tight">Smart Expense Tracker</span>
          </div>
          <div className="flex items-center gap-2.5">
            <Button variant="ghost" asChild>
              <Link href="/login">Sign in</Link>
            </Button>
            <Button asChild>
              <Link href="/register">Get started</Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-24">
        <section className="mx-auto max-w-3xl text-center">
          <Badge variant="outline" className="mb-4 px-3 py-1">
            <Lock className="h-3 w-3" />
            Row-Level Security · Offline-First · Exact Decimal Ledger
          </Badge>
          <h1 className="text-4xl font-semibold tracking-tight text-foreground sm:text-5xl">
            Clarity and control across every account, budget, and workspace.
          </h1>
          <p className="mt-5 text-base leading-relaxed text-muted-foreground sm:text-lg">
            A unified financial platform built for individuals, families, and businesses—combining
            real double-checked transaction integrity, multi-currency accounting, and private AI
            insights.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Button size="lg" asChild>
              <Link href="/register">
                Create your workspace
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
            <Button size="lg" variant="outline" asChild>
              <Link href="/login">Sign in to existing account</Link>
            </Button>
          </div>
        </section>

        <section className="mt-20 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature) => (
            <Card key={feature.title} className="transition-shadow hover:shadow-md">
              <CardContent className="p-6">
                <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-muted text-foreground">
                  <feature.icon className="h-5 w-5" />
                </div>
                <h2 className="text-base font-semibold tracking-tight">{feature.title}</h2>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  {feature.description}
                </p>
              </CardContent>
            </Card>
          ))}
        </section>
      </main>
    </div>
  );
}
