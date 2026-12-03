import { NextRequest } from 'next/server';
import { z } from 'zod';
import { apiError, apiOk, requireAuth, requireWorkspaceRole } from '@/lib/security/auth-guard';

const createCategorySchema = z.object({
  workspaceId: z.string().uuid(),
  parentId: z.string().uuid().nullable().optional(),
  name: z.string().min(1).max(60),
  kind: z.enum(['expense', 'income', 'both']).default('expense'),
  icon: z.string().min(1).max(40).default('Tag'),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#64748b'),
});

export async function GET(request: NextRequest) {
  const workspaceId = new URL(request.url).searchParams.get('workspaceId');
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;

  let query = auth.ctx.supabase.from('categories').select('*').order('is_system', { ascending: false }).order('name');
  if (workspaceId) {
    const roleCheck = await requireWorkspaceRole(workspaceId);
    if (!roleCheck.ok) return roleCheck.response;
    query = query.or(`workspace_id.is.null,workspace_id.eq.${workspaceId}`);
  } else {
    query = query.is('workspace_id', null);
  }

  const { data, error } = await query;
  if (error) return apiError('CATEGORIES_FETCH_FAILED', error.message, 500);

  return apiOk(
    (data ?? []).map((row) => ({
      id: row.id,
      workspaceId: row.workspace_id,
      parentId: row.parent_id,
      name: row.name,
      kind: row.kind,
      icon: row.icon,
      color: row.color,
      isSystem: row.is_system,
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

  const parsed = createCategorySchema.safeParse(body);
  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'Invalid category payload.', 400, parsed.error.flatten());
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
    .from('categories')
    .insert({
      workspace_id: input.workspaceId,
      parent_id: input.parentId ?? null,
      name: input.name,
      kind: input.kind,
      icon: input.icon,
      color: input.color,
      is_system: false,
    })
    .select('*')
    .single();

  if (error || !data) return apiError('CATEGORY_CREATE_FAILED', error?.message ?? 'Failed', 500);
  return apiOk(data, undefined, 201);
}
