import type { Metadata } from 'next';
import { OpsDispatchClient } from '@/components/ops/OpsDispatchClient';
import { requireOperator } from '@/server/db/session';
import { getOpsDispatchQueue } from '@/server/views/ops';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Dispatch',
};

export default async function OpsDispatchPage() {
  const { email } = await requireOperator('/ops/dispatch');
  const rows = await getOpsDispatchQueue();

  return <OpsDispatchClient email={email} initialRows={rows} />;
}
