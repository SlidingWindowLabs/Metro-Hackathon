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
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Operations / Reporting
            </p>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
              Metrics &amp; Evidence
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800">
              <input
                type="checkbox"
                data-testid="metrics-sample-toggle"
                checked={summary.includeSample}
                onChange={(e) =>
                  router.push(
                    e.target.checked
                      ? '/ops/metrics?includeSample=true'
                      : '/ops/metrics',
                  )
                }
                className="h-4 w-4 accent-[#1D4ED8]"
              />
              <span>Include sample data</span>
            </label>

            <a
              href={`/ops/export?type=requests&includeSample=${summary.includeSample}`}
              data-testid="metrics-export"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-3.5 text-xs font-semibold text-white hover:bg-[#1E40AF]"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Export CSV</span>
            </a>
          </div>
        </div>

        {summary.includeSample ? (
          <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-950">
            Sample data is included in this view. Exclude sample data for live
            evidence claims.
          </div>
        ) : null}

        {isSmallN ? (
          <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-900">
            <AlertCircle className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
            <span>{STRINGS.metrics.smallN}</span>
          </div>
        ) : null}

        {/* Summary Cards */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <div
            data-testid="metrics-card"
            className="rounded-2xl bg-[#1D4ED8] p-4 text-white shadow-xs"
          >
            <div className="text-xs font-semibold text-blue-100">Requests</div>
            <div className="mt-2 font-mono text-3xl font-extrabold">
              {summary.counts.requests}
            </div>
            <div className="mt-1 text-[11px] text-blue-100">
              n = {summary.counts.requests}
            </div>
          </div>

          <div
            data-testid="metrics-card"
            className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
          >
            <div className="text-xs font-semibold text-slate-500">
              First Confirmed Offer
            </div>
            <div className="mt-2 font-mono text-2xl font-extrabold text-slate-900">
              {summary.ttfcMin.median !== undefined
                ? `${Math.round(summary.ttfcMin.median)} min`
                : '—'}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              median · n = {summary.ttfcMin.n}
            </div>
          </div>

          <div
            data-testid="metrics-card"
            className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
          >
            <div className="text-xs font-semibold text-slate-500">On Time</div>
            <div className="mt-2 font-mono text-2xl font-extrabold text-slate-900">
              {summary.fulfilment.onTime} of {summary.fulfilment.total}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              {isSmallN
                ? 'Counts only'
                : `${Math.round((summary.fulfilment.onTime / Math.max(1, summary.fulfilment.total)) * 100)}%`}
            </div>
          </div>

          <div
            data-testid="metrics-card"
            className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
          >
            <div className="text-xs font-semibold text-slate-500">
              Confirmation Accuracy
            </div>
            <div className="mt-2 font-mono text-2xl font-extrabold text-slate-900">
              {summary.confirmationAccuracy.matched} of{' '}
              {summary.confirmationAccuracy.checked}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Physical checks matched
            </div>
          </div>

          <div
            data-testid="metrics-card"
            className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
          >
            <div className="text-xs font-semibold text-slate-500">
              Technical Acceptance
            </div>
            <div className="mt-2 font-mono text-2xl font-extrabold text-slate-900">
              {summary.technicalAcceptance.fitted} of{' '}
              {summary.technicalAcceptance.received}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Fitted after receipt
            </div>
          </div>
        </div>

        {/* Chart */}
        {chartData.length > 0 ? (
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="text-sm font-bold text-slate-900">
              First Confirmed Offer vs Buyer&apos;s Usual Time (min)
            </h2>
            <div className="mt-4 h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="ref" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Bar
                    dataKey="firstOffer"
                    name="First confirmed offer (min)"
                    fill="#1D4ED8"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="baseline"
                    name="Buyer usual time (min)"
                    fill="#94A3B8"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
        ) : null}

        {/* Per-request table */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="text-sm font-bold text-slate-900">
            Per-request evidence
          </h2>
          {summary.rows.length === 0 ? (
            <p className="mt-2 text-xs text-slate-500">No requests yet.</p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <caption className="visually-hidden">
                  Per-request timing evidence
                </caption>
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <th scope="col" className="py-2 pr-3">
                      Ref
                    </th>
                    <th scope="col" className="py-2 pr-3">
                      Created
                    </th>
                    <th scope="col" className="py-2 pr-3">
                      Status
                    </th>
                    <th scope="col" className="py-2 pr-3">
                      First offer
                    </th>
                    <th scope="col" className="py-2 pr-3">
                      Usual time
                    </th>
                    <th scope="col" className="py-2">
                      On time
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {summary.rows.map((r) => (
                    <tr key={r.ref} data-testid="metrics-row">
                      <td className="py-2.5 pr-3 font-mono text-xs font-bold">
                        {r.ref} {r.isSample ? <SampleBadge /> : null}
                      </td>
                      <td className="py-2.5 pr-3 text-xs text-slate-600">
                        {formatIstDateTime(r.createdAt)}
                      </td>
                      <td className="py-2.5 pr-3">
                        <StatusChip status={r.status} audience="operator" />
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-xs">
                        {r.ttfcMin !== undefined
                          ? `${Math.round(r.ttfcMin)} min`
                          : '—'}
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-xs">
                        {r.baselineMin !== undefined
                          ? `${r.baselineMin} min`
                          : '—'}
                      </td>
                      <td className="py-2.5 text-xs">
                        {r.onTime === undefined ? '—' : r.onTime ? 'Yes' : 'No'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Supplier response table */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="text-sm font-bold text-slate-900">
            Supplier response
          </h2>
          {summary.suppliers.length === 0 ? (
            <p className="mt-2 text-xs text-slate-500">
              No supplier responses yet.
            </p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <caption className="visually-hidden">
                  Supplier response performance
                </caption>
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <th scope="col" className="py-2 pr-3">
                      Supplier
                    </th>
                    <th scope="col" className="py-2 pr-3">
                      Sent
                    </th>
                    <th scope="col" className="py-2 pr-3">
                      Confirmed
                    </th>
                    <th scope="col" className="py-2">
                      Avg response
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {summary.suppliers.map((s) => (
                    <tr key={s.supplierId} data-testid="metrics-supplier-row">
                      <td className="py-2.5 pr-3 font-semibold text-slate-900">
                        {s.name}
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-xs">{s.sent}</td>
                      <td className="py-2.5 pr-3 font-mono text-xs">
                        {s.confirmed}
                      </td>
                      <td className="py-2.5 font-mono text-xs">
                        {s.avgResponseMin !== undefined
                          ? `${Math.round(s.avgResponseMin)} min`
                          : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-600">
          <strong className="text-slate-800">Definitions:</strong> Time to first
          confirmed offer (TTFC) measures request creation to first confirmed
          offer. Confirmation accuracy counts physical pickup checks that matched.
          Technical acceptance counts parts marked fitted out of received parts.
        </section>
      </div>
    </OpsShell>
  );
}
