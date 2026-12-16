import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { checkHealth } from '@/server/services/health';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const reqId = randomUUID().slice(0, 8);
  const health = await checkHealth();

  return NextResponse.json(health, {
    status: health.ok ? 200 : 503,
    headers: {
      'Cache-Control': 'no-store',
      'x-request-id': reqId,
    },
  });
}
