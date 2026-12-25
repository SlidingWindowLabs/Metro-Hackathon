import type {
  DistanceSource,
  InventoryFreshnessState,
  NightShiftScoreBreakdown,
  NightShiftWeights,
  SourcingStage,
  SupplierEmergencySettings,
  SupplierPerformanceSummary,
} from '@/lib/contracts';
import {
  calculateEmergencySurchargeInr,
  evaluateNightShiftAvailability,
  type NightShiftAvailabilityEvaluation,
} from '@/lib/nightshift-schedule';
import { normalizePartNumber } from '@/lib/part-number';
import { RELAYBRAIN_THRESHOLDS } from '@/lib/relaybrain-config';
import {
  resolveDistance,
  type ScoringInventoryEvidence,
  type ScoringRequestInput,
  type ScoringSupplierInput,
} from '@/server/services/relaybrain-scoring';

export const DEFAULT_NIGHTSHIFT_WEIGHTS: NightShiftWeights = {
  productRelevance: 25,
  distance: 20,
  inventoryEvidence: 18,
  fulfilmentReliability: 12,
  responseSpeed: 10,
  emergencyCommitment: 10,
  emergencySurcharge: 5,
};

export const NIGHTSHIFT_STAGE_RADII_KM: Record<SourcingStage, number> = {
  1: 10,
  2: 25,
  3: 60,
  4: 60,
};

export type NightShiftEligibilityResult = {
  eligible: boolean;
  reason?: string;
  availability: NightShiftAvailabilityEvaluation;
  distanceKm?: number;
  distanceSource: DistanceSource;
};

export function evaluateNightShiftEligibility(
  request: ScoringRequestInput,
  supplier: ScoringSupplierInput,
  settings: SupplierEmergencySettings | null | undefined,
  stage: SourcingStage,
  stageRadiusKm: number,
  nowMs: number = Date.now(),
  holidaysMmDd?: ReadonlySet<string>,
): NightShiftEligibilityResult {
  const dist = resolveDistance(
    { area: request.buyerArea, lat: request.buyerLat, lng: request.buyerLng },
    { area: supplier.area, lat: supplier.lat, lng: supplier.lng },
  );

  if (!settings || !settings.enabled) {
    return {
      eligible: false,
      reason: 'Supplier has not opted into NightShift emergency availability',
      availability: {
        isAvailableNow: false,
        reason: 'NightShift disabled',
        localDay: 'mon',
        localTimeLabel: '',
        isWeekend: false,
        isHoliday: false,
      },
      distanceKm: dist.distanceKm,
      distanceSource: dist.distanceSource,
    };
  }

  const availability = evaluateNightShiftAvailability(
    {
      enabled: settings.enabled,
      availableDays: settings.availableDays,
      availabilityWindows: settings.availabilityWindows,
      weekendAvailable: settings.weekendAvailable,
      holidayAvailable: settings.holidayAvailable,
    },
    nowMs,
    holidaysMmDd,
  );

  if (supplier.status === 'suspended') {
    return {
      eligible: false,
      reason: 'Supplier account is suspended',
      availability,
      distanceKm: dist.distanceKm,
      distanceSource: dist.distanceSource,
    };
  }

  if (!supplier.verifiedAt) {
    return {
      eligible: false,
      reason: 'Supplier has not completed verification',
      availability,
      distanceKm: dist.distanceKm,
      distanceSource: dist.distanceSource,
    };
  }

  if (!availability.isAvailableNow) {
    return {
      eligible: false,
      reason: availability.reason,
      availability,
      distanceKm: dist.distanceKm,
      distanceSource: dist.distanceSource,
    };
  }

  const reqCat = request.category?.trim().toLowerCase() ?? '';
  const supportedCats =
    settings.supportedCategories.length > 0
      ? settings.supportedCategories
      : supplier.categories;
  const hasCategoryMatch =
    !reqCat ||
    supportedCats.some((c) => c.trim().toLowerCase() === reqCat);
  const reqBrand = request.manufacturer?.trim().toLowerCase() ?? '';
  const hasBrandMatch =
    reqBrand.length > 0 &&
    supplier.brands.some((b) => b.trim().toLowerCase() === reqBrand);

  if (stage <= 2 && reqCat && !hasCategoryMatch && !hasBrandMatch) {
    return {
      eligible: false,
      reason: 'Supplier does not support requested emergency category',
      availability,
      distanceKm: dist.distanceKm,
      distanceSource: dist.distanceSource,
    };
  }

  if (stage === 3 && reqCat && !hasCategoryMatch && !hasBrandMatch && supplier.type !== 'repair_shop') {
    return {
      eligible: false,
      reason: 'Outside requested category in extended network',
      availability,
      distanceKm: dist.distanceKm,
      distanceSource: dist.distanceSource,
    };
  }

  // Respect both the stage radius and supplier's declared emergency service radius in Stage 1
  const effectiveMaxRadius =
    stage === 1
      ? Math.min(stageRadiusKm, settings.emergencyRadiusKm)
      : stageRadiusKm;

  if (dist.distanceKm !== undefined && dist.distanceKm > effectiveMaxRadius) {
    return {
      eligible: false,
      reason: `Outside ${effectiveMaxRadius} km emergency radius (${dist.distanceKm} km away)`,
      availability,
      distanceKm: dist.distanceKm,
      distanceSource: dist.distanceSource,
    };
  }

  return {
    eligible: true,
    availability,
    distanceKm: dist.distanceKm,
    distanceSource: dist.distanceSource,
  };
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

export type NightShiftScoredResult = {
  overallScore: number;
  scoreBreakdown: NightShiftScoreBreakdown;
  categoryMatchStrength: 'strong' | 'moderate' | 'partial' | 'weak';
  inventoryFreshnessState: InventoryFreshnessState;
  reasons: string[];
  weaknesses: string[];
};

export function scoreNightShiftSupplier(params: {
  request: ScoringRequestInput;
  supplier: ScoringSupplierInput;
  settings: SupplierEmergencySettings;
  availability: NightShiftAvailabilityEvaluation;
  distanceKm?: number;
  distanceSource: DistanceSource;
  stageRadiusKm: number;
  performance: SupplierPerformanceSummary;
  inventoryEvidence: ScoringInventoryEvidence;
  weights?: NightShiftWeights;
  nowMs?: number;
}): NightShiftScoredResult {
  const w = params.weights ?? DEFAULT_NIGHTSHIFT_WEIGHTS;
  const nowMs = params.nowMs ?? Date.now();
  const reasons: string[] = [];
  const weaknesses: string[] = [];

  if (params.availability.activeWindowLabel) {
    reasons.push(`Available now (${params.availability.activeWindowLabel})`);
  } else {
    reasons.push('Available now on NightShift schedule');
  }

  // 1. Product / category relevance
  const reqCat = params.request.category?.trim().toLowerCase() ?? '';
  const reqBrand = params.request.manufacturer?.trim().toLowerCase() ?? '';
  const supportedCats =
    params.settings.supportedCategories.length > 0
      ? params.settings.supportedCategories
      : params.supplier.categories;
  const catMatch =
    reqCat.length > 0 &&
    supportedCats.some((c) => c.trim().toLowerCase() === reqCat);
  const brandMatch =
    reqBrand.length > 0 &&
    params.supplier.brands.some((b) => b.trim().toLowerCase() === reqBrand);
  const partNorm = normalizePartNumber(params.request.partNumber);
  const hasConfirmedHistory = Boolean(
    params.inventoryEvidence.lastMatchingConfirmationAt && partNorm.length > 0,
  );

  let productRelevance = round2(w.productRelevance * 0.25);
  let categoryMatchStrength: NightShiftScoredResult['categoryMatchStrength'] = 'weak';
  if (catMatch && brandMatch) {
    productRelevance = w.productRelevance;
    categoryMatchStrength = 'strong';
    reasons.push(`Supports ${params.request.category} & ${params.request.manufacturer}`);
  } else if (catMatch) {
    productRelevance = round2(w.productRelevance * 0.8);
    categoryMatchStrength = hasConfirmedHistory ? 'strong' : 'moderate';
    reasons.push(`Supports ${params.request.category}`);
  } else if (brandMatch) {
    productRelevance = round2(w.productRelevance * 0.55);
    categoryMatchStrength = 'partial';
    weaknesses.push('Brand match only — verify category fit');
  } else {
    weaknesses.push('Broad network fallback — category not listed');
  }

  // 2. Distance
  let distanceScore: number;
  if (params.distanceKm === undefined) {
    distanceScore = round2(w.distance * 0.4);
    weaknesses.push('Exact distance unknown');
  } else if (params.distanceKm <= 3) {
    distanceScore = w.distance;
    reasons.push(`Very close (${params.distanceKm} km away)`);
  } else if (params.distanceKm >= params.stageRadiusKm) {
    distanceScore = round2(w.distance * 0.15);
    weaknesses.push(`Near outer radius (${params.distanceKm} km)`);
  } else {
    const ratio = 1 - (params.distanceKm - 3) / Math.max(1, params.stageRadiusKm - 3);
    distanceScore = round2(Math.max(w.distance * 0.15, ratio * w.distance));
    reasons.push(`${params.distanceKm} km from plant`);
  }

  // 3. Inventory evidence (never assume stock from category alone)
  let inventoryEvidence = round2(w.inventoryEvidence * 0.2);
  let inventoryFreshnessState: InventoryFreshnessState = 'unknown';
  if (params.inventoryEvidence.hasCurrentRequestConfirmation) {
    inventoryEvidence = w.inventoryEvidence;
    inventoryFreshnessState = 'confirmed_current';
    reasons.push('Confirmed stock for this request');
  } else if (params.inventoryEvidence.lastMatchingConfirmationAt) {
    const ageDays =
      (nowMs - Date.parse(params.inventoryEvidence.lastMatchingConfirmationAt)) /
      (24 * 60 * 60_000);
    if (ageDays <= RELAYBRAIN_THRESHOLDS.recentInventoryDays) {
      inventoryEvidence = round2(w.inventoryEvidence * 0.78);
      inventoryFreshnessState = 'recent_evidence';
      reasons.push('Recent matching part confirmation on record');
    } else {
      inventoryEvidence = round2(w.inventoryEvidence * 0.45);
      inventoryFreshnessState = 'stale_evidence';
      weaknesses.push('Older inventory evidence — confirm live stock');
    }
  } else {
    weaknesses.push('No prior stock confirmation — must confirm availability');
  }

  // 4. Historical fulfilment reliability
  let fulfilmentReliability = round2(w.fulfilmentReliability * 0.55);
  const resolved =
    params.performance.fulfilledCount +
    params.performance.cancelledOrMismatchCount;
  if (
    resolved >= RELAYBRAIN_THRESHOLDS.minReliabilitySamples &&
    params.performance.fulfilmentSuccessRatePct !== undefined
  ) {
    fulfilmentReliability = round2(
      (params.performance.fulfilmentSuccessRatePct / 100) *
        w.fulfilmentReliability,
    );
    if (params.performance.fulfilmentSuccessRatePct >= 80) {
      reasons.push(
        `${params.performance.fulfilmentSuccessRatePct}% historical fulfilment`,
      );
    } else {
      weaknesses.push(
        `Lower historical fulfilment (${params.performance.fulfilmentSuccessRatePct}%)`,
      );
    }
  }

  // 5. Historical response speed
  let responseSpeed = round2(w.responseSpeed * 0.55);
  if (
    !params.performance.insufficientHistory &&
    params.performance.avgResponseMin !== undefined
  ) {
    const avg = params.performance.avgResponseMin;
    if (avg <= 15) {
      responseSpeed = w.responseSpeed;
      reasons.push(`Fast historical reply (${avg} min avg)`);
    } else if (avg >= 120) {
      responseSpeed = round2(w.responseSpeed * 0.15);
      weaknesses.push(`Slower historical reply (${avg} min avg)`);
    } else {
      const ratio = 1 - (avg - 15) / 105;
      responseSpeed = round2(Math.max(w.responseSpeed * 0.15, ratio * w.responseSpeed));
    }
  } else {
    weaknesses.push('Insufficient historical data — neutral reliability/speed score');
  }

  // 6. Emergency response commitment
  const commitMin = params.settings.expectedResponseMinutes;
  let emergencyCommitment: number;
  if (commitMin <= 15) {
    emergencyCommitment = w.emergencyCommitment;
    reasons.push(`Commits to ${commitMin}m emergency reply`);
  } else if (commitMin >= 60) {
    emergencyCommitment = round2(w.emergencyCommitment * 0.3);
  } else {
    const ratio = 1 - (commitMin - 15) / 45;
    emergencyCommitment = round2(
      Math.max(w.emergencyCommitment * 0.3, ratio * w.emergencyCommitment),
    );
  }

  // 7. Emergency surcharge (lower surcharge = slightly higher score)
  const estSurcharge = calculateEmergencySurchargeInr(
    2000,
    params.settings.emergencyFeeType,
    params.settings.emergencyFixedFeeInr,
    params.settings.emergencyPercentSurcharge,
  );
  let emergencySurcharge: number;
  if (estSurcharge === 0) {
    emergencySurcharge = w.emergencySurcharge;
    reasons.push('No emergency surcharge');
  } else if (estSurcharge >= 2000) {
    emergencySurcharge = round2(w.emergencySurcharge * 0.2);
  } else {
    emergencySurcharge = round2(
      Math.max(w.emergencySurcharge * 0.2, (1 - estSurcharge / 2000) * w.emergencySurcharge),
    );
  }

  const overallScore = Math.min(
    100,
    Math.max(
      0,
      round2(
        productRelevance +
          distanceScore +
          inventoryEvidence +
          fulfilmentReliability +
          responseSpeed +
          emergencyCommitment +
          emergencySurcharge,
      ),
    ),
  );

  return {
    overallScore,
    scoreBreakdown: {
      productRelevance,
      distance: distanceScore,
      inventoryEvidence,
      fulfilmentReliability,
      responseSpeed,
      emergencyCommitment,
      emergencySurcharge,
    },
    categoryMatchStrength,
    inventoryFreshnessState,
    reasons,
    weaknesses,
  };
}
