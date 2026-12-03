import { NextResponse } from 'next/server';
import { getIntegrationStatuses, isSupabaseConfigured } from '@/config/env';

export async function GET() {
  const integrations = getIntegrationStatuses().map((item) => ({
    id: item.id,
    name: item.name,
    category: item.category,
    configured: item.configured,
    provider: item.provider,
  }));

  return NextResponse.json({
    status: 'ok',
    supabaseConfigured: isSupabaseConfigured(),
    timestamp: new Date().toISOString(),
    integrations,
  });
}
