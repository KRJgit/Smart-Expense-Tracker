import crypto from 'crypto';
import { NextRequest } from 'next/server';
import { z } from 'zod';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { apiError, apiOk, requireAuth, writeAuditLog } from '@/lib/security/auth-guard';

const acceptSchema = z.object({
  token: z.string().min(16),
});

export async function POST(request: NextRequest) {
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError('INVALID_JSON', 'Invalid JSON body.', 400);
  }

  const parsed = acceptSchema.safeParse(body);
  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'Valid invitation token required.', 400);
  }

  const admin = createSupabaseAdminClient();
  if (!admin) {
    return apiError('SERVICE_ROLE_REQUIRED', 'Server admin key required to verify invitations.', 503);
  }

  const tokenHash = crypto.createHash('sha256').update(parsed.data.token).digest('hex');

  const { data: invite, error } = await admin
    .from('workspace_invitations')
    .select('*')
    .eq('token_hash', tokenHash)
    .eq('status', 'pending')
    .maybeSingle();

  if (error || !invite) {
    return apiError('INVITE_NOT_FOUND', 'Invitation is invalid or already used.', 404);
  }

  if (new Date(invite.expires_at).getTime() < Date.now()) {
    await admin
      .from('workspace_invitations')
      .update({ status: 'expired' })
      .eq('id', invite.id);
    return apiError('INVITE_EXPIRED', 'Invitation has expired.', 410);
  }

  if (invite.email.toLowerCase() !== auth.ctx.email.toLowerCase()) {
    return apiError(
      'EMAIL_MISMATCH',
      'This invitation was issued for a different email address.',
      403
    );
  }

  const { error: memberError } = await admin.from('workspace_members').upsert(
    {
      workspace_id: invite.workspace_id,
      user_id: auth.ctx.userId,
      role: invite.role,
      status: 'active',
      invited_by: invite.invited_by,
    },
    { onConflict: 'workspace_id,user_id' }
  );

  if (memberError) {
    return apiError('ACCEPT_FAILED', memberError.message, 500);
  }

  await admin
    .from('workspace_invitations')
    .update({
      status: 'accepted',
      accepted_by: auth.ctx.userId,
      accepted_at: new Date().toISOString(),
    })
    .eq('id', invite.id);

  await writeAuditLog({
    workspaceId: invite.workspace_id,
    actorUserId: auth.ctx.userId,
    action: 'workspace.invitation_accepted',
    entityType: 'workspace_invitation',
    entityId: invite.id,
  });

  return apiOk({ workspaceId: invite.workspace_id, role: invite.role });
}
