import { apiError, apiOk, requireAuth, writeAuditLog } from '@/lib/security/auth-guard';

export async function POST() {
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;

  const { ctx } = auth;
  const [profile, memberships, preferences, notifications] = await Promise.all([
    ctx.supabase.from('profiles').select('*').eq('id', ctx.userId).maybeSingle(),
    ctx.supabase.from('workspace_members').select('*, workspaces(*)').eq('user_id', ctx.userId),
    ctx.supabase.from('user_preferences').select('*').eq('user_id', ctx.userId).maybeSingle(),
    ctx.supabase.from('notification_preferences').select('*').eq('user_id', ctx.userId).maybeSingle(),
  ]);

  if (profile.error) {
    return apiError('EXPORT_FAILED', profile.error.message, 500);
  }

  await writeAuditLog({
    actorUserId: ctx.userId,
    action: 'profile.exported',
    entityType: 'profile',
    entityId: ctx.userId,
  });

  return apiOk({
    exportedAt: new Date().toISOString(),
    profile: profile.data,
    preferences: preferences.data,
    notificationPreferences: notifications.data,
    workspaces: memberships.data ?? [],
  });
}
