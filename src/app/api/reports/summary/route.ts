import { NextRequest } from 'next/server';
import {
  calculateBudgetMetrics,
  calculateCashFlowSummary,
  calculateCategoryBreakdown,
  calculateNetWorth,
} from '@/lib/financial/ledger';
import { apiError, apiOk, requireWorkspaceRole } from '@/lib/security/auth-guard';
import type { Account, DebtRecord, InvestmentHolding, Transaction } from '@/types/domain';

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const workspaceId = url.searchParams.get('workspaceId');
  if (!workspaceId) {
    return apiError('VALIDATION_ERROR', 'workspaceId query parameter is required.', 400);
  }

  const auth = await requireWorkspaceRole(workspaceId);
  if (!auth.ok) return auth.response;

  const now = new Date();
  const defaultStart = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-01`;
  const defaultEnd = now.toISOString().slice(0, 10);

  const startDate = url.searchParams.get('startDate') || defaultStart;
  const endDate = url.searchParams.get('endDate') || defaultEnd;

  const [accountsRes, txnsRes, categoriesRes, budgetsRes, debtsRes, investmentsRes, savingsRes] =
    await Promise.all([
      auth.ctx.supabase
        .from('accounts')
        .select('*')
        .eq('workspace_id', workspaceId)
        .eq('is_archived', false),
      auth.ctx.supabase
        .from('transactions')
        .select('*, transaction_splits(*)')
        .eq('workspace_id', workspaceId)
        .is('deleted_at', null)
        .gte('transaction_date', startDate)
        .lte('transaction_date', endDate)
        .order('transaction_date', { ascending: false }),
      auth.ctx.supabase
        .from('categories')
        .select('id, name')
        .or(`workspace_id.is.null,workspace_id.eq.${workspaceId}`),
      auth.ctx.supabase
        .from('budgets')
        .select('*, budget_categories(category_id)')
        .eq('workspace_id', workspaceId)
        .eq('is_active', true),
      auth.ctx.supabase.from('debts').select('*').eq('workspace_id', workspaceId),
      auth.ctx.supabase.from('investment_holdings').select('*').eq('workspace_id', workspaceId),
      auth.ctx.supabase.from('savings_goals').select('*').eq('workspace_id', workspaceId),
    ]);

  if (txnsRes.error) return apiError('REPORT_FAILED', txnsRes.error.message, 500);

  const categoryLookup: Record<string, string> = {};
  for (const c of categoriesRes.data ?? []) {
    categoryLookup[c.id] = c.name;
  }

  const accounts: Account[] = (accountsRes.data ?? []).map((a) => ({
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

  const transactions: Transaction[] = (txnsRes.data ?? []).map((t) => ({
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
    reimbursementStatus: t.reimbursement_status,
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

  const debts: DebtRecord[] = (debtsRes.data ?? []).map((d) => ({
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

  const investments: InvestmentHolding[] = (investmentsRes.data ?? []).map((h) => ({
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

  const cashFlow = calculateCashFlowSummary(transactions);
  const categories = calculateCategoryBreakdown(transactions, categoryLookup);
  const netWorth = calculateNetWorth({ accounts, debts, investments });

  const budgets = (budgetsRes.data ?? []).map((b) => {
    const catIds = (b.budget_categories ?? []).map((bc: { category_id: string }) => bc.category_id);
    const metrics = calculateBudgetMetrics({
      limit: b.amount_limit,
      startDate: b.start_date,
      endDate: b.end_date,
      categoryIds: catIds,
      alertThresholds: b.alert_thresholds ?? [50, 75, 90, 100],
      transactions,
    });
    return {
      id: b.id,
      name: b.name,
      amountLimit: String(b.amount_limit),
      currency: b.currency,
      startDate: b.start_date,
      endDate: b.end_date,
      ...metrics,
    };
  });

  // Daily time series for charts
  const byDate = new Map<string, { date: string; income: number; expenses: number }>();
  for (const t of transactions) {
    if (t.status === 'reversed') continue;
    if (t.type !== 'income' && t.type !== 'expense') continue;
    const entry = byDate.get(t.transactionDate) ?? { date: t.transactionDate, income: 0, expenses: 0 };
    if (t.type === 'income') entry.income += Number(t.baseAmount);
    if (t.type === 'expense') entry.expenses += Number(t.baseAmount);
    byDate.set(t.transactionDate, entry);
  }
  const cashFlowSeries = Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));

  const savingsTotalTarget = (savingsRes.data ?? []).reduce(
    (acc, g) => acc + Number(g.target_amount),
    0
  );
  const savingsTotalCurrent = (savingsRes.data ?? []).reduce(
    (acc, g) => acc + Number(g.current_amount),
    0
  );

  return apiOk({
    period: { startDate, endDate },
    cashFlow,
    netWorth,
    categories,
    budgets,
    cashFlowSeries,
    savingsProgress: {
      totalTarget: savingsTotalTarget.toFixed(2),
      totalSaved: savingsTotalCurrent.toFixed(2),
      percent:
        savingsTotalTarget > 0
          ? Number(((savingsTotalCurrent / savingsTotalTarget) * 100).toFixed(1))
          : 0,
    },
    recentTransactions: transactions.slice(0, 10),
  });
}
