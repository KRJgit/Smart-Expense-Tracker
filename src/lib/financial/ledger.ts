import Decimal from 'decimal.js';
import type {
  Account,
  DebtRecord,
  InvestmentHolding,
  Transaction,
  TransactionType,
} from '@/types/domain';

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export function toDecimal(value: string | number | Decimal | null | undefined): Decimal {
  if (value === null || value === undefined || value === '') return new Decimal(0);
  return new Decimal(value);
}

export function formatDecimalFixed(value: Decimal | string | number, decimals = 4): string {
  return toDecimal(value).toDecimalPlaces(decimals, Decimal.ROUND_HALF_UP).toFixed(decimals);
}

export function computeBalanceDelta(type: TransactionType, amount: string | number): Decimal {
  const amt = toDecimal(amount).abs();
  switch (type) {
    case 'income':
    case 'refund':
    case 'reimbursement':
    case 'debt_received':
    case 'borrowing':
      return amt;
    case 'expense':
    case 'debt_repaid':
    case 'lending':
      return amt.negated();
    case 'transfer':
      return new Decimal(0);
  }
}

export interface SplitInput {
  categoryId: string;
  amount: string | number;
  notes?: string | null;
}

export function validateTransactionSplits(
  parentAmount: string | number,
  splits: SplitInput[]
): { valid: boolean; error?: string; total: string } {
  if (splits.length === 0) {
    return { valid: true, total: '0.0000' };
  }

  const target = toDecimal(parentAmount).toDecimalPlaces(4);
  if (target.lte(0)) {
    return { valid: false, error: 'Parent transaction amount must be positive.', total: '0.0000' };
  }

  let sum = new Decimal(0);
  for (const split of splits) {
    const part = toDecimal(split.amount);
    if (part.lte(0)) {
      return {
        valid: false,
        error: 'Each split allocation must be greater than zero.',
        total: formatDecimalFixed(sum),
      };
    }
    if (!split.categoryId) {
      return {
        valid: false,
        error: 'Each split allocation must select a category.',
        total: formatDecimalFixed(sum),
      };
    }
    sum = sum.plus(part);
  }

  const normalizedSum = sum.toDecimalPlaces(4);
  if (!normalizedSum.equals(target)) {
    return {
      valid: false,
      error: `Split allocations total (${normalizedSum.toFixed(2)}) must equal transaction amount (${target.toFixed(2)}).`,
      total: formatDecimalFixed(normalizedSum),
    };
  }

  return { valid: true, total: formatDecimalFixed(normalizedSum) };
}

export interface CashFlowSummary {
  totalIncome: string;
  grossExpenses: string;
  totalRefunds: string;
  netExpenses: string;
  netCashFlow: string;
  reimbursementsReceived: string;
}

/**
 * Computes cash flow from persisted transactions.
 * - Transfers & credit card payments are excluded so owned-account movements never inflate income/expenses.
 * - Debt principal movements are excluded from ordinary operating income/expenses.
 * - Refunds reduce net expenses without deleting gross historical expense entries.
 */
export function calculateCashFlowSummary(transactions: Transaction[]): CashFlowSummary {
  let income = new Decimal(0);
  let grossExpenses = new Decimal(0);
  let refunds = new Decimal(0);
  let reimbursements = new Decimal(0);

  for (const txn of transactions) {
    if (txn.status === 'reversed') continue;
    const baseAmt = toDecimal(txn.baseAmount || txn.amount);

    switch (txn.type) {
      case 'income':
        income = income.plus(baseAmt);
        break;
      case 'expense':
        grossExpenses = grossExpenses.plus(baseAmt);
        break;
      case 'refund':
        refunds = refunds.plus(baseAmt);
        break;
      case 'reimbursement':
        reimbursements = reimbursements.plus(baseAmt);
        break;
      case 'transfer':
      case 'debt_received':
      case 'debt_repaid':
      case 'lending':
      case 'borrowing':
        break;
    }
  }

  const netExpenses = Decimal.max(new Decimal(0), grossExpenses.minus(refunds));
  const netCashFlow = income.minus(netExpenses);

  return {
    totalIncome: formatDecimalFixed(income, 2),
    grossExpenses: formatDecimalFixed(grossExpenses, 2),
    totalRefunds: formatDecimalFixed(refunds, 2),
    netExpenses: formatDecimalFixed(netExpenses, 2),
    netCashFlow: formatDecimalFixed(netCashFlow, 2),
    reimbursementsReceived: formatDecimalFixed(reimbursements, 2),
  };
}

export interface CategoryBreakdownItem {
  categoryId: string;
  categoryName: string;
  amount: string;
  percentage: number;
}

export function calculateCategoryBreakdown(
  transactions: Transaction[],
  categoryLookup: Record<string, string> = {}
): CategoryBreakdownItem[] {
  const totals = new Map<string, Decimal>();

  const addToCategory = (catId: string, delta: Decimal) => {
    totals.set(catId, (totals.get(catId) ?? new Decimal(0)).plus(delta));
  };

  for (const txn of transactions) {
    if (txn.status === 'reversed') continue;
    if (txn.type !== 'expense' && txn.type !== 'refund') continue;

    const sign = txn.type === 'refund' ? -1 : 1;
    const rate = toDecimal(txn.exchangeRate || 1);

    if (txn.splits && txn.splits.length > 0 && txn.type === 'expense') {
      for (const split of txn.splits) {
        const converted = toDecimal(split.amount).times(rate);
        addToCategory(split.categoryId, converted);
      }
    } else {
      const catId = txn.categoryId || 'uncategorized';
      const baseAmt = toDecimal(txn.baseAmount || txn.amount).times(sign);
      addToCategory(catId, baseAmt);
    }
  }

  let grandTotal = new Decimal(0);
  const positiveRows: Array<{ categoryId: string; amount: Decimal }> = [];
  for (const [categoryId, amt] of totals.entries()) {
    const net = Decimal.max(new Decimal(0), amt);
    if (net.gt(0)) {
      grandTotal = grandTotal.plus(net);
      positiveRows.push({ categoryId, amount: net });
    }
  }

  return positiveRows
    .sort((a, b) => b.amount.comparedTo(a.amount))
    .map((row) => ({
      categoryId: row.categoryId,
      categoryName: categoryLookup[row.categoryId] ?? 'Uncategorized',
      amount: formatDecimalFixed(row.amount, 2),
      percentage: grandTotal.gt(0)
        ? Number(row.amount.div(grandTotal).times(100).toDecimalPlaces(1).toString())
        : 0,
    }));
}

export interface BudgetCalculationResult {
  spentAmount: string;
  remainingAmount: string;
  utilizationPercent: number;
  triggeredThresholds: number[];
}

export function calculateBudgetMetrics(params: {
  limit: string | number;
  startDate: string;
  endDate: string;
  categoryIds: string[];
  alertThresholds: number[];
  transactions: Transaction[];
}): BudgetCalculationResult {
  const limit = toDecimal(params.limit);
  const hasCategoryFilter = params.categoryIds.length > 0;
  const catSet = new Set(params.categoryIds);

  let spent = new Decimal(0);

  for (const txn of params.transactions) {
    if (txn.status === 'reversed') continue;
    if (txn.transactionDate < params.startDate || txn.transactionDate > params.endDate) continue;
    if (txn.type !== 'expense' && txn.type !== 'refund') continue;

    const rate = toDecimal(txn.exchangeRate || 1);

    if (txn.type === 'expense' && txn.splits && txn.splits.length > 0) {
      for (const split of txn.splits) {
        if (!hasCategoryFilter || catSet.has(split.categoryId)) {
          spent = spent.plus(toDecimal(split.amount).times(rate));
        }
      }
    } else {
      if (!hasCategoryFilter || (txn.categoryId && catSet.has(txn.categoryId))) {
        const baseAmt = toDecimal(txn.baseAmount || txn.amount);
        spent = txn.type === 'refund' ? spent.minus(baseAmt) : spent.plus(baseAmt);
      }
    }
  }

  const netSpent = Decimal.max(new Decimal(0), spent);
  const remaining = limit.minus(netSpent);
  const utilization = limit.gt(0)
    ? Number(netSpent.div(limit).times(100).toDecimalPlaces(1).toString())
    : 0;

  const triggered = params.alertThresholds.filter((t) => utilization >= t).sort((a, b) => a - b);

  return {
    spentAmount: formatDecimalFixed(netSpent, 2),
    remainingAmount: formatDecimalFixed(remaining, 2),
    utilizationPercent: utilization,
    triggeredThresholds: triggered,
  };
}

export interface NetWorthBreakdown {
  totalAssets: string;
  totalInvestments: string;
  totalReceivables: string;
  totalLiabilities: string;
  netWorth: string;
  availableLiquidBalance: string;
}

export function calculateNetWorth(params: {
  accounts: Account[];
  debts: DebtRecord[];
  investments: InvestmentHolding[];
}): NetWorthBreakdown {
  let cashAndBankAssets = new Decimal(0);
  let creditCardLiabilities = new Decimal(0);

  for (const acc of params.accounts) {
    if (acc.isArchived) continue;
    const bal = toDecimal(acc.currentBalance);
    if (acc.accountType === 'credit_card') {
      if (bal.lt(0)) {
        creditCardLiabilities = creditCardLiabilities.plus(bal.abs());
      } else {
        cashAndBankAssets = cashAndBankAssets.plus(bal);
      }
    } else {
      cashAndBankAssets = cashAndBankAssets.plus(bal);
    }
  }

  let investmentValue = new Decimal(0);
  for (const holding of params.investments) {
    investmentValue = investmentValue.plus(
      toDecimal(holding.units).times(toDecimal(holding.currentPrice))
    );
  }

  let receivables = new Decimal(0);
  let debtLiabilities = new Decimal(0);
  for (const debt of params.debts) {
    if (debt.status === 'settled') continue;
    const outstanding = toDecimal(debt.outstandingPrincipal);
    if (debt.direction === 'owed_to_me') {
      receivables = receivables.plus(outstanding);
    } else {
      debtLiabilities = debtLiabilities.plus(outstanding);
    }
  }

  const totalAssets = cashAndBankAssets.plus(investmentValue).plus(receivables);
  const totalLiabilities = creditCardLiabilities.plus(debtLiabilities);
  const netWorth = totalAssets.minus(totalLiabilities);

  return {
    totalAssets: formatDecimalFixed(totalAssets, 2),
    totalInvestments: formatDecimalFixed(investmentValue, 2),
    totalReceivables: formatDecimalFixed(receivables, 2),
    totalLiabilities: formatDecimalFixed(totalLiabilities, 2),
    netWorth: formatDecimalFixed(netWorth, 2),
    availableLiquidBalance: formatDecimalFixed(cashAndBankAssets, 2),
  };
}

export function splitDebtRepayment(params: {
  outstandingPrincipal: string | number;
  annualInterestRatePercent: string | number;
  daysElapsed: number;
  paymentAmount: string | number;
}): {
  interestPortion: string;
  principalPortion: string;
  remainingPrincipal: string;
} {
  const principal = toDecimal(params.outstandingPrincipal);
  const rate = toDecimal(params.annualInterestRatePercent).div(100);
  const payment = toDecimal(params.paymentAmount);

  const accruedInterest = principal
    .times(rate)
    .times(Math.max(0, params.daysElapsed))
    .div(365)
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

  const interestPortion = Decimal.min(payment, accruedInterest);
  const principalPortion = Decimal.min(principal, payment.minus(interestPortion));
  const remainingPrincipal = Decimal.max(new Decimal(0), principal.minus(principalPortion));

  return {
    interestPortion: formatDecimalFixed(interestPortion, 2),
    principalPortion: formatDecimalFixed(principalPortion, 2),
    remainingPrincipal: formatDecimalFixed(remainingPrincipal, 2),
  };
}
