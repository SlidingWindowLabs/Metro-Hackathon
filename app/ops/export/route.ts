import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { toCsv } from '@/server/csv';
import { operatorOrForbidden } from '@/server/db/session';
import { mapDbError } from '@/server/errors';
import { getMetricsSummary } from '@/server/views/metrics';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const REQUESTS_HEADERS = [
  'ref',
  'created_at',
  'needed_by',
  'status',
  'urgency',
  'part_text',
  'part_number',
  'quantity',
  'buyer_area',
  'first_offer_at',
  'accepted_at',
  'received_at',
  'ttfc_min',
  'baseline_min',
  'mismatch_count',
  'is_sample',
];

const METRICS_HEADERS = [
  'ref',
  'created_at',
  'status',
  'ttfc_min',
  'baseline_min',
  'on_time',
  'is_sample',
];

function baseHeaders(reqId: string): Record<string, string> {
  return {
    'Cache-Control': 'no-store',
    'x-request-id': reqId,
  };
}

export async function GET(req: Request) {
  const reqId = randomUUID().slice(0, 8);
  const auth = await operatorOrForbidden();
  if (!auth.ok) {
    return NextResponse.json(auth, {
      status: 403,
      headers: baseHeaders(reqId),
    });
  }

  const { searchParams } = new URL(req.url);
  const type = searchParams.get('type') === 'metrics' ? 'metrics' : 'requests';
  const includeSample = searchParams.get('includeSample') === 'true';

  let csv: string;

  if (type === 'metrics') {
    const res = await getMetricsSummary(includeSample);
    if (!res.ok) {
      const status = res.code === 'forbidden' ? 403 : 500;
      return NextResponse.json(res, {
        status,
        headers: baseHeaders(reqId),
      });
    }
    const rows = res.data.rows.map((r) => [
      r.ref,
      r.createdAt,
      r.status,
      r.ttfcMin ?? '',
      r.baselineMin ?? '',
      r.onTime ?? '',
      r.isSample,
    ]);
    csv = toCsv(METRICS_HEADERS, rows);
  } else {
    let query = auth.supabase
      .from('requests')
      .select(
        'ref, created_at, needed_by, status, urgency, part_text, part_number, quantity, buyer:buyers(area), first_offer_at, accepted_at, received_at, buyer_baseline_minutes, mismatch_count, is_sample',
      )
      .order('created_at', { ascending: false })
      .limit(500);

    if (!includeSample) {
      query = query.eq('is_sample', false);
    }

    const { data, error } = await query;
    if (error) {
      return NextResponse.json(mapDbError(error), {
        status: 500,
        headers: baseHeaders(reqId),
      });
    }

    const rows = (data ?? []).map((row) => {
      const buyer = Array.isArray(row.buyer) ? row.buyer[0] : row.buyer;
      const ttfcMin = row.first_offer_at
        ? (Date.parse(row.first_offer_at) - Date.parse(row.created_at)) / 60000
        : '';

      return [
        row.ref,
        row.created_at,
        row.needed_by,
        row.status,
        row.urgency,
        row.part_text,
        row.part_number ?? '',
        row.quantity,
        buyer?.area ?? '',
        row.first_offer_at ?? '',
        row.accepted_at ?? '',
        row.received_at ?? '',
        ttfcMin,
        row.buyer_baseline_minutes ?? '',
        row.mismatch_count,
        row.is_sample,
      ];
    });
    csv = toCsv(REQUESTS_HEADERS, rows);
  }

  const yyyymmdd = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  return new NextResponse(csv, {
    status: 200,
    headers: {
      ...baseHeaders(reqId),
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="missing-part-${type}-${yyyymmdd}.csv"`,
    },
  });
}
