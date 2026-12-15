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
  if (error) return false;
  return Boolean(data);
}
