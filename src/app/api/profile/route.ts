import { NextRequest } from 'next/server';
import { z } from 'zod';
import { apiError, apiOk, requireAuth, writeAuditLog } from '@/lib/security/auth-guard';

const updateProfileSchema = z.object({
  fullName: z.string().min(1).max(120).optional(),
  preferredCurrency: z.string().length(3).optional(),
  countryCode: z.string().length(2).optional(),
  locale: z.string().min(2).max(20).optional(),
  timezone: z.string().min(2).max(60).optional(),
  financialMonthStart: z.number().int().min(1).max(28).optional(),
  onboardingCompleted: z.boolean().optional(),
  workspaceContext: z.enum(['personal', 'family', 'business']).optional(),
  workspaceName: z.string().min(1).max(80).optional(),
  initialAccount: z
    .object({
      name: z.string().min(1).max(80),
      accountType: z.enum([
        'cash',
        'savings',
        'current',
        'bank',
        'credit_card',
        'debit_card',
        'wallet',
        'upi',
        'investment',
        'custom',
      ]),
      openingBalance: z.string().regex(/^-?\d+(\.\d{1,4})?$/),
      institution: z.string().max(80).optional(),
    })
    .optional(),
  monthlyIncomeAmount: z.string().regex(/^\d+(\.\d{1,4})?$/).optional(),
  initialGoal: z
    .object({
      name: z.string().min(1).max(80),
      targetAmount: z.string().regex(/^\d+(\.\d{1,4})?$/),
      targetDate: z.string().optional(),
    })
    .optional(),
  notificationPrefs: z
    .object({
      budgetAlerts: z.boolean().optional(),
      billReminders: z.boolean().optional(),
      emailEnabled: z.boolean().optional(),
    })
    .optional(),
});

export async function GET() {
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;

  const { ctx } = auth;
  const [{ data: profile, error }, { data: preferences }, { data: notifPrefs }] = await Promise.all([
    ctx.supabase.from('profiles').select('*').eq('id', ctx.userId).maybeSingle(),
    ctx.supabase.from('user_preferences').select('*').eq('user_id', ctx.userId).maybeSingle(),
    ctx.supabase
      .from('notification_preferences')
      .select('*')
      .eq('user_id', ctx.userId)
      .maybeSingle(),
  ]);

  if (error) {
    return apiError('PROFILE_FETCH_FAILED', error.message, 500);
  }

  return apiOk({ profile, preferences, notificationPreferences: notifPrefs });
}

export async function PATCH(request: NextRequest) {
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError('INVALID_JSON', 'Invalid request body.', 400);
  }

  const parsed = updateProfileSchema.safeParse(body);
  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'Invalid profile data.', 400, parsed.error.flatten());
  }

  const { ctx } = auth;
  const input = parsed.data;

  const profilePatch: Record<string, unknown> = {};
  if (input.fullName !== undefined) profilePatch.full_name = input.fullName;
  if (input.preferredCurrency !== undefined)
    profilePatch.preferred_currency = input.preferredCurrency.toUpperCase();
  if (input.countryCode !== undefined) profilePatch.country_code = input.countryCode.toUpperCase();
  if (input.locale !== undefined) profilePatch.locale = input.locale;
  if (input.timezone !== undefined) profilePatch.timezone = input.timezone;
  if (input.financialMonthStart !== undefined)
    profilePatch.financial_month_start = input.financialMonthStart;
  if (input.onboardingCompleted !== undefined)
    profilePatch.onboarding_completed = input.onboardingCompleted;

  if (Object.keys(profilePatch).length > 0) {
    const { error: updateErr } = await ctx.supabase
      .from('profiles')
      .update(profilePatch)
      .eq('id', ctx.userId);
    if (updateErr) {
      return apiError('PROFILE_UPDATE_FAILED', updateErr.message, 500);
    }
  }

  // Update default workspace context/currency if provided during onboarding
  let defaultWorkspaceId: string | null = null;
  const { data: prefs } = await ctx.supabase
    .from('user_preferences')
    .select('default_workspace_id')
    .eq('user_id', ctx.userId)
    .maybeSingle();

  defaultWorkspaceId = prefs?.default_workspace_id ?? null;

  if (defaultWorkspaceId && (input.workspaceContext || input.workspaceName || input.preferredCurrency)) {
    const wsPatch: Record<string, unknown> = {};
    if (input.workspaceContext) wsPatch.context = input.workspaceContext;
    if (input.workspaceName) wsPatch.name = input.workspaceName;
    if (input.preferredCurrency) wsPatch.base_currency = input.preferredCurrency.toUpperCase();

    await ctx.supabase.from('workspaces').update(wsPatch).eq('id', defaultWorkspaceId);
  }

  const currency = input.preferredCurrency?.toUpperCase() ?? 'INR';

  if (defaultWorkspaceId && input.initialAccount) {
    const { data: createdAcc } = await ctx.supabase
      .from('accounts')
      .insert({
        workspace_id: defaultWorkspaceId,
        name: input.initialAccount.name,
        account_type: input.initialAccount.accountType,
        institution: input.initialAccount.institution ?? null,
        currency,
        opening_balance: input.initialAccount.openingBalance,
        current_balance: input.initialAccount.openingBalance,
        created_by: ctx.userId,
      })
      .select('id')
      .single();

    if (createdAcc && input.monthlyIncomeAmount && Number(input.monthlyIncomeAmount) > 0) {
      await ctx.supabase.rpc('create_transaction_atomic', {
        p_workspace_id: defaultWorkspaceId,
        p_account_id: createdAcc.id,
        p_type: 'income',
        p_amount: input.monthlyIncomeAmount,
        p_currency: currency,
        p_base_amount: input.monthlyIncomeAmount,
        p_base_currency: currency,
        p_exchange_rate: 1,
        p_transaction_date: new Date().toISOString().slice(0, 10),
        p_merchant: 'Monthly Income',
        p_description: 'Initial monthly income configured during onboarding',
        p_category_id: '20000000-0000-4000-8000-000000000001',
        p_subcategory_id: null,
        p_payment_method: 'bank_transfer',
        p_notes: null,
        p_is_reimbursable: false,
        p_linked_transaction_id: null,
        p_idempotency_key: `onboarding_income_${ctx.userId}`,
        p_splits: [],
      });
    }
  }

  if (defaultWorkspaceId && input.initialGoal) {
    await ctx.supabase.from('savings_goals').insert({
      workspace_id: defaultWorkspaceId,
      name: input.initialGoal.name,
      target_amount: input.initialGoal.targetAmount,
      currency,
      target_date: input.initialGoal.targetDate || null,
      created_by: ctx.userId,
    });
  }

  if (input.notificationPrefs) {
    await ctx.supabase
      .from('notification_preferences')
      .update({
        ...(input.notificationPrefs.budgetAlerts !== undefined
          ? { budget_alerts: input.notificationPrefs.budgetAlerts }
          : {}),
        ...(input.notificationPrefs.billReminders !== undefined
          ? { bill_reminders: input.notificationPrefs.billReminders }
          : {}),
        ...(input.notificationPrefs.emailEnabled !== undefined
          ? { email_enabled: input.notificationPrefs.emailEnabled }
          : {}),
      })
      .eq('user_id', ctx.userId);
  }

  await writeAuditLog({
    workspaceId: defaultWorkspaceId,
    actorUserId: ctx.userId,
    action: 'profile.updated',
    entityType: 'profile',
    entityId: ctx.userId,
    summary: { onboardingCompleted: input.onboardingCompleted ?? false },
  });

  return apiOk({ updated: true, defaultWorkspaceId });
}
