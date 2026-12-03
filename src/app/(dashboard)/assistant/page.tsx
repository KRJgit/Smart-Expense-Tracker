'use client';

import * as React from 'react';
import { AlertCircle, Send, ShieldCheck, Sparkles } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useDemoComputedAnalytics } from '@/hooks/use-workspace-data';
import { detectUnusualSpending, type AnomalyFinding } from '@/lib/ai/tools';
import { formatCurrency } from '@/lib/utils';
import { useAppStore } from '@/stores/app-store';

interface Message {
  role: 'user' | 'assistant';
  content: string;
  toolsUsed?: string[];
  disclaimer?: string;
}

const SUGGESTED_QUESTIONS = [
  'How much did I spend this month?',
  'Where did most of my money go?',
  'Which categories are exceeding their budgets?',
  'What is my current net worth?',
];

export default function AssistantPage() {
  const { activeWorkspaceId, displayCurrency, isDemoMode } = useAppStore();
  const demoComputed = useDemoComputedAnalytics(activeWorkspaceId || '');
  const [question, setQuestion] = React.useState('');
  const [loading, setLoading] = React.useState(false);
  const [messages, setMessages] = React.useState<Message[]>([]);
  const [aiConfigured, setAiConfigured] = React.useState<boolean | null>(null);
  const [remoteAnomalies, setRemoteAnomalies] = React.useState<AnomalyFinding[]>([]);

  React.useEffect(() => {
    let active = true;
    fetch('/api/health')
      .then((r) => r.json())
      .then((j: { integrations?: Array<{ id: string; configured: boolean }> }) => {
        if (!active) return;
        const ai = j.integrations?.find((i) => i.id === 'ai');
        setAiConfigured(Boolean(ai?.configured));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  React.useEffect(() => {
    if (isDemoMode || !activeWorkspaceId) return;
    let active = true;
    fetch(`/api/ai/categorise?workspaceId=${encodeURIComponent(activeWorkspaceId)}`)
      .then((r) => r.json())
      .then((j: { data?: { findings?: AnomalyFinding[] } }) => {
        if (active && j.data?.findings) setRemoteAnomalies(j.data.findings);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [activeWorkspaceId, isDemoMode]);

  const anomalies = React.useMemo(
    () => (isDemoMode ? detectUnusualSpending(demoComputed.transactions) : remoteAnomalies),
    [demoComputed.transactions, isDemoMode, remoteAnomalies]
  );

  async function askQuestion(promptText: string) {
    const q = promptText.trim();
    if (!q) return;
    if (!activeWorkspaceId) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: 'Workspace is still loading or unavailable. Select a workspace or sign in first.',
        },
      ]);
      return;
    }

    setMessages((prev) => [...prev, { role: 'user', content: q }]);
    setQuestion('');
    setLoading(true);

    try {
      if (isDemoMode) {
        const answer = [
          `Demo Sandbox Factual Summary:`,
          `• Income: ${formatCurrency(demoComputed.cashFlow.totalIncome, displayCurrency)}`,
          `• Net Expenses: ${formatCurrency(demoComputed.cashFlow.netExpenses, displayCurrency)}`,
          `• Top Category: ${demoComputed.categories[0]?.categoryName ?? 'None'} (${formatCurrency(demoComputed.categories[0]?.amount ?? '0', displayCurrency)})`,
          `• Net Worth: ${formatCurrency(demoComputed.netWorth.netWorth, displayCurrency)}`,
        ].join('\n');
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: answer,
            toolsUsed: ['get_expense_summary', 'get_category_breakdown', 'get_net_worth'],
            disclaimer: 'Demo Sandbox sample figures. Not financial advice.',
          },
        ]);
        return;
      }

      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ workspaceId: activeWorkspaceId, question: q }),
      });

      const json = (await res.json().catch(() => null)) as {
        data?: { answer: string; toolsUsed: string[]; disclaimer: string };
        error?: { message?: string };
      } | null;

      if (!res.ok || !json?.data) {
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content:
              json?.error?.message ??
              `Unable to query assistant (HTTP ${res.status}). Ensure you are signed in to an active workspace.`,
          },
        ]);
        return;
      }

      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: json.data!.answer,
          toolsUsed: json.data!.toolsUsed,
          disclaimer: json.data!.disclaimer,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content:
            err instanceof Error
              ? `Network error querying assistant: ${err.message}`
              : 'Network error querying assistant.',
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">AI Financial Intelligence</h1>
        <p className="text-sm text-muted-foreground">
          Queries strictly authorized workspace tools—never invents numbers or executes transfers.
        </p>
      </div>

      {aiConfigured === false && !isDemoMode && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-warning/30 bg-warning-soft p-3.5 text-xs text-warning">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-semibold">Running in Deterministic Factual Tool Mode</p>
            <p className="mt-0.5 opacity-90">
              <code>AI_PROVIDER</code> and <code>AI_API_KEY</code> are not set on the server yet.
              Queries still execute against your live workspace database tools, and adding an AI
              provider key (Gemini, OpenAI, or Anthropic) enables natural-language synthesis.
            </p>
          </div>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2 flex flex-col">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Sparkles className="h-4 w-4" />
              Conversational Financial Analyst
            </CardTitle>
            <CardDescription>
              Ask questions about spending, categories, budgets, subscriptions, or net worth.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex-1 space-y-4">
            <div className="flex flex-wrap gap-2">
              {SUGGESTED_QUESTIONS.map((q) => (
                <Button key={q} size="sm" variant="outline" onClick={() => askQuestion(q)}>
                  {q}
                </Button>
              ))}
            </div>

            <div className="min-h-[260px] space-y-3 rounded-2xl border border-border bg-muted/30 p-4">
              {messages.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Select a prompt above or type your own question below.
                </p>
              ) : (
                messages.map((m, idx) => (
                  <div
                    key={idx}
                    className={`rounded-2xl p-3.5 text-sm ${
                      m.role === 'user'
                        ? 'ml-auto max-w-[85%] bg-primary text-primary-foreground'
                        : 'mr-auto max-w-[92%] border border-border bg-surface'
                    }`}
                  >
                    <p className="whitespace-pre-wrap leading-relaxed">{m.content}</p>
                    {m.toolsUsed && m.toolsUsed.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {m.toolsUsed.map((t) => (
                          <Badge key={t} variant="outline" className="text-[10px]">
                            <ShieldCheck className="h-3 w-3" />
                            {t}
                          </Badge>
                        ))}
                      </div>
                    )}
                    {m.disclaimer && (
                      <p className="mt-1.5 text-[11px] text-muted-foreground">{m.disclaimer}</p>
                    )}
                  </div>
                ))
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                askQuestion(question);
              }}
              className="flex gap-2"
            >
              <Input
                placeholder="Ask about your finances..."
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
              />
              <Button type="submit" disabled={loading}>
                <Send className="h-4 w-4" />
                Ask
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Unusual Spending Detection</CardTitle>
            <CardDescription>Statistical outlier checks on recent expenses</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {anomalies.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No statistical anomalies detected in current transaction window.
              </p>
            ) : (
              anomalies.map((a) => (
                <div key={a.id} className="rounded-xl border border-border p-3 text-xs">
                  <p className="font-semibold">{a.title}</p>
                  <p className="mt-1 text-muted-foreground">{a.summary}</p>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
