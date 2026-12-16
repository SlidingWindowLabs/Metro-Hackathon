import 'server-only';
import type {
  MetricsMedianStat,
  MetricsSummary,
  RequestStatus,
  Result,
} from '@/lib/contracts';
import { operatorOrForbidden } from '@/server/db/session';
import { fail, mapDbError, ok } from '@/server/errors';

type RawMedian = {
  median: number | null;
  n: number;
};

type RawRow = {
  ref: string;
  createdAt: string;
  status: RequestStatus;
  ttfcMin: number | null;
  baselineMin: number | null;
  onTime: boolean | null;
  isSample: boolean;
};

type RawSupplier = {
  supplierId: string;
  name: string;
  sent: number;
  confirmed: number;
  avgResponseMin: number | null;
};

type RawMetricsSummary = {
  includeSample: boolean;
  counts: MetricsSummary['counts'];
  ttfcMin: RawMedian;
  timeToAcceptMin: RawMedian;
  timeToReceiptMin: RawMedian;
  fulfilment: MetricsSummary['fulfilment'];
  confirmationAccuracy: MetricsSummary['confirmationAccuracy'];
  technicalAcceptance: MetricsSummary['technicalAcceptance'];
  rows: RawRow[] | null;
  suppliers: RawSupplier[] | null;
};

function mapMedian(raw: RawMedian): MetricsMedianStat {
  return {
    median: raw.median ?? undefined,
    n: raw.n,
  };
}

export async function getMetricsSummary(
  includeSample = false,
): Promise<Result<MetricsSummary>> {
  const auth = await operatorOrForbidden();
  if (!auth.ok) return auth;

  const { data, error } = await auth.supabase.rpc('metrics_summary', {
    p_include_sample: includeSample,
  });

  if (error) {
    return mapDbError(error);
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return fail('internal', 'Failed to load metrics');
  }

  const raw = data as unknown as RawMetricsSummary;

  return ok({
    includeSample: raw.includeSample,
    counts: raw.counts,
    ttfcMin: mapMedian(raw.ttfcMin),
    timeToAcceptMin: mapMedian(raw.timeToAcceptMin),
    timeToReceiptMin: mapMedian(raw.timeToReceiptMin),
    fulfilment: raw.fulfilment,
    confirmationAccuracy: raw.confirmationAccuracy,
    technicalAcceptance: raw.technicalAcceptance,
    rows: (raw.rows ?? []).map((row) => ({
      ref: row.ref,
      createdAt: row.createdAt,
      status: row.status,
      ttfcMin: row.ttfcMin ?? undefined,
      baselineMin: row.baselineMin ?? undefined,
      onTime: row.onTime ?? undefined,
      isSample: row.isSample,
    })),
    suppliers: (raw.suppliers ?? []).map((s) => ({
      supplierId: s.supplierId,
      name: s.name,
      sent: s.sent,
      confirmed: s.confirmed,
      avgResponseMin: s.avgResponseMin ?? undefined,
    })),
  });
}
