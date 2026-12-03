import Decimal from 'decimal.js';
import { NextRequest } from 'next/server';
import { z } from 'zod';
import { apiError, apiOk, requireWorkspaceRole } from '@/lib/security/auth-guard';
import { positiveAmountSchema } from '@/lib/validation/financial';

const createSubSchema = z.object({
  workspaceId: z.string().uuid(),
  name: z.string().min(1).max(80),
  provider: z.string().min(1).max(80),
  amount: positiveAmountSchema,
  currency: z.string().length(3).default('INR'),
  billingFrequency: z.enum(['daily', 'weekly', 'monthly', 'quarterly', 'yearly', 'custom']),
  nextPaymentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  accountId: z.string().uuid().nullable().optional(),
  categoryId: z.string().uuid().nullable().optional(),
});

export async function GET(request: NextRequest) {
  const workspaceId = new URL(request.url).searchParams.get('workspaceId');
  if (!workspaceId) return apiError('VALIDATION_ERROR', 'workspaceId is required.', 400);

  const auth = await requireWorkspaceRole(workspaceId);
  if (!auth.ok) return auth.response;

  const [{ data: subscriptions, error }, { data: bills }] = await Promise.all([
    auth.ctx.supabase
      .from('subscriptions')
      .select('*')
      .eq('workspace_id', workspaceId)
      .order('next_payment_date', { ascending: true }),
    auth.ctx.supabase
      .from('bills')
      .select('*')
      .eq('workspace_id', workspaceId)
      .order('due_date', { ascending: true }),
  ]);

  if (error) return apiError('SUBSCRIPTIONS_FETCH_FAILED', error.message, 500);

  let monthlyRunRate = new Decimal(0);
  for (const s of subscriptions ?? []) {
    if (s.status !== 'active') continue;
    const amt = new Decimal(s.amount);
    if (s.billing_frequency === 'monthly') monthlyRunRate = monthlyRunRate.plus(amt);
    else if (s.billing_frequency === 'yearly') monthlyRunRate = monthlyRunRate.plus(amt.div(12));
    else if (s.billing_frequency === 'quarterly') monthlyRunRate = monthlyRunRate.plus(amt.div(3));
    else if (s.billing_frequency === 'weekly') monthlyRunRate = monthlyRunRate.plus(amt.times(4.33));
  }

  return apiOk({
    subscriptions: subscriptions ?? [],
    bills: bills ?? [],
    summary: {
      monthlyRecurringCost: monthlyRunRate.toDecimalPlaces(2).toFixed(2),
      annualRecurringCost: monthlyRunRate.times(12).toDecimalPlaces(2).toFixed(2),
      activeCount: (subscriptions ?? []).filter((s) => s.status === 'active').length,
    },
  });
}

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError('INVALID_JSON', 'Invalid JSON body.', 400);
  }

  const parsed = createSubSchema.safeParse(body);
  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'Invalid subscription payload.', 400, parsed.error.flatten());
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
    .from('subscriptions')
    .insert({
      workspace_id: input.workspaceId,
      name: input.name,
      provider: input.provider,
      amount: input.amount,
      currency: input.currency.toUpperCase(),
      billing_frequency: input.billingFrequency,
      next_payment_date: input.nextPaymentDate,
      account_id: input.accountId ?? null,
      category_id: input.categoryId ?? null,
      status: 'active',
    })
    .select('*')
    .single();

  if (error) return apiError('SUBSCRIPTION_CREATE_FAILED', error.message, 500);
  return apiOk(data, undefined, 201);
}
