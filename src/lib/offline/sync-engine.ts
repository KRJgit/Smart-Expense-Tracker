import { getOfflineDb, type SyncOperationRecord } from '@/lib/offline/db';
import { generateIdempotencyKey } from '@/lib/utils';

export function computeBackoffDelayMs(retryCount: number): number {
  const base = 1500;
  const max = 5 * 60 * 1000;
  return Math.min(max, base * Math.pow(2, Math.max(0, retryCount)));
}

export async function enqueueOfflineOperation(params: {
  userId: string;
  workspaceId: string;
  localRecordId: string;
  entityType: SyncOperationRecord['entityType'];
  action: SyncOperationRecord['action'];
  payload: Record<string, unknown>;
  baseVersion?: number;
}): Promise<SyncOperationRecord> {
  const op: SyncOperationRecord = {
    opId: generateIdempotencyKey('sync'),
    localRecordId: params.localRecordId,
    serverRecordId: null,
    userId: params.userId,
    workspaceId: params.workspaceId,
    entityType: params.entityType,
    action: params.action,
    payload: params.payload,
    baseVersion: params.baseVersion,
    createdAt: new Date().toISOString(),
    status: 'pending',
    retryCount: 0,
    nextRetryAt: new Date().toISOString(),
    lastError: null,
  };

  const db = getOfflineDb();
  if (db) {
    await db.syncOperations.put(op);
  }
  return op;
}

export interface SyncProcessSummary {
  processed: number;
  synced: number;
  conflicts: number;
  failed: number;
}

export async function processSyncQueue(workspaceId?: string): Promise<SyncProcessSummary> {
  const db = getOfflineDb();
  if (!db) return { processed: 0, synced: 0, conflicts: 0, failed: 0 };

  const nowIso = new Date().toISOString();
  const candidates = await db.syncOperations
    .where('status')
    .anyOf(['pending', 'failed'])
    .toArray();

  const eligible = candidates
    .filter((op) => (!workspaceId || op.workspaceId === workspaceId) && op.nextRetryAt <= nowIso)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  let synced = 0;
  let conflicts = 0;
  let failed = 0;

  for (const op of eligible) {
    await db.syncOperations.update(op.opId, { status: 'syncing' });

    try {
      const res = await fetch('/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          operationId: op.opId,
          workspaceId: op.workspaceId,
          entityType: op.entityType,
          localRecordId: op.localRecordId,
          action: op.action,
          payload: op.payload,
          baseVersion: op.baseVersion,
        }),
      });

      if (res.status === 409) {
        const conflictJson = (await res.json()) as {
          error?: { details?: { serverRecord?: Record<string, unknown> } };
        };
        await db.syncOperations.update(op.opId, {
          status: 'conflict',
          lastError: 'Version conflict detected on server',
        });
        await db.syncConflicts.put({
          id: `conflict_${op.opId}`,
          opId: op.opId,
          workspaceId: op.workspaceId,
          entityType: op.entityType,
          recordId: op.localRecordId,
          localPayload: op.payload,
          serverPayload: conflictJson.error?.details?.serverRecord ?? {},
          createdAt: new Date().toISOString(),
          resolved: false,
        });
        conflicts += 1;
        continue;
      }

      if (!res.ok) {
        const errJson = (await res.json().catch(() => ({}))) as {
          error?: { message?: string };
        };
        const nextRetry = op.retryCount + 1;
        const delayMs = computeBackoffDelayMs(nextRetry);
        await db.syncOperations.update(op.opId, {
          status: 'failed',
          retryCount: nextRetry,
          nextRetryAt: new Date(Date.now() + delayMs).toISOString(),
          lastError: errJson.error?.message ?? `HTTP ${res.status}`,
        });
        failed += 1;
        continue;
      }

      const okJson = (await res.json()) as { data?: { serverRecordId?: string } };
      await db.syncOperations.update(op.opId, {
        status: 'synced',
        serverRecordId: okJson.data?.serverRecordId ?? null,
        lastError: null,
      });

      if (op.entityType === 'transaction') {
        await db.transactions.update(op.localRecordId, { syncStatus: 'synced' });
      }
      synced += 1;
    } catch (err) {
      const nextRetry = op.retryCount + 1;
      const delayMs = computeBackoffDelayMs(nextRetry);
      await db.syncOperations.update(op.opId, {
        status: 'failed',
        retryCount: nextRetry,
        nextRetryAt: new Date(Date.now() + delayMs).toISOString(),
        lastError: err instanceof Error ? err.message : 'Network unavailable',
      });
      failed += 1;
    }
  }

  return {
    processed: eligible.length,
    synced,
    conflicts,
    failed,
  };
}
