'use client';

import { useState, useTransition } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  EyeOff,
  Loader2,
  MapPin,
  Moon,
  Radar,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { SampleBadge } from '@/components/common/DemoBanner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import type {
  NightShiftRecommendationRow,
  NightShiftView,
  SourcingStage,
} from '@/lib/contracts';
import { formatInr } from '@/lib/format';
import { findEmergencySuppliersAction } from '@/server/actions/nightshift';

const STAGE_LABELS: Record<SourcingStage, string> = {
  1: 'Stage 1 · Immediate local emergency dealers',
  2: 'Stage 2 · Nearby network expansion',
  3: 'Stage 3 · Extended regional & specialist network',
  4: 'Stage 4 · Exhausted / Fallback options',
};

function formatSurcharge(row: NightShiftRecommendationRow): string {
  if (row.emergencyFeeType === 'none') return 'No surcharge';
  if (row.emergencyFeeType === 'fixed') {
    return `${formatInr(row.emergencyFixedFeeInr)} fixed`;
  }
  if (row.emergencyFeeType === 'percent') {
    return `+${row.emergencyPercentSurcharge}%`;
  }
  return `${formatInr(row.emergencyFixedFeeInr)} + ${row.emergencyPercentSurcharge}%`;
}

export function NightShiftPanel({
  requestId,
  isEmergency,
  emergencyPriority,
  initialView,
  selectedSupplierIds,
  onToggleSupplier,
  onInitiateOutreach,
  onContinueNormalSourcing,
  disabled,
}: {
  requestId: string;
  isEmergency: boolean;
  emergencyPriority?: 'critical' | 'high' | 'moderate';
  initialView: NightShiftView | null;
  selectedSupplierIds: string[];
  onToggleSupplier: (supplierId: string) => void;
  onInitiateOutreach: (supplierIds: string[]) => void;
  onContinueNormalSourcing: () => void;
  disabled?: boolean;
}) {
  const [view, setView] = useState<NightShiftView | null>(initialView);
  const [excludedIds, setExcludedIds] = useState<Set<string>>(() => new Set());
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [customRadius, setCustomRadius] = useState<string>('');
  const [confirmOutreachOpen, setConfirmOutreachOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function runDiscovery(stage: SourcingStage, radiusKm?: number) {
    setErrorMsg(null);
    startTransition(async () => {
      const res = await findEmergencySuppliersAction({
        requestId,
        stage,
        ...(radiusKm ? { radiusKm } : {}),
      });
      if (!res.ok) {
        setErrorMsg(res.message);
        return;
      }
      setView(res.data);
    });
  }

  const visibleRecs = (view?.recommendations ?? []).filter(
    (r) => !excludedIds.has(r.supplierId),
  );
  const currentStage: SourcingStage = view?.session?.currentStage ?? 1;
  const currentRadius = view?.session?.currentRadiusKm ?? 10;

  const selectedInView = visibleRecs
    .filter((r) => selectedSupplierIds.includes(r.supplierId) && !r.alreadyContacted)
    .map((r) => r.supplierId);

  return (
    <section
      data-testid="nightshift-panel"
      className="rounded-xl border border-indigo-200 bg-raised p-4 sm:p-5 space-y-4 shadow-xs"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white">
            <Moon className="h-4.5 w-4.5" aria-hidden="true" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-base font-bold text-ink">
                NightShift · 24/7 Emergency Sourcing
              </h2>
              {isEmergency ? (
                <Badge className="border-indigo-300 bg-indigo-600 text-[10px] text-white">
                  EMERGENCY
                  {emergencyPriority ? ` · ${emergencyPriority.toUpperCase()}` : ''}
                </Badge>
              ) : (
                <Badge variant="outline" className="text-[10px]">
                  After-hours mode available
                </Badge>
              )}
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {STAGE_LABELS[currentStage]} · Radius {currentRadius} km
              {view
                ? ` · ${visibleRecs.length} available now · ${view.contactedCount} contacted · ${view.unansweredCount} awaiting`
                : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            disabled={isPending || disabled}
            onClick={() => runDiscovery(currentStage)}
            className="bg-indigo-600 text-white hover:bg-indigo-700"
            data-testid="find-emergency-suppliers-btn"
          >
            {isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Radar className="h-3.5 w-3.5" />
            )}
            <span>Find Emergency Suppliers</span>
          </Button>
          {view && view.canExpandStage && view.nextStage && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isPending || disabled}
              onClick={() => runDiscovery(view.nextStage!)}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Expand to Stage {view.nextStage}</span>
            </Button>
          )}
        </div>
      </div>

      {/* Stock Disclaimer */}
      <div className="flex items-start gap-2 rounded-lg border border-amber-200/80 bg-amber-50/70 px-3 py-2 text-xs text-amber-950">
        <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>
          NightShift lists verified suppliers currently within their after-hours
          availability window. <strong>Opting in does not confirm live stock</strong>
          — initiate outreach to verify availability and price.
        </span>
      </div>

      {errorMsg && (
        <Alert variant="destructive">
          <AlertDescription>{errorMsg}</AlertDescription>
        </Alert>
      )}

      {/* Recommendations List */}
      {!view ? (
        <div className="rounded-lg border border-dashed border-indigo-200 bg-panel p-5 text-center space-y-2">
          <p className="text-sm font-medium text-ink">
            Click &ldquo;Find Emergency Suppliers&rdquo; to evaluate after-hours
            availability, distance, and category fit in real time.
          </p>
        </div>
      ) : visibleRecs.length === 0 ? (
        <div
          data-testid="nightshift-empty"
          className="rounded-lg border border-amber-200 bg-amber-50/60 p-4 space-y-3"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <div>
              <p className="text-sm font-semibold text-ink">
                No currently available emergency suppliers were found within the
                configured sourcing network.
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                No fabricated availability is shown. You can expand the search
                radius, search all registered dealers for next business hours, or
                continue standard sourcing below.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5">
              <Input
                type="number"
                min={10}
                max={300}
                placeholder="Radius km"
                value={customRadius}
                onChange={(e) => setCustomRadius(e.target.value)}
                className="h-8 w-28 bg-white font-mono text-xs"
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={isPending}
                onClick={() =>
                  runDiscovery(
                    (view.nextStage ?? 3) as SourcingStage,
                    Number(customRadius) || currentRadius + 25,
                  )
                }
              >
                Expand search radius
              </Button>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onContinueNormalSourcing}
            >
              Search all registered suppliers / Continue normal sourcing
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          {visibleRecs.map((row) => {
            const isSelected = selectedSupplierIds.includes(row.supplierId);
            const isExpanded = expandedId === row.id;

            return (
              <div
                key={row.id}
                data-testid="nightshift-rec-card"
                className={`rounded-lg border p-3 transition-colors ${
                  isSelected
                    ? 'border-indigo-500 bg-indigo-50/40'
                    : 'border-hairline bg-panel'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <Checkbox
                      checked={isSelected}
                      disabled={row.alreadyContacted || disabled}
                      onCheckedChange={() => onToggleSupplier(row.supplierId)}
                      aria-label={`Select ${row.supplierName}`}
                      className="mt-1"
                    />
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-sm text-ink">
                          {row.supplierName}
                        </span>
                        {row.isSample && <SampleBadge />}
                        <Badge className="border-emerald-200 bg-emerald-50 text-emerald-800 text-[10px]">
                          Available now
                          {row.activeWindowLabel
                            ? ` · ${row.activeWindowLabel}`
                            : ''}
                        </Badge>
                        {row.verified && (
                          <Badge
                            variant="outline"
                            className="gap-1 border-emerald-200 text-emerald-800 text-[10px]"
                          >
                            <ShieldCheck className="h-3 w-3" />
                            Verified
                          </Badge>
                        )}
                        {row.alreadyContacted && (
                          <Badge variant="secondary" className="text-[10px]">
                            Already contacted ({row.responseState.replace(/_/g, ' ')})
                          </Badge>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3 w-3" />
                          {row.supplierArea}
                          {row.distanceKm !== undefined
                            ? ` (${row.distanceKm} km)`
                            : ''}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          Commits {row.expectedResponseMinutes}m reply
                          {!row.performance.insufficientHistory &&
                          row.performance.avgResponseMin !== undefined
                            ? ` · ${row.performance.avgResponseMin}m hist avg`
                            : ' · Insufficient hist. data'}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Truck className="h-3 w-3" />
                          {row.deliveryAvailable
                            ? 'Delivery available'
                            : row.pickupAvailable
                              ? 'Pickup only'
                              : 'Check fulfilment'}
                        </span>
                        <span className="font-mono font-medium text-ink">
                          {formatSurcharge(row)}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        <Badge variant="outline" className="text-[10px]">
                          Category: {row.categoryMatchStrength}
                        </Badge>
                        <Badge
                          variant="outline"
                          className={`text-[10px] ${
                            row.inventoryFreshnessState === 'confirmed_current'
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                              : 'border-slate-200 text-slate-700'
                          }`}
                        >
                          {row.inventoryFreshnessState === 'confirmed_current'
                            ? 'Stock confirmed'
                            : row.inventoryFreshnessState === 'recent_evidence'
                              ? 'Recent stock evidence'
                              : 'Stock unconfirmed — verify via outreach'}
                        </Badge>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="text-right">
                      <div className="font-mono text-base font-bold text-indigo-700">
                        {Math.round(row.overallScore)}/100
                      </div>
                      <div className="text-[10px] text-muted-foreground">
                        NightShift score
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        setExpandedId(isExpanded ? null : row.id)
                      }
                      aria-label="Toggle score breakdown"
                    >
                      {isExpanded ? (
                        <ChevronUp className="h-4 w-4" />
                      ) : (
                        <ChevronDown className="h-4 w-4" />
                      )}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        setExcludedIds((prev) => {
                          const next = new Set(prev);
                          next.add(row.supplierId);
                          return next;
                        })
                      }
                      title="Exclude supplier from shortlist"
                    >
                      <EyeOff className="h-3.5 w-3.5 text-muted-foreground" />
                    </Button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="mt-3 border-t border-hairline pt-2.5 grid gap-3 sm:grid-cols-2 text-xs">
                    <div>
                      <p className="font-semibold text-ink mb-1">
                        Why recommended
                      </p>
                      <ul className="space-y-0.5 text-muted-foreground">
                        {row.reasons.map((r, i) => (
                          <li key={i} className="flex items-center gap-1.5">
                            <CheckCircle2 className="h-3 w-3 text-emerald-600 shrink-0" />
                            <span>{r}</span>
                          </li>
                        ))}
                        {row.weaknesses.map((wk, i) => (
                          <li key={`w-${i}`} className="flex items-center gap-1.5">
                            <AlertTriangle className="h-3 w-3 text-amber-600 shrink-0" />
                            <span>{wk}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div className="space-y-1 font-mono text-[11px]">
                      <p className="font-sans font-semibold text-ink">
                        Score breakdown
                      </p>
                      <div className="flex justify-between">
                        <span>Product/Category</span>
                        <span>{row.scoreBreakdown.productRelevance}/25</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Distance</span>
                        <span>{row.scoreBreakdown.distance}/20</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Inventory Evidence</span>
                        <span>{row.scoreBreakdown.inventoryEvidence}/18</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Reliability &amp; Speed</span>
                        <span>
                          {Math.round(
                            (row.scoreBreakdown.fulfilmentReliability +
                              row.scoreBreakdown.responseSpeed) *
                              10,
                          ) / 10}
                          /22
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>Emergency Commitment &amp; Fee</span>
                        <span>
                          {Math.round(
                            (row.scoreBreakdown.emergencyCommitment +
                              row.scoreBreakdown.emergencySurcharge) *
                              10,
                          ) / 10}
                          /15
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          {/* Outreach Action Bar with Confirmation */}
          {selectedInView.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-indigo-300 bg-indigo-50 p-3">
              <span className="text-xs font-semibold text-indigo-950">
                {selectedInView.length} emergency supplier
                {selectedInView.length === 1 ? '' : 's'} selected for urgent
                outreach
              </span>
              {!confirmOutreachOpen ? (
                <Button
                  type="button"
                  size="sm"
                  disabled={disabled}
                  onClick={() => setConfirmOutreachOpen(true)}
                  className="bg-indigo-600 text-white hover:bg-indigo-700"
                >
                  Initiate emergency outreach ({selectedInView.length})
                </Button>
              ) : (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-indigo-900">
                    Generate private quote links?
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setConfirmOutreachOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    className="bg-indigo-600 text-white hover:bg-indigo-700"
                    onClick={() => {
                      setConfirmOutreachOpen(false);
                      onInitiateOutreach(selectedInView.slice(0, 5));
                    }}
                  >
                    Confirm &amp; send
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
