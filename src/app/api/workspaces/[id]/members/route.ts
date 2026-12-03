import { NextRequest } from 'next/server';
import { z } from 'zod';
import { apiError, apiOk, requireWorkspaceRole, writeAuditLog } from '@/lib/security/auth-guard';

const updateMemberSchema = z.object({
  memberId: z.string().uuid(),
  role: z.enum(['admin', 'accountant', 'member', 'viewer']).optional(),
  status: z.enum(['active', 'suspended']).optional(),
});

const removeMemberSchema = z.object({
  memberId: z.string().uuid(),
});

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const auth = await requireWorkspaceRole(id);
  if (!auth.ok) return auth.response;

  const { data, error } = await auth.ctx.supabase
    .from('workspace_members')
    .select(
      'id, workspace_id, user_id, role, status, joined_at, profiles:profiles!workspace_members_user_id_fkey(email, full_name, avatar_url)'
    )
    .eq('workspace_id', id)
    .order('joined_at', { ascending: true });

  if (error) return apiError('MEMBERS_FETCH_FAILED', error.message, 500);
  return apiOk(data ?? []);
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

  const parsed = updateMemberSchema.safeParse(body);
  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'Invalid member update.', 400, parsed.error.flatten());
  }

  const { data: target } = await auth.ctx.supabase
    .from('workspace_members')
    .select('id, role, user_id')
    .eq('id', parsed.data.memberId)
    .eq('workspace_id', id)
    .maybeSingle();

  if (!target) return apiError('NOT_FOUND', 'Member not found.', 404);
  if (target.role === 'owner') {
    return apiError('OWNER_IMMUTABLE', 'Workspace owner role cannot be modified.', 400);
  }

  const patch: Record<string, unknown> = {};
  if (parsed.data.role) patch.role = parsed.data.role;
  if (parsed.data.status) patch.status = parsed.data.status;

  const { data, error } = await auth.ctx.supabase
    .from('workspace_members')
    .update(patch)
    .eq('id', parsed.data.memberId)
    .eq('workspace_id', id)
    .select('*')
    .single();

  if (error) return apiError('MEMBER_UPDATE_FAILED', error.message, 500);

  await writeAuditLog({
    workspaceId: id,
    actorUserId: auth.ctx.userId,
    action: 'workspace.member_updated',
    entityType: 'workspace_member',
    entityId: parsed.data.memberId,
    summary: patch,
  });

  return apiOk(data);
}

export async function DELETE(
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

  const parsed = removeMemberSchema.safeParse(body);
  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'memberId is required.', 400);
  }

  const { data: target } = await auth.ctx.supabase
    .from('workspace_members')
    .select('id, role')
    .eq('id', parsed.data.memberId)
    .eq('workspace_id', id)
    .maybeSingle();

  if (!target) return apiError('NOT_FOUND', 'Member not found.', 404);
  if (target.role === 'owner') {
    return apiError('OWNER_IMMUTABLE', 'Workspace owner cannot be removed.', 400);
  }

  const { error } = await auth.ctx.supabase
    .from('workspace_members')
    .delete()
    .eq('id', parsed.data.memberId)
    .eq('workspace_id', id);

  if (error) return apiError('MEMBER_DELETE_FAILED', error.message, 500);

  await writeAuditLog({
    workspaceId: id,
    actorUserId: auth.ctx.userId,
    action: 'workspace.member_removed',
    entityType: 'workspace_member',
    entityId: parsed.data.memberId,
  });

  return apiOk({ removed: true });
}
