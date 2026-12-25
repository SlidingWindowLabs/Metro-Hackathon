import { describe, expect, it } from 'vitest';
import {
  computeAvoidedDowntimeImpact,
  DEFAULT_DOWNTIME_ASSUMPTIONS,
  evaluateOffersWithDowntime,
  formatDurationShort,
} from '@/lib/downtime-economics';

const NOW = Date.parse('2026-12-25T10:00:00.000Z');

describe('Downtime Intelligence economics engine', () => {
  it('proves faster ₹3,000 bearing in 30m beats cheaper ₹1,800 bearing in 4h', () => {
    const result = evaluateOffersWithDowntime(
      [
        {
          id: 'slow-cheap',
          label: 'Supplier A',
          unitPriceInr: 1800,
          quantityAvailable: 1,
          requiredQuantity: 1,
          readyBy: new Date(NOW + 240 * 60_000).toISOString(), // 4 hours
          deliveryMode: 'delivery',
          distanceBucket: '5_15km',
          condition: 'new_sealed',
          exactPartMatch: true,
        },
        {
          id: 'fast-premium',
          label: 'Supplier B',
          unitPriceInr: 3000,
          quantityAvailable: 1,
          requiredQuantity: 1,
          readyBy: new Date(NOW + 30 * 60_000).toISOString(), // 30 minutes
          deliveryMode: 'delivery',
          distanceBucket: 'under_5km',
          condition: 'new_sealed',
          exactPartMatch: true,
        },
      ],
      {
        ...DEFAULT_DOWNTIME_ASSUMPTIONS,
        downtimeCostPerHourInr: 15_000,
        installationMinutes: 30,
      },
      NOW,
    );

    expect(result.cheapestDiffersFromBest).toBe(true);
    expect(result.cheapestPartOffer?.id).toBe('slow-cheap');
    expect(result.bestEconomicOffer?.id).toBe('fast-premium');
    expect(result.bestEconomicOffer!.savingsVsCheapestPartInr).toBeGreaterThan(
      50_000,
    );
    expect(result.bestEconomicOffer!.explanation).toContain('Saves');
  });

  it('adds verification risk cost when part code differs or condition is refurbished', () => {
    const result = evaluateOffersWithDowntime(
      [
        {
          id: 'exact-new',
          label: 'Exact Dealer',
          unitPriceInr: 2500,
          quantityAvailable: 2,
          requiredQuantity: 2,
          readyBy: new Date(NOW + 30 * 60_000).toISOString(),
          deliveryMode: 'pickup',
          distanceBucket: 'under_5km',
          condition: 'new_sealed',
          exactPartMatch: true,
        },
        {
          id: 'diff-refurb',
          label: 'Alt Refurb',
          unitPriceInr: 2000,
          quantityAvailable: 2,
          requiredQuantity: 2,
          readyBy: new Date(NOW + 30 * 60_000).toISOString(),
          deliveryMode: 'pickup',
          distanceBucket: 'under_5km',
          condition: 'refurbished',
          exactPartMatch: false,
        },
      ],
      {
        downtimeCostPerHourInr: 20_000,
        installationMinutes: 30,
        includeVerificationRisk: true,
      },
      NOW,
    );

    const exact = result.offers.find((o) => o.id === 'exact-new')!;
    const alt = result.offers.find((o) => o.id === 'diff-refurb')!;

    expect(exact.verificationRiskCostInr).toBe(0);
    expect(alt.riskProbabilityPct).toBe(50);
    expect(alt.verificationRiskCostInr).toBeGreaterThan(10_000);
    expect(result.bestEconomicOffer?.id).toBe('exact-new');
  });

  it('computes estimated production losses avoided vs buyer baseline', () => {
    const impact = computeAvoidedDowntimeImpact(
      [
        {
          ref: 'MP-DEMO05',
          createdAt: '2026-12-25T08:00:00Z',
          status: 'OFFER_RECEIVED',
          ttfcMin: 22,
          baselineMin: 120,
          onTime: true,
          isSample: true,
        },
        {
          ref: 'MP-DEMO10',
          createdAt: '2026-12-25T06:00:00Z',
          status: 'CLOSED_FITTED',
          ttfcMin: 25,
          baselineMin: 145,
          onTime: true,
          isSample: true,
        },
        {
          ref: 'MP-NOBL',
          createdAt: '2026-12-25T05:00:00Z',
          status: 'SOURCING',
          ttfcMin: 30,
          isSample: true,
        },
      ],
      20_000,
    );

    expect(impact.comparableRequestsCount).toBe(2);
    expect(impact.totalMinutesSaved).toBe(218); // 98 + 120
    expect(impact.totalHoursSaved).toBe(3.6);
    expect(impact.estimatedLossesAvoidedInr).toBe(72_667);
    expect(formatDurationShort(155)).toBe('2h 35m');
  });
});
