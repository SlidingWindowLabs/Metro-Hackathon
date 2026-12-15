import 'server-only';
import { env } from '@/server/env';

export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get('origin');
  return origin !== null && origin === new URL(env.APP_BASE_URL).origin;
}

export function getClientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (!forwarded) return '127.0.0.1';
  const first = forwarded.split(',')[0]?.trim();
  return first || '127.0.0.1';
}
