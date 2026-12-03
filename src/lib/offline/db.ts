import Dexie, { type Table } from 'dexie';
import type {
  Account,
  Budget,
  Category,
  SyncStatus,
  Transaction,
} from '@/types/domain';

export interface LocalDraft {
  id: string;
  workspaceId: string;
  draftType: 'transaction' | 'receipt';
  payload: Record<string, unknown>;
  updatedAt: string;
}

export interface SyncOperationRecord {
  opId: string;
  localRecordId: string;
  serverRecordId: string | null;
  userId: string;
  workspaceId: string;
  entityType: 'transaction' | 'account' | 'transfer' | 'budget' | 'savings_contribution';
  action: 'create' | 'update' | 'delete';
  payload: Record<string, unknown>;
  baseVersion?: number;
  createdAt: string;
  status: SyncStatus;
  retryCount: number;
  nextRetryAt: string;
  lastError: string | null;
}

export interface SyncConflictRecord {
  id: string;
  opId: string;
  workspaceId: string;
  entityType: string;
  recordId: string;
  localPayload: Record<string, unknown>;
  serverPayload: Record<string, unknown>;
  createdAt: string;
  resolved: boolean;
}

export class SmartExpenseDexieDB extends Dexie {
  accounts!: Table<Account, string>;
  categories!: Table<Category, string>;
  transactions!: Table<Transaction, string>;
  budgets!: Table<Budget, string>;
  drafts!: Table<LocalDraft, string>;
  syncOperations!: Table<SyncOperationRecord, string>;
  syncConflicts!: Table<SyncConflictRecord, string>;

  constructor() {
    super('SmartExpenseTrackerDB');
    this.version(1).stores({
      accounts: 'id, workspaceId, accountType, isArchived',
      categories: 'id, workspaceId, kind',
      transactions: 'id, workspaceId, accountId, transactionDate, type, syncStatus',
      budgets: 'id, workspaceId, startDate, endDate',
      drafts: 'id, workspaceId, draftType, updatedAt',
      syncOperations: 'opId, workspaceId, status, nextRetryAt, createdAt',
      syncConflicts: 'id, workspaceId, resolved, createdAt',
    });
  }
}

let dbInstance: SmartExpenseDexieDB | null = null;

export function getOfflineDb(): SmartExpenseDexieDB | null {
  if (typeof indexedDB === 'undefined') return null;
  if (!dbInstance) {
    dbInstance = new SmartExpenseDexieDB();
  }
  return dbInstance;
}

/**
 * Security policy: clears all user-specific cached financial records on logout.
 */
export async function clearOfflineUserData(): Promise<void> {
  const db = getOfflineDb();
  if (!db) return;
  await Promise.all([
    db.accounts.clear(),
    db.categories.clear(),
    db.transactions.clear(),
    db.budgets.clear(),
    db.drafts.clear(),
    db.syncOperations.clear(),
    db.syncConflicts.clear(),
  ]);
}
