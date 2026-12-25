import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_RELAYBRAIN_CONFIG,
  DEFAULT_RELAYBRAIN_WEIGHTS,
} from '@/lib/relaybrain-config';
import {
  RelayBrainConfigSchema,
  type SupplierPerformanceSummary,
} from '@/lib/contracts';
import {
  deriveResponseState,
  getRadiusForStage,
  haversineKm,
  isSupplierEligible,
  resolveDistance,
  scoreSupplierForRequest,
  type ScoringRequestInput,
  type ScoringSupplierInput,
} from '@/server/services/relaybrain-scoring';
import { computeSupplierPerformance } from '@/server/services/relaybrain-metrics';

vi.mock('@/server/db/session', () => ({
  operatorOrForbidden: vi.fn(async () => ({
    ok: false as const,
    code: 'forbidden' as const,
    message: 'Not allowed',
  })),
}));

vi.mock('@/server/db/admin', () => ({
  admin: {},
}));

const BASE_REQ: ScoringRequestInput = {
  id: '00000000-0000-0000-0000-000000000001',
  category: 'Bearings',
  manufacturer: 'SKF',
  partNumber: '6205-2RS1',
  partText: 'Deep groove ball bearing 25x52x15mm',
  urgency: 'now',
  buyerArea: 'Bhosari MIDC',
  buyerLat: 18.6279,
  buyerLng: 73.8475,
};

function makeSupplier(
  overrides: Partial<ScoringSupplierInput> = {},
): ScoringSupplierInput {
  return {
    id: 'sup-1',
    name: 'Bhosari Bearing House',
    type: 'dealer',
    area: 'Bhosari MIDC',
    categories: ['Bearings'],
    brands: ['SKF'],
    verifiedAt: '2026-12-01T00:00:00.000Z',
    status: 'active',
    lat: 18.635,
    lng: 73.85,
    isSample: true,
    ...overrides,
  };
}

function makePerf(
  overrides: Partial<SupplierPerformanceSummary> = {},
): SupplierPerformanceSummary {
  return {
    supplierId: 'sup-1',
    totalRequestsReceived: 0,
    totalResponded: 0,
    acceptedCount: 0,
    fulfilledCount: 0,
    cancelledOrMismatchCount: 0,
    physicalChecksTotal: 0,
    physicalChecksMatched: 0,
    insufficientHistory: true,
    ...overrides,
  };
}

const FIXED_NOW = Date.parse('2026-12-25T00:00:00.000Z');

describe('RelayBrain deterministic scoring engine', () => {
  it('ranks multiple matching suppliers deterministically by total score', () => {
    const strong = scoreSupplierForRequest({
      request: BASE_REQ,
      supplier: makeSupplier({ id: 'sup-strong', lat: 18.63, lng: 73.849 }),
      performance: makePerf({
        supplierId: 'sup-strong',
        totalRequestsReceived: 6,
        totalResponded: 6,
        responseRatePct: 100,
        medianResponseMin: 10,
        fulfilledCount: 5,
        cancelledOrMismatchCount: 0,
        fulfilmentSuccessRatePct: 100,
        physicalChecksTotal: 4,
        physicalChecksMatched: 4,
        stockAccuracyPct: 100,
        insufficientHistory: false,
      }),
      evidence: {
        hasCurrentRequestConfirmation: false,
        lastMatchingConfirmationAt: '2026-12-22T00:00:00.000Z',
      },
      knownExactPartHistory: true,
      config: DEFAULT_RELAYBRAIN_CONFIG,
      nowMs: FIXED_NOW,
    });

    const weaker = scoreSupplierForRequest({
      request: BASE_REQ,
      supplier: makeSupplier({
        id: 'sup-weak',
        brands: ['NTN'],
        verifiedAt: null,
        lat: 18.7606,
        lng: 73.8636, // Chakan ~15km away
      }),
      performance: makePerf({ supplierId: 'sup-weak' }),
      evidence: { hasCurrentRequestConfirmation: false },
      knownExactPartHistory: false,
      config: DEFAULT_RELAYBRAIN_CONFIG,
      nowMs: FIXED_NOW,
    });

    expect(strong.overallScore).toBeGreaterThan(weaker.overallScore);
    expect(strong.overallScore).toBeLessThanOrEqual(100);
    expect(weaker.overallScore).toBeGreaterThanOrEqual(0);
    expect(strong.matchStrength).toBe('strong');
    expect(strong.inventoryFreshnessState).toBe('recent_evidence');
    expect(weaker.inventoryFreshnessState).toBe('unknown');

    // Sum of breakdown equals overall score
    const sumStrong = Object.values(strong.scoreBreakdown).reduce(
      (a, b) => a + b,
      0,
    );
    expect(Math.abs(sumStrong - strong.overallScore)).toBeLessThan(0.05);
  });

  it('produces identical output for identical inputs', () => {
    const input = {
      request: BASE_REQ,
      supplier: makeSupplier(),
      performance: makePerf(),
      evidence: {
        hasCurrentRequestConfirmation: false,
        lastMatchingConfirmationAt: '2026-12-20T00:00:00.000Z',
      },
      knownExactPartHistory: false,
      config: DEFAULT_RELAYBRAIN_CONFIG,
      nowMs: FIXED_NOW,
    };

    expect(scoreSupplierForRequest(input)).toEqual(
      scoreSupplierForRequest(input),
    );
  });

  it('considers unverified suppliers as eligible with 0/5 verification points', () => {
    const unverified = makeSupplier({ verifiedAt: null });
    expect(isSupplierEligible(BASE_REQ, unverified, 1).eligible).toBe(true);

    const scored = scoreSupplierForRequest({
      request: BASE_REQ,
      supplier: unverified,
      performance: makePerf(),
      evidence: { hasCurrentRequestConfirmation: false },
      knownExactPartHistory: false,
      config: DEFAULT_RELAYBRAIN_CONFIG,
      nowMs: FIXED_NOW,
    });

    expect(scored.scoreBreakdown.verification).toBe(0);
    expect(
      scored.weaknesses.some((w) => w.toLowerCase().includes('unverified')),
    ).toBe(true);
  });

  it('excludes suspended suppliers across all stages and mismatched categories in stages 1-2', () => {
    const suspended = makeSupplier({ status: 'suspended' });
    expect(isSupplierEligible(BASE_REQ, suspended, 1).eligible).toBe(false);
    expect(isSupplierEligible(BASE_REQ, suspended, 3).eligible).toBe(false);

    const wrongCat = makeSupplier({
      categories: ['Contactors and relays'],
      brands: ['Schneider'],
    });
    expect(isSupplierEligible(BASE_REQ, wrongCat, 1).eligible).toBe(false);
    expect(isSupplierEligible(BASE_REQ, wrongCat, 2).eligible).toBe(false);
    // Stage 3 allows broader specialized network discovery
    expect(isSupplierEligible(BASE_REQ, wrongCat, 3).eligible).toBe(true);
  });

  it('defers factory surplus inventories in stage 1 and unlocks them in adaptive expansion', () => {
    const factorySup = makeSupplier({
      id: 'sup-factory',
      type: 'factory',
      name: 'Bhosari Plant Surplus',
    });
    expect(isSupplierEligible(BASE_REQ, factorySup, 1).eligible).toBe(false);
    expect(isSupplierEligible(BASE_REQ, factorySup, 3).eligible).toBe(true);

    const scored = scoreSupplierForRequest({
      request: {
        ...BASE_REQ,
        neededBy: new Date(FIXED_NOW + 30 * 60_000).toISOString(),
      },
      supplier: factorySup,
      performance: makePerf({
        totalRequestsReceived: 4,
        totalResponded: 4,
        medianResponseMin: 45,
        insufficientHistory: false,
      }),
      evidence: { hasCurrentRequestConfirmation: false },
      knownExactPartHistory: false,
      config: DEFAULT_RELAYBRAIN_CONFIG,
      nowMs: FIXED_NOW,
    });

    expect(
      scored.reasons.some((r) => r.toLowerCase().includes('factory surplus')),
    ).toBe(true);
    expect(
      scored.weaknesses.some((w) => w.toLowerCase().includes('deadline')),
    ).toBe(true);
  });

  it('handles outdated inventory evidence and missing historical data honestly', () => {
    const scored = scoreSupplierForRequest({
      request: BASE_REQ,
      supplier: makeSupplier(),
      performance: makePerf(),
      evidence: {
        hasCurrentRequestConfirmation: false,
        lastMatchingConfirmationAt: '2026-08-01T00:00:00.000Z',
      },
      knownExactPartHistory: false,
      config: DEFAULT_RELAYBRAIN_CONFIG,
      nowMs: FIXED_NOW,
    });

    expect(scored.inventoryFreshnessState).toBe('stale_evidence');
    expect(scored.scoreBreakdown.inventoryFreshness).toBeLessThan(
      DEFAULT_RELAYBRAIN_WEIGHTS.inventoryFreshness * 0.5,
    );
    expect(
      scored.weaknesses.some((w) => w.toLowerCase().includes('outdated')),
    ).toBe(true);
    expect(
      scored.weaknesses.some((w) => w.toLowerCase().includes('insufficient')),
    ).toBe(true);
  });

  it('calculates haversine distance and area centroid fallback cleanly', () => {
    const km = haversineKm(
      { lat: 18.6279, lng: 73.8475 }, // Bhosari
      { lat: 18.7606, lng: 73.8636 }, // Chakan
    );
    expect(km).toBeGreaterThan(12);
    expect(km).toBeLessThan(18);

    const est = resolveDistance(
      { area: 'Bhosari MIDC' },
      { area: 'Chakan MIDC' },
    );
    expect(est.distanceSource).toBe('area_estimate');
    expect(est.distanceKm).toBeGreaterThan(12);

    const bucket = resolveDistance(
      { area: 'Unknown Place' },
      { area: 'Other Place' },
      'under_5km',
    );
    expect(bucket.distanceSource).toBe('distance_bucket');
    expect(bucket.distanceKm).toBe(3);

    const unknown = resolveDistance(
      { area: 'Unknown Place' },
      { area: 'Other Place' },
    );
    expect(unknown.distanceSource).toBe('unknown');
    expect(unknown.distanceKm).toBeUndefined();
  });

  it('derives adaptive sourcing radii and response states accurately', () => {
    expect(getRadiusForStage(1, DEFAULT_RELAYBRAIN_CONFIG)).toBe(10);
    expect(getRadiusForStage(2, DEFAULT_RELAYBRAIN_CONFIG)).toBe(25);
    expect(getRadiusForStage(3, DEFAULT_RELAYBRAIN_CONFIG)).toBe(60);
    expect(getRadiusForStage(4, DEFAULT_RELAYBRAIN_CONFIG)).toBe(60);

    expect(deriveResponseState(undefined)).toBe('not_contacted');
    expect(
      deriveResponseState({ status: 'requested', viewed_at: null }),
    ).toBe('awaiting_response');
    expect(
      deriveResponseState({
        status: 'requested',
        viewed_at: '2026-12-25T00:00:00Z',
      }),
    ).toBe('viewed_awaiting_response');
    expect(deriveResponseState({ status: 'confirmed' })).toBe(
      'confirmed_available',
    );
    expect(deriveResponseState({ status: 'not_selected' })).toBe('quoted');
    expect(deriveResponseState({ status: 'declined' })).toBe('declined');
    expect(deriveResponseState({ status: 'no_reply' })).toBe('no_response');
  });

  it('validates configurable sourcing parameters', () => {
    expect(
      RelayBrainConfigSchema.safeParse({
        initialRadiusKm: 30,
        expandedRadiusKm: 10,
        maxRadiusKm: 60,
        waveSize: 5,
        responseWaitMinutes: 20,
        maxStages: 4,
      }).success,
    ).toBe(false);

    expect(
      RelayBrainConfigSchema.safeParse({
        ...DEFAULT_RELAYBRAIN_CONFIG,
        waveSize: 10,
      }).success,
    ).toBe(false);
  });
});

describe('RelayBrain metrics aggregation', () => {
  it('computes real supplier stats and excludes >24h outlier response times', () => {
    const perf = computeSupplierPerformance(
      'sup-1',
      [
        {
          id: 'o1',
          request_id: 'r1',
          supplier_id: 'sup-1',
          status: 'accepted',
          requested_at: '2026-12-20T10:00:00Z',
          responded_at: '2026-12-20T10:10:00Z', // 10m
          distance_bucket: 'under_5km',
          request_status: 'CLOSED_FITTED',
          request_category: 'Bearings',
          request_part_number_norm: '62052RS1',
        },
        {
          id: 'o2',
          request_id: 'r2',
          supplier_id: 'sup-1',
          status: 'confirmed',
          requested_at: '2026-12-21T10:00:00Z',
          responded_at: '2026-12-21T10:20:00Z', // 20m
          distance_bucket: 'under_5km',
          request_status: 'OFFER_RECEIVED',
          request_category: 'Bearings',
          request_part_number_norm: '62062Z',
        },
        {
          id: 'o3',
          request_id: 'r3',
          supplier_id: 'sup-1',
          status: 'declined',
          requested_at: '2026-12-22T10:00:00Z',
          responded_at: '2026-12-24T15:00:00Z', // >24h outlier
          distance_bucket: 'under_5km',
          request_status: 'SOURCING',
          request_category: 'Bearings',
          request_part_number_norm: '63052RS1',
        },
      ],
      [
        {
          offer_id: 'o1',
          request_id: 'r1',
          type: 'PHYSICAL_CHECK',
          payload: { matches: true },
          at: '2026-12-20T12:00:00Z',
        },
        {
          offer_id: 'o2',
          request_id: 'r2',
          type: 'PHYSICAL_CHECK',
          payload: { matches: false },
          at: '2026-12-21T12:00:00Z',
        },
      ],
    );

    expect(perf.totalRequestsReceived).toBe(3);
    expect(perf.totalResponded).toBe(3);
    expect(perf.responseRatePct).toBe(100);
    expect(perf.avgResponseMin).toBe(15);
    expect(perf.medianResponseMin).toBe(15);
    expect(perf.fulfilledCount).toBe(1);
    expect(perf.stockAccuracyPct).toBe(50);
    expect(perf.insufficientHistory).toBe(false);
  });
});

describe('RelayBrain server action authorization', () => {
  it('blocks unauthorized callers on every RelayBrain action', async () => {
    const actions = await import('@/server/actions/relaybrain');
    const reqId = '00000000-0000-0000-0000-000000000001';
    const recId = '00000000-0000-0000-0000-000000000002';

    const results = await Promise.all([
      actions.getRelayBrainViewAction(reqId),
      actions.generateRecommendationsAction({ requestId: reqId }),
      actions.expandSourcingStageAction({ requestId: reqId }),
      actions.setRecommendationExcludedAction({
        recommendationId: recId,
        excluded: true,
      }),
      actions.submitRecommendationFeedbackAction({
        recommendationId: recId,
        feedbackType: 'good',
      }),
    ]);

    for (const r of results) {
      expect(r.ok).toBe(false);
      if (!r.ok) {
        expect(r.code).toBe('forbidden');
      }
    }
  });
});
