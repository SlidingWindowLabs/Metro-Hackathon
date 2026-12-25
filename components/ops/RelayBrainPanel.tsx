'use client';

import { useState, useTransition } from 'react';
import {
  AlertTriangle,
  Brain,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  EyeOff,
  Loader2,
  MapPin,
  MessageSquarePlus,
  Radar,
  RefreshCw,
  RotateCcw,
  Settings2,
  ShieldCheck,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { SampleBadge } from '@/components/common/DemoBanner';
import { SupplierPerformanceCard } from '@/components/ops/SupplierPerformanceCard';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  RECOMMENDATION_FEEDBACK_TYPES,
  type InventoryFreshnessState,
  type RecommendationFeedbackType,
  type RelayBrainConfig,
  type RelayBrainRecommendationRow,
  type RelayBrainResponseState,
  type RelayBrainView,
  type SourcingStage,
} from '@/lib/contracts';
import {
  DEFAULT_RELAYBRAIN_CONFIG,
  DEFAULT_RELAYBRAIN_WEIGHTS,
} from '@/lib/relaybrain-config';
import {
  expandSourcingStageAction,
  generateRecommendationsAction,
  setRecommendationExcludedAction,
  submitRecommendationFeedbackAction,
} from '@/server/actions/relaybrain';

const STAGE_LABELS: Record<SourcingStage, string> = {
  1: 'Stage 1 · Initial discovery',
  2: 'Stage 2 · Nearby expansion',
  3: 'Stage 3 · Extended network',
  4: 'Stage 4 · Alternative sourcing',
};

const INVENTORY_BADGE: Record<
  InventoryFreshnessState,
  { label: string; cls: string }
> = {
  confirmed_current: {
    label: 'Confirmed stock',
    cls: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  },
  recent_evidence: {
    label: 'Recent evidence',
    cls: 'border-blue-200 bg-blue-50 text-blue-800',
  },
  stale_evidence: {
    label: 'Old evidence',
    cls: 'border-amber-200 bg-amber-50 text-amber-800',
  },
  unknown: {
    label: 'Unknown availability',
    cls: 'border-slate-200 bg-slate-100 text-slate-700',
  },
};

const RESPONSE_STATE_LABEL: Record<
  RelayBrainResponseState,
  { label: string; cls: string }
> = {
  not_contacted: { label: 'Not contacted', cls: 'text-muted-foreground' },
  awaiting_response: { label: 'Awaiting response', cls: 'text-amber-700' },
  viewed_awaiting_response: {
    label: 'Viewed, awaiting response',
    cls: 'text-blue-700',
  },
  quoted: { label: 'Quoted', cls: 'text-ink' },
  confirmed_available: {
    label: 'Confirmed available',
    cls: 'text-emerald-700 font-semibold',
  },
  declined: { label: 'Declined', cls: 'text-slate-600' },
  no_response: { label: 'No response', cls: 'text-red-700' },
};

const FEEDBACK_LABEL: Record<RecommendationFeedbackType, string> = {
  good: 'Good recommendation',
  irrelevant: 'Irrelevant supplier',
  wrong_product: 'Does not deal in this product',
  wrong_location: 'Location incorrect',
  inactive: 'Supplier inactive',
  poor_response: 'Poor response performance',
};

const SUPPLIER_TYPE_BADGE: Record<
  RelayBrainRecommendationRow['supplierType'],
  { label: string; cls: string }
> = {
  dealer: {
    label: 'Dealer',
    cls: 'border-slate-200 bg-slate-100 text-slate-700',
  },
  repair_shop: {
    label: 'Specialist Shop',
    cls: 'border-indigo-200 bg-indigo-50 text-indigo-800',
  },
  factory: {
    label: 'Factory Surplus',
    cls: 'border-purple-200 bg-purple-50 text-purple-800',
  },
};

const DISTANCE_SOURCE_LABEL = {
  exact_coords: 'exact',
  area_estimate: 'area est.',
  distance_bucket: 'past bucket',
  unknown: 'unknown',
} as const;

export function RelayBrainPanel({
  requestId,
  initialView,
  isClosed,
  onUseSelectedSuppliers,
}: {
  requestId: string;
  initialView: RelayBrainView | null;
  isClosed: boolean;
  onUseSelectedSuppliers: (supplierIds: string[]) => void;
}) {
  const [view, setView] = useState<RelayBrainView | null>(initialView);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showExcluded, setShowExcluded] = useState(false);
  const [showConfig, setShowConfig] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedbackSavedId, setFeedbackSavedId] = useState<string | null>(null);
  const [feedbackNotes, setFeedbackNotes] = useState<Record<string, string>>({});
  const [config, setConfig] = useState<RelayBrainConfig>(
    initialView?.session?.config ?? DEFAULT_RELAYBRAIN_CONFIG,
  );
  const [isPending, startTransition] = useTransition();

  const maxWave = view?.session?.config.waveSize ?? config.waveSize;

  function handleGenerate() {
    setError(null);
    startTransition(async () => {
      const res = await generateRecommendationsAction({ requestId, config });
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setView(res.data);
      setSelectedIds([]);
      setShowConfig(false);
    });
  }

  function handleExpand() {
    setError(null);
    const targetStage =
      view?.nextStage && view.nextStage >= 2
        ? (view.nextStage as 2 | 3 | 4)
        : undefined;
    startTransition(async () => {
      const res = await expandSourcingStageAction({
        requestId,
        ...(targetStage ? { targetStage } : {}),
        config,
      });
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setView(res.data);
      setSelectedIds([]);
    });
  }

  function handleToggleSelect(supplierId: string) {
    setSelectedIds((prev) => {
      if (prev.includes(supplierId)) return prev.filter((id) => id !== supplierId);
      if (prev.length >= maxWave) {
        setError(`Select up to ${maxWave} suppliers per outreach wave.`);
        return prev;
      }
      setError(null);
      return [...prev, supplierId];
    });
  }

  function handleExclude(rec: RelayBrainRecommendationRow, excluded: boolean) {
    setError(null);
    startTransition(async () => {
      const res = await setRecommendationExcludedAction({
        recommendationId: rec.id,
        excluded,
        reason: excluded ? 'Excluded by operator' : undefined,
      });
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setView((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          recommendations: prev.recommendations.map((item) =>
            item.id === rec.id ? { ...item, excluded } : item,
          ),
        };
      });
      if (excluded) {
        setSelectedIds((prev) => prev.filter((id) => id !== rec.supplierId));
      }
    });
  }

  function handleFeedback(
    rec: RelayBrainRecommendationRow,
    feedbackType: RecommendationFeedbackType,
  ) {
    setError(null);
    const notes = feedbackNotes[rec.id]?.trim() || undefined;
    startTransition(async () => {
      const res = await submitRecommendationFeedbackAction({
        recommendationId: rec.id,
        feedbackType,
        notes,
      });
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setFeedbackSavedId(rec.id);
      setView((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          recommendations: prev.recommendations.map((item) =>
            item.id === rec.id
              ? {
                  ...item,
                  feedback: {
                    type: feedbackType,
                    ...(notes ? { notes } : {}),
                    createdAt: new Date().toISOString(),
                  },
                }
              : item,
          ),
        };
      });
      setTimeout(() => setFeedbackSavedId(null), 2500);
    });
  }

  const visibleRecs = (view?.recommendations ?? []).filter((r) =>
    showExcluded ? true : !r.excluded,
  );
  const excludedCount = (view?.recommendations ?? []).filter(
    (r) => r.excluded,
  ).length;

  return (
    <div className="rounded-xl border border-hairline bg-raised p-4 shadow-xs space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-selected text-brand">
            <Brain className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-ink">
                RelayBrain Recommendations
              </h2>
              {view?.session ? (
                <Badge variant="secondary" className="font-mono text-[10px]">
                  {STAGE_LABELS[view.session.currentStage]}
                </Badge>
              ) : null}
            </div>
            <p className="text-xs text-muted-foreground">
              Deterministic, explainable ranking (includes unverified suppliers
              flagged with 0/5 verification score).
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => setShowConfig((v) => !v)}
          >
            <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Config</span>
          </Button>
          {!isClosed ? (
            <Button
              type="button"
              size="xs"
              disabled={isPending}
              data-testid="relaybrain-find-btn"
              onClick={handleGenerate}
            >
              {isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : view?.session ? (
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>
                {view?.session ? 'Regenerate' : 'Find Best Suppliers'}
              </span>
            </Button>
          ) : null}
        </div>
      </div>

      {/* Config panel */}
      {showConfig ? (
        <div className="rounded-lg border border-hairline bg-panel p-3 space-y-3 text-xs">
          <div className="font-semibold text-ink">
            Adaptive sourcing parameters
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <Label htmlFor="rb-r1" className="text-[11px]">
                Initial radius (km)
              </Label>
              <Input
                id="rb-r1"
                type="number"
                min={1}
                max={200}
                value={config.initialRadiusKm}
                onChange={(e) =>
                  setConfig((c) => ({
                    ...c,
                    initialRadiusKm: Number(e.target.value) || 1,
                  }))
                }
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="rb-r2" className="text-[11px]">
                Expanded radius (km)
              </Label>
              <Input
                id="rb-r2"
                type="number"
                min={1}
                max={300}
                value={config.expandedRadiusKm}
                onChange={(e) =>
                  setConfig((c) => ({
                    ...c,
                    expandedRadiusKm: Number(e.target.value) || 1,
                  }))
                }
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="rb-r3" className="text-[11px]">
                Max radius (km)
              </Label>
              <Input
                id="rb-r3"
                type="number"
                min={1}
                max={500}
                value={config.maxRadiusKm}
                onChange={(e) =>
                  setConfig((c) => ({
                    ...c,
                    maxRadiusKm: Number(e.target.value) || 1,
                  }))
                }
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="rb-wave" className="text-[11px]">
                Wave size (1–5)
              </Label>
              <Input
                id="rb-wave"
                type="number"
                min={1}
                max={5}
                value={config.waveSize}
                onChange={(e) =>
                  setConfig((c) => ({
                    ...c,
                    waveSize: Math.min(5, Math.max(1, Number(e.target.value) || 1)),
                  }))
                }
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="rb-wait" className="text-[11px]">
                Wait interval (min)
              </Label>
              <Input
                id="rb-wait"
                type="number"
                min={5}
                max={1440}
                value={config.responseWaitMinutes}
                onChange={(e) =>
                  setConfig((c) => ({
                    ...c,
                    responseWaitMinutes: Number(e.target.value) || 5,
                  }))
                }
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="rb-stages" className="text-[11px]">
                Max stages (1–4)
              </Label>
              <Input
                id="rb-stages"
                type="number"
                min={1}
                max={4}
                value={config.maxStages}
                onChange={(e) =>
                  setConfig((c) => ({
                    ...c,
                    maxStages: Math.min(4, Math.max(1, Number(e.target.value) || 1)),
                  }))
                }
                className="h-8 text-xs"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => setConfig(DEFAULT_RELAYBRAIN_CONFIG)}
            >
              Reset defaults
            </Button>
            {!isClosed ? (
              <Button
                type="button"
                size="xs"
                disabled={isPending}
                onClick={handleGenerate}
              >
                Apply &amp; rank
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}

      {error ? (
        <Alert variant="destructive">
          <AlertTriangle className="h-4 w-4" aria-hidden="true" />
          <AlertDescription className="text-xs">{error}</AlertDescription>
        </Alert>
      ) : null}

      {/* Adaptive stage progress strip */}
      {view?.session ? (
        <div className="space-y-2">
          {view.escalationDue && !isClosed && view.canExpandStage && view.nextStage ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950">
              <span>
                <strong>Adaptive escalation due:</strong> No confirmed response after{' '}
                <strong className="font-mono">{view.oldestUnansweredMinutes ?? config.responseWaitMinutes}m</strong>{' '}
                (threshold: {view.session.config.responseWaitMinutes}m).
              </span>
              <Button
                type="button"
                size="xs"
                disabled={isPending}
                onClick={handleExpand}
              >
                <Radar className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Approve Stage {view.nextStage} Expansion</span>
              </Button>
            </div>
          ) : null}

          <div className="grid grid-cols-4 gap-1.5">
            {([1, 2, 3, 4] as SourcingStage[]).map((st) => {
              const active = view.session!.currentStage === st;
              const done = view.session!.currentStage > st;
              return (
                <div
                  key={st}
                  className={`rounded-md border px-2 py-1.5 text-[10px] font-semibold ${
                    active
                      ? 'border-brand bg-selected text-brand'
                      : done
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : 'border-hairline bg-panel text-muted-foreground'
                  }`}
                >
                  S{st}:{' '}
                  {st === 1
                    ? 'Initial'
                    : st === 2
                      ? 'Expand'
                      : st === 3
                        ? 'Region'
                        : 'Alt'}
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>
              Radius: <strong className="text-ink">{view.session.currentRadiusKm} km</strong>
              {' · '}Contacted: <strong className="text-ink">{view.contactedSupplierCount}</strong>
              {' · '}Awaiting: <strong className="text-ink">{view.unansweredCount}</strong>
            </span>
            {!isClosed && view.canExpandStage && view.nextStage ? (
              <Button
                type="button"
                variant="outline"
                size="xs"
                disabled={isPending}
                data-testid="relaybrain-expand-btn"
                onClick={handleExpand}
              >
                <Radar className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {view.nextStage === 4
                    ? 'Explore alternatives (Stage 4)'
                    : `Expand Sourcing Radius (Stage ${view.nextStage})`}
                </span>
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Empty / initial state */}
      {!view?.session ? (
        <div className="rounded-lg border border-dashed border-hairline bg-panel px-4 py-6 text-center text-xs text-muted-foreground">
          Click <strong className="text-ink">Find Best Suppliers</strong> to score
          and rank eligible suppliers with transparent explanations.
        </div>
      ) : visibleRecs.length === 0 ? (
        <div className="rounded-lg border border-dashed border-hairline bg-panel px-4 py-6 text-center text-xs text-muted-foreground space-y-2">
          <p>No uncontacted suppliers matched in Stage {view.session.currentStage}.</p>
          {!isClosed && view.canExpandStage ? (
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={isPending}
              onClick={handleExpand}
            >
              Expand to Stage {view.nextStage}
            </Button>
          ) : null}
        </div>
      ) : (
        <div className="space-y-3">
          {visibleRecs.map((rec) => {
            const isSelected = selectedIds.includes(rec.supplierId);
            const isExpanded = expandedId === rec.id;
            const inv = INVENTORY_BADGE[rec.inventoryFreshnessState];
            const resp = RESPONSE_STATE_LABEL[rec.responseState];

            return (
              <div
                key={rec.id}
                data-testid="relaybrain-rec-card"
                className={`rounded-lg border p-3 text-xs transition-colors ${
                  rec.excluded
                    ? 'border-hairline bg-panel opacity-60'
                    : isSelected
                      ? 'border-brand bg-selected/40'
                      : 'border-hairline bg-raised'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5">
                    {!isClosed && !rec.excluded && !rec.alreadyContacted ? (
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => handleToggleSelect(rec.supplierId)}
                        aria-label={`Select ${rec.supplierName}`}
                        className="mt-1 h-4 w-4 accent-brand"
                      />
                    ) : null}
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-bold text-ink">
                          {rec.supplierName}
                        </span>
                        <Badge
                          variant="secondary"
                          className={`border text-[10px] ${SUPPLIER_TYPE_BADGE[rec.supplierType].cls}`}
                        >
                          {SUPPLIER_TYPE_BADGE[rec.supplierType].label}
                        </Badge>
                        {rec.isSample ? <SampleBadge /> : null}
                        {rec.verified ? (
                          <Badge
                            variant="secondary"
                            className="border-emerald-200 bg-emerald-50 text-emerald-800 text-[10px]"
                          >
                            <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                            Verified
                          </Badge>
                        ) : (
                          <Badge
                            variant="secondary"
                            className="border-amber-200 bg-amber-50 text-amber-800 text-[10px]"
                          >
                            <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                            Unverified
                          </Badge>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-muted-foreground">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3 w-3" aria-hidden="true" />
                          {rec.supplierArea}
                          {rec.distanceKm !== undefined
                            ? ` · ${rec.distanceSource === 'exact_coords' ? '' : '~'}${rec.distanceKm} km (${DISTANCE_SOURCE_LABEL[rec.distanceSource]})`
                            : ' · distance unknown'}
                        </span>
                        <span className="capitalize">
                          Match: <strong className="text-ink">{rec.matchStrength}</strong>
                        </span>
                        <span className={resp.cls}>
                          {resp.label}
                          {rec.responseTimeMin !== undefined
                            ? ` (${rec.responseTimeMin}m)`
                            : ''}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="text-right">
                      <div className="font-mono text-base font-extrabold text-ink">
                        {Math.round(rec.overallScore)}
                        <span className="text-xs font-normal text-muted-foreground">
                          /100
                        </span>
                      </div>
                      <Badge className={`border text-[10px] ${inv.cls}`}>
                        {inv.label}
                      </Badge>
                    </div>
                  </div>
                </div>

                {/* Why RelayBrain recommended this supplier */}
                <div className="mt-2.5 rounded-md bg-panel px-2.5 py-2 space-y-1">
                  <div className="text-[11px] font-semibold text-ink">
                    Why RelayBrain recommended this supplier
                  </div>
                  {rec.reasons.length > 0 ? (
                    <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-slate-700">
                      {rec.reasons.map((r, i) => (
                        <li key={i}>{r}</li>
                      ))}
                    </ul>
                  ) : null}
                  {rec.weaknesses.length > 0 ? (
                    <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-amber-800">
                      {rec.weaknesses.map((w, i) => (
                        <li key={i}>{w}</li>
                      ))}
                    </ul>
                  ) : null}
                </div>

                {/* Actions row */}
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedId(isExpanded ? null : rec.id)
                    }
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-link hover:underline"
                  >
                    {isExpanded ? (
                      <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {isExpanded
                        ? 'Hide breakdown & stats'
                        : 'Score breakdown, stats & feedback'}
                    </span>
                  </button>

                  {!isClosed ? (
                    <div className="flex items-center gap-1.5">
                      {rec.excluded ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          disabled={isPending}
                          onClick={() => handleExclude(rec, false)}
                        >
                          <RotateCcw className="h-3 w-3" aria-hidden="true" />
                          <span>Restore</span>
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          disabled={isPending}
                          onClick={() => handleExclude(rec, true)}
                        >
                          <EyeOff className="h-3 w-3" aria-hidden="true" />
                          <span>Exclude</span>
                        </Button>
                      )}
                    </div>
                  ) : null}
                </div>

                {/* Expanded details: breakdown + performance + feedback */}
                {isExpanded ? (
                  <div className="mt-3 space-y-3 border-t border-hairline pt-3">
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {(
                        [
                          [
                            'Product relevance',
                            rec.scoreBreakdown.productRelevance,
                            DEFAULT_RELAYBRAIN_WEIGHTS.productRelevance,
                          ],
                          [
                            'Proximity',
                            rec.scoreBreakdown.geographicalProximity,
                            DEFAULT_RELAYBRAIN_WEIGHTS.geographicalProximity,
                          ],
                          [
                            'Reliability',
                            rec.scoreBreakdown.fulfilmentReliability,
                            DEFAULT_RELAYBRAIN_WEIGHTS.fulfilmentReliability,
                          ],
                          [
                            'Response speed',
                            rec.scoreBreakdown.responseSpeed,
                            DEFAULT_RELAYBRAIN_WEIGHTS.responseSpeed,
                          ],
                          [
                            'Inventory freshness',
                            rec.scoreBreakdown.inventoryFreshness,
                            DEFAULT_RELAYBRAIN_WEIGHTS.inventoryFreshness,
                          ],
                          [
                            'Verification',
                            rec.scoreBreakdown.verification,
                            DEFAULT_RELAYBRAIN_WEIGHTS.verification,
                          ],
                        ] as const
                      ).map(([label, score, max]) => (
                        <div key={label} className="space-y-1">
                          <div className="flex justify-between text-[11px]">
                            <span className="text-muted-foreground">{label}</span>
                            <span className="font-mono font-bold text-ink">
                              {score}/{max}
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-panel">
                            <div
                              className="h-full bg-brand"
                              style={{
                                width: `${Math.min(100, (score / max) * 100)}%`,
                              }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>

                    <SupplierPerformanceCard
                      performance={rec.performance}
                      compact
                    />

                    {/* Operator feedback */}
                    <div className="rounded-lg border border-hairline bg-panel p-2.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink">
                          <MessageSquarePlus
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                          Operator feedback
                        </span>
                        {feedbackSavedId === rec.id ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                            Saved
                          </span>
                        ) : rec.feedback ? (
                          <span className="text-[11px] text-muted-foreground">
                            Last: {FEEDBACK_LABEL[rec.feedback.type]}
                          </span>
                        ) : null}
                      </div>

                      <Input
                        type="text"
                        placeholder="Optional note (e.g. phone switched off, stocks SKF only)"
                        value={feedbackNotes[rec.id] ?? ''}
                        onChange={(e) =>
                          setFeedbackNotes((p) => ({
                            ...p,
                            [rec.id]: e.target.value,
                          }))
                        }
                        className="h-8 text-xs"
                      />

                      <div className="flex flex-wrap gap-1.5">
                        {RECOMMENDATION_FEEDBACK_TYPES.map((fbType) => (
                          <button
                            key={fbType}
                            type="button"
                            disabled={isPending}
                            onClick={() => handleFeedback(rec, fbType)}
                            className="rounded-md border border-hairline bg-raised px-2 py-1 text-[10px] font-semibold text-ink hover:bg-selected hover:border-brand disabled:opacity-50"
                          >
                            {FEEDBACK_LABEL[fbType]}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })}

          {excludedCount > 0 ? (
            <button
              type="button"
              onClick={() => setShowExcluded((v) => !v)}
              className="text-xs font-medium text-muted-foreground hover:text-ink underline"
            >
              {showExcluded
                ? 'Hide excluded suppliers'
                : `Show excluded suppliers (${excludedCount})`}
            </button>
          ) : null}

          {!isClosed && selectedIds.length > 0 ? (
            <Button
              type="button"
              size="sm"
              className="w-full"
              data-testid="relaybrain-use-selected"
              onClick={() => onUseSelectedSuppliers(selectedIds)}
            >
              Proceed with {selectedIds.length} selected supplier
              {selectedIds.length === 1 ? '' : 's'} to outreach
            </Button>
          ) : null}
        </div>
      )}

      {/* Stage 4: Alternative sourcing suggestions */}
      {view?.session && view.session.currentStage >= 4 ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 space-y-2 text-xs">
          <div className="font-semibold text-amber-950">
            Exact-match sourcing exhausted — alternative candidates
          </div>
          <p className="text-amber-900">
            Substitutes are never auto-approved. Confirm technical equivalence
            with the buyer&apos;s engineer before outreach.
          </p>
          {!view.hasSufficientSpecsForAlternatives ? (
            <p className="text-amber-800">
              Request lacks part number, manufacturer, or machine reference to
              safely propose alternatives.
            </p>
          ) : view.alternatives.length === 0 ? (
            <p className="text-amber-800">
              No close catalog alternatives found.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {view.alternatives.map((alt) => (
                <li
                  key={alt.id}
                  className="rounded-md border border-amber-200 bg-white px-2.5 py-1.5"
                >
                  <span className="font-mono font-bold text-ink">
                    {alt.manufacturer} {alt.partNumber}
                  </span>{' '}
                  <span className="text-muted-foreground">
                    · {alt.description}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
