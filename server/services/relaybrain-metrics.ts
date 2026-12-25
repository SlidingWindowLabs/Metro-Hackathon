import 'server-only';
import type { SupplierPerformanceSummary } from '@/lib/contracts';
import { RELAYBRAIN_THRESHOLDS } from '@/lib/relaybrain-config';
import { createClient } from '@/lib/supabase/server';
import { admin } from '@/server/db/admin';

export type OfferMetricRow = {
  id: string;
  request_id: string;
  supplier_id: string;
  status: string;
  requested_at: string;
  responded_at: string | null;
  distance_bucket: string;
  request_status: string;
  request_category: string | null;
  request_part_number_norm: string | null;
};

export type EventMetricRow = {
  offer_id: string | null;
  request_id: string;
  type: string;
  payload: Record<string, unknown> | null;
  at: string;
};

function median(values: number[]): number | undefined {
  if (values.length === 0) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return (sorted[mid - 1] + sorted[mid]) / 2;
  }
  return sorted[mid];
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

export function computeSupplierPerformance(
  supplierId: string,
  offers: OfferMetricRow[],
  events: EventMetricRow[],
): SupplierPerformanceSummary {
  const totalRequestsReceived = offers.length;
  const respondedOffers = offers.filter((o) => o.responded_at !== null);
  const totalResponded = respondedOffers.length;

  const responseMinutes: number[] = [];
  for (const o of respondedOffers) {
    if (!o.responded_at) continue;
    const diffMin =
      (Date.parse(o.responded_at) - Date.parse(o.requested_at)) / 60_000;
    if (
      Number.isFinite(diffMin) &&
      diffMin >= 0 &&
      diffMin <= RELAYBRAIN_THRESHOLDS.responseOutlierMinutes
    ) {
      responseMinutes.push(diffMin);
    }
  }

  const avgResponseMin =
    responseMinutes.length > 0
      ? round1(
          responseMinutes.reduce((sum, n) => sum + n, 0) /
            responseMinutes.length,
        )
      : undefined;
  const medianResponseMin =
    responseMinutes.length > 0
      ? (() => {
          const m = median(responseMinutes);
          return m !== undefined ? round1(m) : undefined;
        })()
      : undefined;

  const acceptedOffers = offers.filter((o) => o.status === 'accepted');
  const acceptedCount = acceptedOffers.length;
  const fulfilledCount = acceptedOffers.filter(
    (o) => o.request_status === 'CLOSED_FITTED',
  ).length;

  const offerIds = new Set(offers.map((o) => o.id));
  const relevantEvents = events.filter(
    (e) => e.offer_id !== null && offerIds.has(e.offer_id),
  );

  const mismatchCount = relevantEvents.filter(
    (e) => e.type === 'OUTCOME_MISMATCH',
  ).length;
  const cancelledCount = acceptedOffers.filter(
    (o) => o.request_status === 'CANCELLED',
  ).length;
  const cancelledOrMismatchCount = cancelledCount + mismatchCount;

  const physicalChecks = relevantEvents.filter(
    (e) => e.type === 'PHYSICAL_CHECK',
  );
  const physicalChecksTotal = physicalChecks.length;
  const physicalChecksMatched = physicalChecks.filter(
    (e) => e.payload?.matches === true,
  ).length;

  const confirmedOffers = offers.filter((o) =>
    ['confirmed', 'accepted', 'not_selected'].includes(o.status),
  );
  const lastConfirmedAt = confirmedOffers
    .map((o) => o.responded_at ?? o.requested_at)
    .sort()
    .at(-1);

  const lastActivityAt = offers
    .map((o) => o.responded_at ?? o.requested_at)
    .sort()
    .at(-1);

  const responseRatePct =
    totalRequestsReceived > 0
      ? round1((totalResponded / totalRequestsReceived) * 100)
      : undefined;

  const resolvedOrders = fulfilledCount + cancelledOrMismatchCount;
  const fulfilmentSuccessRatePct =
    resolvedOrders > 0
      ? round1((fulfilledCount / resolvedOrders) * 100)
      : undefined;
  const cancellationRatePct =
    acceptedCount + mismatchCount > 0
      ? round1((cancelledOrMismatchCount / (acceptedCount + mismatchCount)) * 100)
      : undefined;
  const stockAccuracyPct =
    physicalChecksTotal > 0
      ? round1((physicalChecksMatched / physicalChecksTotal) * 100)
      : undefined;

  const insufficientHistory =
    totalRequestsReceived < RELAYBRAIN_THRESHOLDS.minResponseSamples &&
    resolvedOrders < RELAYBRAIN_THRESHOLDS.minReliabilitySamples &&
    physicalChecksTotal < RELAYBRAIN_THRESHOLDS.minReliabilitySamples;

  return {
    supplierId,
    totalRequestsReceived,
    totalResponded,
    ...(responseRatePct !== undefined ? { responseRatePct } : {}),
    ...(avgResponseMin !== undefined ? { avgResponseMin } : {}),
    ...(medianResponseMin !== undefined ? { medianResponseMin } : {}),
    acceptedCount,
    fulfilledCount,
    ...(fulfilmentSuccessRatePct !== undefined
      ? { fulfilmentSuccessRatePct }
      : {}),
    cancelledOrMismatchCount,
    ...(cancellationRatePct !== undefined ? { cancellationRatePct } : {}),
    physicalChecksTotal,
    physicalChecksMatched,
    ...(stockAccuracyPct !== undefined ? { stockAccuracyPct } : {}),
    ...(lastConfirmedAt ? { lastConfirmedAt } : {}),
    ...(lastActivityAt ? { lastActivityAt } : {}),
    insufficientHistory,
  };
}

export async function loadSupplierPerformanceData(
  supplierIds: string[],
): Promise<{
  performanceMap: Map<string, SupplierPerformanceSummary>;
  latestOffersBySupplier: Map<string, OfferMetricRow[]>;
}> {
  const performanceMap = new Map<string, SupplierPerformanceSummary>();
  const latestOffersBySupplier = new Map<string, OfferMetricRow[]>();

  if (supplierIds.length === 0) {
    return { performanceMap, latestOffersBySupplier };
  }

  let db: typeof admin = admin;
  let { data: offerRows, error: offerErr } = await db
    .from('offers')
    .select(
      'id, request_id, supplier_id, status, requested_at, responded_at, distance_bucket, request:requests!offers_request_id_fkey(status, category, part_number_norm)',
    )
    .in('supplier_id', supplierIds)
    .order('requested_at', { ascending: false })
    .limit(2000);

  if (offerErr) {
    try {
      const sessionClient = await createClient();
      const fallback = await sessionClient
        .from('offers')
        .select(
          'id, request_id, supplier_id, status, requested_at, responded_at, distance_bucket, request:requests!offers_request_id_fkey(status, category, part_number_norm)',
        )
        .in('supplier_id', supplierIds)
        .order('requested_at', { ascending: false })
        .limit(2000);
      if (!fallback.error && fallback.data) {
        db = sessionClient as unknown as typeof admin;
        offerRows = fallback.data;
        offerErr = null;
      }
    } catch {
      // Ignore fallback error
    }
  }

  const mappedOffers: OfferMetricRow[] = (offerRows ?? []).map((row) => {
    const req = Array.isArray(row.request) ? row.request[0] : row.request;
    return {
      id: row.id,
      request_id: row.request_id,
      supplier_id: row.supplier_id,
      status: row.status,
      requested_at: row.requested_at,
      responded_at: row.responded_at,
      distance_bucket: row.distance_bucket,
      request_status: req?.status ?? 'NEW',
      request_category: req?.category ?? null,
      request_part_number_norm: req?.part_number_norm ?? null,
    };
  });

  const offerIds = mappedOffers.map((o) => o.id);
  let events: EventMetricRow[] = [];
  if (offerIds.length > 0) {
    const { data: eventRows } = await db
      .from('events')
      .select('offer_id, request_id, type, payload, at')
      .in('offer_id', offerIds)
      .in('type', ['PHYSICAL_CHECK', 'OUTCOME_MISMATCH', 'OFFER_CONFIRMED']);

    events = (eventRows ?? []).map((ev) => ({
      offer_id: ev.offer_id,
      request_id: ev.request_id,
      type: ev.type,
      payload:
        ev.payload && typeof ev.payload === 'object' && !Array.isArray(ev.payload)
          ? (ev.payload as Record<string, unknown>)
          : null,
      at: ev.at,
    }));
  }

  for (const id of supplierIds) {
    const supOffers = mappedOffers.filter((o) => o.supplier_id === id);
    latestOffersBySupplier.set(id, supOffers);
    performanceMap.set(id, computeSupplierPerformance(id, supOffers, events));
  }

  return { performanceMap, latestOffersBySupplier };
}

export type EmergencySupplierPerformance = {
  emergencyRequestsReceived: number;
  emergencyResponseRatePct?: number;
  avgEmergencyResponseMin?: number;
  emergencyFulfilmentSuccessPct?: number;
  emergencyCancellationRatePct?: number;
  availabilityAccuracyPct?: number;
  insufficientHistory: boolean;
};

/**
 * Computes NightShift emergency-specific performance metrics from actual offer & request records.
 * Never counts a mere enquiry response as a fulfilment, and explicitly flags insufficient history.
 */
export function computeEmergencySupplierPerformance(
  emergencyOffers: OfferMetricRow[],
): EmergencySupplierPerformance {
  const total = emergencyOffers.length;
  if (total === 0) {
    return {
      emergencyRequestsReceived: 0,
      insufficientHistory: true,
    };
  }

  const responded = emergencyOffers.filter(
    (o) =>
      o.status === 'confirmed' ||
      o.status === 'accepted' ||
      o.status === 'not_selected' ||
      o.status === 'declined',
  );
  const responseRatePct = Math.round((responded.length / total) * 100);

  const responseDurations = responded
    .filter((o) => o.responded_at)
    .map(
      (o) =>
        (Date.parse(o.responded_at!) - Date.parse(o.requested_at)) / 60_000,
    )
    .filter((m) => Number.isFinite(m) && m >= 0 && m <= 24 * 60);

  const avgEmergencyResponseMin =
    responseDurations.length > 0
      ? Math.round(
          responseDurations.reduce((a, b) => a + b, 0) /
            responseDurations.length,
        )
      : undefined;

  const accepted = emergencyOffers.filter((o) => o.status === 'accepted');
  const fulfilled = accepted.filter(
    (o) =>
      o.request_status === 'RECEIVED' || o.request_status === 'CLOSED_FITTED',
  );
  const cancelledOrMismatch = accepted.filter(
    (o) =>
      o.request_status === 'CANCELLED' ||
      o.request_status === 'CLOSED_MISMATCH',
  );
  const resolved = fulfilled.length + cancelledOrMismatch.length;

  const emergencyFulfilmentSuccessPct =
    resolved > 0 ? Math.round((fulfilled.length / resolved) * 100) : undefined;
  const emergencyCancellationRatePct =
    resolved > 0
      ? Math.round((cancelledOrMismatch.length / resolved) * 100)
      : undefined;

  // Availability accuracy: ratio of emergency enquiries where supplier responded (not no_reply)
  const nonNoReply = emergencyOffers.filter((o) => o.status !== 'no_reply');
  const availabilityAccuracyPct = Math.round(
    (nonNoReply.length / total) * 100,
  );

  return {
    emergencyRequestsReceived: total,
    emergencyResponseRatePct: responseRatePct,
    avgEmergencyResponseMin,
    emergencyFulfilmentSuccessPct,
    emergencyCancellationRatePct,
    availabilityAccuracyPct,
    insufficientHistory: total < 2,
  };
}
