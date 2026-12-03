import Decimal from 'decimal.js';
import { NextRequest } from 'next/server';
import { z } from 'zod';
import { splitDebtRepayment } from '@/lib/financial/ledger';
import { apiError, apiOk, requireWorkspaceRole, writeAuditLog } from '@/lib/security/auth-guard';
import { positiveAmountSchema } from '@/lib/validation/financial';

const createDebtSchema = z.object({
  workspaceId: z.string().uuid(),
  direction: z.enum(['owed_by_me', 'owed_to_me']),
  counterparty: z.string().min(1).max(100),
  principalAmount: positiveAmountSchema,
  interestRateAnnual: z.string().regex(/^\d+(\.\d{1,4})?$/).default('0'),
  currency: z.string().length(3).default('INR'),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  notes: z.string().max(500).nullable().optional(),
});

const repaymentSchema = z.object({
  workspaceId: z.string().uuid(),
  debtId: z.string().uuid(),
  paymentAmount: positiveAmountSchema,
  daysElapsed: z.number().int().min(0).max(3650).default(30),
  repaymentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  notes: z.string().max(300).optional(),
});

export async function GET(request: NextRequest) {
  const workspaceId = new URL(request.url).searchParams.get('workspaceId');
  if (!workspaceId) return apiError('VALIDATION_ERROR', 'workspaceId is required.', 400);

  const auth = await requireWorkspaceRole(workspaceId);
  if (!auth.ok) return auth.response;

  const { data, error } = await auth.ctx.supabase
    .from('debts')
    .select('*, debt_repayments(*)')
    .eq('workspace_id', workspaceId)
    .order('created_at', { ascending: false });

  if (error) return apiError('DEBTS_FETCH_FAILED', error.message, 500);
  return apiOk(data ?? []);
}

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError('INVALID_JSON', 'Invalid JSON body.', 400);
  }

  if (typeof body === 'object' && body !== null && 'debtId' in body) {
    const parsed = repaymentSchema.safeParse(body);
    if (!parsed.success) {
      return apiError('VALIDATION_ERROR', 'Invalid repayment payload.', 400, parsed.error.flatten());
    }
    const r = parsed.data;
    const auth = await requireWorkspaceRole(r.workspaceId, [
      'owner',
      'admin',
      'accountant',
      'member',
    ]);
    if (!auth.ok) return auth.response;

    const { data: debt } = await auth.ctx.supabase
      .from('debts')
      .select('*')
      .eq('id', r.debtId)
      .eq('workspace_id', r.workspaceId)
      .maybeSingle();

    if (!debt) return apiError('NOT_FOUND', 'Debt record not found.', 404);

    const split = splitDebtRepayment({
      outstandingPrincipal: debt.outstanding_principal,
      annualInterestRatePercent: debt.interest_rate_annual,
      daysElapsed: r.daysElapsed,
      paymentAmount: r.paymentAmount,
    });

    const { error: repErr } = await auth.ctx.supabase.from('debt_repayments').insert({
      workspace_id: r.workspaceId,
      debt_id: r.debtId,
      principal_paid: split.principalPortion,
      interest_paid: split.interestPortion,
      repayment_date: r.repaymentDate ?? new Date().toISOString().slice(0, 10),
      notes: r.notes ?? null,
    });

    if (repErr) return apiError('REPAYMENT_FAILED', repErr.message, 500);

    const remaining = new Decimal(split.remainingPrincipal);
    const nextStatus = remaining.isZero() ? 'settled' : 'partially_paid';

    await auth.ctx.supabase
      .from('debts')
      .update({ outstanding_principal: split.remainingPrincipal, status: nextStatus })
      .eq('id', r.debtId);

    return apiOk({ ...split, status: nextStatus }, undefined, 201);
  }

  const parsed = createDebtSchema.safeParse(body);
  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'Invalid debt payload.', 400, parsed.error.flatten());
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
    .from('debts')
    .insert({
      workspace_id: input.workspaceId,
      direction: input.direction,
      counterparty: input.counterparty,
      principal_amount: input.principalAmount,
      outstanding_principal: input.principalAmount,
      interest_rate_annual: input.interestRateAnnual,
      currency: input.currency.toUpperCase(),
      due_date: input.dueDate ?? null,
      notes: input.notes ?? null,
      created_by: auth.ctx.userId,
    })
    .select('*')
    .single();

  if (error) return apiError('DEBT_CREATE_FAILED', error.message, 500);

  await writeAuditLog({
    workspaceId: input.workspaceId,
    actorUserId: auth.ctx.userId,
    action: 'debt.created',
    entityType: 'debt',
    entityId: data.id,
  });

  return apiOk(data, undefined, 201);
}
