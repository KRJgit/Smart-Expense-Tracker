import Decimal from 'decimal.js';
import { NextRequest } from 'next/server';
import { z } from 'zod';
import { apiError, apiOk, requireWorkspaceRole, writeAuditLog } from '@/lib/security/auth-guard';
import { positiveAmountSchema } from '@/lib/validation/financial';

const createGoalSchema = z.object({
  workspaceId: z.string().uuid(),
  name: z.string().min(1).max(80),
  category: z.string().max(40).default('general'),
  targetAmount: positiveAmountSchema,
  currency: z.string().length(3).default('INR'),
  targetDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  accountId: z.string().uuid().nullable().optional(),
});

const contributeSchema = z.object({
  workspaceId: z.string().uuid(),
  goalId: z.string().uuid(),
  amount: positiveAmountSchema,
  contributionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  notes: z.string().max(300).optional(),
});

export async function GET(request: NextRequest) {
  const workspaceId = new URL(request.url).searchParams.get('workspaceId');
  if (!workspaceId) return apiError('VALIDATION_ERROR', 'workspaceId is required.', 400);

  const auth = await requireWorkspaceRole(workspaceId);
  if (!auth.ok) return auth.response;

  const { data, error } = await auth.ctx.supabase
    .from('savings_goals')
    .select('*, savings_contributions(*)')
    .eq('workspace_id', workspaceId)
    .order('created_at', { ascending: false });

  if (error) return apiError('GOALS_FETCH_FAILED', error.message, 500);

  const goals = (data ?? []).map((g) => {
    const target = new Decimal(g.target_amount);
    const current = new Decimal(g.current_amount);
    const progressPercent = target.gt(0)
      ? Math.min(100, Number(current.div(target).times(100).toDecimalPlaces(1).toString()))
      : 0;

    let suggestedMonthlyContribution: string | null = null;
    if (g.target_date && current.lt(target)) {
      const months = Math.max(
        1,
        Math.ceil(
          (new Date(g.target_date).getTime() - Date.now()) / (1000 * 60 * 60 * 24 * 30.4375)
        )
      );
      suggestedMonthlyContribution = target.minus(current).div(months).toDecimalPlaces(2).toFixed(2);
    }

    return {
      id: g.id,
      workspaceId: g.workspace_id,
      name: g.name,
      category: g.category,
      targetAmount: String(g.target_amount),
      currentAmount: String(g.current_amount),
      currency: g.currency,
      targetDate: g.target_date,
      accountId: g.account_id,
      status: g.status,
      progressPercent,
      suggestedMonthlyContribution,
      contributions: g.savings_contributions ?? [],
    };
  });

  return apiOk(goals);
}

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError('INVALID_JSON', 'Invalid JSON body.', 400);
  }

  // Support either creating a goal or logging a contribution
  if (typeof body === 'object' && body !== null && 'goalId' in body) {
    const parsed = contributeSchema.safeParse(body);
    if (!parsed.success) {
      return apiError('VALIDATION_ERROR', 'Invalid contribution payload.', 400, parsed.error.flatten());
    }
    const input = parsed.data;
    const auth = await requireWorkspaceRole(input.workspaceId, [
      'owner',
      'admin',
      'accountant',
      'member',
    ]);
    if (!auth.ok) return auth.response;

    const { data: goal } = await auth.ctx.supabase
      .from('savings_goals')
      .select('*')
      .eq('id', input.goalId)
      .eq('workspace_id', input.workspaceId)
      .maybeSingle();

    if (!goal) return apiError('NOT_FOUND', 'Savings goal not found.', 404);

    const newAmount = new Decimal(goal.current_amount).plus(input.amount);
    const completed = newAmount.gte(goal.target_amount);

    const { error: contribErr } = await auth.ctx.supabase.from('savings_contributions').insert({
      workspace_id: input.workspaceId,
      goal_id: input.goalId,
      amount: input.amount,
      contribution_date: input.contributionDate ?? new Date().toISOString().slice(0, 10),
      notes: input.notes ?? null,
      created_by: auth.ctx.userId,
    });

    if (contribErr) return apiError('CONTRIBUTION_FAILED', contribErr.message, 500);

    await auth.ctx.supabase
      .from('savings_goals')
      .update({
        current_amount: newAmount.toFixed(4),
        status: completed ? 'completed' : goal.status,
      })
      .eq('id', input.goalId);

    return apiOk({ goalId: input.goalId, newAmount: newAmount.toFixed(2), completed }, undefined, 201);
  }

  const parsed = createGoalSchema.safeParse(body);
  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'Invalid goal payload.', 400, parsed.error.flatten());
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
    .from('savings_goals')
    .insert({
      workspace_id: input.workspaceId,
      name: input.name,
      category: input.category,
      target_amount: input.targetAmount,
      currency: input.currency.toUpperCase(),
      target_date: input.targetDate ?? null,
      account_id: input.accountId ?? null,
      created_by: auth.ctx.userId,
    })
    .select('*')
    .single();

  if (error) return apiError('GOAL_CREATE_FAILED', error.message, 500);

  await writeAuditLog({
    workspaceId: input.workspaceId,
    actorUserId: auth.ctx.userId,
    action: 'savings_goal.created',
    entityType: 'savings_goal',
    entityId: data.id,
  });

  return apiOk(data, undefined, 201);
}
