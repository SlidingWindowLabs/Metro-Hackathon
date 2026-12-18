import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/database.types';
import { getEnv } from '@/server/env';

let cachedAdmin: SupabaseClient<Database> | null = null;

export function getAdmin(): SupabaseClient<Database> {
  if (cachedAdmin) return cachedAdmin;
  const env = getEnv();
  cachedAdmin = createClient<Database>(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.SUPABASE_SECRET_KEY,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    },
  );
  return cachedAdmin;
}

export const admin: SupabaseClient<Database> = new Proxy(
  {} as SupabaseClient<Database>,
  {
    get(_target, prop) {
      const client = getAdmin();
      const val = Reflect.get(client, prop);
      return typeof val === 'function' ? val.bind(client) : val;
    },
  },
);
