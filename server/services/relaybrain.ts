import 'server-only';
import type {
  OpsQueueRow,
  RecommendationFeedbackInput,
  RelayBrainAlternativeCandidate,
  RelayBrainConfig,
  RelayBrainRecommendationRow,
  RelayBrainScoreBreakdown,
  RelayBrainSessionSummary,
  RelayBrainView,
  RequestStatus,
  Result,
  SourcingSessionStatus,
  SourcingStage,
  SupplierPerformanceSummary,
  Urgency,
} from '@/lib/contracts';
import { RelayBrainConfigSchema } from '@/lib/contracts';
import type { Json } from '@/lib/database.types';
import { DEFAULT_RELAYBRAIN_CONFIG } from '@/lib/relaybrain-config';
import { normalizePartNumber } from '@/lib/part-number';
import { toIndianWaDigits } from '@/lib/whatsapp';
import { createClient } from '@/lib/supabase/server';
import { admin } from '@/server/db/admin';
import { fail, mapDbError, ok } from '@/server/errors';
import {
  loadSupplierPerformanceData,
  type OfferMetricRow,
} from '@/server/services/relaybrain-metrics';
import {
  deriveResponseState,
  getRadiusForStage,
  isSupplierEligible,
  scoreSupplierForRequest,
  type ScoringInventoryEvidence,
  type ScoringRequestInput,
  type ScoringSupplierInput,
} from '@/server/services/relaybrain-scoring';

function parseConfig(raw: unknown): RelayBrainConfig {
  const parsed = RelayBrainConfigSchema.safeParse(raw);
  return parsed.success ? parsed.data : DEFAULT_RELAYBRAIN_CONFIG;
}

function isMissingSchemaError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  if (
    err.code === '42703' ||
    err.code === '42P01' ||
    err.code === 'PGRST204' ||
    err.code === 'PGRST205'
  ) {
    return true;
  }
  const msg = (err.message ?? '').toLowerCase();
  return (
    msg.includes('does not exist') ||
    msg.includes('schema cache') ||
    msg.includes('unregistered api key')
  );
}

async function resolveReadClient(): Promise<typeof admin> {
  try {
    const probe = await admin.from('suppliers').select('id').limit(1);
    if (!probe.error) return admin;
    if ((probe.error.message ?? '').toLowerCase().includes('api key')) {
      const sessionClient = await createClient();
      return sessionClient as unknown as typeof admin;
    }
  } catch {
    // Fall through to admin
  }
  return admin;
}

function emptyPerformance(supplierId: string): SupplierPerformanceSummary {
  return {
    supplierId,
    totalRequestsReceived: 0,
    totalResponded: 0,
    acceptedCount: 0,
    fulfilledCount: 0,
    cancelledOrMismatchCount: 0,
    physicalChecksTotal: 0,
    physicalChecksMatched: 0,
    insufficientHistory: true,
  };
}

type RawOfferSummary = {
  supplier_id: string;
  status: string;
  distance_bucket: string;
  viewed_at?: string | null;
  requested_at: string;
  responded_at: string | null;
};

function computeEscalationMetrics(
  offers: Array<{ status: string; requested_at: string }>,
  config: RelayBrainConfig,
  nowMs: number,
): { oldestUnansweredMinutes?: number; escalationDue: boolean } {
  const hasConfirmed = offers.some(
    (o) => o.status === 'confirmed' || o.status === 'accepted',
  );
  const awaiting = offers.filter((o) => o.status === 'requested');
  if (awaiting.length === 0) {
    return { escalationDue: false };
  }

  let oldestMinutes = 0;
  for (const o of awaiting) {
    const ageMin = Math.max(0, Math.round((nowMs - Date.parse(o.requested_at)) / 60_000));
    if (ageMin > oldestMinutes) oldestMinutes = ageMin;
  }

  return {
    oldestUnansweredMinutes: oldestMinutes,
    escalationDue: !hasConfirmed && oldestMinutes >= config.responseWaitMinutes,
  };
}

async function fetchRequestForScoring(
  requestId: string,
  db: typeof admin = admin,
): Promise<
  Result<{
    scoringReq: ScoringRequestInput;
    machineRef: string | null;
  }>
> {
  const primary = await db
    .from('requests')
    .select(
      'id, category, manufacturer, part_number, part_text, urgency, needed_by, machine_ref, buyer:buyers(area, lat, lng)',
    )
    .eq('id', requestId)
    .maybeSingle();

  if (primary.error && isMissingSchemaError(primary.error)) {
    const fallback = await db
      .from('requests')
      .select(
        'id, category, manufacturer, part_number, part_text, urgency, needed_by, machine_ref, buyer:buyers(area)',
      )
      .eq('id', requestId)
      .maybeSingle();

    if (fallback.error) return mapDbError(fallback.error);
    if (!fallback.data) return fail('not_found', 'Request not found');

    const buyer = Array.isArray(fallback.data.buyer)
      ? fallback.data.buyer[0]
      : fallback.data.buyer;
    return ok({
      scoringReq: {
        id: fallback.data.id,
        category: fallback.data.category,
        manufacturer: fallback.data.manufacturer,
        partNumber: fallback.data.part_number,
        partText: fallback.data.part_text,
        urgency: fallback.data.urgency,
        neededBy: fallback.data.needed_by,
        buyerArea: buyer?.area ?? '',
        buyerLat: null,
        buyerLng: null,
      },
      machineRef: fallback.data.machine_ref,
    });
  }

  if (primary.error) return mapDbError(primary.error);
  if (!primary.data) return fail('not_found', 'Request not found');

  const buyer = Array.isArray(primary.data.buyer)
    ? primary.data.buyer[0]
    : primary.data.buyer;

  return ok({
    scoringReq: {
      id: primary.data.id,
      category: primary.data.category,
      manufacturer: primary.data.manufacturer,
      partNumber: primary.data.part_number,
      partText: primary.data.part_text,
      urgency: primary.data.urgency,
      neededBy: primary.data.needed_by,
      buyerArea: buyer?.area ?? '',
      buyerLat: buyer?.lat ?? null,
      buyerLng: buyer?.lng ?? null,
    },
    machineRef: primary.data.machine_ref,
  });
}

type FullSupplierRow = ScoringSupplierInput & { phone?: string | null };

async function fetchSuppliersForScoring(
  db: typeof admin = admin,
): Promise<Result<FullSupplierRow[]>> {
  const primary = await db
    .from('suppliers')
    .select(
      'id, name, type, area, phone, categories, brands, verified_at, status, lat, lng, is_sample',
    )
    .order('name', { ascending: true });

  if (primary.error && isMissingSchemaError(primary.error)) {
    const fallback = await db
      .from('suppliers')
      .select(
        'id, name, type, area, phone, categories, brands, verified_at, is_sample',
      )
      .order('name', { ascending: true });

    if (fallback.error) return mapDbError(fallback.error);
    return ok(
      (fallback.data ?? []).map((s) => ({
        id: s.id,
        name: s.name,
        type: s.type,
        area: s.area,
        phone: s.phone,
        categories: s.categories ?? [],
        brands: s.brands ?? [],
        verifiedAt: s.verified_at,
        status: 'active',
        lat: null,
        lng: null,
        isSample: s.is_sample,
      })),
    );
  }

  if (primary.error) return mapDbError(primary.error);
  return ok(
    (primary.data ?? []).map((s) => ({
      id: s.id,
      name: s.name,
      type: s.type,
      area: s.area,
      phone: s.phone,
      categories: s.categories ?? [],
      brands: s.brands ?? [],
      verifiedAt: s.verified_at,
      status: s.status,
      lat: s.lat,
      lng: s.lng,
      isSample: s.is_sample,
    })),
  );
}

async function fetchCurrentOffers(
  requestId: string,
  db: typeof admin = admin,
): Promise<RawOfferSummary[]> {
  const primary = await db
    .from('offers')
    .select(
      'supplier_id, status, distance_bucket, viewed_at, requested_at, responded_at',
    )
    .eq('request_id', requestId);

  if (primary.error && isMissingSchemaError(primary.error)) {
    const fallback = await db
      .from('offers')
      .select('supplier_id, status, distance_bucket, requested_at, responded_at')
      .eq('request_id', requestId);
    return (fallback.data ?? []).map((o) => ({ ...o, viewed_at: null }));
  }

  return primary.data ?? [];
}

async function fetchStage4Alternatives(req: {
  partNumber: string | null;
  manufacturer: string | null;
  partText: string;
}): Promise<RelayBrainAlternativeCandidate[]> {
  const query = [req.partNumber, req.manufacturer, req.partText]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .join(' ')
    .trim();
  if (query.length < 2) return [];

  const { data: hits } = await admin.rpc('search_parts', {
    q: query,
    max_rows: 6,
  });
  const reqNorm = normalizePartNumber(req.partNumber);
  return (hits ?? [])
    .filter((h) => !reqNorm || normalizePartNumber(h.part_number) !== reqNorm)
    .map((h) => ({
      id: h.id,
      manufacturer: h.manufacturer,
      partNumber: h.part_number,
      description: h.description,
      category: h.category,
    }));
}

function buildEvidenceForSupplier(
  request: ScoringRequestInput,
  currentOffer: { status: string; distance_bucket: string } | undefined,
  pastOffers: OfferMetricRow[],
): {
  evidence: ScoringInventoryEvidence;
  knownExactPartHistory: boolean;
} {
  const reqPartNorm = normalizePartNumber(request.partNumber);
  const reqCat = request.category?.trim().toLowerCase() ?? '';

  const matchingConfirmed = pastOffers.filter((o) => {
    const isConfirmed = ['confirmed', 'accepted', 'not_selected'].includes(
      o.status,
    );
    if (!isConfirmed) return false;
    const catSame =
      reqCat.length > 0 &&
      (o.request_category?.trim().toLowerCase() ?? '') === reqCat;
    const partSame =
      reqPartNorm.length > 0 &&
      o.request_part_number_norm === reqPartNorm;
    return partSame || catSame;
  });

  const knownExactPartHistory =
    reqPartNorm.length > 0 &&
    matchingConfirmed.some((o) => o.request_part_number_norm === reqPartNorm);

  const lastMatchingConfirmationAt = matchingConfirmed
    .map((o) => o.responded_at ?? o.requested_at)
    .sort()
    .at(-1);

  const latestDistanceBucket =
    currentOffer?.distance_bucket &&
    currentOffer.distance_bucket !== 'unknown'
      ? currentOffer.distance_bucket
      : pastOffers.find((o) => o.distance_bucket !== 'unknown')
          ?.distance_bucket;

  return {
    evidence: {
      hasCurrentRequestConfirmation:
        currentOffer?.status === 'confirmed' ||
        currentOffer?.status === 'accepted',
      ...(lastMatchingConfirmationAt ? { lastMatchingConfirmationAt } : {}),
      ...(latestDistanceBucket ? { latestDistanceBucket } : {}),
    },
    knownExactPartHistory,
  };
}

async function runStageScoring(params: {
  requestId: string;
  stage: SourcingStage;
  config: RelayBrainConfig;
  excludeAlreadyContacted: boolean;
}): Promise<Result<RelayBrainView>> {
  const db = await resolveReadClient();
  const reqRes = await fetchRequestForScoring(params.requestId, db);
  if (!reqRes.ok) return reqRes;
  const { scoringReq, machineRef } = reqRes.data;

  const [supRes, currentOffers] = await Promise.all([
    fetchSuppliersForScoring(db),
    fetchCurrentOffers(params.requestId, db),
  ]);
  if (!supRes.ok) return supRes;
  const safeSuppliers = supRes.data;

  const contactedIds = new Set(currentOffers.map((o) => o.supplier_id));
  const currentOfferBySupplier = new Map(
    currentOffers.map((o) => [o.supplier_id, o]),
  );
  const supplierById = new Map(safeSuppliers.map((s) => [s.id, s]));

  const { performanceMap, latestOffersBySupplier } =
    await loadSupplierPerformanceData(safeSuppliers.map((s) => s.id));

  const radiusKm = getRadiusForStage(params.stage, params.config);
  const nowMs = Date.now();

  const scoredCandidates = [];
  for (const supplier of safeSuppliers) {
    if (params.excludeAlreadyContacted && contactedIds.has(supplier.id)) {
      continue;
    }

    const elig = isSupplierEligible(scoringReq, supplier, params.stage);
    if (!elig.eligible) continue;

    const currentOffer = currentOfferBySupplier.get(supplier.id);
    const pastOffers = latestOffersBySupplier.get(supplier.id) ?? [];
    const { evidence, knownExactPartHistory } = buildEvidenceForSupplier(
      scoringReq,
      currentOffer,
      pastOffers,
    );

    const scored = scoreSupplierForRequest({
      request: scoringReq,
      supplier,
      performance: performanceMap.get(supplier.id) ?? emptyPerformance(supplier.id),
      evidence,
      knownExactPartHistory,
      config: params.config,
      nowMs,
    });

    // Enforce geographical radius filter for Stages 1 & 2 when distance is known.
    if (
      params.stage <= 2 &&
      scored.distanceKm !== undefined &&
      scored.distanceKm > radiusKm
    ) {
      continue;
    }

    scoredCandidates.push(scored);
  }

  scoredCandidates.sort((a, b) => {
    if (b.overallScore !== a.overallScore) {
      return b.overallScore - a.overallScore;
    }
    return a.supplierId.localeCompare(b.supplierId);
  });

  const sessionStatus: SourcingSessionStatus =
    params.stage >= params.config.maxStages && scoredCandidates.length === 0
      ? 'exhausted'
      : 'active';

  const nowIso = new Date(nowMs).toISOString();
  const { data: sessionRow, error: sessErr } = await admin
    .from('sourcing_sessions')
    .upsert(
      {
        request_id: params.requestId,
        current_stage: params.stage,
        current_radius_km: radiusKm,
        status: sessionStatus,
        config: params.config as unknown as NonNullable<Json>,
        updated_at: nowIso,
      },
      { onConflict: 'request_id' },
    )
    .select('id')
    .single();

  // Graceful live-compute fallback if 0011_relaybrain.sql tables are not yet applied
  if (sessErr && isMissingSchemaError(sessErr)) {
    const unansweredCount = currentOffers.filter(
      (o) => o.status === 'requested' || o.status === 'no_reply',
    ).length;
    const esc = computeEscalationMetrics(currentOffers, params.config, nowMs);
    const canExpandStage = params.stage < params.config.maxStages;
    const nextStage = canExpandStage
      ? ((params.stage + 1) as SourcingStage)
      : undefined;
    const hasSufficientSpecsForAlternatives = Boolean(
      scoringReq.partNumber || scoringReq.manufacturer || machineRef,
    );
    const alternatives =
      params.stage >= 4
        ? await fetchStage4Alternatives({
            partNumber: scoringReq.partNumber,
            manufacturer: scoringReq.manufacturer,
            partText: scoringReq.partText,
          })
        : [];

    const liveRecs: RelayBrainRecommendationRow[] = scoredCandidates.map((c) => {
      const sup = supplierById.get(c.supplierId);
      const offer = currentOfferBySupplier.get(c.supplierId);
      const responseTimeMin =
        offer?.responded_at && offer?.requested_at
          ? Math.round(
              (Date.parse(offer.responded_at) - Date.parse(offer.requested_at)) /
                60_000,
            )
          : undefined;

      return {
        id: `00000000-0000-4000-8000-${c.supplierId.replace(/-/g, '').slice(0, 12)}`,
        supplierId: c.supplierId,
        supplierName: sup?.name ?? 'Unknown supplier',
        supplierType: sup?.type ?? 'dealer',
        supplierArea: sup?.area ?? '',
        ...(sup?.phone ? { phoneDigits: toIndianWaDigits(sup.phone) } : {}),
        categories: sup?.categories ?? [],
        brands: sup?.brands ?? [],
        verified: sup?.verifiedAt !== null && sup?.verifiedAt !== undefined,
        isSample: sup?.isSample ?? false,
        stage: params.stage,
        overallScore: c.overallScore,
        scoreBreakdown: c.scoreBreakdown,
        matchStrength: c.matchStrength,
        ...(c.distanceKm !== undefined ? { distanceKm: c.distanceKm } : {}),
        distanceSource: c.distanceSource,
        inventoryFreshnessState: c.inventoryFreshnessState,
        reasons: c.reasons,
        weaknesses: c.weaknesses,
        excluded: false,
        alreadyContacted: Boolean(offer),
        responseState: deriveResponseState(offer),
        ...(responseTimeMin !== undefined && responseTimeMin >= 0
          ? { responseTimeMin }
          : {}),
        performance:
          performanceMap.get(c.supplierId) ?? emptyPerformance(c.supplierId),
      };
    });

    return ok({
      session: {
        id: `live-${params.requestId}`,
        requestId: params.requestId,
        currentStage: params.stage,
        currentRadiusKm: radiusKm,
        status: sessionStatus,
        config: params.config,
        updatedAt: nowIso,
      },
      recommendations: liveRecs,
      totalEligibleCount: liveRecs.length,
      contactedSupplierCount: currentOfferBySupplier.size,
      unansweredCount,
      ...(esc.oldestUnansweredMinutes !== undefined
        ? { oldestUnansweredMinutes: esc.oldestUnansweredMinutes }
        : {}),
      escalationDue: esc.escalationDue,
      persistenceMode: 'live_compute',
      canExpandStage,
      ...(nextStage ? { nextStage } : {}),
      alternatives,
      hasSufficientSpecsForAlternatives,
    });
  }

  if (sessErr || !sessionRow) {
    return mapDbError(sessErr ?? { message: 'session_upsert_failed' });
  }

  if (scoredCandidates.length > 0) {
    const upsertRows = scoredCandidates.map((c) => ({
      request_id: params.requestId,
      session_id: sessionRow.id,
      supplier_id: c.supplierId,
      stage: params.stage,
      overall_score: c.overallScore,
      score_breakdown: c.scoreBreakdown as unknown as NonNullable<Json>,
      reasons: c.reasons as unknown as NonNullable<Json>,
      weaknesses: c.weaknesses as unknown as NonNullable<Json>,
      distance_km: c.distanceKm ?? null,
      distance_source: c.distanceSource,
      inventory_freshness_state: c.inventoryFreshnessState,
    }));

    const { error: recErr } = await admin
      .from('supplier_recommendations')
      .upsert(upsertRows, { onConflict: 'session_id,stage,supplier_id' });

    if (recErr) return mapDbError(recErr);
  }

  return getRelayBrainView(params.requestId);
}

export async function generateRecommendations(
  requestId: string,
  configOverride?: RelayBrainConfig,
): Promise<Result<RelayBrainView>> {
  const { data: existingSession } = await admin
    .from('sourcing_sessions')
    .select('current_stage, config')
    .eq('request_id', requestId)
    .maybeSingle();

  const config =
    configOverride ??
    (existingSession ? parseConfig(existingSession.config) : DEFAULT_RELAYBRAIN_CONFIG);
  const stage = (existingSession?.current_stage ?? 1) as SourcingStage;

  return runStageScoring({
    requestId,
    stage,
    config,
    excludeAlreadyContacted: false,
  });
}

export async function expandSourcingStage(
  requestId: string,
  targetStage?: 2 | 3 | 4,
  configOverride?: RelayBrainConfig,
): Promise<Result<RelayBrainView>> {
  const { data: existingSession, error: sessCheckErr } = await admin
    .from('sourcing_sessions')
    .select('current_stage, config')
    .eq('request_id', requestId)
    .maybeSingle();

  const config =
    configOverride ??
    (existingSession ? parseConfig(existingSession.config) : DEFAULT_RELAYBRAIN_CONFIG);
  const currentStage = (existingSession?.current_stage ?? 1) as SourcingStage;
  const nextStage = (targetStage ??
    Math.min(config.maxStages, currentStage + 1)) as SourcingStage;

  if (!sessCheckErr && nextStage <= currentStage && !targetStage) {
    return fail('conflict', 'Already at the maximum configured sourcing stage');
  }

  return runStageScoring({
    requestId,
    stage: nextStage,
    config,
    excludeAlreadyContacted: nextStage >= 2,
  });
}

export async function setRecommendationExcluded(
  recommendationId: string,
  excluded: boolean,
  reason?: string,
): Promise<Result<null>> {
  const { error } = await admin
    .from('supplier_recommendations')
    .update({
      excluded,
      excluded_reason: excluded ? (reason ?? 'Excluded by operator') : null,
    })
    .eq('id', recommendationId);

  if (error && isMissingSchemaError(error)) {
    return ok(null);
  }
  if (error) return mapDbError(error);
  return ok(null);
}

export async function submitRecommendationFeedback(
  input: RecommendationFeedbackInput,
  operatorId: string,
): Promise<Result<null>> {
  const { data: rec, error: recErr } = await admin
    .from('supplier_recommendations')
    .select('id, request_id, supplier_id')
    .eq('id', input.recommendationId)
    .maybeSingle();

  if (recErr && isMissingSchemaError(recErr)) {
    return ok(null);
  }
  if (recErr) return mapDbError(recErr);
  if (!rec) return fail('not_found', 'Recommendation not found');

  const { error } = await admin
    .from('supplier_recommendation_feedback')
    .insert({
      recommendation_id: rec.id,
      request_id: rec.request_id,
      supplier_id: rec.supplier_id,
      operator_id: operatorId,
      feedback_type: input.feedbackType,
      notes: input.notes ?? null,
    });

  if (error) return mapDbError(error);
  return ok(null);
}

function deriveMatchStrength(
  productScore: number,
): RelayBrainRecommendationRow['matchStrength'] {
  if (productScore >= 21) return 'strong';
  if (productScore >= 16) return 'moderate';
  if (productScore >= 11) return 'partial';
  return 'weak';
}

export async function getRelayBrainView(
  requestId: string,
): Promise<Result<RelayBrainView>> {
  const db = await resolveReadClient();
  const [
    { data: reqRow },
    { data: sessionRow, error: sessionErr },
    safeOffers,
  ] = await Promise.all([
    db
      .from('requests')
      .select('id, part_number, manufacturer, part_text, category, machine_ref')
      .eq('id', requestId)
      .maybeSingle(),
    db
      .from('sourcing_sessions')
      .select('id, request_id, current_stage, current_radius_km, status, config, updated_at')
      .eq('request_id', requestId)
      .maybeSingle(),
    fetchCurrentOffers(requestId, db),
  ]);

  if (!reqRow) return fail('not_found', 'Request not found');

  const schemaMissing = Boolean(sessionErr && isMissingSchemaError(sessionErr));
  const offerBySupplier = new Map(safeOffers.map((o) => [o.supplier_id, o]));
  const unansweredCount = safeOffers.filter(
    (o) => o.status === 'requested' || o.status === 'no_reply',
  ).length;

  const session: RelayBrainSessionSummary | undefined = sessionRow
    ? {
        id: sessionRow.id,
        requestId: sessionRow.request_id,
        currentStage: sessionRow.current_stage as SourcingStage,
        currentRadiusKm: Number(sessionRow.current_radius_km),
        status: sessionRow.status as SourcingSessionStatus,
        config: parseConfig(sessionRow.config),
        updatedAt: sessionRow.updated_at,
      }
    : undefined;

  const effectiveConfig = session?.config ?? DEFAULT_RELAYBRAIN_CONFIG;
  const esc = computeEscalationMetrics(safeOffers, effectiveConfig, Date.now());

  let recommendations: RelayBrainRecommendationRow[] = [];
  if (session) {
    const { data: recRows } = await admin
      .from('supplier_recommendations')
      .select(
        'id, supplier_id, stage, overall_score, score_breakdown, reasons, weaknesses, distance_km, distance_source, inventory_freshness_state, excluded, excluded_reason, supplier:suppliers(id, name, type, area, phone, categories, brands, verified_at, is_sample)',
      )
      .eq('session_id', session.id)
      .eq('stage', session.currentStage)
      .order('overall_score', { ascending: false });

    const safeRecs = recRows ?? [];
    const supIds = safeRecs.map((r) => r.supplier_id);
    const recIds = safeRecs.map((r) => r.id);

    const [{ performanceMap }, { data: feedbackRows }] = await Promise.all([
      loadSupplierPerformanceData(supIds),
      recIds.length > 0
        ? admin
            .from('supplier_recommendation_feedback')
            .select('recommendation_id, feedback_type, notes, created_at')
            .in('recommendation_id', recIds)
            .order('created_at', { ascending: false })
        : Promise.resolve({ data: [] }),
    ]);

    const latestFeedback = new Map<
      string,
      { type: string; notes?: string; createdAt: string }
    >();
    for (const fb of feedbackRows ?? []) {
      if (!latestFeedback.has(fb.recommendation_id)) {
        latestFeedback.set(fb.recommendation_id, {
          type: fb.feedback_type,
          ...(fb.notes ? { notes: fb.notes } : {}),
          createdAt: fb.created_at,
        });
      }
    }

    recommendations = safeRecs.map((r) => {
      const sup = Array.isArray(r.supplier) ? r.supplier[0] : r.supplier;
      const offer = offerBySupplier.get(r.supplier_id);
      const breakdown = (r.score_breakdown ?? {}) as RelayBrainScoreBreakdown;
      const responseTimeMin =
        offer?.responded_at && offer?.requested_at
          ? Math.round(
              (Date.parse(offer.responded_at) -
                Date.parse(offer.requested_at)) /
                60_000,
            )
          : undefined;
      const fb = latestFeedback.get(r.id);

      return {
        id: r.id,
        supplierId: r.supplier_id,
        supplierName: sup?.name ?? 'Unknown supplier',
        supplierType: (sup?.type ?? 'dealer') as RelayBrainRecommendationRow['supplierType'],
        supplierArea: sup?.area ?? '',
        ...(sup?.phone ? { phoneDigits: toIndianWaDigits(sup.phone) } : {}),
        categories: sup?.categories ?? [],
        brands: sup?.brands ?? [],
        verified: sup?.verified_at !== null && sup?.verified_at !== undefined,
        isSample: sup?.is_sample ?? false,
        stage: r.stage as SourcingStage,
        overallScore: Number(r.overall_score),
        scoreBreakdown: {
          productRelevance: Number(breakdown.productRelevance ?? 0),
          geographicalProximity: Number(breakdown.geographicalProximity ?? 0),
          fulfilmentReliability: Number(breakdown.fulfilmentReliability ?? 0),
          responseSpeed: Number(breakdown.responseSpeed ?? 0),
          inventoryFreshness: Number(breakdown.inventoryFreshness ?? 0),
          verification: Number(breakdown.verification ?? 0),
        },
        matchStrength: deriveMatchStrength(Number(breakdown.productRelevance ?? 0)),
        ...(r.distance_km !== null ? { distanceKm: Number(r.distance_km) } : {}),
        distanceSource: r.distance_source as RelayBrainRecommendationRow['distanceSource'],
        inventoryFreshnessState:
          r.inventory_freshness_state as RelayBrainRecommendationRow['inventoryFreshnessState'],
        reasons: Array.isArray(r.reasons) ? (r.reasons as string[]) : [],
        weaknesses: Array.isArray(r.weaknesses) ? (r.weaknesses as string[]) : [],
        excluded: r.excluded,
        ...(r.excluded_reason ? { excludedReason: r.excluded_reason } : {}),
        alreadyContacted: Boolean(offer),
        responseState: deriveResponseState(offer),
        ...(responseTimeMin !== undefined && responseTimeMin >= 0
          ? { responseTimeMin }
          : {}),
        performance: performanceMap.get(r.supplier_id) ?? emptyPerformance(r.supplier_id),
        ...(fb
          ? {
              feedback: {
                type: fb.type as NonNullable<RelayBrainRecommendationRow['feedback']>['type'],
                ...(fb.notes ? { notes: fb.notes } : {}),
                createdAt: fb.createdAt,
              },
            }
          : {}),
      };
    });
  }

  const maxStages = session?.config.maxStages ?? DEFAULT_RELAYBRAIN_CONFIG.maxStages;
  const currentStage = session?.currentStage ?? 1;
  const canExpandStage = Boolean(session && currentStage < maxStages);
  const nextStage = canExpandStage
    ? ((currentStage + 1) as SourcingStage)
    : undefined;

  const hasSufficientSpecsForAlternatives = Boolean(
    reqRow.part_number || reqRow.manufacturer || reqRow.machine_ref,
  );

  let alternatives: RelayBrainAlternativeCandidate[] = [];
  if (session && session.currentStage >= 4) {
    alternatives = await fetchStage4Alternatives({
      partNumber: reqRow.part_number,
      manufacturer: reqRow.manufacturer,
      partText: reqRow.part_text,
    });
  }

  return ok({
    ...(session ? { session } : {}),
    recommendations,
    totalEligibleCount: recommendations.filter((r) => !r.excluded).length,
    contactedSupplierCount: offerBySupplier.size,
    unansweredCount,
    ...(esc.oldestUnansweredMinutes !== undefined
      ? { oldestUnansweredMinutes: esc.oldestUnansweredMinutes }
      : {}),
    escalationDue: esc.escalationDue,
    persistenceMode: schemaMissing ? 'live_compute' : 'database',
    canExpandStage,
    ...(nextStage ? { nextStage } : {}),
    alternatives,
    hasSufficientSpecsForAlternatives,
  });
}

export async function getSupplierPerformanceById(
  supplierIds: string[],
): Promise<Map<string, SupplierPerformanceSummary>> {
  const { performanceMap } = await loadSupplierPerformanceData(supplierIds);
  return performanceMap;
}

export type RelayBrainHubSupplierRow = {
  id: string;
  name: string;
  type: 'dealer' | 'repair_shop' | 'factory';
  area: string;
  categories: string[];
  brands: string[];
  verified: boolean;
  isSample: boolean;
  performance: SupplierPerformanceSummary;
};

export type RelayBrainHubSummary = {
  persistenceMode: 'database' | 'live_compute';
  activeRequests: Array<
    Omit<OpsQueueRow, 'status'> & {
      status: RequestStatus;
      category?: string;
      manufacturer?: string;
    }
  >;
  initialRequestView: RelayBrainView | null;
  suppliers: RelayBrainHubSupplierRow[];
  networkStats: {
    dealers: number;
    specialists: number;
    factorySurplus: number;
    verifiedCount: number;
    physicalChecksMatched: number;
    physicalChecksTotal: number;
    resolvedOutcomesCount: number;
    banditGraduationThreshold: number;
  };
};

export async function getRelayBrainHubSummary(
  selectedRequestId?: string,
): Promise<RelayBrainHubSummary> {
  const db = await resolveReadClient();
  const [reqRes, supRes, sessProbe] = await Promise.all([
    db
      .from('requests')
      .select(
        'id, ref, created_at, needed_by, urgency, part_text, part_number, manufacturer, category, quantity, status, is_sample, buyer:buyers(area), offers:offers!offers_request_id_fkey(status)',
      )
      .in('status', ['NEW', 'SOURCING', 'OFFER_RECEIVED', 'ACCEPTED', 'READY', 'RECEIVED'])
      .order('urgency', { ascending: true })
      .order('needed_by', { ascending: true })
      .limit(50),
    fetchSuppliersForScoring(db),
    db.from('sourcing_sessions').select('id').limit(1),
  ]);

  const persistenceMode: 'database' | 'live_compute' =
    sessProbe.error && isMissingSchemaError(sessProbe.error)
      ? 'live_compute'
      : 'database';

  const activeRequests = (reqRes.data ?? []).map((row) => {
    const buyer = Array.isArray(row.buyer) ? row.buyer[0] : row.buyer;
    const offers = Array.isArray(row.offers) ? row.offers : [];
    return {
      id: row.id,
      ref: row.ref,
      createdAt: row.created_at,
      neededBy: row.needed_by,
      urgency: row.urgency as Urgency,
      partText: row.part_text,
      partNumber: row.part_number,
      ...(row.manufacturer ? { manufacturer: row.manufacturer } : {}),
      ...(row.category ? { category: row.category } : {}),
      quantity: row.quantity,
      status: row.status as RequestStatus,
      isSample: row.is_sample,
      area: buyer?.area ?? '',
      offersSent: offers.length,
      offersConfirmed: offers.filter(
        (o) => o.status === 'confirmed' || o.status === 'accepted',
      ).length,
    };
  });

  const rawSups = supRes.ok ? supRes.data : [];
  const { performanceMap } = await loadSupplierPerformanceData(
    rawSups.map((s) => s.id),
  );

  let physicalChecksMatched = 0;
  let physicalChecksTotal = 0;
  let resolvedOutcomesCount = 0;

  const suppliers: RelayBrainHubSupplierRow[] = rawSups.map((s) => {
    const perf = performanceMap.get(s.id) ?? emptyPerformance(s.id);
    physicalChecksMatched += perf.physicalChecksMatched;
    physicalChecksTotal += perf.physicalChecksTotal;
    resolvedOutcomesCount += perf.fulfilledCount + perf.cancelledOrMismatchCount;
    return {
      id: s.id,
      name: s.name,
      type: s.type,
      area: s.area,
      categories: s.categories,
      brands: s.brands,
      verified: s.verifiedAt !== null,
      isSample: s.isSample,
      performance: perf,
    };
  });

  suppliers.sort((a, b) => {
    const aOps = a.performance.totalResponded;
    const bOps = b.performance.totalResponded;
    if (bOps !== aOps) return bOps - aOps;
    return (a.performance.medianResponseMin ?? 9999) - (b.performance.medianResponseMin ?? 9999);
  });

  const targetId =
    selectedRequestId && activeRequests.some((r) => r.id === selectedRequestId)
      ? selectedRequestId
      : activeRequests[0]?.id;

  let initialRequestView: RelayBrainView | null = null;
  if (targetId) {
    const existing = await getRelayBrainView(targetId);
    if (existing.ok && existing.data.session) {
      initialRequestView = existing.data;
    } else {
      const generated = await generateRecommendations(targetId);
      if (generated.ok) initialRequestView = generated.data;
    }
  }

  return {
    persistenceMode,
    activeRequests,
    initialRequestView,
    suppliers,
    networkStats: {
      dealers: suppliers.filter((s) => s.type === 'dealer').length,
      specialists: suppliers.filter((s) => s.type === 'repair_shop').length,
      factorySurplus: suppliers.filter((s) => s.type === 'factory').length,
      verifiedCount: suppliers.filter((s) => s.verified).length,
      physicalChecksMatched,
      physicalChecksTotal,
      resolvedOutcomesCount,
      banditGraduationThreshold: 50,
    },
  };
}
