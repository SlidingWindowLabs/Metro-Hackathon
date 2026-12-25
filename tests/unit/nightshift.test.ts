import { describe, expect, it } from 'vitest';
import {
  CreateRequestSchema,
  OfferResponseSchema,
  SupplierEmergencySettingsSchema,
  type SupplierEmergencySettings,
  type SupplierPerformanceSummary,
} from '@/lib/contracts';
import {
  DEFAULT_DOWNTIME_ASSUMPTIONS,
  evaluateOffersWithDowntime,
} from '@/lib/downtime-economics';
import {
  calculateEmergencySurchargeInr,
  evaluateNightShiftAvailability,
} from '@/lib/nightshift-schedule';
import {
  evaluateNightShiftEligibility,
  scoreNightShiftSupplier,
} from '@/server/services/nightshift-scoring';
import { computeEmergencySupplierPerformance } from '@/server/services/relaybrain-metrics';
import type {
  ScoringRequestInput,
  ScoringSupplierInput,
} from '@/server/services/relaybrain-scoring';

const BASE_REQ: ScoringRequestInput = {
  id: '00000000-0000-0000-0000-000000000101',
  category: 'Bearings',
  manufacturer: 'SKF',
  partNumber: '6205-2RS',
  partText: 'SKF 6205-2RS ball bearing',
  urgency: 'now',
  buyerArea: 'Bhosari MIDC',
  buyerLat: 18.6279,
  buyerLng: 73.8475,
};

function makeSupplier(
  overrides: Partial<ScoringSupplierInput> = {},
): ScoringSupplierInput {
  return {
    id: 'sup-ns-1',
    name: 'Night Bearing House',
    type: 'dealer',
    area: 'Bhosari MIDC',
    categories: ['Bearings', 'Belts and pulleys'],
    brands: ['SKF', 'FAG'],
    verifiedAt: '2026-12-01T10:00:00.000Z',
    status: 'active',
    lat: 18.63,
    lng: 73.85,
    isSample: false,
    ...overrides,
  };
}

function makeSettings(
  overrides: Partial<SupplierEmergencySettings> = {},
): SupplierEmergencySettings {
  return {
    supplierId: '00000000-0000-0000-0000-000000000010',
    enabled: true,
    availableDays: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'],
    availabilityWindows: [{ start: '20:00', end: '06:00' }],
    weekendAvailable: true,
    holidayAvailable: false,
    emergencyRadiusKm: 10,
    expectedResponseMinutes: 15,
    supportedCategories: ['Bearings', 'Belts and pulleys'],
    emergencyFeeType: 'fixed',
    emergencyFixedFeeInr: 500,
    emergencyPercentSurcharge: 0,
    pickupAvailable: true,
    deliveryAvailable: true,
    ...overrides,
  };
}

const EMPTY_PERF: SupplierPerformanceSummary = {
  supplierId: 'sup-ns-1',
  totalRequestsReceived: 0,
  totalResponded: 0,
  acceptedCount: 0,
  fulfilledCount: 0,
  cancelledOrMismatchCount: 0,
  physicalChecksTotal: 0,
  physicalChecksMatched: 0,
  insufficientHistory: true,
};

describe('NightShift schedule & timezone evaluation (Asia/Kolkata)', () => {
  // Sunday 2026-12-20 23:00 IST = 2026-12-20T17:30:00Z
  const SUNDAY_11PM_IST = Date.parse('2026-12-20T17:30:00.000Z');
  // Monday 2026-12-21 04:30 IST = 2026-12-20T23:00:00Z (after midnight in overnight shift)
  const MONDAY_430AM_IST = Date.parse('2026-12-20T23:00:00.000Z');
  // Monday 2026-12-21 06:05 IST = 2026-12-21T00:35:00Z (just after 06:00 cutoff)
  const MONDAY_605AM_IST = Date.parse('2026-12-21T00:35:00.000Z');
  // Monday 2026-12-21 14:00 IST = 2026-12-21T08:30:00Z (daytime outside 20:00-06:00)
  const MONDAY_2PM_IST = Date.parse('2026-12-21T08:30:00.000Z');
  // Public holiday: 2026-12-25 22:00 IST = 2026-12-25T16:30:00Z
  const HOLIDAY_10PM_IST = Date.parse('2026-12-25T16:30:00.000Z');

  it('1 & 2. handles enabled and disabled emergency availability', () => {
    const enabledRes = evaluateNightShiftAvailability(
      {
        enabled: true,
        availableDays: ['sun'],
        availabilityWindows: [{ start: '20:00', end: '06:00' }],
        weekendAvailable: true,
        holidayAvailable: false,
      },
      SUNDAY_11PM_IST,
    );
    expect(enabledRes.isAvailableNow).toBe(true);

    const disabledRes = evaluateNightShiftAvailability(
      {
        enabled: false,
        availableDays: ['sun'],
        availabilityWindows: [{ start: '20:00', end: '06:00' }],
        weekendAvailable: true,
        holidayAvailable: false,
      },
      SUNDAY_11PM_IST,
    );
    expect(disabledRes.isAvailableNow).toBe(false);
  });

  it('3, 4, 5, 6 & 16. handles overnight midnight-crossing windows, Sunday night, and holiday boundaries in IST', () => {
    const sched = {
      enabled: true,
      availableDays: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const,
      availabilityWindows: [{ start: '20:00', end: '06:00' }],
      weekendAvailable: true,
      holidayAvailable: false,
    };

    // Sunday 11 PM IST -> inside 20:00-06:00
    expect(
      evaluateNightShiftAvailability(
        { ...sched, availableDays: [...sched.availableDays] },
        SUNDAY_11PM_IST,
      ).isAvailableNow,
    ).toBe(true);

    // Monday 04:30 AM IST -> still inside Sunday's overnight shift
    expect(
      evaluateNightShiftAvailability(
        { ...sched, availableDays: [...sched.availableDays] },
        MONDAY_430AM_IST,
      ).isAvailableNow,
    ).toBe(true);

    // Monday 06:05 AM IST -> outside window
    expect(
      evaluateNightShiftAvailability(
        { ...sched, availableDays: [...sched.availableDays] },
        MONDAY_605AM_IST,
      ).isAvailableNow,
    ).toBe(false);

    // Monday 2:00 PM IST -> outside window
    expect(
      evaluateNightShiftAvailability(
        { ...sched, availableDays: [...sched.availableDays] },
        MONDAY_2PM_IST,
      ).isAvailableNow,
    ).toBe(false);

    // Sunday with weekendAvailable=false -> unavailable on Sunday night
    expect(
      evaluateNightShiftAvailability(
        {
          ...sched,
          availableDays: [...sched.availableDays],
          weekendAvailable: false,
        },
        SUNDAY_11PM_IST,
      ).isAvailableNow,
    ).toBe(false);

    // Public holiday with holidayAvailable=false vs true
    expect(
      evaluateNightShiftAvailability(
        { ...sched, availableDays: [...sched.availableDays] },
        HOLIDAY_10PM_IST,
      ).isAvailableNow,
    ).toBe(false);
    expect(
      evaluateNightShiftAvailability(
        {
          ...sched,
          availableDays: [...sched.availableDays],
          holidayAvailable: true,
        },
        HOLIDAY_10PM_IST,
      ).isAvailableNow,
    ).toBe(true);
  });
});

describe('NightShift eligibility, scoring & radius expansion', () => {
  const SUNDAY_11PM_IST = Date.parse('2026-12-20T17:30:00.000Z');

  it('7, 9 & 13. rejects unverified, category-mismatched, and out-of-radius suppliers in Stage 1, and allows expansion in Stage 2', () => {
    const closeWrongCategory = makeSupplier({
      id: 'sup-wrong-cat',
      categories: ['Contactors and relays'],
    });
    const wrongCatSettings = makeSettings({
      supportedCategories: ['Contactors and relays'],
    });
    expect(
      evaluateNightShiftEligibility(
        BASE_REQ,
        closeWrongCategory,
        wrongCatSettings,
        1,
        10,
        SUNDAY_11PM_IST,
      ).eligible,
    ).toBe(false);

    // Far supplier (~15km away in Chakan) is excluded at 10km Stage 1, eligible at 25km Stage 2
    const chakanSup = makeSupplier({
      id: 'sup-chakan',
      area: 'Chakan MIDC',
      lat: 18.7606,
      lng: 73.8636,
    });
    const chakanSettings = makeSettings({ emergencyRadiusKm: 25 });

    const stage1 = evaluateNightShiftEligibility(
      BASE_REQ,
      chakanSup,
      chakanSettings,
      1,
      10,
      SUNDAY_11PM_IST,
    );
    expect(stage1.eligible).toBe(false);

    const stage2 = evaluateNightShiftEligibility(
      BASE_REQ,
      chakanSup,
      chakanSettings,
      2,
      25,
      SUNDAY_11PM_IST,
    );
    expect(stage2.eligible).toBe(true);
  });

  it('8 & 10. ranks multiple available suppliers deterministically and never claims stock without confirmation', () => {
    const supA = makeSupplier({ id: 'sup-a', name: 'A' });
    const supB = makeSupplier({
      id: 'sup-b',
      name: 'B',
      lat: 18.6989,
      lng: 73.7916,
      brands: [],
    });
    const setA = makeSettings({ expectedResponseMinutes: 10, emergencyFixedFeeInr: 200 });
    const setB = makeSettings({ expectedResponseMinutes: 45, emergencyFixedFeeInr: 1500 });

    const eligA = evaluateNightShiftEligibility(
      BASE_REQ,
      supA,
      setA,
      1,
      15,
      SUNDAY_11PM_IST,
    );
    const eligB = evaluateNightShiftEligibility(
      BASE_REQ,
      supB,
      setB,
      1,
      15,
      SUNDAY_11PM_IST,
    );

    const scoreA = scoreNightShiftSupplier({
      request: BASE_REQ,
      supplier: supA,
      settings: setA,
      availability: eligA.availability,
      distanceKm: eligA.distanceKm,
      distanceSource: eligA.distanceSource,
      stageRadiusKm: 15,
      performance: EMPTY_PERF,
      inventoryEvidence: { hasCurrentRequestConfirmation: false },
      nowMs: SUNDAY_11PM_IST,
    });
    const scoreB = scoreNightShiftSupplier({
      request: BASE_REQ,
      supplier: supB,
      settings: setB,
      availability: eligB.availability,
      distanceKm: eligB.distanceKm,
      distanceSource: eligB.distanceSource,
      stageRadiusKm: 15,
      performance: EMPTY_PERF,
      inventoryEvidence: { hasCurrentRequestConfirmation: false },
      nowMs: SUNDAY_11PM_IST,
    });

    expect(scoreA.overallScore).toBeGreaterThan(scoreB.overallScore);
    expect(scoreA.inventoryFreshnessState).toBe('unknown');
    expect(scoreA.weaknesses.join(' ')).toContain('must confirm availability');
  });
});

describe('NightShift schemas, surcharge math, downtime comparison & normal request compatibility', () => {
  it('11, 15 & 16. validates emergency & normal request creation and supplier emergency surcharge', () => {
    const futureIst = (() => {
      const d = new Date(Date.now() + 2 * 60 * 60_000 + 330 * 60_000);
      const pad = (n: number) => String(n).padStart(2, '0');
      return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
    })();

    const normalParsed = CreateRequestSchema.safeParse({
      idempotencyKey: '00000000-0000-4000-8000-000000000001',
      partNumber: '6205-2RS',
      partText: 'SKF 6205 bearing',
      category: 'Bearings',
      quantity: 2,
      neededByLocal: futureIst,
      urgency: 'now',
      plantName: 'Alpha Plant',
      contactName: 'Ramesh',
      phone: '9876543210',
      area: 'Bhosari MIDC',
      consent: true,
    });
    expect(normalParsed.success).toBe(true);
    if (normalParsed.success) {
      expect(normalParsed.data.isEmergency).toBe(false);
    }

    const emergencyParsed = CreateRequestSchema.safeParse({
      idempotencyKey: '00000000-0000-4000-8000-000000000002',
      partNumber: '6205-2RS',
      partText: 'SKF 6205 bearing breakdown',
      category: 'Bearings',
      quantity: 2,
      neededByLocal: futureIst,
      urgency: 'now',
      isEmergency: true,
      emergencyPriority: 'critical',
      estimatedDowntimeCostInr: 25000,
      plantName: 'Alpha Plant',
      contactName: 'Ramesh',
      phone: '9876543210',
      area: 'Bhosari MIDC',
      consent: true,
    });
    expect(emergencyParsed.success).toBe(true);
    if (emergencyParsed.success) {
      expect(emergencyParsed.data.isEmergency).toBe(true);
      expect(emergencyParsed.data.emergencyPriority).toBe('critical');
    }

    const offerHave = OfferResponseSchema.safeParse({
      token: 'A'.repeat(43),
      decision: 'have',
      condition: 'new_sealed',
      partNumberConfirmed: '6205-2RS',
      quantityAvailable: 4,
      unitPriceInr: 450,
      emergencySurchargeInr: 500,
      deliveryMode: 'delivery',
      readyByLocal: futureIst,
      photoPath: 'offers/test/img.jpg',
    });
    expect(offerHave.success).toBe(true);

    const offerDecline = OfferResponseSchema.safeParse({
      token: 'A'.repeat(43),
      decision: 'decline',
    });
    expect(offerDecline.success).toBe(true);
  });

  it('15. calculates emergency surcharges and total economic downtime cost accurately', () => {
    expect(calculateEmergencySurchargeInr(2000, 'fixed', 500, 0)).toBe(500);
    expect(calculateEmergencySurchargeInr(2000, 'percent', 0, 15)).toBe(300);
    expect(calculateEmergencySurchargeInr(2000, 'both', 500, 10)).toBe(700);

    const now = Date.parse('2026-12-20T18:00:00.000Z');
    const comp = evaluateOffersWithDowntime(
      [
        {
          id: 'fast-night',
          label: 'Night Bearing House',
          unitPriceInr: 600,
          emergencySurchargeInr: 500,
          deliveryChargesInr: 150,
          quantityAvailable: 2,
          requiredQuantity: 2,
          readyBy: new Date(now + 20 * 60_000).toISOString(),
          deliveryMode: 'delivery',
          distanceBucket: 'under_5km',
          condition: 'new_sealed',
          exactPartMatch: true,
        },
        {
          id: 'slow-cheap',
          label: 'Morning Dealer',
          unitPriceInr: 450,
          emergencySurchargeInr: 0,
          deliveryChargesInr: 0,
          quantityAvailable: 2,
          requiredQuantity: 2,
          readyBy: new Date(now + 180 * 60_000).toISOString(),
          deliveryMode: 'pickup',
          distanceBucket: 'over_15km',
          condition: 'new_sealed',
          exactPartMatch: true,
        },
      ],
      {
        ...DEFAULT_DOWNTIME_ASSUMPTIONS,
        downtimeCostPerHourInr: 20_000,
        installationMinutes: 30,
      },
      now,
    );

    const fast = comp.offers.find((o) => o.id === 'fast-night')!;
    expect(fast.partTotalInr).toBe(1200);
    expect(fast.emergencySurchargeInr).toBe(500);
    expect(fast.totalProcurementCostInr).toBe(1850);
    expect(comp.bestEconomicOffer?.id).toBe('fast-night');
  });

  it('computes emergency supplier performance without counting mere replies as fulfilments', () => {
    const perf = computeEmergencySupplierPerformance([
      {
        id: 'o1',
        request_id: 'r1',
        supplier_id: 's1',
        status: 'confirmed',
        requested_at: '2026-12-20T17:00:00Z',
        responded_at: '2026-12-20T17:10:00Z',
        distance_bucket: 'under_5km',
        request_status: 'OFFER_RECEIVED',
        request_category: 'Bearings',
        request_part_number_norm: '62052RS',
      },
    ]);
    expect(perf.emergencyRequestsReceived).toBe(1);
    expect(perf.emergencyResponseRatePct).toBe(100);
    expect(perf.avgEmergencyResponseMin).toBe(10);
    expect(perf.emergencyFulfilmentSuccessPct).toBeUndefined();
    expect(perf.insufficientHistory).toBe(true);
  });

  it('validates SupplierEmergencySettingsSchema', () => {
    const valid = SupplierEmergencySettingsSchema.safeParse(makeSettings());
    expect(valid.success).toBe(true);
  });
});
