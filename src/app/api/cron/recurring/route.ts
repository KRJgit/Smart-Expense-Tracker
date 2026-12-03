import { NextRequest } from 'next/server';
import { getServerEnv } from '@/config/env';
import { computeBalanceDelta } from '@/lib/financial/ledger';
import { advanceOccurrenceDate } from '@/lib/financial/recurrence';
import { apiError, apiOk } from '@/lib/security/auth-guard';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import type { TransactionType } from '@/types/domain';

export async function GET(request: NextRequest) {
  const env = getServerEnv();
  if (!env.CRON_SECRET) {
    return apiError('CRON_SECRET_NOT_CONFIGURED', 'CRON_SECRET is not configured.', 503);
  }

  const authHeader = request.headers.get('authorization');
  if (authHeader !== `Bearer ${env.CRON_SECRET}`) {
    return apiError('UNAUTHORIZED', 'Invalid cron authorization.', 401);
  }

  const admin = createSupabaseAdminClient();
  if (!admin) {
    return apiError('SUPABASE_NOT_CONFIGURED', 'Supabase admin credentials missing.', 503);
  }

  const today = new Date().toISOString().slice(0, 10);
  const { data: dueSchedules, error } = await admin
    .from('recurring_transactions')
    .select('*')
    .eq('is_paused', false)
    .eq('auto_create', true)
    .lte('next_occurrence', today)
    .limit(100);

  if (error) {
    return apiError('CRON_FETCH_FAILED', error.message, 500);
  }

  let processed = 0;
  let skippedDuplicates = 0;

  for (const sched of dueSchedules ?? []) {
    if (sched.end_date && sched.next_occurrence > sched.end_date) {
      await admin
        .from('recurring_transactions')
        .update({ is_paused: true })
        .eq('id', sched.id);
      continue;
    }

    const { data: existingOcc } = await admin
      .from('recurring_occurrences')
      .select('id')
      .eq('recurring_id', sched.id)
      .eq('occurrence_date', sched.next_occurrence)
      .maybeSingle();

    if (existingOcc) {
      skippedDuplicates += 1;
      continue;
    }

    const idempKey = `rec_${sched.id}_${sched.next_occurrence}`;

    const { data: txn, error: txnErr } = await admin
      .from('transactions')
      .insert({
        workspace_id: sched.workspace_id,
        account_id: sched.account_id,
        type: sched.type,
        amount: sched.amount,
        currency: sched.currency,
        base_amount: sched.amount,
        base_currency: sched.currency,
        exchange_rate: 1,
        transaction_date: sched.next_occurrence,
        merchant: sched.merchant,
        description: sched.description,
        category_id: sched.category_id,
        recurrence_id: sched.id,
        idempotency_key: idempKey,
        created_by: sched.created_by,
      })
      .select('id')
      .single();

    if (!txnErr && txn) {
      const delta = computeBalanceDelta(sched.type as TransactionType, sched.amount);
      if (!delta.isZero()) {
        const { data: acc } = await admin
          .from('accounts')
          .select('current_balance')
          .eq('id', sched.account_id)
          .single();
        if (acc) {
          const nextBal = Number(acc.current_balance) + delta.toNumber();
          await admin
            .from('accounts')
            .update({ current_balance: nextBal.toFixed(4) })
            .eq('id', sched.account_id);
          await admin.from('account_balance_history').insert({
            workspace_id: sched.workspace_id,
            account_id: sched.account_id,
            balance: nextBal.toFixed(4),
            delta: delta.toFixed(4),
            reason: 'recurring_execution',
            reference_transaction_id: txn.id,
          });
        }
      }

      await admin.from('recurring_occurrences').insert({
        workspace_id: sched.workspace_id,
        recurring_id: sched.id,
        occurrence_date: sched.next_occurrence,
        transaction_id: txn.id,
        status: 'created',
      });

      const nextDate = advanceOccurrenceDate(sched.next_occurrence, sched.frequency);
      await admin
        .from('recurring_transactions')
        .update({ next_occurrence: nextDate })
        .eq('id', sched.id);

      processed += 1;
    }
  }

  return apiOk({ date: today, processed, skippedDuplicates });
}
