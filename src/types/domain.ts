export type WorkspaceContext = 'personal' | 'family' | 'business';
export type WorkspaceRole = 'owner' | 'admin' | 'accountant' | 'member' | 'viewer';

export type AccountType =
  | 'cash'
  | 'savings'
  | 'current'
  | 'bank'
  | 'credit_card'
  | 'debit_card'
  | 'wallet'
  | 'upi'
  | 'investment'
  | 'custom';

export type TransactionType =
  | 'expense'
  | 'income'
  | 'transfer'
  | 'refund'
  | 'reimbursement'
  | 'debt_received'
  | 'debt_repaid'
  | 'lending'
  | 'borrowing';

export type TransactionStatus = 'posted' | 'pending' | 'reconciled' | 'reversed';
export type RecurrenceFrequency = 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'yearly' | 'custom';
export type SyncStatus = 'synced' | 'pending' | 'syncing' | 'conflict' | 'failed';

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  avatarUrl: string | null;
  preferredCurrency: string;
  countryCode: string;
  locale: string;
  timezone: string;
  financialMonthStart: number;
  onboardingCompleted: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Workspace {
  id: string;
  name: string;
  context: WorkspaceContext;
  baseCurrency: string;
  ownerId: string;
  role: WorkspaceRole;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceMember {
  id: string;
  workspaceId: string;
  userId: string;
  email: string;
  fullName: string;
  role: WorkspaceRole;
  status: 'active' | 'invited' | 'suspended';
  joinedAt: string;
}

export interface Account {
  id: string;
  workspaceId: string;
  name: string;
  accountType: AccountType;
  institution: string | null;
  currency: string;
  openingBalance: string;
  currentBalance: string;
  maskedReference: string | null;
  isArchived: boolean;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Category {
  id: string;
  workspaceId: string | null;
  parentId: string | null;
  name: string;
  kind: 'expense' | 'income' | 'both';
  icon: string;
  color: string;
  isSystem: boolean;
}

export interface TransactionSplit {
  id: string;
  transactionId: string;
  categoryId: string;
  categoryName?: string;
  amount: string;
  notes: string | null;
}

export interface Transaction {
  id: string;
  workspaceId: string;
  accountId: string;
  accountName?: string;
  type: TransactionType;
  amount: string;
  currency: string;
  baseAmount: string;
  baseCurrency: string;
  exchangeRate: string;
  transactionDate: string;
  merchant: string | null;
  description: string;
  categoryId: string | null;
  categoryName?: string;
  subcategoryId: string | null;
  paymentMethod: string | null;
  tags: string[];
  notes: string | null;
  status: TransactionStatus;
  isReimbursable: boolean;
  reimbursementStatus?: 'none' | 'pending' | 'approved' | 'reimbursed';
  linkedTransactionId: string | null;
  transferGroupId: string | null;
  recurrenceId: string | null;
  idempotencyKey: string | null;
  splits: TransactionSplit[];
  attachmentCount?: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  syncStatus?: SyncStatus;
}

export interface Budget {
  id: string;
  workspaceId: string;
  name: string;
  periodType: 'monthly' | 'custom';
  categoryId: string | null;
  categoryName?: string;
  amountLimit: string;
  currency: string;
  startDate: string;
  endDate: string;
  alertThresholds: number[];
  spentAmount: string;
  remainingAmount: string;
  utilizationPercent: number;
  isActive: boolean;
}

export interface SavingsGoal {
  id: string;
  workspaceId: string;
  name: string;
  category: string;
  targetAmount: string;
  currentAmount: string;
  currency: string;
  targetDate: string | null;
  accountId: string | null;
  progressPercent: number;
  suggestedMonthlyContribution: string | null;
  status: 'active' | 'completed' | 'paused';
}

export interface DebtRecord {
  id: string;
  workspaceId: string;
  direction: 'owed_by_me' | 'owed_to_me';
  counterparty: string;
  principalAmount: string;
  outstandingPrincipal: string;
  interestRateAnnual: string;
  currency: string;
  dueDate: string | null;
  status: 'active' | 'partially_paid' | 'settled';
  notes: string | null;
}

export interface SubscriptionItem {
  id: string;
  workspaceId: string;
  name: string;
  provider: string;
  amount: string;
  currency: string;
  billingFrequency: RecurrenceFrequency;
  nextPaymentDate: string;
  accountId: string | null;
  categoryId: string | null;
  status: 'active' | 'paused' | 'cancelled' | 'suggested';
  autoDetected: boolean;
}

export interface InvestmentHolding {
  id: string;
  workspaceId: string;
  accountId: string | null;
  assetName: string;
  symbol: string | null;
  assetType: 'stock' | 'mutual_fund' | 'etf' | 'fixed_deposit' | 'bond' | 'other';
  units: string;
  averageBuyPrice: string;
  currentPrice: string;
  currency: string;
  valuationSource: 'user_entered' | 'imported' | 'live_market' | 'delayed_market';
  lastValuedAt: string;
}

export interface NotificationItem {
  id: string;
  workspaceId: string;
  type:
    | 'budget_alert'
    | 'bill_reminder'
    | 'subscription_renewal'
    | 'savings_milestone'
    | 'debt_reminder'
    | 'unusual_spending'
    | 'import_complete'
    | 'sync_failure';
  title: string;
  message: string;
  severity: 'info' | 'warning' | 'critical';
  isRead: boolean;
  createdAt: string;
}

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: unknown;
  };
  meta?: {
    page?: number;
    pageSize?: number;
    total?: number;
  };
}
