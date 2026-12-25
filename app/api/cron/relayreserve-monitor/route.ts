import { NextRequest, NextResponse } from 'next/server';
import { operatorOrForbidden } from '@/server/db/session';
import { runStockMonitoringSweep } from '@/server/services/relayreserve';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function handleCron(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = req.headers.get('authorization');

  let authorized = false;
  if (cronSecret && authHeader === `Bearer ${cronSecret}`) {
    authorized = true;
  } else {
    const auth = await operatorOrForbidden();
    if (auth.ok) authorized = true;
  }

  if (!authorized) {
    return NextResponse.json(
      { ok: false, code: 'forbidden', message: 'Unauthorized' },
      { status: 401 },
    );
  }

  const res = await runStockMonitoringSweep(null);
  if (!res.ok) {
    return NextResponse.json(res, { status: 500 });
  }

  return NextResponse.json(res.data, {
    status: 200,
    headers: { 'Cache-Control': 'no-store' },
  });
}

export async function GET(req: NextRequest) {
  return handleCron(req);
}

export async function POST(req: NextRequest) {
  return handleCron(req);
}
