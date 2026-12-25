import type {
  DistanceSource,
  InventoryFreshnessState,
  RelayBrainConfig,
  RelayBrainResponseState,
  RelayBrainScoreBreakdown,
  RelayBrainWeights,
  SourcingStage,
  SupplierPerformanceSummary,
  Urgency,
} from '@/lib/contracts';
import {
  DEFAULT_RELAYBRAIN_WEIGHTS,
  RELAYBRAIN_THRESHOLDS,
  resolveAreaCentroid,
} from '@/lib/relaybrain-config';
import { normalizePartNumber } from '@/lib/part-number';

export type ScoringRequestInput = {
  id: string;
  category: string | null;
  manufacturer: string | null;
  partNumber: string | null;
  partText: string;
  urgency: Urgency;
  neededBy?: string | null;
  buyerArea: string;
  buyerLat?: number | null;
  buyerLng?: number | null;
};

export type ScoringSupplierInput = {
  id: string;
  name: string;
  type: 'dealer' | 'repair_shop' | 'factory';
  area: string;
  categories: string[];
  brands: string[];
  verifiedAt: string | null;
  status: string;
  lat?: number | null;
  lng?: number | null;
  isSample: boolean;
};

export type ScoringInventoryEvidence = {
  hasCurrentRequestConfirmation: boolean;
  lastMatchingConfirmationAt?: string;
  latestDistanceBucket?: string;
};

export type ScoredSupplierResult = {
  supplierId: string;
  overallScore: number;
  scoreBreakdown: RelayBrainScoreBreakdown;
  matchStrength: 'strong' | 'moderate' | 'partial' | 'weak';
  distanceKm?: number;
  distanceSource: DistanceSource;
  inventoryFreshnessState: InventoryFreshnessState;
  reasons: string[];
  weaknesses: string[];
};

const EARTH_RADIUS_KM = 6371;

export function haversineKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h =
    sinDLat * sinDLat +
    Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  return Math.round(2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h)) * 10) / 10;
}

export function resolveDistance(
  buyer: { area: string; lat?: number | null; lng?: number | null },
  supplier: { area: string; lat?: number | null; lng?: number | null },
  distanceBucket?: string,
): { distanceKm?: number; distanceSource: DistanceSource } {
  if (
    typeof buyer.lat === 'number' &&
    typeof buyer.lng === 'number' &&
    typeof supplier.lat === 'number' &&
    typeof supplier.lng === 'number'
  ) {
    return {
      distanceKm: haversineKm(
        { lat: buyer.lat, lng: buyer.lng },
        { lat: supplier.lat, lng: supplier.lng },
      ),
      distanceSource: 'exact_coords',
    };
  }

  const buyerCentroid =
    typeof buyer.lat === 'number' && typeof buyer.lng === 'number'
      ? { lat: buyer.lat, lng: buyer.lng }
      : resolveAreaCentroid(buyer.area);
  const supplierCentroid =
    typeof supplier.lat === 'number' && typeof supplier.lng === 'number'
      ? { lat: supplier.lat, lng: supplier.lng }
      : resolveAreaCentroid(supplier.area);

  if (buyerCentroid && supplierCentroid) {
    return {
      distanceKm: haversineKm(buyerCentroid, supplierCentroid),
      distanceSource: 'area_estimate',
    };
  }

  if (distanceBucket === 'under_5km') {
    return { distanceKm: 3, distanceSource: 'distance_bucket' };
  }
  if (distanceBucket === '5_15km') {
    return { distanceKm: 10, distanceSource: 'distance_bucket' };
  }
  if (distanceBucket === 'over_15km') {
    return { distanceKm: 25, distanceSource: 'distance_bucket' };
  }

  return { distanceSource: 'unknown' };
}

export function isSupplierEligible(
  request: ScoringRequestInput,
  supplier: ScoringSupplierInput,
  stage: SourcingStage,
): { eligible: boolean; reason?: string } {
  if (supplier.status === 'suspended') {
    return { eligible: false, reason: 'Supplier is suspended' };
  }

  // Note: Unverified suppliers are explicitly considered per product decision.
  // They receive 0/5 on verification and are flagged in weaknesses.

  const reqCategory = request.category?.trim().toLowerCase() ?? '';
  const hasCategoryMatch =
    !reqCategory ||
    supplier.categories.some((c) => c.trim().toLowerCase() === reqCategory);

  const reqBrand = request.manufacturer?.trim().toLowerCase() ?? '';
  const hasBrandMatch =
    reqBrand.length > 0 &&
    supplier.brands.some((b) => b.trim().toLowerCase() === reqBrand);

  // Stage 1 focuses on primary dealers and nearby repair specialists first;
  // Factory surplus inventories unlock during adaptive expansion (Stage 3+).
  if (stage === 1 && supplier.type === 'factory') {
    return {
      eligible: false,
      reason: 'Factory surplus inventories unlock in Stage 3 expansion',
    };
  }

  // Stages 1 & 2 require category or brand relevance.
  // Stages 3 & 4 allow broader specialized suppliers and factory surplus stores.
  if (stage <= 2 && reqCategory && !hasCategoryMatch && !hasBrandMatch) {
    return { eligible: false, reason: 'Category does not match request' };
  }

  return { eligible: true };
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

function scoreProductRelevance(
  request: ScoringRequestInput,
  supplier: ScoringSupplierInput,
  maxPoints: number,
  knownExactPartHistory: boolean,
): { score: number; matchStrength: ScoredSupplierResult['matchStrength'] } {
  const reqCategory = request.category?.trim().toLowerCase() ?? '';
  const reqBrand = request.manufacturer?.trim().toLowerCase() ?? '';
  const partNorm = normalizePartNumber(request.partNumber);
  const partTextLower = request.partText.toLowerCase();

  const catMatch =
    reqCategory.length > 0 &&
    supplier.categories.some((c) => c.trim().toLowerCase() === reqCategory);
  const brandMatch =
    reqBrand.length > 0 &&
    supplier.brands.some((b) => b.trim().toLowerCase() === reqBrand);
  const brandMentionedInText =
    !brandMatch &&
    supplier.brands.some((b) => {
      const bn = b.trim().toLowerCase();
      return bn.length >= 2 && partTextLower.includes(bn);
    });

  if (knownExactPartHistory && partNorm.length > 0) {
    return { score: maxPoints, matchStrength: 'strong' };
  }
  if (catMatch && brandMatch) {
    return { score: round2(maxPoints * 0.96), matchStrength: 'strong' };
  }
  if (catMatch && brandMentionedInText) {
    return { score: round2(maxPoints * 0.88), matchStrength: 'strong' };
  }
  if (catMatch) {
    return { score: round2(maxPoints * 0.72), matchStrength: 'moderate' };
  }
  if (brandMatch || brandMentionedInText) {
    return { score: round2(maxPoints * 0.52), matchStrength: 'partial' };
  }
  return { score: round2(maxPoints * 0.2), matchStrength: 'weak' };
}

function scoreProximity(
  distanceKm: number | undefined,
  maxRadiusKm: number,
  maxPoints: number,
): number {
  if (distanceKm === undefined) {
    // Unknown location gets conservative neutral-low score, never full marks.
    return round2(maxPoints * 0.4);
  }
  if (distanceKm <= 2) return maxPoints;
  if (distanceKm >= maxRadiusKm) {
    return round2(maxPoints * 0.1);
  }
  const ratio = 1 - (distanceKm - 2) / Math.max(1, maxRadiusKm - 2);
  return round2(Math.max(maxPoints * 0.1, ratio * maxPoints));
}

function scoreReliability(
  perf: SupplierPerformanceSummary,
  maxPoints: number,
): number {
  const resolved = perf.fulfilledCount + perf.cancelledOrMismatchCount;
  const hasChecks = perf.physicalChecksTotal >= RELAYBRAIN_THRESHOLDS.minReliabilitySamples;
  const hasOrders = resolved >= RELAYBRAIN_THRESHOLDS.minReliabilitySamples;

  if (!hasOrders && !hasChecks) {
    // Neutral score so new suppliers with no history are not unfairly penalized.
    return round2(maxPoints * 0.55);
  }

  let scoreRatio = 0.55;
  if (hasOrders && hasChecks) {
    const orderRate = perf.fulfilledCount / Math.max(1, resolved);
    const checkRate =
      perf.physicalChecksMatched / Math.max(1, perf.physicalChecksTotal);
    scoreRatio = orderRate * 0.65 + checkRate * 0.35;
  } else if (hasOrders) {
    scoreRatio = perf.fulfilledCount / Math.max(1, resolved);
  } else if (hasChecks) {
    scoreRatio =
      perf.physicalChecksMatched / Math.max(1, perf.physicalChecksTotal);
  }

  return round2(Math.max(0, Math.min(1, scoreRatio)) * maxPoints);
}

function scoreResponseSpeed(
  perf: SupplierPerformanceSummary,
  urgency: Urgency,
  maxPoints: number,
): number {
  const targetTime = perf.medianResponseMin ?? perf.avgResponseMin;
  if (
    perf.totalResponded < RELAYBRAIN_THRESHOLDS.minResponseSamples ||
    targetTime === undefined
  ) {
    // Neutral default when response history is insufficient.
    return round2(maxPoints * 0.5);
  }

  const fast = RELAYBRAIN_THRESHOLDS.fastResponseMinutes[urgency];
  const slow = RELAYBRAIN_THRESHOLDS.slowResponseMinutes[urgency];

  let speedRatio: number;
  if (targetTime <= fast) {
    speedRatio = 1;
  } else if (targetTime >= slow) {
    speedRatio = 0.15;
  } else {
    speedRatio = 1 - ((targetTime - fast) / (slow - fast)) * 0.85;
  }

  const responseRateFactor =
    perf.responseRatePct !== undefined
      ? 0.7 + 0.3 * (perf.responseRatePct / 100)
      : 0.85;

  return round2(
    Math.max(0, Math.min(1, speedRatio * responseRateFactor)) * maxPoints,
  );
}

function scoreInventoryFreshness(
  evidence: ScoringInventoryEvidence,
  nowMs: number,
  maxPoints: number,
): { score: number; state: InventoryFreshnessState } {
  if (evidence.hasCurrentRequestConfirmation) {
    return { score: maxPoints, state: 'confirmed_current' };
  }

  if (!evidence.lastMatchingConfirmationAt) {
    // Missing inventory evidence must never be treated as available stock.
    return { score: round2(maxPoints * 0.15), state: 'unknown' };
  }

  const ageDays =
    (nowMs - Date.parse(evidence.lastMatchingConfirmationAt)) /
    (24 * 60 * 60 * 1000);
  if (ageDays <= RELAYBRAIN_THRESHOLDS.recentInventoryDays) {
    return { score: round2(maxPoints * 0.8), state: 'recent_evidence' };
  }
  if (ageDays <= RELAYBRAIN_THRESHOLDS.staleInventoryDays) {
    return { score: round2(maxPoints * 0.4), state: 'stale_evidence' };
  }
  return { score: round2(maxPoints * 0.2), state: 'stale_evidence' };
}

export function getRadiusForStage(
  stage: SourcingStage,
  config: RelayBrainConfig,
): number {
  if (stage === 1) return config.initialRadiusKm;
  if (stage === 2) return config.expandedRadiusKm;
  return config.maxRadiusKm;
}

export function scoreSupplierForRequest(params: {
  request: ScoringRequestInput;
  supplier: ScoringSupplierInput;
  performance: SupplierPerformanceSummary;
  evidence: ScoringInventoryEvidence;
  knownExactPartHistory: boolean;
  config: RelayBrainConfig;
  weights?: RelayBrainWeights;
  nowMs?: number;
}): ScoredSupplierResult {
  const weights = params.weights ?? DEFAULT_RELAYBRAIN_WEIGHTS;
  const nowMs = params.nowMs ?? Date.now();
  const { request, supplier, performance, evidence, config } = params;

  const { distanceKm, distanceSource } = resolveDistance(
    {
      area: request.buyerArea,
      lat: request.buyerLat,
      lng: request.buyerLng,
    },
    {
      area: supplier.area,
      lat: supplier.lat,
      lng: supplier.lng,
    },
    evidence.latestDistanceBucket,
  );

  const rel = scoreProductRelevance(
    request,
    supplier,
    weights.productRelevance,
    params.knownExactPartHistory,
  );
  const prox = scoreProximity(
    distanceKm,
    config.maxRadiusKm,
    weights.geographicalProximity,
  );
  const reliability = scoreReliability(
    performance,
    weights.fulfilmentReliability,
  );
  const speed = scoreResponseSpeed(
    performance,
    request.urgency,
    weights.responseSpeed,
  );
  const inv = scoreInventoryFreshness(
    evidence,
    nowMs,
    weights.inventoryFreshness,
  );
  const verified = supplier.verifiedAt !== null;
  const verification = verified ? weights.verification : 0;

  const overallScore = round2(
    Math.min(
      100,
      Math.max(
        0,
        rel.score +
          prox +
          reliability +
          speed +
          inv.score +
          verification,
      ),
    ),
  );

  const reasons: string[] = [];
  const weaknesses: string[] = [];

  if (params.knownExactPartHistory) {
    reasons.push('Previously confirmed the exact requested part number.');
  } else if (rel.matchStrength === 'strong') {
    reasons.push('Strong match for both product category and brand.');
  } else if (rel.matchStrength === 'moderate') {
    reasons.push('Serves the requested product category.');
  } else if (rel.matchStrength === 'partial') {
    reasons.push('Supports the requested brand, though category is unconfirmed.');
  } else {
    weaknesses.push('Weak category/brand match in supplier profile.');
  }

  if (distanceKm !== undefined) {
    const label =
      distanceSource === 'exact_coords'
        ? `${distanceKm} km away`
        : distanceSource === 'area_estimate'
          ? `~${distanceKm} km away (area estimate)`
          : `~${distanceKm} km away (past bucket)`;
    if (distanceKm <= config.initialRadiusKm) {
      reasons.push(`Located close to the buyer (${label}).`);
    } else if (distanceKm > config.expandedRadiusKm) {
      weaknesses.push(`Outside the nearby radius (${label}).`);
    }
  } else {
    weaknesses.push('Exact distance unavailable (missing coordinates).');
  }

  const resolvedOrders =
    performance.fulfilledCount + performance.cancelledOrMismatchCount;
  if (
    resolvedOrders >= RELAYBRAIN_THRESHOLDS.minReliabilitySamples &&
    performance.fulfilmentSuccessRatePct !== undefined
  ) {
    if (performance.fulfilmentSuccessRatePct >= 80) {
      reasons.push(
        `Strong fulfilment reliability (${performance.fulfilmentSuccessRatePct}% across ${resolvedOrders} orders).`,
      );
    } else {
      weaknesses.push(
        `Mixed fulfilment history (${performance.fulfilmentSuccessRatePct}% across ${resolvedOrders} orders).`,
      );
    }
  } else {
    weaknesses.push('Insufficient historical fulfilment data (neutral score applied).');
  }

  if (
    performance.totalResponded >= RELAYBRAIN_THRESHOLDS.minResponseSamples &&
    performance.medianResponseMin !== undefined
  ) {
    const fastTarget = RELAYBRAIN_THRESHOLDS.fastResponseMinutes[request.urgency];
    if (performance.medianResponseMin <= fastTarget * 1.5) {
      reasons.push(
        `Fast historical response (~${Math.round(performance.medianResponseMin)} min median).`,
      );
    } else {
      weaknesses.push(
        `Slower historical response (~${Math.round(performance.medianResponseMin)} min median).`,
      );
    }
  } else {
    weaknesses.push('Limited historical response data (neutral score applied).');
  }

  if (inv.state === 'confirmed_current') {
    reasons.push('Stock is confirmed available for this active request.');
  } else if (inv.state === 'recent_evidence') {
    reasons.push('Has recent historical inventory confirmation for this category.');
  } else if (inv.state === 'stale_evidence') {
    weaknesses.push('Historical inventory confirmation is outdated.');
  } else {
    weaknesses.push('No inventory evidence available; availability is unconfirmed.');
  }

  if (supplier.type === 'factory') {
    reasons.push('Factory surplus inventory channel (unlocked in adaptive expansion).');
  } else if (supplier.type === 'repair_shop') {
    reasons.push('Specialist repair & reconditioning shop.');
  }

  if (
    request.neededBy &&
    performance.medianResponseMin !== undefined &&
    performance.totalResponded >= RELAYBRAIN_THRESHOLDS.minResponseSamples
  ) {
    const minsToDeadline = (Date.parse(request.neededBy) - nowMs) / 60_000;
    if (Number.isFinite(minsToDeadline) && minsToDeadline > 0) {
      if (performance.medianResponseMin * 1.5 <= minsToDeadline) {
        reasons.push(
          `Response window fits buyer deadline (${Math.round(minsToDeadline)}m remaining).`,
        );
      } else if (performance.medianResponseMin >= minsToDeadline) {
        weaknesses.push(
          `Median response (~${Math.round(performance.medianResponseMin)}m) risks missing deadline (${Math.round(minsToDeadline)}m left).`,
        );
      }
    }
  }

  if (verified) {
    reasons.push('Verified supplier profile.');
  } else {
    weaknesses.push('Unverified supplier profile (verify before dispatch).');
  }

  return {
    supplierId: supplier.id,
    overallScore,
    scoreBreakdown: {
      productRelevance: rel.score,
      geographicalProximity: prox,
      fulfilmentReliability: reliability,
      responseSpeed: speed,
      inventoryFreshness: inv.score,
      verification,
    },
    matchStrength: rel.matchStrength,
    ...(distanceKm !== undefined ? { distanceKm } : {}),
    distanceSource,
    inventoryFreshnessState: inv.state,
    reasons,
    weaknesses,
  };
}

export function deriveResponseState(
  offer:
    | {
        status: string;
        viewed_at?: string | null;
        responded_at?: string | null;
      }
    | undefined,
): RelayBrainResponseState {
  if (!offer) return 'not_contacted';
  if (offer.status === 'confirmed' || offer.status === 'accepted') {
    return 'confirmed_available';
  }
  if (offer.status === 'not_selected') {
    return 'quoted';
  }
  if (offer.status === 'declined') {
    return 'declined';
  }
  if (offer.status === 'no_reply' || offer.status === 'withdrawn') {
    return 'no_response';
  }
  if (offer.status === 'requested') {
    return offer.viewed_at ? 'viewed_awaiting_response' : 'awaiting_response';
  }
  return 'awaiting_response';
}
