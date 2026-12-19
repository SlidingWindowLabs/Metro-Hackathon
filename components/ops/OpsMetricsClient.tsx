'use client';

import { useRouter } from 'next/navigation';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertCircle, Download } from 'lucide-react';
import { SampleBadge } from '@/components/common/DemoBanner';
import { OpsShell } from '@/components/common/OpsShell';
import { StatusChip } from '@/components/common/StatusChip';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { MetricsSummary } from '@/lib/contracts';
import { formatIstDateTime } from '@/lib/format';
import { STRINGS } from '@/lib/strings';

export function OpsMetricsClient({
  email,
  summary,
}: {
  email?: string;
  summary: MetricsSummary;
}) {
  const router = useRouter();
  const isSmallN = summary.counts.requests < 10;

  const chartData = summary.rows
    .filter((r) => r.ttfcMin !== undefined)
    .slice(0, 8)
    .map((r) => ({
      ref: r.ref,
      firstOffer: Math.round(r.ttfcMin ?? 0),
      baseline: r.baselineMin ?? 0,
    }));

  return (
    <OpsShell email={email} liveState="live">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-[26px]">
              Metrics &amp; Evidence
            </h1>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {summary.counts.requests} requests · {summary.ttfcMin.n} with confirmed offers
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-hairline bg-raised px-3 text-xs font-medium text-ink shadow-xs">
              <Checkbox
                data-testid="metrics-sample-toggle"
                checked={summary.includeSample}
                onCheckedChange={(checked) =>
                  router.push(
                    checked
                      ? '/ops/metrics?includeSample=true'
                      : '/ops/metrics',
                  )
                }
              />
              <span>Include sample data</span>
            </label>

            <Button
              size="sm"
              nativeButton={false}
              render={
                <a
                  href={`/ops/export?type=requests&includeSample=${summary.includeSample}`}
                  data-testid="metrics-export"
                />
              }
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Export CSV</span>
            </Button>
          </div>
        </div>

        {summary.includeSample ? (
          <Alert>
            <AlertDescription className="text-xs font-medium">
              Sample data is included in this view. Exclude sample data for live
              evidence claims.
            </AlertDescription>
          </Alert>
        ) : null}

        {isSmallN ? (
          <Alert className="border-amber-200 bg-amber-50/70">
            <AlertCircle className="h-4 w-4 text-amber-700" aria-hidden="true" />
            <AlertDescription className="text-xs font-medium text-amber-950">
              {STRINGS.metrics.smallN}
            </AlertDescription>
          </Alert>
        ) : null}

        {/* Summary Metric Strip */}
        <div className="grid grid-cols-2 divide-y divide-hairline rounded-xl border border-hairline bg-raised shadow-xs lg:grid-cols-5 lg:divide-x lg:divide-y-0">
          <div data-testid="metrics-card" className="p-4 sm:p-5">
            <div className="text-xs font-medium text-muted-foreground">
              Requests
            </div>
            <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-ink">
              {summary.counts.requests}
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              n = {summary.counts.requests}
            </div>
          </div>

          <div data-testid="metrics-card" className="p-4 sm:p-5">
            <div className="text-xs font-medium text-muted-foreground">
              First Confirmed Offer
            </div>
            <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-ink">
              {summary.ttfcMin.median !== undefined
                ? `${Math.round(summary.ttfcMin.median)} min`
                : '—'}
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              median · n = {summary.ttfcMin.n}
            </div>
          </div>

          <div data-testid="metrics-card" className="p-4 sm:p-5">
            <div className="text-xs font-medium text-muted-foreground">
              On Time
            </div>
            <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-ink">
              {summary.fulfilment.onTime} of {summary.fulfilment.total}
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              {isSmallN
                ? 'Counts only'
                : `${Math.round((summary.fulfilment.onTime / Math.max(1, summary.fulfilment.total)) * 100)}%`}
            </div>
          </div>

          <div data-testid="metrics-card" className="p-4 sm:p-5">
            <div className="text-xs font-medium text-muted-foreground">
              Confirmation Accuracy
            </div>
            <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-ink">
              {summary.confirmationAccuracy.matched} of{' '}
              {summary.confirmationAccuracy.checked}
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              Physical checks matched
            </div>
          </div>

          <div data-testid="metrics-card" className="p-4 sm:p-5">
            <div className="text-xs font-medium text-muted-foreground">
              Technical Acceptance
            </div>
            <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-ink">
              {summary.technicalAcceptance.fitted} of{' '}
              {summary.technicalAcceptance.received}
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              Fitted after receipt
            </div>
          </div>
        </div>

        {/* Chart */}
        {chartData.length > 0 ? (
          <Card className="py-0">
            <CardContent className="p-5 space-y-3">
              <div>
                <h2 className="font-display text-base font-bold text-ink">
                  First Confirmed Offer vs Buyer&apos;s Usual Time (min)
                </h2>
                <p className="text-xs text-muted-foreground">
                  Comparison across recent requests with confirmed offers
                </p>
              </div>
              <div className="h-60 w-full rounded-lg border border-hairline bg-panel/60 p-3">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="var(--color-hairline)"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="ref"
                      tick={{ fill: 'var(--color-muted-ink)', fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fill: 'var(--color-muted-ink)', fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        background: 'var(--color-raised)',
                        color: 'var(--color-ink)',
                        borderColor: 'var(--color-hairline)',
                        borderRadius: 8,
                        fontSize: 12,
                      }}
                    />
                    <Legend />
                    <Bar
                      dataKey="firstOffer"
                      name="First confirmed offer (min)"
                      fill="var(--color-chart-1)"
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="baseline"
                      name="Buyer usual time (min)"
                      fill="var(--color-steel-5)"
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>
        ) : null}

        {/* Per-request table */}
        <Card className="py-0">
          <CardContent className="p-5">
            <h2 className="font-display text-lg font-bold text-ink">
              Per-request evidence
            </h2>
            {summary.rows.length === 0 ? (
              <p className="mt-2 text-xs text-muted-foreground">
                No requests yet.
              </p>
            ) : (
              <div className="mt-3">
                <Table>
                  <caption className="visually-hidden">
                    Per-request timing evidence
                  </caption>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Ref
                      </TableHead>
                      <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Created
                      </TableHead>
                      <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Status
                      </TableHead>
                      <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        First offer
                      </TableHead>
                      <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Usual time
                      </TableHead>
                      <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        On time
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {summary.rows.map((r) => (
                      <TableRow key={r.ref} data-testid="metrics-row">
                        <TableCell className="font-mono text-xs font-bold">
                          {r.ref} {r.isSample ? <SampleBadge /> : null}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {formatIstDateTime(r.createdAt)}
                        </TableCell>
                        <TableCell>
                          <StatusChip status={r.status} audience="operator" />
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {r.ttfcMin !== undefined
                            ? `${Math.round(r.ttfcMin)} min`
                            : '—'}
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {r.baselineMin !== undefined
                            ? `${r.baselineMin} min`
                            : '—'}
                        </TableCell>
                        <TableCell className="text-xs">
                          {r.onTime === undefined
                            ? '—'
                            : r.onTime
                              ? 'Yes'
                              : 'No'}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Supplier response table */}
        <Card className="py-0">
          <CardContent className="p-5">
            <h2 className="font-display text-lg font-bold text-ink">
              Supplier response
            </h2>
            {summary.suppliers.length === 0 ? (
              <p className="mt-2 text-xs text-muted-foreground">
                No supplier responses yet.
              </p>
            ) : (
              <div className="mt-3">
                <Table>
                  <caption className="visually-hidden">
                    Supplier response performance
                  </caption>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Supplier
                      </TableHead>
                      <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Sent
                      </TableHead>
                      <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Confirmed
                      </TableHead>
                      <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Avg response
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {summary.suppliers.map((s) => (
                      <TableRow key={s.supplierId} data-testid="metrics-supplier-row">
                        <TableCell className="font-semibold text-ink">
                          {s.name}
                        </TableCell>
                        <TableCell className="font-mono text-xs">{s.sent}</TableCell>
                        <TableCell className="font-mono text-xs">
                          {s.confirmed}
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {s.avgResponseMin !== undefined
                            ? `${Math.round(s.avgResponseMin)} min`
                            : '—'}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="py-0">
          <CardContent className="p-4 text-xs text-muted-foreground">
            <strong className="text-ink">Definitions:</strong> Time to first
            confirmed offer (TTFC) measures request creation to first confirmed
            offer. Confirmation accuracy counts physical pickup checks that
            matched. Technical acceptance counts parts marked fitted out of
            received parts.
          </CardContent>
        </Card>
      </div>
    </OpsShell>
  );
}
