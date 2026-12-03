import crypto from 'crypto';
import { NextRequest } from 'next/server';
import { z } from 'zod';
import { getPublicEnv } from '@/config/env';
import { sendTransactionalEmail } from '@/lib/email/resend';
import { apiError, apiOk, requireWorkspaceRole, writeAuditLog } from '@/lib/security/auth-guard';

const inviteSchema = z.object({
  email: z.string().email(),
  role: z.enum(['admin', 'accountant', 'member', 'viewer']).default('member'),
});

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const auth = await requireWorkspaceRole(id, ['owner', 'admin']);
  if (!auth.ok) return auth.response;

  const { data, error } = await auth.ctx.supabase
    .from('workspace_invitations')
    .select('id, workspace_id, email, role, status, expires_at, created_at')
    .eq('workspace_id', id)
    .order('created_at', { ascending: false });

  if (error) return apiError('INVITATIONS_FETCH_FAILED', error.message, 500);
  return apiOk(data ?? []);
}

export async function POST(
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

  const parsed = inviteSchema.safeParse(body);
  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'Invalid invitation payload.', 400, parsed.error.flatten());
  }

  const rawToken = crypto.randomBytes(24).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

  const { data: invitation, error } = await auth.ctx.supabase
    .from('workspace_invitations')
    .insert({
      workspace_id: id,
      email: parsed.data.email.toLowerCase(),
      role: parsed.data.role,
      token_hash: tokenHash,
      invited_by: auth.ctx.userId,
      expires_at: expiresAt,
    })
    .select('id, email, role, status, expires_at, created_at')
    .single();

  if (error || !invitation) {
    return apiError('INVITATION_CREATE_FAILED', error?.message ?? 'Failed to invite', 500);
  }

  const appUrl = getPublicEnv().NEXT_PUBLIC_APP_URL;
  const inviteLink = `${appUrl}/shared?inviteToken=${rawToken}`;

  const emailResult = await sendTransactionalEmail({
    to: parsed.data.email,
    subject: 'You have been invited to a Smart Expense Tracker workspace',
    html: `<p>You were invited as <strong>${parsed.data.role}</strong>.</p><p><a href="${inviteLink}">Accept invitation</a> (expires in 7 days).</p>`,
  });

  await writeAuditLog({
    workspaceId: id,
    actorUserId: auth.ctx.userId,
    action: 'workspace.invitation_created',
    entityType: 'workspace_invitation',
    entityId: invitation.id,
    summary: { email: parsed.data.email.toLowerCase(), role: parsed.data.role },
  });

  return apiOk(
    {
      invitation,
      inviteLink,
      emailDelivery: emailResult,
    },
    undefined,
    201
  );
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const auth = await requireWorkspaceRole(id, ['owner', 'admin']);
  if (!auth.ok) return auth.response;

  const invitationId = new URL(request.url).searchParams.get('invitationId');
  if (!invitationId) {
    return apiError('VALIDATION_ERROR', 'invitationId query parameter is required.', 400);
  }

  const { error } = await auth.ctx.supabase
    .from('workspace_invitations')
    .update({ status: 'revoked' })
    .eq('id', invitationId)
    .eq('workspace_id', id);

  if (error) return apiError('INVITATION_REVOKE_FAILED', error.message, 500);
  return apiOk({ revoked: true });
}
