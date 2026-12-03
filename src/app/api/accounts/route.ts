import { NextRequest } from 'next/server';
import { apiError, apiOk, requireWorkspaceRole, writeAuditLog } from '@/lib/security/auth-guard';
import { createAccountSchema } from '@/lib/validation/financial';

export async function GET(request: NextRequest) {
  const workspaceId = new URL(request.url).searchParams.get('workspaceId');
  if (!workspaceId) {
    return apiError('VALIDATION_ERROR', 'workspaceId query parameter is required.', 400);
  }

  const auth = await requireWorkspaceRole(workspaceId);
  if (!auth.ok) return auth.response;

  const includeArchived = new URL(request.url).searchParams.get('includeArchived') === 'true';

  let query = auth.ctx.supabase
    .from('accounts')
    .select('*')
    .eq('workspace_id', workspaceId)
    .order('created_at', { ascending: true });

  if (!includeArchived) {
    query = query.eq('is_archived', false);
  }

  const { data, error } = await query;
  if (error) return apiError('ACCOUNTS_FETCH_FAILED', error.message, 500);

  return apiOk(
    (data ?? []).map((row) => ({
      id: row.id,
      workspaceId: row.workspace_id,
      name: row.name,
      accountType: row.account_type,
      institution: row.institution,
      currency: row.currency,
      openingBalance: String(row.opening_balance),
      currentBalance: String(row.current_balance),
      maskedReference: row.masked_reference,
      isArchived: row.is_archived,
      notes: row.notes,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }))
  );
}

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError('INVALID_JSON', 'Invalid JSON body.', 400);
  }

  const parsed = createAccountSchema.safeParse(body);
  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'Invalid account payload.', 400, parsed.error.flatten());
  }

  const input = parsed.data;
  const auth = await requireWorkspaceRole(input.workspaceId, [
    'owner',
    'admin',
    'accountant',
    'member',
  ]);
  if (!auth.ok) return auth.response;

  const { data, error } = await auth.ctx.supabase
    .from('accounts')
    .insert({
      workspace_id: input.workspaceId,
      name: input.name,
      account_type: input.accountType,
      institution: input.institution ?? null,
      currency: input.currency.toUpperCase(),
      opening_balance: input.openingBalance,
      current_balance: input.openingBalance,
      masked_reference: input.maskedReference ?? null,
      notes: input.notes ?? null,
      created_by: auth.ctx.userId,
    })
    .select('*')
    .single();

  if (error || !data) {
    return apiError('ACCOUNT_CREATE_FAILED', error?.message ?? 'Create failed', 500);
  }

  await auth.ctx.supabase.from('account_balance_history').insert({
    workspace_id: input.workspaceId,
    account_id: data.id,
    balance: input.openingBalance,
    delta: input.openingBalance,
    reason: 'opening_balance',
  });

  await writeAuditLog({
    workspaceId: input.workspaceId,
    actorUserId: auth.ctx.userId,
    action: 'account.created',
    entityType: 'account',
    entityId: data.id,
    summary: { name: input.name, accountType: input.accountType, currency: input.currency },
  });

  return apiOk(
    {
      id: data.id,
      workspaceId: data.workspace_id,
      name: data.name,
      accountType: data.account_type,
      institution: data.institution,
      currency: data.currency,
      openingBalance: String(data.opening_balance),
      currentBalance: String(data.current_balance),
      maskedReference: data.masked_reference,
      isArchived: data.is_archived,
      notes: data.notes,
      createdAt: data.created_at,
      updatedAt: data.updated_at,
    },
    undefined,
    201
  );
}
