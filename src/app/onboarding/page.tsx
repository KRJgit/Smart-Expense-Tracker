'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { ArrowLeft, ArrowRight, CheckCircle2, Loader2, Wallet } from 'lucide-react';
import { CURRENCY_LIST } from '@/config/currencies';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/primitives';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { AccountType, WorkspaceContext } from '@/types/domain';

const CONTEXT_OPTIONS: Array<{ value: WorkspaceContext; title: string; subtitle: string }> = [
  {
    value: 'personal',
    title: 'Personal Finance',
    subtitle: 'Track individual income, expenses, budgets, goals, and investments.',
  },
  {
    value: 'family',
    title: 'Family Finance',
    subtitle: 'Collaborate on household expenses, shared budgets, and settlements.',
  },
  {
    value: 'business',
    title: 'Business Finance',
    subtitle: 'Manage business accounts, reimbursements, team roles, and reports.',
  },
];

export default function OnboardingPage() {
  const router = useRouter();
  const [step, setStep] = React.useState(0);
  const [saving, setSaving] = React.useState(false);

  const [fullName, setFullName] = React.useState('');
  const [preferredCurrency, setPreferredCurrency] = React.useState('INR');
  const [countryCode, setCountryCode] = React.useState('IN');
  const [locale, setLocale] = React.useState('en-IN');
  const [timezone, setTimezone] = React.useState('Asia/Kolkata');
  const [workspaceContext, setWorkspaceContext] = React.useState<WorkspaceContext>('personal');
  const [workspaceName, setWorkspaceName] = React.useState('Personal Finances');
  const [financialMonthStart, setFinancialMonthStart] = React.useState('1');

  const [includeAccount, setIncludeAccount] = React.useState(true);
  const [accountName, setAccountName] = React.useState('Primary Bank Account');
  const [accountType, setAccountType] = React.useState<AccountType>('savings');
  const [institution, setInstitution] = React.useState('');
  const [openingBalance, setOpeningBalance] = React.useState('0');
  const [monthlyIncome, setMonthlyIncome] = React.useState('');

  const [includeGoal, setIncludeGoal] = React.useState(false);
  const [goalName, setGoalName] = React.useState('Emergency Fund');
  const [goalTarget, setGoalTarget] = React.useState('100000');
  const [goalDate, setGoalDate] = React.useState('');

  const [budgetAlerts, setBudgetAlerts] = React.useState(true);
  const [billReminders, setBillReminders] = React.useState(true);
  const [emailEnabled, setEmailEnabled] = React.useState(false);

  async function completeOnboarding(skipOptional = false) {
    setSaving(true);
    try {
      const payload = {
        fullName: fullName.trim() || 'Member',
        preferredCurrency,
        countryCode,
        locale,
        timezone,
        financialMonthStart: Number(financialMonthStart) || 1,
        workspaceContext,
        workspaceName: workspaceName.trim() || 'Primary Workspace',
        onboardingCompleted: true,
        ...(!skipOptional && includeAccount && accountName.trim()
          ? {
              initialAccount: {
                name: accountName.trim(),
                accountType,
                institution: institution.trim() || undefined,
                openingBalance: openingBalance || '0',
              },
            }
          : {}),
        ...(!skipOptional && monthlyIncome && Number(monthlyIncome) > 0
          ? { monthlyIncomeAmount: monthlyIncome }
          : {}),
        ...(!skipOptional && includeGoal && goalName.trim() && Number(goalTarget) > 0
          ? {
              initialGoal: {
                name: goalName.trim(),
                targetAmount: goalTarget,
                targetDate: goalDate || undefined,
              },
            }
          : {}),
        notificationPrefs: {
          budgetAlerts,
          billReminders,
          emailEnabled,
        },
      };

      const res = await fetch('/api/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const err = await res.json();
        toast.error(err?.error?.message ?? 'Could not save onboarding preferences');
        return;
      }

      toast.success('Workspace is ready!');
      router.push('/dashboard');
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4 py-10">
      <div className="mb-6 flex items-center gap-2.5">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-primary-foreground">
          <Wallet className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Workspace Setup</h1>
          <p className="text-xs text-muted-foreground">Step {step + 1} of 4</p>
        </div>
      </div>

      <Card className="w-full max-w-xl">
        <CardHeader>
          <CardTitle>
            {step === 0 && 'Profile & Regional Settings'}
            {step === 1 && 'Financial Context & Billing Cycle'}
            {step === 2 && 'Initial Account & Monthly Income (Optional)'}
            {step === 3 && 'Savings Goal & Notifications (Optional)'}
          </CardTitle>
          <CardDescription>
            {step === 0 && 'Configure your name, primary currency, country, and timezone.'}
            {step === 1 && 'Choose your starting workspace mode and financial month start date.'}
            {step === 2 && 'Seed your starting account balance or skip to add accounts later.'}
            {step === 3 && 'Set an optional savings target and choose your reminder channels.'}
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-5">
          {step === 0 && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="fullName">Full Name</Label>
                <Input
                  id="fullName"
                  placeholder="Priya Nair"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label>Preferred Currency</Label>
                <Select value={preferredCurrency} onValueChange={setPreferredCurrency}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CURRENCY_LIST.map((c) => (
                      <SelectItem key={c.code} value={c.code}>
                        {c.symbol} {c.code} — {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="country">Country Code</Label>
                <Input
                  id="country"
                  maxLength={2}
                  value={countryCode}
                  onChange={(e) => setCountryCode(e.target.value.toUpperCase())}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="locale">Locale</Label>
                <Input
                  id="locale"
                  value={locale}
                  onChange={(e) => setLocale(e.target.value)}
                  placeholder="en-IN"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="timezone">Time Zone</Label>
                <Input
                  id="timezone"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  placeholder="Asia/Kolkata"
                />
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <div className="grid gap-3">
                {CONTEXT_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      setWorkspaceContext(opt.value);
                      setWorkspaceName(
                        opt.value === 'personal'
                          ? 'Personal Finances'
                          : opt.value === 'family'
                            ? 'Family Household'
                            : 'Business Ledger'
                      );
                    }}
                    className={`flex items-start justify-between rounded-2xl border p-4 text-left transition-all cursor-pointer ${
                      workspaceContext === opt.value
                        ? 'border-primary bg-muted/60'
                        : 'border-border hover:bg-muted/30'
                    }`}
                  >
                    <div>
                      <p className="text-sm font-semibold">{opt.title}</p>
                      <p className="mt-1 text-xs text-muted-foreground">{opt.subtitle}</p>
                    </div>
                    {workspaceContext === opt.value && (
                      <CheckCircle2 className="h-5 w-5 shrink-0 text-positive" />
                    )}
                  </button>
                ))}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="wsName">Workspace Name</Label>
                  <Input
                    id="wsName"
                    value={workspaceName}
                    onChange={(e) => setWorkspaceName(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="monthStart">Financial Month Start Day (1–28)</Label>
                  <Input
                    id="monthStart"
                    type="number"
                    min={1}
                    max={28}
                    value={financialMonthStart}
                    onChange={(e) => setFinancialMonthStart(e.target.value)}
                  />
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <label className="flex items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={includeAccount}
                  onChange={(e) => setIncludeAccount(e.target.checked)}
                  className="h-4 w-4 rounded"
                />
                Create an initial account right now
              </label>

              {includeAccount && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="accName">Account Name</Label>
                    <Input
                      id="accName"
                      value={accountName}
                      onChange={(e) => setAccountName(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Account Type</Label>
                    <Select
                      value={accountType}
                      onValueChange={(v) => setAccountType(v as AccountType)}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="savings">Savings Account</SelectItem>
                        <SelectItem value="current">Current Account</SelectItem>
                        <SelectItem value="bank">Bank Account</SelectItem>
                        <SelectItem value="upi">UPI Linked Account</SelectItem>
                        <SelectItem value="cash">Cash Wallet</SelectItem>
                        <SelectItem value="credit_card">Credit Card</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="inst">Institution (Optional)</Label>
                    <Input
                      id="inst"
                      placeholder="HDFC Bank / SBI"
                      value={institution}
                      onChange={(e) => setInstitution(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="openBal">Opening Balance ({preferredCurrency})</Label>
                    <Input
                      id="openBal"
                      type="number"
                      step="0.01"
                      value={openingBalance}
                      onChange={(e) => setOpeningBalance(e.target.value)}
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="income">Optional Monthly Income ({preferredCurrency})</Label>
                <Input
                  id="income"
                  type="number"
                  step="0.01"
                  placeholder="Leave blank to skip"
                  value={monthlyIncome}
                  onChange={(e) => setMonthlyIncome(e.target.value)}
                />
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-5">
              <div className="space-y-3 rounded-2xl border border-border p-4">
                <label className="flex items-center gap-2 text-sm font-medium">
                  <input
                    type="checkbox"
                    checked={includeGoal}
                    onChange={(e) => setIncludeGoal(e.target.checked)}
                    className="h-4 w-4 rounded"
                  />
                  Add an initial savings goal
                </label>
                {includeGoal && (
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Input
                      placeholder="Goal name"
                      value={goalName}
                      onChange={(e) => setGoalName(e.target.value)}
                    />
                    <Input
                      type="number"
                      placeholder="Target amount"
                      value={goalTarget}
                      onChange={(e) => setGoalTarget(e.target.value)}
                    />
                    <Input
                      type="date"
                      value={goalDate}
                      onChange={(e) => setGoalDate(e.target.value)}
                    />
                  </div>
                )}
              </div>

              <div className="space-y-2.5 rounded-2xl border border-border p-4">
                <p className="text-sm font-semibold">Notification Preferences</p>
                <label className="flex items-center justify-between text-sm">
                  <span>Budget threshold alerts (50%, 75%, 90%, 100%)</span>
                  <input
                    type="checkbox"
                    checked={budgetAlerts}
                    onChange={(e) => setBudgetAlerts(e.target.checked)}
                  />
                </label>
                <label className="flex items-center justify-between text-sm">
                  <span>Upcoming bill & subscription reminders</span>
                  <input
                    type="checkbox"
                    checked={billReminders}
                    onChange={(e) => setBillReminders(e.target.checked)}
                  />
                </label>
                <label className="flex items-center justify-between text-sm">
                  <span>Email digests (requires Resend configuration)</span>
                  <input
                    type="checkbox"
                    checked={emailEnabled}
                    onChange={(e) => setEmailEnabled(e.target.checked)}
                  />
                </label>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between pt-2">
            <div>
              {step > 0 ? (
                <Button variant="ghost" onClick={() => setStep((s) => s - 1)} disabled={saving}>
                  <ArrowLeft className="h-4 w-4" />
                  Back
                </Button>
              ) : (
                <Button
                  variant="ghost"
                  onClick={() => completeOnboarding(true)}
                  disabled={saving}
                >
                  Skip optional steps
                </Button>
              )}
            </div>

            <div className="flex items-center gap-2">
              {step < 3 ? (
                <Button onClick={() => setStep((s) => s + 1)}>
                  Next
                  <ArrowRight className="h-4 w-4" />
                </Button>
              ) : (
                <Button onClick={() => completeOnboarding(false)} disabled={saving}>
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  Finish setup
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
