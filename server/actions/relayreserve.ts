'use server';

import {
  RESERVE_ROLES,
  type InventoryMovementRecord,
  type ReplenishmentOrder,
  type ReserveDashboardFilters,
  type ReserveDashboardView,
  type ReserveRole,
  type Result,
  type StockMonitorRunResult,
  type WarehouseInventoryItem,
  type WarehouseLocation,
} from '@/lib/contracts';
import { guarded } from '@/server/actions/_wrap';
import { operatorOrForbidden } from '@/server/db/session';
import {
  approvePurchaseOrder,
  createInventoryItem,
  createWarehouseLocation,
  finalizePurchaseOrderSupplier,
  getReserveDashboardView,
  recordStockMovement,
  rejectPurchaseOrder,
  runStockMonitoringSweep,
  submitPurchaseOrderToSuppliers,
  syncPurchaseOrderSupplierResponses,
  updateDraftPurchaseOrder,
  updateInventoryItem,
  verifyPurchaseOrderReceipt,
} from '@/server/services/relayreserve';

async function resolveReserveRole(
  auth: Extract<Awaited<ReturnType<typeof operatorOrForbidden>>, { ok: true }>,
): Promise<ReserveRole> {
  const { data } = await auth.supabase.auth.getClaims();
  const rawRole = data?.claims?.app_metadata?.reserve_role;
  if (
    typeof rawRole === 'string' &&
    (RESERVE_ROLES as readonly string[]).includes(rawRole)
  ) {
    return rawRole as ReserveRole;
  }
  return 'system_admin';
}

export async function getReserveDashboardAction(
  filters?: ReserveDashboardFilters,
): Promise<Result<ReserveDashboardView>> {
  return guarded('getReserveDashboard', async () => {
    const auth = await operatorOrForbidden();
    if (!auth.ok) return auth;
    return getReserveDashboardView(filters);
  });
}

export async function createWarehouseLocationAction(
  input: unknown,
): Promise<Result<WarehouseLocation>> {
  return guarded('createWarehouseLocation', async () => {
    const auth = await operatorOrForbidden();
    if (!auth.ok) return auth;
    return createWarehouseLocation(input, auth.userId);
  });
}

export async function createInventoryItemAction(
  input: unknown,
): Promise<Result<WarehouseInventoryItem>> {
  return guarded('createInventoryItem', async () => {
    const auth = await operatorOrForbidden();
    if (!auth.ok) return auth;
    return createInventoryItem(input, auth.userId);
  });
}

export async function updateInventoryItemAction(
  id: string,
  input: unknown,
): Promise<Result<WarehouseInventoryItem>> {
  return guarded('updateInventoryItem', async () => {
    const auth = await operatorOrForbidden();
    if (!auth.ok) return auth;
    return updateInventoryItem(id, input, auth.userId);
  });
}

export async function recordStockMovementAction(
  input: unknown,
): Promise<Result<WarehouseInventoryItem | InventoryMovementRecord>> {
  return guarded('recordStockMovement', async () => {
    const auth = await operatorOrForbidden();
    if (!auth.ok) return auth;
    return recordStockMovement(input, auth.userId);
  });
}

export async function runStockMonitoringSweepAction(): Promise<
  Result<StockMonitorRunResult>
> {
  return guarded('runStockMonitoringSweep', async () => {
    const auth = await operatorOrForbidden();
    if (!auth.ok) return auth;
    return runStockMonitoringSweep(auth.userId);
  });
}

export async function updateDraftPurchaseOrderAction(
  orderId: string,
  input: unknown,
): Promise<Result<ReplenishmentOrder>> {
  return guarded('updateDraftPurchaseOrder', async () => {
    const auth = await operatorOrForbidden();
    if (!auth.ok) return auth;
    const role = await resolveReserveRole(auth);
    return updateDraftPurchaseOrder(orderId, input, auth.userId, role);
  });
}

export async function approvePurchaseOrderAction(
  orderId: string,
  input: unknown = {},
): Promise<Result<ReplenishmentOrder>> {
  return guarded('approvePurchaseOrder', async () => {
    const auth = await operatorOrForbidden();
    if (!auth.ok) return auth;
    const role = await resolveReserveRole(auth);
    return approvePurchaseOrder(orderId, input, auth.userId, role);
  });
}

export async function rejectPurchaseOrderAction(
  orderId: string,
  input: unknown,
): Promise<Result<ReplenishmentOrder>> {
  return guarded('rejectPurchaseOrder', async () => {
    const auth = await operatorOrForbidden();
    if (!auth.ok) return auth;
    const role = await resolveReserveRole(auth);
    return rejectPurchaseOrder(orderId, input, auth.userId, role);
  });
}

export async function submitPurchaseOrderAction(
  orderId: string,
  input: unknown,
): Promise<Result<ReplenishmentOrder>> {
  return guarded('submitPurchaseOrder', async () => {
    const auth = await operatorOrForbidden();
    if (!auth.ok) return auth;
    const role = await resolveReserveRole(auth);
    return submitPurchaseOrderToSuppliers(orderId, input, auth.userId, role);
  });
}

export async function syncPurchaseOrderResponsesAction(
  orderId: string,
): Promise<Result<ReplenishmentOrder>> {
  return guarded('syncPurchaseOrderResponses', async () => {
    const auth = await operatorOrForbidden();
    if (!auth.ok) return auth;
    return syncPurchaseOrderSupplierResponses(orderId);
  });
}

export async function finalizePurchaseOrderSupplierAction(
  orderId: string,
  input: unknown,
): Promise<Result<ReplenishmentOrder>> {
  return guarded('finalizePurchaseOrderSupplier', async () => {
    const auth = await operatorOrForbidden();
    if (!auth.ok) return auth;
    const role = await resolveReserveRole(auth);
    return finalizePurchaseOrderSupplier(orderId, input, auth.userId, role);
  });
}

export async function verifyPurchaseOrderReceiptAction(
  orderId: string,
  input: unknown,
): Promise<Result<ReplenishmentOrder>> {
  return guarded('verifyPurchaseOrderReceipt', async () => {
    const auth = await operatorOrForbidden();
    if (!auth.ok) return auth;
    const role = await resolveReserveRole(auth);
    return verifyPurchaseOrderReceipt(orderId, input, auth.userId, role);
  });
}
