import { NextRequest } from 'next/server';
import { z } from 'zod';
import { apiError, apiOk, requireAuth } from '@/lib/security/auth-guard';

const prefsSchema = z.object({
  theme: z.enum(['light', 'dark', 'system']).optional(),
  compactNumbers: z.boolean().optional(),
  indianNumberingSystem: z.boolean().optional(),
  dateFormat: z.string().min(4).max(20).optional(),
  defaultWorkspaceId: z.string().uuid().optional(),
  dashboardWidgets: z.array(z.string()).optional(),
});

export async function GET() {
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;

  const { data, error } = await auth.ctx.supabase
    .from('user_preferences')
    .select('*')
    .eq('user_id', auth.ctx.userId)
    .maybeSingle();

  if (error) return apiError('PREFS_FETCH_FAILED', error.message, 500);
  return apiOk(data);
}

export async function PATCH(request: NextRequest) {
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError('INVALID_JSON', 'Invalid JSON payload.', 400);
  }

  const parsed = prefsSchema.safeParse(body);
  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'Invalid preferences.', 400, parsed.error.flatten());
  }

  const input = parsed.data;
  const patch: Record<string, unknown> = {};
  if (input.theme !== undefined) patch.theme = input.theme;
  if (input.compactNumbers !== undefined) patch.compact_numbers = input.compactNumbers;
  if (input.indianNumberingSystem !== undefined)
    patch.indian_numbering_system = input.indianNumberingSystem;
  if (input.dateFormat !== undefined) patch.date_format = input.dateFormat;
  if (input.defaultWorkspaceId !== undefined) patch.default_workspace_id = input.defaultWorkspaceId;
  if (input.dashboardWidgets !== undefined) patch.dashboard_widgets = input.dashboardWidgets;

  const { data, error } = await auth.ctx.supabase
    .from('user_preferences')
    .update(patch)
    .eq('user_id', auth.ctx.userId)
    .select('*')
    .single();

  if (error) return apiError('PREFS_UPDATE_FAILED', error.message, 500);
  return apiOk(data);
}
