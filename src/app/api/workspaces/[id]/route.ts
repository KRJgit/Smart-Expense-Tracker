import { NextRequest } from 'next/server';
import { z } from 'zod';
import { apiError, apiOk, requireWorkspaceRole, writeAuditLog } from '@/lib/security/auth-guard';

const patchWorkspaceSchema = z.object({
  name: z.string().min(2).max(80).optional(),
  baseCurrency: z.string().length(3).optional(),
});

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const auth = await requireWorkspaceRole(id);
  if (!auth.ok) return auth.response;

  const { data, error } = await auth.ctx.supabase
    .from('workspaces')
    .select('*')
    .eq('id', id)
    .is('deleted_at', null)
    .maybeSingle();

  if (error || !data) {
    return apiError('NOT_FOUND', 'Workspace not found.', 404);
  }

  return apiOk({ ...data, role: auth.role });
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const auth = await requireWorkspaceRole(id, ['owner', 'admin']);
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError('INVALID_JSON', 'Invalid JSON body.', 400);
  }

  const parsed = patchWorkspaceSchema.safeParse(body);
  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'Invalid workspace update.', 400, parsed.error.flatten());
  }

  const patch: Record<string, unknown> = {};
  if (parsed.data.name) patch.name = parsed.data.name;
  if (parsed.data.baseCurrency) patch.base_currency = parsed.data.baseCurrency.toUpperCase();

  const { data, error } = await auth.ctx.supabase
    .from('workspaces')
    .update(patch)
    .eq('id', id)
    .select('*')
    .single();

  if (error) return apiError('WORKSPACE_UPDATE_FAILED', error.message, 500);

  await writeAuditLog({
    workspaceId: id,
    actorUserId: auth.ctx.userId,
    action: 'workspace.updated',
    entityType: 'workspace',
    entityId: id,
    summary: patch,
  });

  return apiOk(data);
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const auth = await requireWorkspaceRole(id, ['owner']);
  if (!auth.ok) return auth.response;

  const { error } = await auth.ctx.supabase
    .from('workspaces')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', id);

  if (error) return apiError('WORKSPACE_DELETE_FAILED', error.message, 500);

  await writeAuditLog({
    workspaceId: id,
    actorUserId: auth.ctx.userId,
    action: 'workspace.archived',
    entityType: 'workspace',
    entityId: id,
  });

  return apiOk({ archived: true });
}
