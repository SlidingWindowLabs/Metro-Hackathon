'use client';

import type { SupplierPerformanceSummary } from '@/lib/contracts';
import { formatIstDateTime } from '@/lib/format';

export function SupplierPerformanceCard({
  performance,
  compact = false,
}: {
  performance: SupplierPerformanceSummary;
  compact?: boolean;
}) {
  if (performance.insufficientHistory) {
    return (
      <div className="rounded-lg border border-dashed border-hairline bg-panel px-3 py-2 text-xs text-muted-foreground">
        <span className="font-semibold text-ink">Insufficient historical data.</span>{' '}
        {performance.totalRequestsReceived > 0
          ? `${performance.totalRequestsReceived} quote request${performance.totalRequestsReceived === 1 ? '' : 's'} logged so far.`
          : 'No prior quote requests recorded for this supplier.'}
      </div>
    );
  }

  const items: Array<{ label: string; value: string }> = [
    {
      label: 'Requests received',
      value: String(performance.totalRequestsReceived),
    },
    {
      label: 'Response rate',
      value:
        performance.responseRatePct !== undefined
          ? `${performance.responseRatePct}%`
          : '—',
    },
    {
      label: 'Avg response',
      value:
        performance.avgResponseMin !== undefined
          ? `${Math.round(performance.avgResponseMin)} min`
          : '—',
    },
    {
      label: 'Fulfilment rate',
      value:
        performance.fulfilmentSuccessRatePct !== undefined
          ? `${performance.fulfilmentSuccessRatePct}%`
          : 'Insufficient data',
    },
    {
      label: 'Cancellation / mismatch',
      value:
        performance.cancellationRatePct !== undefined
          ? `${performance.cancellationRatePct}%`
          : 'Insufficient data',
    },
    {
      label: 'Stock accuracy',
      value:
        performance.stockAccuracyPct !== undefined
          ? `${performance.stockAccuracyPct}% (${performance.physicalChecksMatched}/${performance.physicalChecksTotal})`
          : 'Insufficient data',
    },
  ];

  return (
    <div className="rounded-lg border border-hairline bg-panel p-3 space-y-2">
      <div
        className={`grid gap-2 ${
          compact ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-6'
        }`}
      >
        {items.map((item) => (
          <div key={item.label} className="rounded-md bg-raised px-2.5 py-2 border border-hairline">
            <div className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
              {item.label}
            </div>
            <div className="mt-0.5 font-mono text-xs font-bold text-ink">
              {item.value}
            </div>
          </div>
        ))}
      </div>
      {performance.lastActivityAt ? (
        <div className="text-[11px] text-muted-foreground">
          Last activity: {formatIstDateTime(performance.lastActivityAt)} IST
        </div>
      ) : null}
    </div>
  );
}
