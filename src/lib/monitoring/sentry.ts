import { getPublicEnv } from '@/config/env';

interface ParsedDsn {
  endpoint: string;
  publicKey: string;
}

export function parseSentryDsn(dsn: string): ParsedDsn | null {
  try {
    const url = new URL(dsn);
    const publicKey = url.username;
    const projectId = url.pathname.replace(/^\//, '');
    if (!publicKey || !projectId) return null;
    const endpoint = `${url.protocol}//${url.host}/api/${projectId}/store/`;
    return { endpoint, publicKey };
  } catch {
    return null;
  }
}

export async function reportException(
  err: unknown,
  context: { area?: string; statusCode?: number } = {}
): Promise<{ sent: boolean; configured: boolean }> {
  const dsn =
    (typeof window === 'undefined' ? process.env.SENTRY_DSN : undefined) ||
    getPublicEnv().NEXT_PUBLIC_SENTRY_DSN ||
    '';

  if (!dsn) {
    return { sent: false, configured: false };
  }

  const parsed = parseSentryDsn(dsn);
  if (!parsed) {
    return { sent: false, configured: false };
  }

  const message = err instanceof Error ? err.message : String(err);
  const name = err instanceof Error ? err.name : 'Error';

  try {
    const res = await fetch(parsed.endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Sentry-Auth': `Sentry sentry_version=7, sentry_key=${parsed.publicKey}, sentry_client=smart-expense-tracker/1.0`,
      },
      body: JSON.stringify({
        event_id: crypto.randomUUID().replace(/-/g, ''),
        timestamp: new Date().toISOString(),
        platform: typeof window === 'undefined' ? 'node' : 'javascript',
        level: 'error',
        environment: process.env.NODE_ENV || 'production',
        exception: {
          values: [{ type: name, value: message }],
        },
        tags: {
          area: context.area ?? 'app',
          ...(context.statusCode ? { status_code: String(context.statusCode) } : {}),
        },
      }),
    });

    return { sent: res.ok, configured: true };
  } catch {
    return { sent: false, configured: true };
  }
}
