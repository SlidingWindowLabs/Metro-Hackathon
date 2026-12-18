import type { Metadata } from 'next';
import { PublicShell } from '@/components/common/PublicShell';
import { CatalogClient } from '@/components/catalog/CatalogClient';
import { listCatalogParts } from '@/server/services/catalog';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Spare part catalog',
};

export default async function CatalogPage() {
  const res = await listCatalogParts();
  const parts = res.ok ? res.data : [];

  return (
    <PublicShell desktop sidebar>
      <CatalogClient parts={parts} />
    </PublicShell>
  );
}
