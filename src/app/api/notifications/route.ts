import { NextRequest } from 'next/server';
import { z } from 'zod';
import { apiError, apiOk, requireAuth } from '@/lib/security/auth-guard';

const markReadSchema = z.object({
  notificationId: z.string().uuid().optional(),
  markAll: z.boolean().optional(),
});

export async function GET() {
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;

  const { data, error } = await auth.ctx.supabase
    .from('notifications')
    .select('*')
    .eq('user_id', auth.ctx.userId)
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) return apiError('NOTIFICATIONS_FETCH_FAILED', error.message, 500);
  return apiOk(data ?? []);
}

export async function PATCH(request: NextRequest) {
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError('INVALID_JSON', 'Invalid JSON body.', 400);
  }

  const parsed = markReadSchema.safeParse(body);
  if (!parsed.success) return apiError('VALIDATION_ERROR', 'Invalid payload.', 400);

  if (parsed.data.markAll) {
    await auth.ctx.supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('user_id', auth.ctx.userId)
      .eq('is_read', false);
    return apiOk({ markedAll: true });
  }

  if (parsed.data.notificationId) {
    await auth.ctx.supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('id', parsed.data.notificationId)
      .eq('user_id', auth.ctx.userId);
    return apiOk({ marked: parsed.data.notificationId });
  }

  return apiError('VALIDATION_ERROR', 'Provide notificationId or markAll.', 400);
}
