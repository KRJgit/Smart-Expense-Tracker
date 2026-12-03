import { NextRequest } from 'next/server';
import { z } from 'zod';
import { apiError, apiOk, requireAuth, requireWorkspaceRole, writeAuditLog } from '@/lib/security/auth-guard';

const patchAccountSchema = z.object({
  name: z.string().min(1).max(80).optional(),
  institution: z.string().max(80).nullable().optional(),
  maskedReference: z.string().max(24).nullable().optional(),
  notes: z.string().max(500).nullable().optional(),
  isArchived: z.boolean().optional(),
});

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;

  const { data: account, error } = await auth.ctx.supabase
    .from('accounts')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (error || !account) return apiError('NOT_FOUND', 'Account not found.', 404);

  const memberCheck = await requireWorkspaceRole(account.workspace_id);
  if (!memberCheck.ok) return memberCheck.response;

  const { data: history } = await auth.ctx.supabase
    .from('account_balance_history')
    .select('*')
    .eq('account_id', id)
    .order('recorded_at', { ascending: false })
    .limit(50);

  return apiOk({ account, balanceHistory: history ?? [] });
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;

  const { data: existing } = await auth.ctx.supabase
    .from('accounts')
    .select('id, workspace_id')
    .eq('id', id)
    .maybeSingle();

  if (!existing) return apiError('NOT_FOUND', 'Account not found.', 404);

  const roleCheck = await requireWorkspaceRole(existing.workspace_id, [
    'owner',
    'admin',
    'accountant',
    'member',
  ]);
  if (!roleCheck.ok) return roleCheck.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError('INVALID_JSON', 'Invalid JSON body.', 400);
  }

  const parsed = patchAccountSchema.safeParse(body);
  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'Invalid account update.', 400, parsed.error.flatten());
  }

  const patch: Record<string, unknown> = {};
  if (parsed.data.name !== undefined) patch.name = parsed.data.name;
  if (parsed.data.institution !== undefined) patch.institution = parsed.data.institution;
  if (parsed.data.maskedReference !== undefined)
    patch.masked_reference = parsed.data.maskedReference;
  if (parsed.data.notes !== undefined) patch.notes = parsed.data.notes;
  if (parsed.data.isArchived !== undefined) patch.is_archived = parsed.data.isArchived;

  const { data, error } = await auth.ctx.supabase
    .from('accounts')
    .update(patch)
    .eq('id', id)
    .select('*')
    .single();

  if (error) return apiError('ACCOUNT_UPDATE_FAILED', error.message, 500);

  await writeAuditLog({
    workspaceId: existing.workspace_id,
    actorUserId: auth.ctx.userId,
    action: 'account.updated',
    entityType: 'account',
    entityId: id,
    summary: patch,
  });

  return apiOk(data);
}
