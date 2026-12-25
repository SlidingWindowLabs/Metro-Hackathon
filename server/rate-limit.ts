import 'server-only';
import { createHash } from 'node:crypto';
import { admin } from '@/server/db/admin';
import { env } from '@/server/env';

export function hashIp(ip: string): string {
  return createHash('sha256')
    .update(`${env.RATE_LIMIT_SALT}:${ip}`)
    .digest('hex');
}

export async function hitRateLimit(
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<boolean> {
  const { data, error } = await admin.rpc('hit_rate_limit', {
    p_key: key,
    p_limit: limit,
    p_window_seconds: windowSeconds,
  });
  if (error) {
    console.error('[rate-limit] hit_rate_limit failed:', error.code, error.message);
    if (error.message?.toLowerCase().includes('api key')) {
      throw new Error(`Supabase rejected SUPABASE_SECRET_KEY: ${error.message}`);
    }
    return false;
  }
  return Boolean(data);
}
