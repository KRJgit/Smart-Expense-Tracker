import { NextRequest } from 'next/server';
import { z } from 'zod';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { apiError, apiOk, requireAuth, writeAuditLog } from '@/lib/security/auth-guard';

const deleteSchema = z.object({
  confirmation: z.literal('DELETE MY ACCOUNT'),
  reason: z.string().max(500).optional(),
});

export async function POST(request: NextRequest) {
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError('INVALID_JSON', 'Invalid request body.', 400);
  }

  const parsed = deleteSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      'CONFIRMATION_REQUIRED',
      'Type "DELETE MY ACCOUNT" to confirm permanent deletion.',
      400
    );
  }

  const admin = createSupabaseAdminClient();
  if (!admin) {
    return apiError(
      'SERVICE_ROLE_REQUIRED',
      'Account deletion requires SUPABASE_SERVICE_ROLE_KEY on the server.',
      503
    );
  }

  const { ctx } = auth;

  await admin.from('deletion_requests').insert({
    user_id: ctx.userId,
    reason: parsed.data.reason ?? null,
    status: 'processing',
  });

  await writeAuditLog({
    actorUserId: ctx.userId,
    action: 'account.deleted',
    entityType: 'user',
    entityId: ctx.userId,
  });

  const { error } = await admin.auth.admin.deleteUser(ctx.userId);
  if (error) {
    return apiError('DELETION_FAILED', error.message, 500);
  }

  return apiOk({ deleted: true });
}
