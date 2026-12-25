'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Brain,
  CheckCircle2,
  Database,
  Factory,
  Gauge,
  Layers,
  Radar,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { SampleBadge } from '@/components/common/DemoBanner';
import { OpsShell } from '@/components/common/OpsShell';
import { StatusChip } from '@/components/common/StatusChip';
import { RelayBrainPanel } from '@/components/ops/RelayBrainPanel';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { DEFAULT_RELAYBRAIN_WEIGHTS } from '@/lib/relaybrain-config';
import type { RelayBrainHubSummary } from '@/server/services/relaybrain';

const TYPE_LABEL = {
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
} as const;

export function OpsRelayBrainClient({
  email,
  summary,
  initialRequestId,
}: {
  email?: string;
  summary: RelayBrainHubSummary;
  initialRequestId?: string;
}) {
  const router = useRouter();
  const [typeFilter, setTypeFilter] = useState<
    'all' | 'dealer' | 'repair_shop' | 'factory'
  >('all');

  const selectedRequest = useMemo(
    () =>
      summary.activeRequests.find((r) => r.id === initialRequestId) ??
      summary.activeRequests[0],
    [summary.activeRequests, initialRequestId],
  );

  const filteredSuppliers = useMemo(
    () =>
      summary.suppliers.filter((s) =>
        typeFilter === 'all' ? true : s.type === typeFilter,
      ),
    [summary.suppliers, typeFilter],
  );

  const accuracyPct =
    summary.networkStats.physicalChecksTotal > 0
      ? Math.round(
          (summary.networkStats.physicalChecksMatched /
            summary.networkStats.physicalChecksTotal) *
            100,
        )
      : undefined;

  const banditPct = Math.min(
    100,
    Math.round(
      (summary.networkStats.resolvedOutcomesCount /
        summary.networkStats.banditGraduationThreshold) *
        100,
    ),
  );

  return (
    <OpsShell email={email} liveState="live">
      <div className="space-y-6">
        {/* Top Heading */}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-[26px]">
                RelayBrain Routing Intelligence
              </h1>
              <Badge
                variant="secondary"
                className={
                  summary.persistenceMode === 'database'
                    ? 'border border-emerald-200 bg-emerald-50 text-emerald-800 text-[11px]'
                    : 'border border-amber-200 bg-amber-50 text-amber-800 text-[11px]'
                }
              >
                <Database className="h-3 w-3" aria-hidden="true" />
                <span>
                  {summary.persistenceMode === 'database'
                    ? 'DB Session Persistence Active'
                    : 'Live Compute Mode (0011 SQL pending)'}
                </span>
              </Badge>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Explainable 0–100 deterministic supplier discovery and 4-stage
              adaptive sourcing across Pune MIDC dealers, repair specialists,
              and factory surplus stores. Operator retains outreach approval.
            </p>
          </div>

          {selectedRequest ? (
            <Button
              variant="outline"
              size="sm"
              nativeButton={false}
              render={<Link href={`/ops/${selectedRequest.id}`} />}
            >
              <span>Open {selectedRequest.ref} Workspace</span>
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          ) : null}
        </div>

        {/* 4-Card KPI Strip */}
        <div className="grid grid-cols-2 divide-y divide-hairline rounded-xl border border-hairline bg-raised shadow-xs lg:grid-cols-4 lg:divide-x lg:divide-y-0">
          <div className="p-4 sm:p-5">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>Active Breakdowns</span>
              <Radar className="h-3.5 w-3.5 text-link" aria-hidden="true" />
            </div>
            <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-ink">
              {summary.activeRequests.length}
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              Open requests available for routing
            </div>
          </div>

          <div className="p-4 sm:p-5">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>Supply Channels</span>
              <Factory className="h-3.5 w-3.5 text-link" aria-hidden="true" />
            </div>
            <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-ink">
              {summary.suppliers.length}
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              {summary.networkStats.dealers} dealers ·{' '}
              {summary.networkStats.specialists} specialists ·{' '}
              {summary.networkStats.factorySurplus} factory surplus
            </div>
          </div>

          <div className="p-4 sm:p-5">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>Physical Check Accuracy</span>
              <CheckCircle2
                className="h-3.5 w-3.5 text-success-text"
                aria-hidden="true"
              />
            </div>
            <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-ink">
              {accuracyPct !== undefined ? `${accuracyPct}%` : '—'}
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              n = {summary.networkStats.physicalChecksMatched} of{' '}
              {summary.networkStats.physicalChecksTotal} verified items
            </div>
          </div>

          <div className="p-4 sm:p-5">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>Engine Mode &amp; LTR Gate</span>
              <Gauge className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
            </div>
            <div className="mt-2 font-mono text-lg font-bold tabular-nums text-ink">
              Deterministic v1
            </div>
            <div className="mt-1.5 space-y-1">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-panel">
                <div
                  className="h-full bg-brand"
                  style={{ width: `${banditPct}%` }}
                />
              </div>
              <div className="text-[11px] text-muted-foreground">
                {summary.networkStats.resolvedOutcomesCount}/
                {summary.networkStats.banditGraduationThreshold} real outcomes
                before Bandit/LTR
              </div>
            </div>
          </div>
        </div>

        {/* Scoring Formula & Adaptive Pipeline Explainer */}
        <div className="grid gap-4 lg:grid-cols-12">
          <Card className="py-0 lg:col-span-7">
            <CardContent className="p-4 space-y-3">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-brand" aria-hidden="true" />
                <h2 className="text-sm font-bold text-ink">
                  Explainable 100-Point Scoring Model (No Fake ML)
                </h2>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {(
                  [
                    ['Product & Brand Fit', DEFAULT_RELAYBRAIN_WEIGHTS.productRelevance, 'Exact part history, category + brand'],
                    ['Geo Proximity', DEFAULT_RELAYBRAIN_WEIGHTS.geographicalProximity, 'Haversine coords or MIDC centroid'],
                    ['Fulfilment Reliability', DEFAULT_RELAYBRAIN_WEIGHTS.fulfilmentReliability, 'Fitted outcomes + physical checks'],
                    ['Response Speed', DEFAULT_RELAYBRAIN_WEIGHTS.responseSpeed, 'Urgency-calibrated median speed'],
                    ['Inventory Freshness', DEFAULT_RELAYBRAIN_WEIGHTS.inventoryFreshness, 'Confirmed stock vs 14d/90d decay'],
                    ['Verification', DEFAULT_RELAYBRAIN_WEIGHTS.verification, '5/5 verified · 0/5 unverified (eligible)'],
                  ] as const
                ).map(([title, pts, desc]) => (
                  <div
                    key={title}
                    className="rounded-lg border border-hairline bg-panel p-2.5"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-semibold text-ink">
                        {title}
                      </span>
                      <span className="font-mono text-xs font-bold text-brand">
                        {pts}pt
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] leading-snug text-muted-foreground">
                      {desc}
                    </p>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card className="py-0 lg:col-span-5">
            <CardContent className="p-4 space-y-3">
              <div className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-brand" aria-hidden="true" />
                <h2 className="text-sm font-bold text-ink">
                  4-Stage Adaptive Escalation Policy
                </h2>
              </div>
              <ol className="space-y-2 text-xs">
                <li className="rounded-lg border border-hairline bg-panel px-3 py-2">
                  <strong className="text-ink">Stage 1 (10 km):</strong> Top
                  nearby dealers &amp; repair shops matching category/brand.
                </li>
                <li className="rounded-lg border border-hairline bg-panel px-3 py-2">
                  <strong className="text-ink">Stage 2 (25 km):</strong> Expands
                  radius after configurable wait timeout, excluding already
                  contacted shops.
                </li>
                <li className="rounded-lg border border-hairline bg-panel px-3 py-2">
                  <strong className="text-ink">Stage 3 (60 km):</strong> Unlocks{' '}
                  <strong className="text-purple-800">
                    factory surplus inventories
                  </strong>{' '}
                  and broader regional specialists.
                </li>
                <li className="rounded-lg border border-hairline bg-panel px-3 py-2">
                  <strong className="text-ink">Stage 4 (Alternatives):</strong>{' '}
                  Pg_trgm near-match substitute review requiring buyer engineer
                  sign-off.
                </li>
              </ol>
            </CardContent>
          </Card>
        </div>

        {/* Live Interactive Workbench */}
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-4">
            <div className="rounded-xl border border-hairline bg-raised p-4 shadow-xs space-y-3">
              <div>
                <h2 className="text-sm font-bold text-ink">
                  Select Breakdown Request
                </h2>
                <p className="text-xs text-muted-foreground">
                  Inspect live RelayBrain rankings and test stage escalation on
                  any active request.
                </p>
              </div>

              {summary.activeRequests.length === 0 ? (
                <p className="py-6 text-center text-xs text-muted-foreground">
                  No open requests in queue.
                </p>
              ) : (
                <div className="max-h-[560px] space-y-2 overflow-y-auto pr-1">
                  {summary.activeRequests.map((req) => {
                    const active = selectedRequest?.id === req.id;
                    return (
                      <button
                        key={req.id}
                        type="button"
                        onClick={() =>
                          router.push(`/ops/relaybrain?request=${req.id}`)
                        }
                        className={`w-full rounded-lg border p-3 text-left text-xs transition-colors ${
                          active
                            ? 'border-brand bg-selected/60 shadow-xs'
                            : 'border-hairline bg-panel hover:bg-hover'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-bold text-brand">
                            {req.ref}
                          </span>
                          <StatusChip status={req.status} />
                        </div>
                        <div className="mt-1 font-semibold text-ink line-clamp-1">
                          {req.partNumber
                            ? `${req.manufacturer ? `${req.manufacturer} ` : ''}${req.partNumber}`
                            : req.partText}
                        </div>
                        <div className="mt-0.5 text-[11px] text-muted-foreground line-clamp-1">
                          {req.partText}
                        </div>
                        <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-muted-foreground">
                          <span>{req.area}</span>
                          <span className="font-mono">
                            {req.offersConfirmed}/{req.offersSent} offers
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="space-y-4 lg:col-span-8">
            {selectedRequest ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hairline bg-raised px-4 py-3 shadow-xs text-xs">
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-brand">
                        {selectedRequest.ref}
                      </span>
                      {selectedRequest.isSample ? <SampleBadge /> : null}
                      <Badge variant="secondary" className="uppercase text-[10px]">
                        Urgency: {selectedRequest.urgency}
                      </Badge>
                      {selectedRequest.category ? (
                        <Badge variant="secondary" className="text-[10px]">
                          {selectedRequest.category}
                        </Badge>
                      ) : null}
                    </div>
                    <p className="text-muted-foreground">
                      Buyer cluster: <strong className="text-ink">{selectedRequest.area}</strong>
                      {' · '}Qty: <strong className="text-ink">{selectedRequest.quantity}</strong>
                      {' · '}{selectedRequest.partText}
                    </p>
                  </div>

                  <Button
                    size="xs"
                    nativeButton={false}
                    render={<Link href={`/ops/${selectedRequest.id}`} />}
                  >
                    <span>Go to Outreach Desk</span>
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                </div>

                <RelayBrainPanel
                  key={selectedRequest.id}
                  requestId={selectedRequest.id}
                  initialView={summary.initialRequestView}
                  isClosed={false}
                  onUseSelectedSuppliers={() => {
                    router.push(`/ops/${selectedRequest.id}`);
                  }}
                />
              </>
            ) : (
              <div className="rounded-xl border border-dashed border-hairline bg-raised p-8 text-center text-sm text-muted-foreground">
                Create or seed an open request to run RelayBrain discovery.
              </div>
            )}
          </div>
        </div>

        {/* Network Supplier Performance Leaderboard */}
        <Card className="py-0">
          <CardContent className="p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Brain className="h-4 w-4 text-brand" aria-hidden="true" />
                <div>
                  <h2 className="text-sm font-bold text-ink">
                    Network Performance &amp; Surplus Channels
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Real aggregated response speed, physical stock accuracy, and
                    fit reliability feeding RelayBrain weights.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ['all', 'All channels'],
                    ['dealer', 'Dealers'],
                    ['repair_shop', 'Specialists'],
                    ['factory', 'Factory Surplus'],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setTypeFilter(val)}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                      typeFilter === val
                        ? 'border-brand bg-selected text-brand'
                        : 'border-hairline bg-panel text-muted-foreground hover:text-ink'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <Table>
              <caption className="visually-hidden">
                RelayBrain supplier network intelligence table
              </caption>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Supplier
                  </TableHead>
                  <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Channel
                  </TableHead>
                  <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Cluster
                  </TableHead>
                  <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Responded
                  </TableHead>
                  <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Median Speed
                  </TableHead>
                  <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Stock Accuracy
                  </TableHead>
                  <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Fulfilment
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredSuppliers.map((sup) => {
                  const p = sup.performance;
                  const tBadge = TYPE_LABEL[sup.type];
                  return (
                    <TableRow key={sup.id}>
                      <TableCell className="font-medium text-ink">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span>{sup.name}</span>
                          {sup.isSample ? <SampleBadge /> : null}
                          {sup.verified ? (
                            <ShieldCheck
                              className="h-3.5 w-3.5 text-emerald-700"
                              aria-label="Verified"
                            />
                          ) : (
                            <ShieldAlert
                              className="h-3.5 w-3.5 text-amber-600"
                              aria-label="Unverified"
                            />
                          )}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {sup.brands.slice(0, 4).join(', ')}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant="secondary"
                          className={`border text-[10px] ${tBadge.cls}`}
                        >
                          {tBadge.label}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {sup.area}
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {p.totalResponded}/{p.totalRequestsReceived}
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {p.medianResponseMin !== undefined
                          ? `${Math.round(p.medianResponseMin)}m`
                          : '—'}
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {p.stockAccuracyPct !== undefined
                          ? `${p.stockAccuracyPct}% (${p.physicalChecksMatched}/${p.physicalChecksTotal})`
                          : '—'}
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {p.fulfilmentSuccessRatePct !== undefined
                          ? `${p.fulfilmentSuccessRatePct}%`
                          : p.insufficientHistory
                            ? 'Neutral (new)'
                            : '—'}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </OpsShell>
  );
}
