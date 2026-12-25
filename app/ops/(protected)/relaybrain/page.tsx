import type { Metadata } from 'next';
import { OpsRelayBrainClient } from '@/components/ops/OpsRelayBrainClient';
import { requireOperator } from '@/server/db/session';
import { getRelayBrainHubSummary } from '@/server/services/relaybrain';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'RelayBrain Intelligence',
};

export default async function OpsRelayBrainPage({
  searchParams,
}: {
  searchParams: Promise<{ request?: string }>;
}) {
  const { email } = await requireOperator('/ops/relaybrain');
  const { request } = await searchParams;
  const summary = await getRelayBrainHubSummary(request);

  return (
    <OpsRelayBrainClient
      email={email}
      summary={summary}
      initialRequestId={request ?? summary.activeRequests[0]?.id}
    />
  );
}
