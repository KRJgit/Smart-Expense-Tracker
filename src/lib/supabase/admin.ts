import { createClient } from '@supabase/supabase-js';
import { getServerEnv } from '@/config/env';

export function createSupabaseAdminClient() {
  if (typeof window !== 'undefined') {
    throw new Error('Supabase admin client cannot be imported or run in the browser.');
  }
  const env = getServerEnv();
  if (!env.NEXT_PUBLIC_SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return null;
  }
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
