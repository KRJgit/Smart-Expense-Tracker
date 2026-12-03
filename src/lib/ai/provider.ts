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
    try {
      const model = env.AI_MODEL || 'gemini-2.0-flash';
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${env.AI_API_KEY}`,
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
            provider: 'gemini',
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
  if (toolData.get_expense_summary) {
    const s = toolData.get_expense_summary as {
      totalIncome: string;
      netExpenses: string;
      netCashFlow: string;
    };
    lines.push(
      `• Period Summary — Income: ${s.totalIncome}, Net Expenses: ${s.netExpenses}, Net Cash Flow: ${s.netCashFlow}.`
    );
  }
  if (toolData.get_category_breakdown) {
    const cb = toolData.get_category_breakdown as {
      categories: Array<{ categoryName: string; amount: string; percentage: number }>;
    };
    const top = cb.categories.slice(0, 3);
    if (top.length > 0) {
      lines.push(
        `• Top Categories: ${top.map((c) => `${c.categoryName} (${c.amount}, ${c.percentage}%)`).join(', ')}.`
      );
    } else {
      lines.push('• No category expenses recorded in the selected period.');
    }
  }
  if (toolData.get_net_worth) {
    const nw = toolData.get_net_worth as {
      totalAssets: string;
      totalLiabilities: string;
      netWorth: string;
    };
    lines.push(
      `• Net Worth: ${nw.netWorth} (Assets: ${nw.totalAssets}, Liabilities: ${nw.totalLiabilities}).`
    );
  }
  if (toolData.get_budget_status) {
    const budgets = toolData.get_budget_status as Array<{
      name: string;
      utilizationPercent: number;
      remainingAmount: string;
    }>;
    if (budgets.length > 0) {
      lines.push(
        `• Budgets: ${budgets.map((b) => `${b.name} at ${b.utilizationPercent}% (${b.remainingAmount} remaining)`).join('; ')}.`
      );
    }
  }

  const fallbackSummary =
    lines.length > 0
      ? `Factual Workspace Analysis (AI_API_KEY not configured — deterministic query mode):\n${lines.join('\n')}`
      : 'Factual query completed. Add AI_PROVIDER and AI_API_KEY in .env.local for conversational synthesis.';

  return {
    answer: fallbackSummary,
    toolsUsed: tools,
    toolData,
    providerConfigured: Boolean(env.AI_PROVIDER && env.AI_API_KEY),
    provider: env.AI_PROVIDER || null,
    disclaimer,
  };
}
