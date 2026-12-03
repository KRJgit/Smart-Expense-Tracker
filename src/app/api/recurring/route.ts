import { NextRequest } from 'next/server';
import { z } from 'zod';
import { apiError, apiOk, requireWorkspaceRole } from '@/lib/security/auth-guard';
import { positiveAmountSchema } from '@/lib/validation/financial';

const createRecurringSchema = z.object({
  workspaceId: z.string().uuid(),
  accountId: z.string().uuid(),
  categoryId: z.string().uuid().nullable().optional(),
  type: z.enum(['expense', 'income']).default('expense'),
  amount: positiveAmountSchema,
  currency: z.string().length(3).default('INR'),
  merchant: z.string().max(120).nullable().optional(),
  description: z.string().min(1).max(200),
  frequency: z.enum(['daily', 'weekly', 'monthly', 'quarterly', 'yearly', 'custom']),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  autoCreate: z.boolean().default(true),
});

export async function GET(request: NextRequest) {
  const workspaceId = new URL(request.url).searchParams.get('workspaceId');
  if (!workspaceId) return apiError('VALIDATION_ERROR', 'workspaceId is required.', 400);

  const auth = await requireWorkspaceRole(workspaceId);
  if (!auth.ok) return auth.response;

  const { data, error } = await auth.ctx.supabase
    .from('recurring_transactions')
    .select('*')
    .eq('workspace_id', workspaceId)
    .order('next_occurrence', { ascending: true });

  if (error) return apiError('RECURRING_FETCH_FAILED', error.message, 500);
  return apiOk(data ?? []);
}

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError('INVALID_JSON', 'Invalid JSON body.', 400);
  }

  const parsed = createRecurringSchema.safeParse(body);
  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'Invalid recurring schedule.', 400, parsed.error.flatten());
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
    .from('recurring_transactions')
    .insert({
      workspace_id: input.workspaceId,
      account_id: input.accountId,
      category_id: input.categoryId ?? null,
      type: input.type,
      amount: input.amount,
      currency: input.currency.toUpperCase(),
      merchant: input.merchant ?? null,
      description: input.description,
      frequency: input.frequency,
      start_date: input.startDate,
      end_date: input.endDate ?? null,
      next_occurrence: input.startDate,
      auto_create: input.autoCreate,
      created_by: auth.ctx.userId,
    })
    .select('*')
    .single();

  if (error) return apiError('RECURRING_CREATE_FAILED', error.message, 500);
  return apiOk(data, undefined, 201);
}
