import type { Metadata } from 'next';
import { OpsReserveClient } from '@/components/ops/OpsReserveClient';
import type { ReserveDashboardView } from '@/lib/contracts';
import { requireOperator } from '@/server/db/session';
import { getReserveDashboardView } from '@/server/services/relayreserve';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'RelayReserve',
};

const emptyFallback: ReserveDashboardView = {
  summary: {
    warehouseCount: 0,
    totalSkus: 0,
    lowStockCount: 0,
    criticalStockCount: 0,
    outOfStockCount: 0,
    activeAlertsCount: 0,
    pendingApprovalPosCount: 0,
    openOrdersCount: 0,
  },
  warehouses: [],
  inventory: [],
  alerts: [],
  orders: [],
  movements: [],
  eligibleSuppliers: [],
  auditLogs: [],
  receipts: [],
};

export default async function OpsReservePage() {
  const { email } = await requireOperator('/ops/reserve');
  const res = await getReserveDashboardView();

  return (
    <OpsReserveClient
      email={email}
      initialData={res.ok ? res.data : emptyFallback}
      initialError={res.ok ? undefined : res.message}
    />
  );
}
