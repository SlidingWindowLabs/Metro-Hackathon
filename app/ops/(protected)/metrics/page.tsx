import type { Metadata } from 'next';
import { OpsMetricsClient } from '@/components/ops/OpsMetricsClient';
import { requireOperator } from '@/server/db/session';
import { getMetricsSummary } from '@/server/views/metrics';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Metrics',
};

export default async function OpsMetricsPage({
  searchParams,
}: {
  searchParams: Promise<{ includeSample?: string }>;
}) {
  const { email } = await requireOperator('/ops/metrics');
  const { includeSample } = await searchParams;
  const include = includeSample === 'true';

  const res = await getMetricsSummary(include);
  if (!res.ok) {
    throw new Error(res.message);
  }

  return <OpsMetricsClient email={email} summary={res.data} />;
}
