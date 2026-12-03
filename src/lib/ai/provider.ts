import { getServerEnv } from '@/config/env';
import {
  executeAuthorizedFinancialTool,
  type AiToolExecutionContext,
  type AiToolName,
} from '@/lib/ai/tools';

export interface AiChatResponse {
  answer: string;
  toolsUsed: AiToolName[];
  toolData: Record<string, unknown>;
  providerConfigured: boolean;
  provider: string | null;
  disclaimer: string;
}

function selectRelevantTools(question: string): AiToolName[] {
  const q = question.toLowerCase();
  const tools = new Set<AiToolName>();

  if (/spend|expense|spent|compare|cash flow|month|week/.test(q)) tools.add('get_expense_summary');
  if (/income|earn|salary/.test(q)) tools.add('get_income_summary');
  if (/where|category|food|dining|grocer|top/.test(q)) tools.add('get_category_breakdown');
  if (/budget|exceed|limit/.test(q)) tools.add('get_budget_status');
  if (/balance|account|bank|card/.test(q)) tools.add('get_account_balances');
  if (/bill|upcoming|due|recurring/.test(q)) tools.add('get_upcoming_bills');
  if (/subscription|netflix|recurring payment/.test(q)) tools.add('get_subscription_summary');
  if (/saving|goal/.test(q)) tools.add('get_savings_progress');
  if (/net worth|owe|asset|liabilit|debt/.test(q)) tools.add('get_net_worth');
  if (tools.size === 0) {
    tools.add('get_expense_summary');
    tools.add('get_category_breakdown');
    tools.add('get_budget_status');
  }

  return Array.from(tools);
}

const SYSTEM_PROMPT = [
  'You are the Smart Expense Tracker Financial Data Assistant.',
  'You are NOT a licensed financial advisor. Do not give guaranteed investment returns.',
  'Strictly base every number on the JSON outputs returned by the authorized workspace tools.',
  'ALWAYS format monetary values using the exact currency and currencySymbol provided in the tool JSON (e.g., INR / ₹). NEVER assume or substitute USD ($) unless the tool JSON explicitly specifies USD.',
  'Never invent transactions, merchants, or figures. Clearly separate factual calculations from estimates/suggestions.',
  'Never execute transfers or modify records without explicit user confirmation.',
].join(' ');

export async function generateAiFinancialResponse(params: {
  question: string;
  ctx: AiToolExecutionContext;
}): Promise<AiChatResponse> {
  const tools = selectRelevantTools(params.question);
  const toolData: Record<string, unknown> = {};

  for (const t of tools) {
    toolData[t] = await executeAuthorizedFinancialTool(params.ctx, t, {
      query: params.question,
    });
  }

  const env = getServerEnv();
  const disclaimer =
    'Figures are computed from persisted workspace records. AI recommendations are informational only, not licensed financial advice.';

  if (env.AI_PROVIDER === 'openai' && env.AI_API_KEY) {
    try {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.AI_API_KEY}`,
        },
        body: JSON.stringify({
          model: env.AI_MODEL || 'gpt-4o-mini',
          temperature: 0.2,
          messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            {
              role: 'user',
              content: `Question: ${params.question}\n\nVerified Workspace Tool Data (JSON):\n${JSON.stringify(toolData)}`,
            },
          ],
        }),
      });
      if (res.ok) {
        const json = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const content = json.choices?.[0]?.message?.content;
        if (content) {
          return {
            answer: content,
            toolsUsed: tools,
            toolData,
            providerConfigured: true,
            provider: 'openai',
            disclaimer,
          };
        }
      }
    } catch {
      // Fall through to deterministic tool summary below
    }
  }

  if (env.AI_PROVIDER === 'gemini' && env.AI_API_KEY) {
    const candidateModels = Array.from(
      new Set(
        [
          env.AI_MODEL,
          'gemini-3.5-flash-lite',
          'gemini-flash-lite-latest',
          'gemini-3-flash-preview',
          'gemini-3.8-flash',
          'gemini-flash-latest',
        ].filter((m): m is string => Boolean(m))
      )
    );

    for (const model of candidateModels) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(env.AI_API_KEY)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
              contents: [
                {
                  role: 'user',
                  parts: [
                    {
                      text: `Question: ${params.question}\n\nVerified Workspace Tool Data (JSON):\n${JSON.stringify(toolData)}`,
                    },
                  ],
                },
              ],
            }),
          }
        );
        if (res.ok) {
          const json = (await res.json()) as {
            candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          };
          const content = json.candidates?.[0]?.content?.parts?.[0]?.text;
          if (content) {
            return {
              answer: content,
              toolsUsed: tools,
              toolData,
              providerConfigured: true,
              provider: `gemini (${model})`,
              disclaimer,
            };
          }
        }
      } catch {
        // Try next available Gemini model or deterministic fallback
      }
    }
  }

  if (env.AI_PROVIDER === 'anthropic' && env.AI_API_KEY) {
    try {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': env.AI_API_KEY,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: env.AI_MODEL || 'claude-3-5-haiku-latest',
          max_tokens: 1024,
          system: SYSTEM_PROMPT,
          messages: [
            {
              role: 'user',
              content: `Question: ${params.question}\n\nVerified Workspace Tool Data (JSON):\n${JSON.stringify(toolData)}`,
            },
          ],
        }),
      });
      if (res.ok) {
        const json = (await res.json()) as {
          content?: Array<{ text?: string }>;
        };
        const content = json.content?.[0]?.text;
        if (content) {
          return {
            answer: content,
            toolsUsed: tools,
            toolData,
            providerConfigured: true,
            provider: 'anthropic',
            disclaimer,
          };
        }
      }
    } catch {
      // Fall through to deterministic tool summary below
    }
  }

  // Deterministic factual summary when external AI provider key is not configured
  const lines: string[] = [];
  const periodSummary = (toolData.get_expense_summary || toolData.get_income_summary) as
    | { currency?: string; currencySymbol?: string; totalIncome: string; netExpenses: string; netCashFlow: string }
    | undefined;
  if (periodSummary) {
    const cur = periodSummary.currencySymbol || periodSummary.currency || '₹';
    lines.push(
      `• Period Summary — Income: ${cur}${periodSummary.totalIncome}, Net Expenses: ${cur}${periodSummary.netExpenses}, Net Cash Flow: ${cur}${periodSummary.netCashFlow}.`
    );
  }
  if (toolData.get_category_breakdown) {
    const cb = toolData.get_category_breakdown as {
      currency?: string;
      currencySymbol?: string;
      categories: Array<{ categoryName: string; amount: string; percentage: number }>;
    };
    const cur = cb.currencySymbol || cb.currency || '₹';
    const top = cb.categories.slice(0, 3);
    lines.push(
      top.length > 0
        ? `• Top Categories: ${top.map((c) => `${c.categoryName} (${cur}${c.amount}, ${c.percentage}%)`).join(', ')}.`
        : '• No category expenses recorded in the selected period.'
    );
  }
  if (toolData.get_net_worth) {
    const nw = toolData.get_net_worth as {
      currency?: string;
      currencySymbol?: string;
      totalAssets: string;
      totalLiabilities: string;
      netWorth: string;
    };
    const cur = nw.currencySymbol || nw.currency || '₹';
    lines.push(
      `• Net Worth: ${cur}${nw.netWorth} (Assets: ${cur}${nw.totalAssets}, Liabilities: ${cur}${nw.totalLiabilities}).`
    );
  }
  if (toolData.get_budget_status) {
    const budgets = toolData.get_budget_status as Array<{
      name: string;
      utilizationPercent: number;
      remainingAmount: string;
    }>;
    lines.push(
      budgets.length > 0
        ? `• Budgets: ${budgets.map((b) => `${b.name} at ${b.utilizationPercent}% (${b.remainingAmount} remaining)`).join('; ')}.`
        : '• No active budgets configured in this workspace.'
    );
  }
  if (toolData.get_account_balances) {
    const accs = toolData.get_account_balances as Array<{
      name: string;
      currency: string;
      current_balance: string;
    }>;
    lines.push(
      accs.length > 0
        ? `• Accounts: ${accs.map((a) => `${a.name}: ${a.currency} ${a.current_balance}`).join(', ')}.`
        : '• No active accounts found in this workspace.'
    );
  }
  if (toolData.get_subscription_summary) {
    const sub = toolData.get_subscription_summary as { activeCount: number; activeSumRaw: string };
    lines.push(
      `• Active Subscriptions: ${sub.activeCount} (sum of active plans: ${sub.activeSumRaw}).`
    );
  }
  if (toolData.get_upcoming_bills) {
    const bills = toolData.get_upcoming_bills as Array<{
      name: string;
      amount: string;
      currency: string;
      due_date: string;
    }>;
    lines.push(
      bills.length > 0
        ? `• Upcoming Bills: ${bills.map((b) => `${b.name} (${b.currency} ${b.amount} due ${b.due_date})`).join(', ')}.`
        : '• No upcoming or overdue bills found.'
    );
  }
  if (toolData.get_savings_progress) {
    const goals = toolData.get_savings_progress as Array<{
      name: string;
      current_amount: string;
      target_amount: string;
      currency: string;
    }>;
    lines.push(
      goals.length > 0
        ? `• Savings Goals: ${goals.map((g) => `${g.name}: ${g.currency} ${g.current_amount} / ${g.target_amount}`).join('; ')}.`
        : '• No savings goals created yet.'
    );
  }

  const fallbackSummary =
    lines.length > 0
      ? `Factual Workspace Analysis (deterministic query mode — configure AI_PROVIDER + AI_API_KEY for full LLM chat):\n${lines.join('\n')}`
      : 'Factual query completed across authorized workspace tools, with no matching records yet.';

  return {
    answer: fallbackSummary,
    toolsUsed: tools,
    toolData,
    providerConfigured: Boolean(env.AI_PROVIDER && env.AI_API_KEY),
    provider: env.AI_PROVIDER || null,
    disclaimer,
  };
}
