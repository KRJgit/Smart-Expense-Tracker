import { NextRequest } from 'next/server';
import { z } from 'zod';
import { apiError, apiOk, requireAuth, writeAuditLog } from '@/lib/security/auth-guard';

const createWorkspaceSchema = z.object({
  name: z.string().min(2).max(80),
  context: z.enum(['personal', 'family', 'business']),
  baseCurrency: z.string().length(3).default('INR'),
});

export async function GET() {
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;

  const { ctx } = auth;
  const { data, error } = await ctx.supabase
    .from('workspace_members')
    .select(
      'role, status, workspaces!inner(id, name, context, base_currency, owner_id, created_at, updated_at, deleted_at)'
    )
    .eq('user_id', ctx.userId)
    .eq('status', 'active')
    .is('workspaces.deleted_at', null);

  if (error) {
    return apiError('WORKSPACES_FETCH_FAILED', error.message, 500);
  }

  const workspaces = (data ?? []).map((row) => {
    const ws = row.workspaces as unknown as {
      id: string;
      name: string;
      context: 'personal' | 'family' | 'business';
      base_currency: string;
      owner_id: string;
      created_at: string;
      updated_at: string;
    };
    return {
      id: ws.id,
      name: ws.name,
      context: ws.context,
      baseCurrency: ws.base_currency,
      ownerId: ws.owner_id,
      role: row.role,
      createdAt: ws.created_at,
      updatedAt: ws.updated_at,
    };
  });

  return apiOk(workspaces);
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError('INVALID_JSON', 'Invalid JSON body.', 400);
  }

  const parsed = createWorkspaceSchema.safeParse(body);
  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'Invalid workspace payload.', 400, parsed.error.flatten());
  }

  const { ctx } = auth;
  const { name, context, baseCurrency } = parsed.data;

  const { data: workspace, error: wsError } = await ctx.supabase
    .from('workspaces')
    .insert({
      name,
      context,
      base_currency: baseCurrency.toUpperCase(),
      owner_id: ctx.userId,
    })
    .select('*')
    .single();

  if (wsError || !workspace) {
    return apiError('WORKSPACE_CREATE_FAILED', wsError?.message ?? 'Create failed', 500);
  }

  const { error: memberError } = await ctx.supabase.from('workspace_members').insert({
    workspace_id: workspace.id,
    user_id: ctx.userId,
    role: 'owner',
    status: 'active',
    invited_by: ctx.userId,
  });

  if (memberError) {
    return apiError('WORKSPACE_MEMBER_FAILED', memberError.message, 500);
  }

  await writeAuditLog({
    workspaceId: workspace.id,
    actorUserId: ctx.userId,
    action: 'workspace.created',
    entityType: 'workspace',
    entityId: workspace.id,
    summary: { name, context, baseCurrency: baseCurrency.toUpperCase() },
  });

  return apiOk(
    {
      id: workspace.id,
      name: workspace.name,
      context: workspace.context,
      baseCurrency: workspace.base_currency,
      ownerId: workspace.owner_id,
      role: 'owner',
      createdAt: workspace.created_at,
      updatedAt: workspace.updated_at,
    },
    undefined,
    201
  );
}
