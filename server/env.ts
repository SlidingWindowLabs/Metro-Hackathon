import 'server-only';
import { z } from 'zod';

const schema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(20),
  SUPABASE_SECRET_KEY: z.string().min(20),
  APP_BASE_URL: z.string().url(),
  RATE_LIMIT_SALT: z.string().min(16),
  RATE_LIMIT_PER_HOUR: z.coerce.number().int().min(1).default(10),
  DATA_SOURCE: z.enum(['mock', 'supabase']).default('supabase'),
});

export type ServerEnv = z.infer<typeof schema>;

let cached: ServerEnv | null = null;

export function getEnv(): ServerEnv {
  if (cached) return cached;
  const parsed = schema.parse(process.env);
  if (parsed.DATA_SOURCE === 'mock' && process.env.NODE_ENV === 'production') {
    throw new Error('DATA_SOURCE=mock is not allowed in production');
  }
  cached = parsed;
  return parsed;
}

export const env: ServerEnv = new Proxy({} as ServerEnv, {
  get(_target, prop) {
    return getEnv()[prop as keyof ServerEnv];
  },
});
