'use client';

import {
  AlertTriangle,
  Clock,
  IndianRupee,
  ShieldCheck,
  TrendingDown,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  DOWNTIME_RATE_PRESETS,
  INSTALL_MINUTES_PRESETS,
  formatDurationShort,
  type DowntimeAssumptions,
  type DowntimeComparisonResult,
} from '@/lib/downtime-economics';
import { formatInr } from '@/lib/format';

export function DowntimeComparisonPanel({
  assumptions,
  onAssumptionsChange,
  comparison,
}: {
  assumptions: DowntimeAssumptions;
  onAssumptionsChange: (next: DowntimeAssumptions) => void;
  comparison: DowntimeComparisonResult;
}) {
  if (comparison.offers.length === 0) return null;

  const maxTotal = Math.max(
    1,
    ...comparison.offers.map((o) => o.effectiveTotalCostInr),
  );

  return (
    <Card
      data-testid="downtime-comparison-panel"
      className="py-0 border-brand/25 bg-raised shadow-xs"
    >
      <CardContent className="p-4 sm:p-5 space-y-4">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-selected text-brand">
              <TrendingDown className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-display text-base font-bold text-ink">
                  Downtime Intelligence
                </h3>
                <Badge
                  variant="secondary"
                  className="border border-brand/20 bg-selected text-brand text-[10px]"
                >
                  Optimize for production loss
                </Badge>
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Compare total breakdown cost (part + prep + transit + install +
                verification risk), not sticker price alone.
              </p>
            </div>
          </div>
        </div>

        {/* Interactive Assumptions Controls */}
        <div className="grid gap-3 rounded-lg border border-hairline bg-panel p-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label
              htmlFor="downtime-hourly-rate"
              className="flex items-center gap-1 text-xs font-semibold text-ink"
            >
              <IndianRupee className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
              <span>Line downtime cost (₹ / hour)</span>
            </Label>
            <div className="flex flex-wrap items-center gap-1.5">
              {DOWNTIME_RATE_PRESETS.map((rate) => {
                const active = assumptions.downtimeCostPerHourInr === rate;
                return (
                  <button
                    key={rate}
                    type="button"
                    onClick={() =>
                      onAssumptionsChange({
                        ...assumptions,
                        downtimeCostPerHourInr: rate,
                      })
                    }
                    className={`rounded-md border px-2 py-1 font-mono text-[11px] font-semibold transition-colors ${
                      active
                        ? 'border-brand bg-selected text-brand'
                        : 'border-hairline bg-raised text-muted-foreground hover:text-ink'
                    }`}
                  >
                    ₹{rate / 1000}k/hr
                  </button>
                );
              })}
              <Input
                id="downtime-hourly-rate"
                type="number"
                min={0}
                step={1000}
                value={assumptions.downtimeCostPerHourInr}
                onChange={(e) =>
                  onAssumptionsChange({
                    ...assumptions,
                    downtimeCostPerHourInr: Math.max(
                      0,
                      Number(e.target.value) || 0,
                    ),
                  })
                }
                aria-label="Custom hourly downtime cost in INR"
                className="h-8 w-28 font-mono text-xs"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="flex items-center gap-1 text-xs font-semibold text-ink">
              <Clock className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
              <span>Est. installation &amp; restart time</span>
            </Label>
            <div className="flex flex-wrap items-center gap-1.5">
              {INSTALL_MINUTES_PRESETS.map((mins) => {
                const active = assumptions.installationMinutes === mins;
                return (
                  <button
                    key={mins}
                    type="button"
                    onClick={() =>
                      onAssumptionsChange({
                        ...assumptions,
                        installationMinutes: mins,
                      })
                    }
                    className={`rounded-md border px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors ${
                      active
                        ? 'border-brand bg-selected text-brand'
                        : 'border-hairline bg-raised text-muted-foreground hover:text-ink'
                    }`}
                  >
                    {mins}m
                  </button>
                );
              })}
            </div>
            <label className="mt-1.5 inline-flex cursor-pointer items-center gap-2 text-[11px] text-muted-foreground">
              <Checkbox
                checked={assumptions.includeVerificationRisk}
                onCheckedChange={(checked) =>
                  onAssumptionsChange({
                    ...assumptions,
                    includeVerificationRisk: Boolean(checked),
                  })
                }
              />
              <span>
                Include verification / re-sourcing risk for non-exact or
                refurbished parts
              </span>
            </label>
          </div>
        </div>

        {/* Economic Winner Headline */}
        <div
          className={`rounded-lg border px-3.5 py-2.5 text-xs ${
            comparison.cheapestDiffersFromBest
              ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
              : 'border-hairline bg-selected/50 text-ink'
          }`}
        >
          <div className="flex items-start gap-2">
            <ShieldCheck
              className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"
              aria-hidden="true"
            />
            <div>
              <p className="font-semibold">{comparison.headline}</p>
              {comparison.bestEconomicOffer ? (
                <p className="mt-0.5 text-[11px] opacity-90">
                  {comparison.bestEconomicOffer.explanation}
                </p>
              ) : null}
            </div>
          </div>
        </div>

        {/* Visual Breakdown Bars per Offer */}
        <div className="space-y-3">
          {[...comparison.offers]
            .sort((a, b) => a.effectiveTotalCostInr - b.effectiveTotalCostInr)
            .map((offer) => {
              const partPct = Math.max(
                2,
                (offer.partTotalInr / maxTotal) * 100,
              );
              const downtimePct = Math.max(
                0,
                (offer.downtimeLossInr / maxTotal) * 100,
              );
              const riskPct = Math.max(
                0,
                (offer.verificationRiskCostInr / maxTotal) * 100,
              );

              return (
                <div
                  key={offer.id}
                  className={`rounded-lg border p-3 text-xs space-y-2 ${
                    offer.isEconomicallyBest
                      ? 'border-emerald-300 bg-emerald-50/30'
                      : 'border-hairline bg-panel/60'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-ink">
                        {offer.label}
                      </span>
                      {offer.isEconomicallyBest ? (
                        <Badge className="border-emerald-300 bg-emerald-100 text-emerald-900 text-[10px]">
                          Lowest total breakdown cost
                        </Badge>
                      ) : null}
                      {offer.isCheapestPart && !offer.isEconomicallyBest ? (
                        <Badge
                          variant="secondary"
                          className="border-amber-200 bg-amber-50 text-amber-900 text-[10px]"
                        >
                          Cheapest sticker price
                        </Badge>
                      ) : null}
                    </div>
                    <div className="font-mono text-sm font-bold text-ink">
                      {formatInr(offer.effectiveTotalCostInr)}{' '}
                      <span className="text-[11px] font-normal text-muted-foreground">
                        est. total
                      </span>
                    </div>
                  </div>

                  {/* Stacked Bar */}
                  <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
                    <div
                      className="bg-brand"
                      style={{ width: `${partPct}%` }}
                      title={`Part price: ${formatInr(offer.partTotalInr)}`}
                    />
                    <div
                      className="bg-amber-500"
                      style={{ width: `${downtimePct}%` }}
                      title={`Est. production loss: ${formatInr(offer.downtimeLossInr)}`}
                    />
                    {riskPct > 0 ? (
                      <div
                        className="bg-red-500"
                        style={{ width: `${riskPct}%` }}
                        title={`Est. verification risk: ${formatInr(offer.verificationRiskCostInr)}`}
                      />
                    ) : null}
                  </div>

                  {/* Component Ledger */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span>
                        <span className="mr-1 inline-block h-2 w-2 rounded-full bg-brand" />
                        Part: <strong className="font-mono text-ink">{formatInr(offer.partTotalInr)}</strong>
                      </span>
                      {offer.emergencySurchargeInr > 0 ? (
                        <span>
                          Emergency fee:{' '}
                          <strong className="font-mono text-indigo-700">
                            +{formatInr(offer.emergencySurchargeInr)}
                          </strong>
                        </span>
                      ) : null}
                      {offer.deliveryChargesInr > 0 ? (
                        <span>
                          Delivery:{' '}
                          <strong className="font-mono text-ink">
                            +{formatInr(offer.deliveryChargesInr)}
                          </strong>
                        </span>
                      ) : null}
                      <span>
                        <span className="mr-1 inline-block h-2 w-2 rounded-full bg-amber-500" />
                        Downtime ({formatDurationShort(offer.totalRestoreMinutes)}):{' '}
                        <strong className="font-mono text-ink">{formatInr(offer.downtimeLossInr)}</strong>
                      </span>
                      {offer.verificationRiskCostInr > 0 ? (
                        <span className="text-red-700">
                          <AlertTriangle className="mr-0.5 inline h-3 w-3" aria-hidden="true" />
                          Risk ({offer.riskProbabilityPct}%):{' '}
                          <strong className="font-mono">{formatInr(offer.verificationRiskCostInr)}</strong>
                        </span>
                      ) : null}
                    </div>
                    <span className="font-mono text-[10px]">
                      Prep {formatDurationShort(offer.prepMinutes)} + Transit{' '}
                      {formatDurationShort(offer.travelMinutes)} + Buffer{' '}
                      {offer.deliveryUncertaintyMinutes}m + Install{' '}
                      {offer.installationMinutes}m
                    </span>
                  </div>
                </div>
              );
            })}
        </div>

        <p className="text-[11px] text-muted-foreground">
          Note: All downtime and economic figures are estimates; actual
          production recovery time may differ. The operator or buyer makes the
          final selection.
        </p>
      </CardContent>
    </Card>
  );
}
