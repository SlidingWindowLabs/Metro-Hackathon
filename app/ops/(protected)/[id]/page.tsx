import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { OpsWorkspaceClient } from '@/components/ops/OpsWorkspaceClient';
import { requireOperator } from '@/server/db/session';
import { getOpsRequestDetail } from '@/server/views/ops';
import { getNightShiftView } from '@/server/services/nightshift';
import { getRelayBrainView } from '@/server/services/relaybrain';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Request workspace',
};

export default async function OpsWorkspacePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { email } = await requireOperator(`/ops/${id}`);
  const [res, rbRes, nsRes] = await Promise.all([
    getOpsRequestDetail(id),
    getRelayBrainView(id).catch(() => null),
    getNightShiftView(id).catch(() => null),
  ]);

  if (!res.ok) {
    notFound();
  }

  return (
    <OpsWorkspaceClient
      email={email}
      detail={res.data}
      initialRelayBrain={rbRes && rbRes.ok ? rbRes.data : null}
      initialNightShift={
        res.data.part.isEmergency && nsRes && nsRes.ok ? nsRes.data : null
      }
    />
  );
}
