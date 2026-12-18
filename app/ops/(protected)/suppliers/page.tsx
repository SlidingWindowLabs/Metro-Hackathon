import type { Metadata } from 'next';
import { OpsSuppliersClient } from '@/components/ops/OpsSuppliersClient';
import { requireOperator } from '@/server/db/session';
import { getOpsSuppliersDirectory } from '@/server/views/ops';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Suppliers',
};

export default async function OpsSuppliersPage() {
  const { email } = await requireOperator('/ops/suppliers');
  const suppliers = await getOpsSuppliersDirectory();

  return <OpsSuppliersClient email={email} initialSuppliers={suppliers} />;
}
