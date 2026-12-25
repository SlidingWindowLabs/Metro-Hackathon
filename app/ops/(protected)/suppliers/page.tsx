import type { Metadata } from 'next';
import { OpsSuppliersClient } from '@/components/ops/OpsSuppliersClient';
import { requireOperator } from '@/server/db/session';
import { getOpsSuppliersDirectory } from '@/server/views/ops';
import { getSupplierPerformanceById } from '@/server/services/relaybrain';
import type { SupplierPerformanceSummary } from '@/lib/contracts';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Suppliers',
};

export default async function OpsSuppliersPage() {
  const { email } = await requireOperator('/ops/suppliers');
  const suppliers = await getOpsSuppliersDirectory();
  const perfMap = await getSupplierPerformanceById(
    suppliers.map((s) => s.id),
  ).catch(() => new Map<string, SupplierPerformanceSummary>());
  const performanceById: Record<string, SupplierPerformanceSummary> =
    Object.fromEntries(perfMap.entries());

  return (
    <OpsSuppliersClient
      email={email}
      initialSuppliers={suppliers}
      performanceById={performanceById}
    />
  );
}
