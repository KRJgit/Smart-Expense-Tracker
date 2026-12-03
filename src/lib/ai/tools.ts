import Decimal from 'decimal.js';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getCurrencyConfig } from '@/config/currencies';
import {
  calculateBudgetMetrics,
  calculateCashFlowSummary,
  calculateCategoryBreakdown,
  calculateNetWorth,
} from '@/lib/financial/ledger';
import type { Account, DebtRecord, InvestmentHolding, Transaction } from '@/types/domain';

export type AiToolName =
  | 'get_expense_summary'
  | 'get_income_summary'
  | 'get_category_breakdown'
  | 'get_budget_status'
  | 'get_account_balances'
  | 'get_upcoming_bills'
  | 'get_subscription_summary'
  | 'get_savings_progress'
  | 'get_net_worth'
  | 'search_transactions';

export interface AiToolExecutionContext {
  supabase: SupabaseClient;
  workspaceId: string;
  userId: string;
}

const KEYWORD_CATEGORY_MAP: Array<{ pattern: RegExp; categoryName: string }> = [
  { pattern: /swiggy|zomato|blinkit|zepto|bigbasket|dmart|grocery|restaurant|cafe|starbucks/i, categoryName: 'Food and groceries' },
  { pattern: /uber|ola|rapido|metro|irctc|fuel|petrol|diesel|shell|indigo|air india/i, categoryName: 'Transportation' },
  { pattern: /rent|maintenance|housing|nobroker|broker/i, categoryName: 'Housing' },
  { pattern: /electricity|bescom|tata power|airtel|jio|vi |broadband|water|gas|bill/i, categoryName: 'Utilities' },
  { pattern: /amazon|flipkart|myntra|ajio|nykaa|apple|mall/i, categoryName: 'Shopping' },
  { pattern: /apollo|pharmeasy|1mg|medplus|hospital|clinic|pharmacy/i, categoryName: 'Healthcare' },
  { pattern: /netflix|spotify|youtube|hotstar|prime|icloud|chatgpt|adobe/i, categoryName: 'Subscriptions' },
  { pattern: /salary|payroll|stipend/i, categoryName: 'Salary' },
  { pattern: /dividend|interest/i, categoryName: 'Interest' },
];

export function suggestCategoryFromContext(params: {
  merchant?: string | null;
  description?: string | null;
  categories: Array<{ id: string; name: string; kind: string }>;
  feedbackRules?: Array<{ merchant_pattern: string; corrected_category_id: string }>;
}): { categoryId: string | null; categoryName: string | null; confidence: 'high' | 'medium' | 'low'; reason: string } {
  const haystack = `${params.merchant ?? ''} ${params.description ?? ''}`.trim();
  if (!haystack) {
    return { categoryId: null, categoryName: null, confidence: 'low', reason: 'Insufficient text' };
  }

  // 1. Prioritize explicit user correction history
  for (const rule of params.feedbackRules ?? []) {
    if (haystack.toLowerCase().includes(rule.merchant_pattern.toLowerCase())) {
      const cat = params.categories.find((c) => c.id === rule.corrected_category_id);
      if (cat) {
        return {
          categoryId: cat.id,
          categoryName: cat.name,
          confidence: 'high',
          reason: `Matched prior user correction for "${rule.merchant_pattern}"`,
        };
      }
    }
  }

  // 2. Deterministic merchant/UPI pattern matching
  for (const entry of KEYWORD_CATEGORY_MAP) {
    if (entry.pattern.test(haystack)) {
      const cat = params.categories.find(
        (c) => c.name.toLowerCase() === entry.categoryName.toLowerCase()
      );
      if (cat) {
        return {
          categoryId: cat.id,
          categoryName: cat.name,
          confidence: 'medium',
          reason: `Matched merchant/description pattern for ${cat.name}`,
        };
      }
    }
  }

  return { categoryId: null, categoryName: null, confidence: 'low', reason: 'No clear pattern match' };
}

export interface AnomalyFinding {
  id: string;
  insightType: 'anomaly' | 'trend' | 'saving_tip' | 'forecast';
  title: string;
  summary: string;
  confidenceLabel: 'factual' | 'estimate';
}

export function detectUnusualSpending(transactions: Transaction[]): AnomalyFinding[] {
  const expenses = transactions.filter((t) => t.type === 'expense' && t.status !== 'reversed');
  if (expenses.length < 4) return [];

  const amounts = expenses.map((e) => Number(e.baseAmount || e.amount));
  const avg = amounts.reduce((a, b) => a + b, 0) / amounts.length;
  const variance = amounts.reduce((sum, val) => sum + Math.pow(val - avg, 2), 0) / amounts.length;
  const stdDev = Math.sqrt(variance);

  const findings: AnomalyFinding[] = [];
  for (const txn of expenses) {
    const val = Number(txn.baseAmount || txn.amount);
    if (stdDev > 0 && val > avg + 2 * stdDev && val > avg * 1.8) {
      findings.push({
        id: `anomaly_${txn.id}`,
        insightType: 'anomaly',
        title: `Large expense at ${txn.merchant || txn.description || 'Unknown merchant'}`,
        summary: `Recorded ${txn.currency} ${txn.amount} on ${txn.transactionDate}, which is significantly above your recent average expense of ${txn.baseCurrency} ${avg.toFixed(2)}.`,
        confidenceLabel: 'factual',
      });
    }
  }

  return findings.slice(0, 5);
}

async function loadWorkspaceTransactions(
  ctx: AiToolExecutionContext,
  startDate?: string,
  endDate?: string
): Promise<Transaction[]> {
  let query = ctx.supabase
    .from('transactions')
    .select('*, transaction_splits(*)')
    .eq('workspace_id', ctx.workspaceId)
    .is('deleted_at', null)
    .order('transaction_date', { ascending: false })
    .limit(500);

  if (startDate) query = query.gte('transaction_date', startDate);
  if (endDate) query = query.lte('transaction_date', endDate);

  const { data } = await query;
  return (data ?? []).map((t) => ({
    id: t.id,
    workspaceId: t.workspace_id,
    accountId: t.account_id,
    type: t.type,
    amount: String(t.amount),
    currency: t.currency,
    baseAmount: String(t.base_amount),
    baseCurrency: t.base_currency,
    exchangeRate: String(t.exchange_rate),
    transactionDate: t.transaction_date,
    merchant: t.merchant,
    description: t.description,
    categoryId: t.category_id,
    subcategoryId: t.subcategory_id,
    paymentMethod: t.payment_method,
    tags: [],
    notes: t.notes,
    status: t.status,
    isReimbursable: t.is_reimbursable,
    linkedTransactionId: t.linked_transaction_id,
    transferGroupId: t.transfer_group_id,
    recurrenceId: t.recurrence_id,
    idempotencyKey: t.idempotency_key,
    splits: (t.transaction_splits ?? []).map(
      (s: { id: string; transaction_id: string; category_id: string; amount: string; notes: string | null }) => ({
        id: s.id,
        transactionId: s.transaction_id,
        categoryId: s.category_id,
        amount: String(s.amount),
        notes: s.notes,
      })
    ),
    createdBy: t.created_by,
    createdAt: t.created_at,
    updatedAt: t.updated_at,
  }));
}

export async function executeAuthorizedFinancialTool(
  ctx: AiToolExecutionContext,
  toolName: AiToolName,
  args: { startDate?: string; endDate?: string; query?: string } = {}
): Promise<unknown> {
  // Defense-in-depth: confirm active workspace membership before running any query
  const { data: membership } = await ctx.supabase
    .from('workspace_members')
    .select('role')
    .eq('workspace_id', ctx.workspaceId)
    .eq('user_id', ctx.userId)
    .eq('status', 'active')
    .maybeSingle();

  if (!membership) {
    throw new Error('Unauthorized workspace tool execution');
  }

  const { data: wsRow } = await ctx.supabase
    .from('workspaces')
    .select('base_currency')
    .eq('id', ctx.workspaceId)
    .maybeSingle();

  const baseCurrency = (wsRow?.base_currency || 'INR').toUpperCase();
  const currencySymbol = getCurrencyConfig(baseCurrency).symbol;

  const now = new Date();
  const monthStart = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-01`;
  const today = now.toISOString().slice(0, 10);
  const startDate = args.startDate || monthStart;
  const endDate = args.endDate || today;

  switch (toolName) {
    case 'get_expense_summary':
    case 'get_income_summary': {
      const txns = await loadWorkspaceTransactions(ctx, startDate, endDate);
      return {
        period: { startDate, endDate },
        currency: baseCurrency,
        currencySymbol,
        ...calculateCashFlowSummary(txns),
      };
    }
    case 'get_category_breakdown': {
      const [txns, cats] = await Promise.all([
        loadWorkspaceTransactions(ctx, startDate, endDate),
        ctx.supabase
          .from('categories')
          .select('id, name')
          .or(`workspace_id.is.null,workspace_id.eq.${ctx.workspaceId}`),
      ]);
      const lookup: Record<string, string> = {};
      for (const c of cats.data ?? []) lookup[c.id] = c.name;
      return {
        period: { startDate, endDate },
        currency: baseCurrency,
        currencySymbol,
        categories: calculateCategoryBreakdown(txns, lookup),
      };
    }
    case 'get_budget_status': {
      const [{ data: budgets }, txns] = await Promise.all([
        ctx.supabase
          .from('budgets')
          .select('*, budget_categories(category_id)')
          .eq('workspace_id', ctx.workspaceId)
          .eq('is_active', true),
        loadWorkspaceTransactions(ctx),
      ]);
      return (budgets ?? []).map((b) => ({
        name: b.name,
        limit: b.amount_limit,
        currency: b.currency,
        ...calculateBudgetMetrics({
          limit: b.amount_limit,
          startDate: b.start_date,
          endDate: b.end_date,
          categoryIds: (b.budget_categories ?? []).map((c: { category_id: string }) => c.category_id),
          alertThresholds: b.alert_thresholds ?? [50, 75, 90, 100],
          transactions: txns,
        }),
      }));
    }
    case 'get_account_balances': {
      const { data } = await ctx.supabase
        .from('accounts')
        .select('name, account_type, currency, current_balance')
        .eq('workspace_id', ctx.workspaceId)
        .eq('is_archived', false);
      return data ?? [];
    }
    case 'get_upcoming_bills': {
      const { data } = await ctx.supabase
        .from('bills')
        .select('name, biller, amount, currency, due_date, status')
        .eq('workspace_id', ctx.workspaceId)
        .in('status', ['upcoming', 'overdue'])
        .order('due_date', { ascending: true })
        .limit(15);
      return data ?? [];
    }
    case 'get_subscription_summary': {
      const { data } = await ctx.supabase
        .from('subscriptions')
        .select('name, provider, amount, currency, billing_frequency, next_payment_date, status')
        .eq('workspace_id', ctx.workspaceId)
        .eq('status', 'active');
      const total = (data ?? []).reduce((s, r) => s.plus(r.amount), new Decimal(0));
      return {
        currency: baseCurrency,
        currencySymbol,
        activeCount: (data ?? []).length,
        activeSumRaw: total.toFixed(2),
        items: data ?? [],
      };
    }
    case 'get_savings_progress': {
      const { data } = await ctx.supabase
        .from('savings_goals')
        .select('name, target_amount, current_amount, currency, target_date, status')
        .eq('workspace_id', ctx.workspaceId);
      return data ?? [];
    }
    case 'get_net_worth': {
      const [accs, debts, inv] = await Promise.all([
        ctx.supabase.from('accounts').select('*').eq('workspace_id', ctx.workspaceId).eq('is_archived', false),
        ctx.supabase.from('debts').select('*').eq('workspace_id', ctx.workspaceId),
        ctx.supabase.from('investment_holdings').select('*').eq('workspace_id', ctx.workspaceId),
      ]);
      const mappedAccs: Account[] = (accs.data ?? []).map((a) => ({
        id: a.id,
        workspaceId: a.workspace_id,
        name: a.name,
        accountType: a.account_type,
        institution: a.institution,
        currency: a.currency,
        openingBalance: String(a.opening_balance),
        currentBalance: String(a.current_balance),
        maskedReference: a.masked_reference,
        isArchived: a.is_archived,
        notes: a.notes,
        createdAt: a.created_at,
        updatedAt: a.updated_at,
      }));
      const mappedDebts: DebtRecord[] = (debts.data ?? []).map((d) => ({
        id: d.id,
        workspaceId: d.workspace_id,
        direction: d.direction,
        counterparty: d.counterparty,
        principalAmount: String(d.principal_amount),
        outstandingPrincipal: String(d.outstanding_principal),
        interestRateAnnual: String(d.interest_rate_annual),
        currency: d.currency,
        dueDate: d.due_date,
        status: d.status,
        notes: d.notes,
      }));
      const mappedInv: InvestmentHolding[] = (inv.data ?? []).map((h) => ({
        id: h.id,
        workspaceId: h.workspace_id,
        accountId: h.investment_account_id,
        assetName: h.asset_name,
        symbol: h.symbol,
        assetType: h.asset_type,
        units: String(h.units),
        averageBuyPrice: String(h.average_buy_price),
        currentPrice: String(h.current_price),
        currency: h.currency,
        valuationSource: h.valuation_source,
        lastValuedAt: h.last_valued_at,
      }));
      return {
        currency: baseCurrency,
        currencySymbol,
        ...calculateNetWorth({ accounts: mappedAccs, debts: mappedDebts, investments: mappedInv }),
      };
    }
    case 'search_transactions': {
      const q = (args.query || '').trim();
      let query = ctx.supabase
        .from('transactions')
        .select('transaction_date, type, amount, currency, merchant, description')
        .eq('workspace_id', ctx.workspaceId)
        .is('deleted_at', null)
        .order('transaction_date', { ascending: false })
        .limit(15);
      if (q) {
        query = query.or(`description.ilike.%${q}%,merchant.ilike.%${q}%`);
      }
      const { data } = await query;
      return data ?? [];
    }
  }
}
