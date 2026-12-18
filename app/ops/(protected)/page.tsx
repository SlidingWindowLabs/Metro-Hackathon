import type { Metadata } from 'next';
import { OpsQueueClient } from '@/components/ops/OpsQueueClient';
import type { OpsQueueFilters, Urgency } from '@/lib/contracts';
import { requireOperator } from '@/server/db/session';
import { getOpsQueue, getOpsRecentActivity } from '@/server/views/ops';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Queue',
};

export default async function OpsQueuePage({
  searchParams,
}: {
  searchParams: Promise<{
    status?: string;
    urgency?: string;
    sample?: string;
    q?: string;
  }>;
}) {
  const { email } = await requireOperator('/ops');
  const sp = await searchParams;

  const statusGroup =
    sp.status === 'closed' ||
    sp.status === 'needs_action' ||
    sp.status === 'all'
      ? sp.status
      : 'open';
  const urgency =
    sp.urgency === 'now' || sp.urgency === 'today' || sp.urgency === 'this_week'
      ? (sp.urgency as Urgency)
      : 'all';
  const includeSample = sp.sample !== 'false';

  const filters: OpsQueueFilters = {
    statusGroup,
    urgency,
    includeSample,
    search: sp.q ?? '',
  };

  const [rows, activity] = await Promise.all([
    getOpsQueue(filters),
    getOpsRecentActivity(8),
  ]);

  return (
    <OpsQueueClient
      email={email}
      initialRows={rows}
      initialActivity={activity}
      initialFilters={filters}
    />
  );
}
