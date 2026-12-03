// @vitest-environment node
import { NextRequest } from 'next/server';
import { describe, expect, it, vi } from 'vitest';
import { parseSentryDsn } from '@/lib/monitoring/sentry';

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: vi.fn(async () => null),
}));

describe('Phase 11 Security & Authorization Guards', () => {
  it('blocks unauthenticated/unconfigured workspace reads with non-200 error JSON', async () => {
    const { GET } = await import('@/app/api/transactions/route');
    const req = new NextRequest(
      'http://localhost:3000/api/transactions?workspaceId=11111111-1111-4111-8111-111111111111'
    );
    const res = await GET(req);
    expect(res.status).toBeGreaterThanOrEqual(401);
    const body = (await res.json()) as { success: boolean };
    expect(body.success).toBe(false);
  });

  it('rejects requests missing workspaceId with 400 validation error', async () => {
    const { GET } = await import('@/app/api/accounts/route');
    const req = new NextRequest('http://localhost:3000/api/accounts');
    const res = await GET(req);
    expect(res.status).toBe(400);
  });

  it('rejects malformed JSON bodies cleanly without 500 crashes', async () => {
    const { POST } = await import('@/app/api/transactions/transfer/route');
    const req = new NextRequest('http://localhost:3000/api/transactions/transfer', {
      method: 'POST',
      body: '{bad json',
      headers: { 'Content-Type': 'application/json' },
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it('protects recurring cron endpoint with CRON_SECRET and parses Sentry DSNs safely', async () => {
    process.env.CRON_SECRET = 'test-cron-secret';
    const { GET } = await import('@/app/api/cron/recurring/route');
    const unauthorizedReq = new NextRequest('http://localhost:3000/api/cron/recurring');
    const res = await GET(unauthorizedReq);
    expect(res.status).toBe(401);

    const parsed = parseSentryDsn('https://abc123@o100.ingest.sentry.io/450000');
    expect(parsed).toEqual({
      endpoint: 'https://o100.ingest.sentry.io/api/450000/store/',
      publicKey: 'abc123',
    });
    expect(parseSentryDsn('not-a-dsn')).toBeNull();
  });
});
