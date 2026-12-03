import { NextRequest } from 'next/server';
import { z } from 'zod';
import { generateAiFinancialResponse } from '@/lib/ai/provider';
import { apiError, apiOk, requireWorkspaceRole, writeAuditLog } from '@/lib/security/auth-guard';
import { checkRateLimit } from '@/lib/security/rate-limit';

const chatSchema = z.object({
  workspaceId: z.string().uuid(),
  question: z.string().min(2).max(1000),
  conversationId: z.string().uuid().optional(),
});

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError('INVALID_JSON', 'Invalid JSON body.', 400);
  }

  const parsed = chatSchema.safeParse(body);
  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'Invalid AI query.', 400, parsed.error.flatten());
  }

  const auth = await requireWorkspaceRole(parsed.data.workspaceId);
  if (!auth.ok) return auth.response;

  const limit = checkRateLimit(`ai_chat:${auth.ctx.userId}`, 30, 60_000);
  if (!limit.allowed) {
    return apiError('RATE_LIMITED', 'Too many AI queries. Please wait a moment.', 429);
  }

  const result = await generateAiFinancialResponse({
    question: parsed.data.question,
    ctx: {
      supabase: auth.ctx.supabase,
      workspaceId: parsed.data.workspaceId,
      userId: auth.ctx.userId,
    },
  });

  await writeAuditLog({
    workspaceId: parsed.data.workspaceId,
    actorUserId: auth.ctx.userId,
    action: 'ai.query',
    entityType: 'ai_conversation',
    summary: { toolsUsed: result.toolsUsed },
  });

  return apiOk(result);
}
