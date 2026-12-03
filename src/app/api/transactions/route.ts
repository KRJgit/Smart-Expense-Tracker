import { NextRequest } from 'next/server';
import { convertCurrencyExact, fetchExchangeRate } from '@/lib/currency/converter';
import { validateTransactionSplits } from '@/lib/financial/ledger';
import { apiError, apiOk, requireWorkspaceRole, writeAuditLog } from '@/lib/security/auth-guard';
import { createTransactionSchema } from '@/lib/validation/financial';

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const workspaceId = url.searchParams.get('workspaceId');
  if (!workspaceId) {
    return apiError('VALIDATION_ERROR', 'workspaceId query parameter is required.', 400);
  }

  const auth = await requireWorkspaceRole(workspaceId);
  if (!auth.ok) return auth.response;

  const page = Math.max(1, Number(url.searchParams.get('page') || 1));
  const pageSize = Math.min(100, Math.max(1, Number(url.searchParams.get('pageSize') || 25)));
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  const startDate = url.searchParams.get('startDate');
  const endDate = url.searchParams.get('endDate');
  const categoryId = url.searchParams.get('categoryId');
  const accountId = url.searchParams.get('accountId');
  const type = url.searchParams.get('type');
  const merchant = url.searchParams.get('merchant');
  const search = url.searchParams.get('q');
  const minAmount = url.searchParams.get('minAmount');
  const maxAmount = url.searchParams.get('maxAmount');
  const sortBy = url.searchParams.get('sortBy') || 'transaction_date';
  const sortDir = url.searchParams.get('sortDir') === 'asc';

  const allowedSortColumns = new Set(['transaction_date', 'amount', 'created_at', 'merchant']);
  const safeSort = allowedSortColumns.has(sortBy) ? sortBy : 'transaction_date';

  let query = auth.ctx.supabase
    .from('transactions')
    .select(
      '*, accounts!inner(name), categories:categories!transactions_category_id_fkey(name), transaction_splits(id, category_id, amount, notes, categories(name))',
      { count: 'exact' }
    )
    .eq('workspace_id', workspaceId)
    .is('deleted_at', null);

  if (startDate) query = query.gte('transaction_date', startDate);
  if (endDate) query = query.lte('transaction_date', endDate);
  if (categoryId) query = query.eq('category_id', categoryId);
  if (accountId) query = query.eq('account_id', accountId);
  if (type) query = query.eq('type', type);
  if (merchant) query = query.ilike('merchant', `%${merchant}%`);
  if (minAmount) query = query.gte('amount', minAmount);
  if (maxAmount) query = query.lte('amount', maxAmount);
  if (search) {
    query = query.or(`description.ilike.%${search}%,merchant.ilike.%${search}%,notes.ilike.%${search}%`);
  }

  const { data, count, error } = await query
    .order(safeSort, { ascending: sortDir })
    .order('created_at', { ascending: false })
    .range(from, to);

  if (error) return apiError('TRANSACTIONS_FETCH_FAILED', error.message, 500);

  return apiOk(data ?? [], { page, pageSize, total: count ?? 0 });
}

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError('INVALID_JSON', 'Invalid JSON body.', 400);
  }

  const parsed = createTransactionSchema.safeParse(body);
  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'Invalid transaction payload.', 400, parsed.error.flatten());
  }

  const input = parsed.data;
  const auth = await requireWorkspaceRole(input.workspaceId, [
    'owner',
    'admin',
    'accountant',
    'member',
  ]);
  if (!auth.ok) return auth.response;

  const splitCheck = validateTransactionSplits(input.amount, input.splits);
  if (!splitCheck.valid) {
    return apiError('SPLIT_MISMATCH', splitCheck.error ?? 'Split totals mismatch.', 400);
  }

  const { data: workspace } = await auth.ctx.supabase
    .from('workspaces')
    .select('base_currency')
    .eq('id', input.workspaceId)
    .single();

  const baseCurrency = workspace?.base_currency ?? 'INR';
  let rate = input.exchangeRate ?? '1';
  if (input.currency.toUpperCase() !== baseCurrency && !input.exchangeRate) {
    const live = await fetchExchangeRate(input.currency, baseCurrency);
    if (live) {
      rate = live.rate;
    }
  }

  const conversion = convertCurrencyExact({
    amount: input.amount,
    fromCurrency: input.currency,
    toCurrency: baseCurrency,
    exchangeRate: rate,
  });

  const splitsJson = input.splits.map((s) => ({
    category_id: s.categoryId,
    amount: s.amount,
    notes: s.notes ?? null,
  }));

  const { data: txnId, error } = await auth.ctx.supabase.rpc('create_transaction_atomic', {
    p_workspace_id: input.workspaceId,
    p_account_id: input.accountId,
    p_type: input.type,
    p_amount: conversion.originalAmount,
    p_currency: conversion.originalCurrency,
    p_base_amount: conversion.convertedAmount,
    p_base_currency: conversion.targetCurrency,
    p_exchange_rate: conversion.rate,
    p_transaction_date: input.transactionDate,
    p_merchant: input.merchant ?? null,
    p_description: input.description,
    p_category_id: input.categoryId ?? null,
    p_subcategory_id: input.subcategoryId ?? null,
    p_payment_method: input.paymentMethod ?? null,
    p_notes: input.notes ?? null,
    p_is_reimbursable: input.isReimbursable,
    p_linked_transaction_id: input.linkedTransactionId ?? null,
    p_idempotency_key: input.idempotencyKey ?? null,
    p_splits: splitsJson,
  });

  if (error || !txnId) {
    return apiError('TRANSACTION_CREATE_FAILED', error?.message ?? 'Create failed', 500);
  }

  if (input.tags.length > 0) {
    for (const tagName of input.tags) {
      const clean = tagName.trim();
      if (!clean) continue;
      const { data: tagRow } = await auth.ctx.supabase
        .from('tags')
        .upsert({ workspace_id: input.workspaceId, name: clean }, { onConflict: 'workspace_id,name' })
        .select('id')
        .single();
      if (tagRow) {
        await auth.ctx.supabase
          .from('transaction_tags')
          .upsert({ transaction_id: txnId, tag_id: tagRow.id, workspace_id: input.workspaceId });
      }
    }
  }

  await writeAuditLog({
    workspaceId: input.workspaceId,
    actorUserId: auth.ctx.userId,
    action: 'transaction.created',
    entityType: 'transaction',
    entityId: String(txnId),
    summary: { type: input.type, amount: input.amount, currency: input.currency },
  });

  return apiOk({ id: txnId, conversion }, undefined, 201);
}
