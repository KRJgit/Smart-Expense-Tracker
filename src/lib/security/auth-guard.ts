import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import type { ApiResponse, WorkspaceRole } from '@/types/domain';

export function apiOk<T>(data: T, meta?: ApiResponse<T>['meta'], status = 200) {
  return NextResponse.json<ApiResponse<T>>({ success: true, data, meta }, { status });
}

export function apiError(code: string, message: string, status = 400, details?: unknown) {
  return NextResponse.json<ApiResponse<never>>(
    { success: false, error: { code, message, details } },
    { status }
  );
}

export interface AuthContext {
  userId: string;
  email: string;
  supabase: NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>;
}

export async function requireAuth(): Promise<
  { ok: true; ctx: AuthContext } | { ok: false; response: NextResponse }
> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return {
      ok: false,
      response: apiError(
        'SUPABASE_NOT_CONFIGURED',
        'Supabase environment variables are not configured.',
        503
      ),
    };
  }

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return {
      ok: false,
      response: apiError('UNAUTHORIZED', 'Authentication required.', 401),
    };
  }

  return {
    ok: true,
    ctx: {
      userId: user.id,
      email: user.email ?? '',
      supabase,
    },
  };
}

export async function requireWorkspaceRole(
  workspaceId: string,
  allowedRoles: WorkspaceRole[] = ['owner', 'admin', 'accountant', 'member', 'viewer']
): Promise<
  | { ok: true; ctx: AuthContext; role: WorkspaceRole }
  | { ok: false; response: NextResponse }
> {
  const authResult = await requireAuth();
  if (!authResult.ok) return authResult;

  const { ctx } = authResult;
  const { data: membership, error } = await ctx.supabase
    .from('workspace_members')
    .select('role, status')
    .eq('workspace_id', workspaceId)
    .eq('user_id', ctx.userId)
    .eq('status', 'active')
    .maybeSingle();

  if (error || !membership) {
    return {
      ok: false,
      response: apiError('FORBIDDEN', 'You do not have access to this workspace.', 403),
    };
  }

  const role = membership.role as WorkspaceRole;
  if (!allowedRoles.includes(role)) {
    return {
      ok: false,
      response: apiError(
        'INSUFFICIENT_ROLE',
        `Role '${role}' is not permitted for this action.`,
        403
      ),
    };
  }

  return { ok: true, ctx, role };
}

export async function writeAuditLog(params: {
  workspaceId?: string | null;
  actorUserId: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  summary?: Record<string, unknown>;
}) {
  try {
    const admin = createSupabaseAdminClient();
    if (!admin) return;
    await admin.from('audit_logs').insert({
      workspace_id: params.workspaceId ?? null,
      actor_user_id: params.actorUserId,
      action: params.action,
      entity_type: params.entityType,
      entity_id: params.entityId ?? null,
      summary: params.summary ?? {},
    });
  } catch {
    // Audit write must never leak secrets or crash non-critical flows; errors are isolated.
  }
}
