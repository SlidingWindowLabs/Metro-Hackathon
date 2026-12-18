import type { Metadata } from 'next';
import { PublicShell } from '@/components/common/PublicShell';
import { RequestForm } from '@/components/new/RequestForm';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Request an urgent part',
};

export default async function NewRequestPage({
  searchParams,
}: {
  searchParams: Promise<{
    part?: string;
    brand?: string;
    desc?: string;
    cat?: string;
  }>;
}) {
  const sp = await searchParams;
  return (
    <PublicShell desktop sidebar compact>
      <RequestForm
        initialPrefill={{
          partNumber: sp.part,
          manufacturer: sp.brand,
          partText: sp.desc,
          category: sp.cat,
        }}
      />
    </PublicShell>
  );
}
