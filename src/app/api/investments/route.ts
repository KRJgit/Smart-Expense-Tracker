import Decimal from 'decimal.js';
import { NextRequest } from 'next/server';
import { z } from 'zod';
import { apiError, apiOk, requireWorkspaceRole } from '@/lib/security/auth-guard';
import { positiveAmountSchema } from '@/lib/validation/financial';

const createHoldingSchema = z.object({
  workspaceId: z.string().uuid(),
  assetName: z.string().min(1).max(100),
  symbol: z.string().max(24).nullable().optional(),
  assetType: z.enum(['stock', 'mutual_fund', 'etf', 'fixed_deposit', 'bond', 'other']),
  units: positiveAmountSchema,
  averageBuyPrice: positiveAmountSchema,
  currentPrice: positiveAmountSchema,
  currency: z.string().length(3).default('INR'),
  valuationSource: z
    .enum(['user_entered', 'imported', 'live_market', 'delayed_market'])
    .default('user_entered'),
});

export async function GET(request: NextRequest) {
  const workspaceId = new URL(request.url).searchParams.get('workspaceId');
  if (!workspaceId) return apiError('VALIDATION_ERROR', 'workspaceId is required.', 400);

  const auth = await requireWorkspaceRole(workspaceId);
  if (!auth.ok) return auth.response;

  const { data, error } = await auth.ctx.supabase
    .from('investment_holdings')
    .select('*')
    .eq('workspace_id', workspaceId)
    .order('created_at', { ascending: false });

  if (error) return apiError('INVESTMENTS_FETCH_FAILED', error.message, 500);

  let totalCostBasis = new Decimal(0);
  let totalMarketValue = new Decimal(0);

  const holdings = (data ?? []).map((h) => {
    const units = new Decimal(h.units);
    const cost = units.times(h.average_buy_price);
    const value = units.times(h.current_price);
    const gain = value.minus(cost);
    const gainPct = cost.gt(0) ? Number(gain.div(cost).times(100).toDecimalPlaces(2).toString()) : 0;

    totalCostBasis = totalCostBasis.plus(cost);
    totalMarketValue = totalMarketValue.plus(value);

    return {
      ...h,
      costBasis: cost.toFixed(2),
      marketValue: value.toFixed(2),
      unrealizedGain: gain.toFixed(2),
      unrealizedGainPercent: gainPct,
    };
  });

  const netGain = totalMarketValue.minus(totalCostBasis);

  return apiOk({
    holdings,
    summary: {
      totalCostBasis: totalCostBasis.toFixed(2),
      totalMarketValue: totalMarketValue.toFixed(2),
      totalUnrealizedGain: netGain.toFixed(2),
      note: 'User-entered and imported valuations are clearly labelled and are not live exchange quotes.',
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

  const parsed = createHoldingSchema.safeParse(body);
  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'Invalid holding payload.', 400, parsed.error.flatten());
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
    .from('investment_holdings')
    .insert({
      workspace_id: input.workspaceId,
      asset_name: input.assetName,
      symbol: input.symbol ?? null,
      asset_type: input.assetType,
      units: input.units,
      average_buy_price: input.averageBuyPrice,
      current_price: input.currentPrice,
      currency: input.currency.toUpperCase(),
      valuation_source: input.valuationSource,
    })
    .select('*')
    .single();

  if (error) return apiError('HOLDING_CREATE_FAILED', error.message, 500);
  return apiOk(data, undefined, 201);
}
