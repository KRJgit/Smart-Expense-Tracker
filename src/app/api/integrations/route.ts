import { NextRequest } from 'next/server';
import { getIntegrationStatuses } from '@/config/env';
import {
  getEmailReceiptIntegrationInfo,
  getGoogleSheetsIntegrationInfo,
  initiateBankProviderConnection,
} from '@/lib/integrations/providers';
import { apiError, apiOk, requireAuth, requireWorkspaceRole } from '@/lib/security/auth-guard';

export async function GET(request: NextRequest) {
  const workspaceId = new URL(request.url).searchParams.get('workspaceId');
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;

  const statuses = getIntegrationStatuses();
  let connections: unknown[] = [];

  if (workspaceId) {
    const memberCheck = await requireWorkspaceRole(workspaceId);
    if (!memberCheck.ok) return memberCheck.response;

    const { data } = await auth.ctx.supabase
      .from('integration_connections')
      .select('id, provider, status, scopes, metadata, updated_at')
      .eq('workspace_id', workspaceId)
      .eq('user_id', auth.ctx.userId);
    connections = data ?? [];
  }

  return apiOk({
    providers: statuses,
    connections,
    connectors: {
      bank: initiateBankProviderConnection(),
      email: getEmailReceiptIntegrationInfo(),
      googleSheets: getGoogleSheetsIntegrationInfo(),
    },
  });
}

export async function POST(request: NextRequest) {
  let body: { provider?: string; workspaceId?: string; action?: string };
  try {
    body = await request.json();
  } catch {
    return apiError('INVALID_JSON', 'Invalid JSON body.', 400);
  }

  if (!body.workspaceId || !body.provider) {
    return apiError('VALIDATION_ERROR', 'workspaceId and provider are required.', 400);
  }

  const auth = await requireWorkspaceRole(body.workspaceId, ['owner', 'admin', 'member']);
  if (!auth.ok) return auth.response;

  if (body.action === 'disconnect') {
    await auth.ctx.supabase
      .from('integration_connections')
      .delete()
      .eq('workspace_id', body.workspaceId)
      .eq('user_id', auth.ctx.userId)
      .eq('provider', body.provider);

    return apiOk({ disconnected: true, provider: body.provider });
  }

  if (body.provider === 'bank_data') {
    return apiOk(initiateBankProviderConnection());
  }
  if (body.provider === 'email') {
    return apiOk(getEmailReceiptIntegrationInfo());
  }
  if (body.provider === 'google_sheets') {
    return apiOk(getGoogleSheetsIntegrationInfo());
  }

  return apiError('UNKNOWN_PROVIDER', `Unsupported integration provider '${body.provider}'.`, 400);
}
