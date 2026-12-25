import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  NightShiftRecommendationRow,
  NightShiftView,
  Result,
  SourcingStage,
  SupplierEmergencySettings,
  SupplierPerformanceSummary,
} from '@/lib/contracts';
import type { Database, Json } from '@/lib/database.types';
import { DEFAULT_RELAYBRAIN_CONFIG } from '@/lib/relaybrain-config';
import { normalizePartNumber } from '@/lib/part-number';
import { toIndianWaDigits } from '@/lib/whatsapp';
import { admin } from '@/server/db/admin';
import { fail, mapDbError, ok } from '@/server/errors';
import {
  NIGHTSHIFT_STAGE_RADII_KM,
  evaluateNightShiftEligibility,
  scoreNightShiftSupplier,
} from '@/server/services/nightshift-scoring';
import { mapRowToSettingsWithStatus } from '@/server/services/nightshift-suppliers';
import { recordNotification } from '@/server/services/notifications';
import {
  loadSupplierPerformanceData,
  type OfferMetricRow,
} from '@/server/services/relaybrain-metrics';
import {
  deriveResponseState,
  type ScoringInventoryEvidence,
  type ScoringRequestInput,
  type ScoringSupplierInput,
} from '@/server/services/relaybrain-scoring';

function isMissingSchema(err: { code?: string; message?: string } | null | undefined): boolean {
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
  return msg.includes('does not exist') || msg.includes('schema cache');
}

function emptyPerf(supplierId: string): SupplierPerformanceSummary {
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

export async function getNightShiftView(
  requestId: string,
  options?: {
    stageOverride?: SourcingStage;
    radiusOverrideKm?: number;
    client?: SupabaseClient<Database>;
  },
): Promise<Result<NightShiftView>> {
  const nowMs = Date.now();
  const db = options?.client ?? admin;

  // 1. Load request + buyer
  const reqRes = await db
    .from('requests')
    .select(
      'id, category, manufacturer, part_number, part_text, urgency, needed_by, is_emergency, emergency_priority, buyer:buyers(area, lat, lng)',
    )
    .eq('id', requestId)
    .maybeSingle();

  let reqRow = reqRes.data as {
    id: string;
    category: string | null;
    manufacturer: string | null;
    part_number: string | null;
    part_text: string;
    urgency: 'now' | 'today' | 'this_week';
    needed_by: string;
    is_emergency?: boolean;
    emergency_priority?: 'critical' | 'high' | 'moderate' | null;
    buyer: { area: string; lat?: number | null; lng?: number | null } | Array<{ area: string; lat?: number | null; lng?: number | null }>;
  } | null;

  if (reqRes.error && isMissingSchema(reqRes.error)) {
    const fallback = await db
      .from('requests')
      .select(
        'id, category, manufacturer, part_number, part_text, urgency, needed_by, buyer:buyers(area)',
      )
      .eq('id', requestId)
      .maybeSingle();
    if (fallback.error) return mapDbError(fallback.error);
    reqRow = fallback.data as typeof reqRow;
  } else if (reqRes.error) {
    return mapDbError(reqRes.error);
  }

  if (!reqRow) return fail('not_found', 'Request not found');
  const buyer = Array.isArray(reqRow.buyer) ? reqRow.buyer[0] : reqRow.buyer;

  const scoringReq: ScoringRequestInput = {
    id: reqRow.id,
    category: reqRow.category,
    manufacturer: reqRow.manufacturer,
    partNumber: reqRow.part_number,
    partText: reqRow.part_text,
    urgency: reqRow.urgency,
    neededBy: reqRow.needed_by,
    buyerArea: buyer?.area ?? '',
    buyerLat: buyer?.lat ?? null,
    buyerLng: buyer?.lng ?? null,
  };

  // 2. Load suppliers, emergency availability, offers, and session
  const [supRes, availRes, offersRes, sessionRes] = await Promise.all([
    db
      .from('suppliers')
      .select(
        'id, name, type, area, phone, categories, brands, verified_at, status, lat, lng, is_sample',
      )
      .order('name', { ascending: true }),
    db.from('supplier_emergency_availability' as never).select('*'),
    db
      .from('offers')
      .select(
        'supplier_id, status, distance_bucket, viewed_at, requested_at, responded_at',
      )
      .eq('request_id', requestId),
    db
      .from('sourcing_sessions')
      .select('*')
      .eq('request_id', requestId)
      .maybeSingle(),
  ]);

  let suppliers: Array<ScoringSupplierInput & { phone?: string | null }> = [];
  if (supRes.error && isMissingSchema(supRes.error)) {
    const fb = await db
      .from('suppliers')
      .select('id, name, type, area, phone, categories, brands, verified_at, is_sample')
      .order('name', { ascending: true });
    if (fb.error) return mapDbError(fb.error);
    suppliers = (fb.data ?? []).map((s) => ({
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
    }));
  } else if (supRes.error) {
    return mapDbError(supRes.error);
  } else {
    suppliers = (supRes.data ?? []).map((s) => ({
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
    }));
  }

  const availMap = new Map<string, SupplierEmergencySettings>();
  if (!availRes.error && Array.isArray(availRes.data)) {
    for (const row of availRes.data) {
      const mapped = mapRowToSettingsWithStatus(row as never, nowMs);
      availMap.set(mapped.supplierId, mapped);
    }
  }

  const offers = (offersRes.data ?? []) as unknown as OfferMetricRow[];
  const offerBySupplier = new Map(offers.map((o) => [o.supplier_id, o]));

  const currentStage: SourcingStage =
    options?.stageOverride ??
    ((sessionRes.data?.current_stage as SourcingStage | undefined) ?? 1);
  const currentRadiusKm =
    options?.radiusOverrideKm ??
    (sessionRes.data?.current_radius_km
      ? Number(sessionRes.data.current_radius_km)
      : NIGHTSHIFT_STAGE_RADII_KM[currentStage]);

  const supplierIds = suppliers.map((s) => s.id);
  const { performanceMap, latestOffersBySupplier } =
    await loadSupplierPerformanceData(supplierIds);

  const reqPartNorm = normalizePartNumber(reqRow.part_number);

  const recommendations: NightShiftRecommendationRow[] = [];

  for (const sup of suppliers) {
    const settings = availMap.get(sup.id);
    const elig = evaluateNightShiftEligibility(
      scoringReq,
      sup,
      settings,
      currentStage,
      currentRadiusKm,
      nowMs,
    );

    if (!elig.eligible || !settings) continue;

    // Stage 2+ progressive sourcing excludes suppliers already contacted
    const existingOffer = offerBySupplier.get(sup.id);
    if (currentStage >= 2 && existingOffer) continue;

    const perf = performanceMap.get(sup.id) ?? emptyPerf(sup.id);
    const supOffers = latestOffersBySupplier.get(sup.id) ?? [];

    let lastMatchingConfirmationAt: string | undefined;
    for (const o of supOffers) {
      if (o.status !== 'confirmed' && o.status !== 'accepted') continue;
      const samePart =
        reqPartNorm.length > 0 &&
        (o.request_part_number_norm ?? '') === reqPartNorm;
      if (
        samePart &&
        o.responded_at &&
        (!lastMatchingConfirmationAt ||
          o.responded_at > lastMatchingConfirmationAt)
      ) {
        lastMatchingConfirmationAt = o.responded_at;
      }
    }

    const invEvidence: ScoringInventoryEvidence = {
      hasCurrentRequestConfirmation:
        existingOffer?.status === 'confirmed' ||
        existingOffer?.status === 'accepted',
      lastMatchingConfirmationAt,
      latestDistanceBucket: existingOffer?.distance_bucket,
    };

    const scored = scoreNightShiftSupplier({
      request: scoringReq,
      supplier: sup,
      settings,
      availability: elig.availability,
      distanceKm: elig.distanceKm,
      distanceSource: elig.distanceSource,
      stageRadiusKm: currentRadiusKm,
      performance: perf,
      inventoryEvidence: invEvidence,
      nowMs,
    });

    const responseState = deriveResponseState(existingOffer);

    recommendations.push({
      id: `ns-${sup.id}-s${currentStage}`,
      supplierId: sup.id,
      supplierName: sup.name,
      supplierType: sup.type,
      supplierArea: sup.area,
      phoneDigits: toIndianWaDigits(sup.phone) || undefined,
      verified: Boolean(sup.verifiedAt),
      isSample: sup.isSample,
      stage: currentStage,
      isAvailableNow: elig.availability.isAvailableNow,
      availabilityReason: elig.availability.reason,
      activeWindowLabel: elig.availability.activeWindowLabel,
      distanceKm: elig.distanceKm,
      distanceSource: elig.distanceSource,
      supportedCategories:
        settings.supportedCategories.length > 0
          ? settings.supportedCategories
          : sup.categories,
      categoryMatchStrength: scored.categoryMatchStrength,
      inventoryFreshnessState: scored.inventoryFreshnessState,
      expectedResponseMinutes: settings.expectedResponseMinutes,
      emergencyFeeType: settings.emergencyFeeType,
      emergencyFixedFeeInr: settings.emergencyFixedFeeInr,
      emergencyPercentSurcharge: settings.emergencyPercentSurcharge,
      pickupAvailable: settings.pickupAvailable,
      deliveryAvailable: settings.deliveryAvailable,
      overallScore: scored.overallScore,
      scoreBreakdown: scored.scoreBreakdown,
      reasons: scored.reasons,
      weaknesses: scored.weaknesses,
      excluded: false,
      alreadyContacted: Boolean(existingOffer),
      responseState,
      performance: perf,
    });
  }

  recommendations.sort((a, b) => b.overallScore - a.overallScore);

  const persistenceMode: 'database' | 'live_compute' = sessionRes.error
    ? 'live_compute'
    : 'database';

  const canExpandStage = currentStage < 4;
  const nextStage = canExpandStage
    ? ((currentStage + 1) as SourcingStage)
    : undefined;

  const noSuppliersMessage =
    recommendations.length === 0
      ? 'No currently available emergency suppliers were found within the configured sourcing network.'
      : undefined;

  return ok({
    requestId,
    isEmergency: Boolean(reqRow.is_emergency),
    emergencyPriority: reqRow.emergency_priority ?? undefined,
    session: sessionRes.data
      ? {
          id: sessionRes.data.id,
          requestId,
          currentStage,
          currentRadiusKm,
          status: sessionRes.data.status as 'active' | 'paused' | 'exhausted' | 'completed',
          config: DEFAULT_RELAYBRAIN_CONFIG,
          updatedAt: sessionRes.data.updated_at,
        }
      : {
          id: `ns-session-${requestId}`,
          requestId,
          currentStage,
          currentRadiusKm,
          status: recommendations.length === 0 && currentStage === 4 ? 'exhausted' : 'active',
          config: DEFAULT_RELAYBRAIN_CONFIG,
          updatedAt: new Date(nowMs).toISOString(),
        },
    recommendations,
    totalAvailableNowCount: recommendations.length,
    contactedCount: offers.length,
    unansweredCount: offers.filter((o) => o.status === 'requested').length,
    canExpandStage,
    nextStage,
    noSuppliersMessage,
    persistenceMode,
    evaluatedAt: new Date(nowMs).toISOString(),
  });
}

export async function runNightShiftDiscovery(
  requestId: string,
  targetStage: SourcingStage = 1,
  radiusOverrideKm?: number,
  client?: SupabaseClient<Database>,
): Promise<Result<NightShiftView>> {
  const radiusKm = radiusOverrideKm ?? NIGHTSHIFT_STAGE_RADII_KM[targetStage];
  const viewRes = await getNightShiftView(requestId, {
    stageOverride: targetStage,
    radiusOverrideKm: radiusKm,
    client,
  });
  if (!viewRes.ok) return viewRes;

  const db = client ?? admin;

  // Persist sourcing_sessions best-effort
  try {
    await db
      .from('sourcing_sessions')
      .upsert(
        {
          request_id: requestId,
          current_stage: targetStage,
          current_radius_km: radiusKm,
          status:
            viewRes.data.recommendations.length === 0 && targetStage === 4
              ? 'exhausted'
              : 'active',
          mode: 'nightshift',
          config: DEFAULT_RELAYBRAIN_CONFIG as unknown as Json,
          updated_at: new Date().toISOString(),
        } as never,
        { onConflict: 'request_id' },
      );
  } catch {
    // Graceful fallback on unmigrated schema
  }

  if (viewRes.data.recommendations.length === 0) {
    await recordNotification({
      recipientRole: 'operator',
      requestId,
      eventType: 'NIGHTSHIFT_STAGE_EMPTY',
      title: `NightShift Stage ${targetStage}: 0 eligible suppliers`,
      body: `No currently available emergency suppliers found within ${radiusKm} km. Consider expanding radius or continuing standard sourcing.`,
    });
  }

  return viewRes;
}
