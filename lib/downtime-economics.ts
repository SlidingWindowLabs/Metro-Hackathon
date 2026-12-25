import type {
  Condition,
  DeliveryMode,
  DistanceBucket,
  MetricsSummaryRow,
} from '@/lib/contracts';
import { formatInr } from '@/lib/format';

export const DOWNTIME_RATE_PRESETS = [5_000, 15_000, 35_000, 75_000] as const;
export const INSTALL_MINUTES_PRESETS = [15, 30, 60, 90] as const;

export type DowntimeAssumptions = {
  downtimeCostPerHourInr: number;
  installationMinutes: number;
  includeVerificationRisk: boolean;
};

export const DEFAULT_DOWNTIME_ASSUMPTIONS: DowntimeAssumptions = {
  downtimeCostPerHourInr: 15_000,
  installationMinutes: 30,
  includeVerificationRisk: true,
};

export type DowntimeOfferInput = {
  id: string;
  label: string;
  unitPriceInr: number;
  emergencySurchargeInr?: number;
  deliveryChargesInr?: number;
  quantityAvailable: number;
  requiredQuantity: number;
  readyBy: string;
  deliveryMode: DeliveryMode;
  distanceBucket: DistanceBucket;
  condition: Condition;
  exactPartMatch?: boolean;
};

export type EvaluatedDowntimeOffer = {
  id: string;
  label: string;
  partTotalInr: number;
  emergencySurchargeInr: number;
  deliveryChargesInr: number;
  totalProcurementCostInr: number;
  prepMinutes: number;
  travelMinutes: number;
  deliveryUncertaintyMinutes: number;
  installationMinutes: number;
  totalRestoreMinutes: number;
  downtimeLossInr: number;
  riskProbabilityPct: number;
  verificationRiskCostInr: number;
  effectiveTotalCostInr: number;
  isEconomicallyBest: boolean;
  isCheapestPart: boolean;
  isFastestRestore: boolean;
  savingsVsCheapestPartInr: number;
  savingsVsSlowestInr: number;
  partPremiumVsCheapestInr: number;
  minutesFasterThanCheapestPart: number;
  explanation: string;
};

export type DowntimeComparisonResult = {
  offers: EvaluatedDowntimeOffer[];
  bestEconomicOffer?: EvaluatedDowntimeOffer;
  cheapestPartOffer?: EvaluatedDowntimeOffer;
  cheapestDiffersFromBest: boolean;
  headline: string;
};

const TRAVEL_MIN_BY_BUCKET: Record<DistanceBucket, number> = {
  under_5km: 15,
  '5_15km': 35,
  over_15km: 65,
  unknown: 45,
};

const UNCERTAINTY_MIN_BY_BUCKET: Record<DistanceBucket, number> = {
  under_5km: 5,
  '5_15km': 15,
  over_15km: 25,
  unknown: 20,
};

export function formatDurationShort(totalMinutes: number): string {
  const mins = Math.max(0, Math.round(totalMinutes));
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem === 0 ? `${h}h` : `${h}h ${rem}m`;
}

function computeRiskProbability(
  condition: Condition,
  exactPartMatch?: boolean,
): number {
  let risk = 0;
  if (condition === 'new_open') risk += 0.05;
  if (condition === 'refurbished') risk += 0.15;
  if (exactPartMatch === false) risk += 0.35;
  return Math.min(0.6, risk);
}

export function evaluateOffersWithDowntime(
  offers: DowntimeOfferInput[],
  assumptions: DowntimeAssumptions,
  nowMs: number = Date.now(),
): DowntimeComparisonResult {
  if (offers.length === 0) {
    return {
      offers: [],
      cheapestDiffersFromBest: false,
      headline: 'Waiting for confirmed offers to calculate breakdown economics.',
    };
  }

  const hourlyRate = Math.max(0, assumptions.downtimeCostPerHourInr);
  const installMin = Math.max(0, assumptions.installationMinutes);
  const resourcingPenaltyMinutes = 90;

  const raw = offers.map((o) => {
    const qty = Math.min(Math.max(1, o.quantityAvailable), Math.max(1, o.requiredQuantity));
    const partTotalInr = Math.round(o.unitPriceInr * qty);
    const emergencySurchargeInr = Math.max(0, Math.round(o.emergencySurchargeInr ?? 0));
    const deliveryChargesInr = Math.max(0, Math.round(o.deliveryChargesInr ?? 0));
    const totalProcurementCostInr =
      partTotalInr + emergencySurchargeInr + deliveryChargesInr;
    const readyMs = Date.parse(o.readyBy);
    const prepMinutes = Number.isFinite(readyMs)
      ? Math.max(0, Math.round((readyMs - nowMs) / 60_000))
      : 0;
    const travelMinutes = TRAVEL_MIN_BY_BUCKET[o.distanceBucket] ?? 45;
    const deliveryUncertaintyMinutes =
      UNCERTAINTY_MIN_BY_BUCKET[o.distanceBucket] ?? 20;
    const totalRestoreMinutes =
      prepMinutes + travelMinutes + deliveryUncertaintyMinutes + installMin;
    const downtimeLossInr = Math.round((totalRestoreMinutes / 60) * hourlyRate);

    const riskProb = assumptions.includeVerificationRisk
      ? computeRiskProbability(o.condition, o.exactPartMatch)
      : 0;
    const verificationRiskCostInr = Math.round(
      riskProb * ((resourcingPenaltyMinutes / 60) * hourlyRate + partTotalInr * 0.25),
    );
    const effectiveTotalCostInr =
      totalProcurementCostInr + downtimeLossInr + verificationRiskCostInr;

    return {
      id: o.id,
      label: o.label,
      partTotalInr,
      emergencySurchargeInr,
      deliveryChargesInr,
      totalProcurementCostInr,
      prepMinutes,
      travelMinutes,
      deliveryUncertaintyMinutes,
      installationMinutes: installMin,
      totalRestoreMinutes,
      downtimeLossInr,
      riskProbabilityPct: Math.round(riskProb * 100),
      verificationRiskCostInr,
      effectiveTotalCostInr,
    };
  });

  const best = [...raw].sort(
    (a, b) =>
      a.effectiveTotalCostInr - b.effectiveTotalCostInr ||
      a.totalRestoreMinutes - b.totalRestoreMinutes,
  )[0];
  const cheapestPart = [...raw].sort(
    (a, b) =>
      a.partTotalInr - b.partTotalInr ||
      a.totalRestoreMinutes - b.totalRestoreMinutes,
  )[0];
  const fastest = [...raw].sort(
    (a, b) => a.totalRestoreMinutes - b.totalRestoreMinutes,
  )[0];
  const worst = [...raw].sort(
    (a, b) => b.effectiveTotalCostInr - a.effectiveTotalCostInr,
  )[0];

  const evaluated: EvaluatedDowntimeOffer[] = raw.map((item) => {
    const isEconomicallyBest = item.id === best.id;
    const isCheapestPart = item.id === cheapestPart.id;
    const isFastestRestore = item.id === fastest.id;
    const savingsVsCheapestPartInr =
      cheapestPart.effectiveTotalCostInr - item.effectiveTotalCostInr;
    const savingsVsSlowestInr =
      worst.effectiveTotalCostInr - item.effectiveTotalCostInr;
    const partPremiumVsCheapestInr =
      item.partTotalInr - cheapestPart.partTotalInr;
    const minutesFasterThanCheapestPart =
      cheapestPart.totalRestoreMinutes - item.totalRestoreMinutes;

    let explanation: string;
    if (offers.length === 1) {
      explanation = `Estimated total breakdown cost is ${formatInr(item.effectiveTotalCostInr)} (${formatInr(item.partTotalInr)} part + ${formatInr(item.downtimeLossInr)} downtime over ${formatDurationShort(item.totalRestoreMinutes)}).`;
    } else if (isEconomicallyBest && !isCheapestPart && savingsVsCheapestPartInr > 0) {
      const fasterPart =
        minutesFasterThanCheapestPart > 0
          ? `restores the line ${formatDurationShort(minutesFasterThanCheapestPart)} faster`
          : 'carries lower verification risk';
      explanation = `Saves ${formatInr(savingsVsCheapestPartInr)} net vs lowest sticker price: costs ${formatInr(partPremiumVsCheapestInr)} more upfront, but ${fasterPart}.`;
    } else if (isEconomicallyBest && isCheapestPart) {
      explanation =
        savingsVsSlowestInr > 0
          ? `Best overall value — lowest part price and saves ${formatInr(savingsVsSlowestInr)} vs the highest-cost option.`
          : 'Best overall economic option across part price and downtime.';
    } else {
      const extraCost = item.effectiveTotalCostInr - best.effectiveTotalCostInr;
      const slowerMin = item.totalRestoreMinutes - best.totalRestoreMinutes;
      explanation =
        slowerMin > 0
          ? `Costs ${formatInr(extraCost)} more in total breakdown impact (${formatDurationShort(slowerMin)} slower line recovery than best option).`
          : `Costs ${formatInr(extraCost)} more in total breakdown impact than the best option.`;
    }

    return {
      ...item,
      isEconomicallyBest,
      isCheapestPart,
      isFastestRestore,
      savingsVsCheapestPartInr,
      savingsVsSlowestInr,
      partPremiumVsCheapestInr,
      minutesFasterThanCheapestPart,
      explanation,
    };
  });

  const bestEval = evaluated.find((e) => e.isEconomicallyBest);
  const cheapestEval = evaluated.find((e) => e.isCheapestPart);
  const cheapestDiffersFromBest = Boolean(
    bestEval && cheapestEval && bestEval.id !== cheapestEval.id,
  );

  let headline: string;
  if (evaluated.length === 1 && bestEval) {
    headline = `Estimated total breakdown cost: ${formatInr(bestEval.effectiveTotalCostInr)} (${formatDurationShort(bestEval.totalRestoreMinutes)} to restart).`;
  } else if (cheapestDiffersFromBest && bestEval && cheapestEval) {
    headline = `${bestEval.label} beats cheapest part by ${formatInr(bestEval.savingsVsCheapestPartInr)} net — ${formatInr(bestEval.partPremiumVsCheapestInr)} higher sticker price, ${formatDurationShort(bestEval.minutesFasterThanCheapestPart)} faster recovery.`;
  } else if (bestEval) {
    headline = `${bestEval.label} is both lowest sticker price and lowest total breakdown cost (${formatInr(bestEval.effectiveTotalCostInr)}).`;
  } else {
    headline = 'Compare offers by total production loss, not sticker price alone.';
  }

  return {
    offers: evaluated,
    bestEconomicOffer: bestEval,
    cheapestPartOffer: cheapestEval,
    cheapestDiffersFromBest,
    headline,
  };
}

export type AvoidedDowntimeImpact = {
  hourlyRateInr: number;
  comparableRequestsCount: number;
  totalMinutesSaved: number;
  totalHoursSaved: number;
  avgMinutesSaved: number;
  estimatedLossesAvoidedInr: number;
  perRequest: Array<{
    ref: string;
    ttfcMin: number;
    baselineMin: number;
    minutesSaved: number;
    avoidedLossInr: number;
    isSample: boolean;
  }>;
};

export function computeAvoidedDowntimeImpact(
  rows: MetricsSummaryRow[],
  hourlyRateInr: number,
): AvoidedDowntimeImpact {
  const rate = Math.max(0, hourlyRateInr);
  const perRequest: AvoidedDowntimeImpact['perRequest'] = [];

  for (const r of rows) {
    if (r.ttfcMin === undefined || r.baselineMin === undefined) continue;
    const saved = Math.max(0, Math.round(r.baselineMin - r.ttfcMin));
    const avoidedLossInr = Math.round((saved / 60) * rate);
    perRequest.push({
      ref: r.ref,
      ttfcMin: Math.round(r.ttfcMin),
      baselineMin: Math.round(r.baselineMin),
      minutesSaved: saved,
      avoidedLossInr,
      isSample: r.isSample,
    });
  }

  const totalMinutesSaved = perRequest.reduce(
    (sum, item) => sum + item.minutesSaved,
    0,
  );
  const totalHoursSaved = Math.round((totalMinutesSaved / 60) * 10) / 10;
  const estimatedLossesAvoidedInr = Math.round((totalMinutesSaved / 60) * rate);
  const avgMinutesSaved =
    perRequest.length > 0
      ? Math.round(totalMinutesSaved / perRequest.length)
      : 0;

  return {
    hourlyRateInr: rate,
    comparableRequestsCount: perRequest.length,
    totalMinutesSaved,
    totalHoursSaved,
    avgMinutesSaved,
    estimatedLossesAvoidedInr,
    perRequest,
  };
}
