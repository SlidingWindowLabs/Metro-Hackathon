import 'server-only';
import {
  ApprovePoSchema,
  InventoryMovementInputSchema,
  RejectPoSchema,
  SubmitPoSchema,
  UpdateDraftPoSchema,
  VerifyReceiptSchema,
  FinalizeSupplierSchema,
  WarehouseInventoryCreateSchema,
  WarehouseInventoryUpdateSchema,
  WarehouseLocationInputSchema,
  type InventoryMovementRecord,
  type ReplenishmentAlert,
  type ReplenishmentAuditLog,
  type ReplenishmentOrder,
  type ReplenishmentOrderSupplier,
  type ReplenishmentReceipt,
  type ReserveAlertSeverity,
  type ReserveAlertStatus,
  type ReserveApprovalStatus,
  type ReserveDashboardFilters,
  type ReserveDashboardSummary,
  type ReserveDashboardView,
  type ReserveEligibleSupplier,
  type ReserveMovementType,
  type ReservePoStatus,
  type ReserveRole,
  type ReserveSupplierResponseStatus,
  type ReserveSupplierSelectionStatus,
  type Result,
  type StockMonitorRunResult,
  type WarehouseInventoryItem,
  type WarehouseLocation,
} from '@/lib/contracts';
import {
  canPerformReserveAction,
  canTransitionPoStatus,
  computeAvailableStock,
  evaluateStockCondition,
  normalizeReservePartNumber,
  recommendReplenishmentSuppliers,
  type ReserveSupplierInput,
  type ReserveSupplierPerformanceInput,
  type ReserveSupplierQuoteInput,
} from '@/lib/relayreserve-logic';
import { admin } from '@/server/db/admin';
import { fail, mapDbError, ok, zodFail } from '@/server/errors';
import { recordNotification } from '@/server/services/notifications';
import { createOffers } from '@/server/services/offers';
import { loadSupplierPerformanceData } from '@/server/services/relaybrain-metrics';
import { newToken } from '@/server/tokens';

const OPEN_PO_STATUSES: readonly ReservePoStatus[] = [
  'draft_generated',
  'pending_approval',
  'approved',
  'submitted',
  'supplier_accepted',
  'partially_fulfilled',
];

const EDITABLE_PO_STATUSES: readonly ReservePoStatus[] = [
  'draft_generated',
  'pending_approval',
];

type WarehouseRow = {
  id: string;
  name: string;
  code: string;
  address: string | null;
  area: string;
  lat: number | null;
  lng: number | null;
  status: 'active' | 'inactive';
  created_at: string;
};

type InventoryRow = {
  id: string;
  warehouse_id: string;
  product_id: string | null;
  part_name: string;
  part_number: string;
  part_number_norm: string;
  manufacturer: string | null;
  category: string;
  physical_quantity: number;
  reserved_quantity: number;
  pending_demand: number;
  minimum_stock_level: number;
  reorder_quantity: number;
  lead_time_days: number;
  shelf_location: string | null;
  updated_at: string;
  created_at: string;
};

type MovementRow = {
  id: string;
  warehouse_id: string;
  inventory_id: string;
  movement_type: ReserveMovementType;
  quantity: number;
  physical_before: number;
  physical_after: number;
  reserved_before: number;
  reserved_after: number;
  reference_type: string | null;
  reference_id: string | null;
  performed_by: string | null;
  notes: string | null;
  created_at: string;
};

type AlertRow = {
  id: string;
  warehouse_id: string;
  inventory_id: string;
  available_quantity: number;
  threshold: number;
  reorder_quantity: number;
  pending_demand: number;
  severity: ReserveAlertSeverity;
  status: ReserveAlertStatus;
  stockout_risk: string | null;
  recommended_action: string | null;
  created_at: string;
  resolved_at: string | null;
};

type OrderRow = {
  id: string;
  po_ref: string;
  warehouse_id: string;
  inventory_id: string;
  alert_id: string | null;
  part_name: string;
  part_number: string;
  part_number_norm: string;
  manufacturer: string | null;
  category: string;
  available_stock_at_creation: number;
  order_quantity: number;
  received_quantity: number;
  damaged_quantity: number;
  required_delivery_date: string | null;
  estimated_unit_price_inr: number | null;
  estimated_total_inr: number | null;
  status: ReservePoStatus;
  approval_status: ReserveApprovalStatus;
  created_by: string | null;
  approved_by: string | null;
  approved_at: string | null;
  rejection_reason: string | null;
  linked_request_id: string | null;
  created_at: string;
  updated_at: string;
};

type OrderSupplierRow = {
  id: string;
  replenishment_order_id: string;
  supplier_id: string;
  recommendation_rank: number | null;
  recommendation_score: number | null;
  score_breakdown: Record<string, number> | null;
  explanation: string | null;
  is_manual_selection: boolean;
  selection_status: ReserveSupplierSelectionStatus;
  quoted_price_inr: number | null;
  estimated_delivery_days: number | null;
  supplier_response_status: ReserveSupplierResponseStatus;
  offer_id: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  supplier?: { name: string; area: string } | Array<{ name: string; area: string }> | null;
};

type ReceiptRow = {
  id: string;
  replenishment_order_id: string;
  warehouse_id: string;
  inventory_id: string;
  supplier_id: string | null;
  received_quantity: number;
  damaged_quantity: number;
  accepted_quantity: number;
  invoice_ref: string | null;
  notes: string | null;
  received_by: string | null;
  received_at: string;
};

type AuditLogRow = {
  id: string;
  replenishment_order_id: string;
  actor_id: string | null;
  actor_role: string | null;
  action: string;
  details: Record<string, unknown> | null;
  created_at: string;
};

type SupplierRow = {
  id: string;
  name: string;
  type: 'dealer' | 'repair_shop' | 'factory';
  area: string;
  categories: string[] | null;
  brands: string[] | null;
  verified_at: string | null;
  status?: string | null;
};

function mapWarehouse(row: WarehouseRow): WarehouseLocation {
  return {
    id: row.id,
    name: row.name,
    code: row.code,
    address: row.address,
    area: row.area,
    lat: row.lat,
    lng: row.lng,
    status: row.status,
    createdAt: row.created_at,
  };
}

function mapInventoryItem(row: InventoryRow): WarehouseInventoryItem {
  const availableQuantity = computeAvailableStock(
    row.physical_quantity,
    row.reserved_quantity,
  );
  const evalResult = evaluateStockCondition({
    physicalQuantity: row.physical_quantity,
    reservedQuantity: row.reserved_quantity,
    minimumStockLevel: row.minimum_stock_level,
    pendingDemand: row.pending_demand,
  });

  return {
    id: row.id,
    warehouseId: row.warehouse_id,
    productId: row.product_id,
    partName: row.part_name,
    partNumber: row.part_number,
    partNumberNorm: row.part_number_norm,
    manufacturer: row.manufacturer,
    category: row.category,
    physicalQuantity: row.physical_quantity,
    reservedQuantity: row.reserved_quantity,
    availableQuantity,
    pendingDemand: row.pending_demand,
    minimumStockLevel: row.minimum_stock_level,
    reorderQuantity: row.reorder_quantity,
    leadTimeDays: row.lead_time_days,
    shelfLocation: row.shelf_location,
    stockStatus: evalResult.status,
    updatedAt: row.updated_at,
    createdAt: row.created_at,
  };
}

function mapMovement(row: MovementRow): InventoryMovementRecord {
  return {
    id: row.id,
    warehouseId: row.warehouse_id,
    inventoryId: row.inventory_id,
    movementType: row.movement_type,
    quantity: row.quantity,
    physicalBefore: row.physical_before,
    physicalAfter: row.physical_after,
    reservedBefore: row.reserved_before,
    reservedAfter: row.reserved_after,
    referenceType: row.reference_type,
    referenceId: row.reference_id,
    performedBy: row.performed_by,
    notes: row.notes,
    createdAt: row.created_at,
  };
}

function mapAlert(row: AlertRow): ReplenishmentAlert {
  return {
    id: row.id,
    warehouseId: row.warehouse_id,
    inventoryId: row.inventory_id,
    availableQuantity: row.available_quantity,
    threshold: row.threshold,
    reorderQuantity: row.reorder_quantity,
    pendingDemand: row.pending_demand,
    severity: row.severity,
    status: row.status,
    stockoutRisk: row.stockout_risk,
    recommendedAction: row.recommended_action,
    createdAt: row.created_at,
    resolvedAt: row.resolved_at,
  };
}

function mapOrderSupplier(row: OrderSupplierRow): ReplenishmentOrderSupplier {
  const sup = Array.isArray(row.supplier) ? row.supplier[0] : row.supplier;
  return {
    id: row.id,
    replenishmentOrderId: row.replenishment_order_id,
    supplierId: row.supplier_id,
    ...(sup?.name ? { supplierName: sup.name } : {}),
    ...(sup?.area ? { supplierArea: sup.area } : {}),
    recommendationRank: row.recommendation_rank,
    recommendationScore:
      row.recommendation_score !== null ? Number(row.recommendation_score) : null,
    scoreBreakdown: row.score_breakdown ?? {},
    explanation: row.explanation,
    isManualSelection: row.is_manual_selection,
    selectionStatus: row.selection_status,
    quotedPriceInr:
      row.quoted_price_inr !== null ? Number(row.quoted_price_inr) : null,
    estimatedDeliveryDays: row.estimated_delivery_days,
    supplierResponseStatus: row.supplier_response_status,
    offerId: row.offer_id,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapOrder(
  row: OrderRow,
  suppliers?: ReplenishmentOrderSupplier[],
): ReplenishmentOrder {
  return {
    id: row.id,
    poRef: row.po_ref,
    warehouseId: row.warehouse_id,
    inventoryId: row.inventory_id,
    alertId: row.alert_id,
    partName: row.part_name,
    partNumber: row.part_number,
    partNumberNorm: row.part_number_norm,
    manufacturer: row.manufacturer,
    category: row.category,
    availableStockAtCreation: row.available_stock_at_creation,
    orderQuantity: row.order_quantity,
    receivedQuantity: row.received_quantity,
    damagedQuantity: row.damaged_quantity,
    requiredDeliveryDate: row.required_delivery_date,
    estimatedUnitPriceInr:
      row.estimated_unit_price_inr !== null
        ? Number(row.estimated_unit_price_inr)
        : null,
    estimatedTotalInr:
      row.estimated_total_inr !== null ? Number(row.estimated_total_inr) : null,
    status: row.status,
    approvalStatus: row.approval_status,
    createdBy: row.created_by,
    approvedBy: row.approved_by,
    approvedAt: row.approved_at,
    rejectionReason: row.rejection_reason,
    linkedRequestId: row.linked_request_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    ...(suppliers ? { suppliers } : {}),
  };
}

function mapReceipt(row: ReceiptRow): ReplenishmentReceipt {
  return {
    id: row.id,
    replenishmentOrderId: row.replenishment_order_id,
    warehouseId: row.warehouse_id,
    inventoryId: row.inventory_id,
    supplierId: row.supplier_id,
    receivedQuantity: row.received_quantity,
    damagedQuantity: row.damaged_quantity,
    acceptedQuantity: row.accepted_quantity,
    invoiceRef: row.invoice_ref,
    notes: row.notes,
    receivedBy: row.received_by,
    receivedAt: row.received_at,
  };
}

function mapAuditLog(row: AuditLogRow): ReplenishmentAuditLog {
  return {
    id: row.id,
    replenishmentOrderId: row.replenishment_order_id,
    actorId: row.actor_id,
    actorRole: row.actor_role,
    action: row.action,
    details: row.details ?? {},
    createdAt: row.created_at,
  };
}

async function writeAuditLog(
  orderId: string,
  actorId: string | null,
  actorRole: string | null,
  action: string,
  details: Record<string, unknown> = {},
): Promise<void> {
  await admin.from('replenishment_audit_logs' as never).insert({
    replenishment_order_id: orderId,
    actor_id: actorId,
    actor_role: actorRole,
    action,
    details,
  } as never);
}

async function loadOrderWithSuppliers(
  orderId: string,
): Promise<Result<ReplenishmentOrder>> {
  const { data: orderData, error: orderErr } = await admin
    .from('replenishment_orders' as never)
    .select('*')
    .eq('id', orderId)
    .maybeSingle();

  if (orderErr) return mapDbError(orderErr);
  if (!orderData) return fail('not_found', 'Purchase order not found');

  const { data: supData, error: supErr } = await admin
    .from('replenishment_order_suppliers' as never)
    .select('*, supplier:suppliers(name, area)')
    .eq('replenishment_order_id', orderId)
    .order('recommendation_rank', { ascending: true });

  if (supErr) return mapDbError(supErr);

  const suppliers = ((supData ?? []) as OrderSupplierRow[]).map(
    mapOrderSupplier,
  );
  return ok(mapOrder(orderData as OrderRow, suppliers));
}

function emptySummary(): ReserveDashboardSummary {
  return {
    warehouseCount: 0,
    totalSkus: 0,
    lowStockCount: 0,
    criticalStockCount: 0,
    outOfStockCount: 0,
    activeAlertsCount: 0,
    pendingApprovalPosCount: 0,
    openOrdersCount: 0,
  };
}

export async function getReserveDashboardView(
  filters?: ReserveDashboardFilters,
): Promise<Result<ReserveDashboardView>> {
  const whRes = await admin
    .from('warehouse_locations' as never)
    .select('*')
    .order('created_at', { ascending: true });

  if (whRes.error) return mapDbError(whRes.error);
  const warehouses = ((whRes.data ?? []) as WarehouseRow[]).map(mapWarehouse);

  if (warehouses.length === 0) {
    return ok({
      summary: emptySummary(),
      warehouses: [],
      inventory: [],
      alerts: [],
      orders: [],
      movements: [],
      eligibleSuppliers: [],
      auditLogs: [],
      receipts: [],
    });
  }

  const [invRes, alertRes, orderRes, orderSupRes, movRes, supRes, auditRes, recRes] =
    await Promise.all([
      admin
        .from('warehouse_inventory' as never)
        .select('*')
        .order('updated_at', { ascending: false }),
      admin
        .from('replenishment_alerts' as never)
        .select('*')
        .order('created_at', { ascending: false }),
      admin
        .from('replenishment_orders' as never)
        .select('*')
        .order('created_at', { ascending: false }),
      admin
        .from('replenishment_order_suppliers' as never)
        .select('*, supplier:suppliers(name, area)')
        .order('recommendation_rank', { ascending: true }),
      admin
        .from('inventory_movements' as never)
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100),
      admin
        .from('suppliers')
        .select('id, name, type, area, categories, brands, verified_at, status')
        .eq('status', 'active')
        .order('name', { ascending: true }),
      admin
        .from('replenishment_audit_logs' as never)
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100),
      admin
        .from('replenishment_receipts' as never)
        .select('*')
        .order('received_at', { ascending: false })
        .limit(50),
    ]);

  const firstErr =
    invRes.error ??
    alertRes.error ??
    orderRes.error ??
    orderSupRes.error ??
    movRes.error ??
    supRes.error ??
    auditRes.error ??
    recRes.error;
  if (firstErr) return mapDbError(firstErr);

  const allInventory = ((invRes.data ?? []) as InventoryRow[]).map(
    mapInventoryItem,
  );
  const allAlerts = ((alertRes.data ?? []) as AlertRow[]).map(mapAlert);

  const suppliersByOrder = new Map<string, ReplenishmentOrderSupplier[]>();
  for (const row of (orderSupRes.data ?? []) as OrderSupplierRow[]) {
    const mapped = mapOrderSupplier(row);
    const list = suppliersByOrder.get(mapped.replenishmentOrderId) ?? [];
    list.push(mapped);
    suppliersByOrder.set(mapped.replenishmentOrderId, list);
  }

  const allOrders = ((orderRes.data ?? []) as OrderRow[]).map((row) =>
    mapOrder(row, suppliersByOrder.get(row.id) ?? []),
  );
  const allMovements = ((movRes.data ?? []) as MovementRow[]).map(mapMovement);
  const allAuditLogs = ((auditRes.data ?? []) as AuditLogRow[]).map(mapAuditLog);
  const allReceipts = ((recRes.data ?? []) as ReceiptRow[]).map(mapReceipt);

  const eligibleSuppliers: ReserveEligibleSupplier[] = (
    (supRes.data ?? []) as SupplierRow[]
  ).map((s) => ({
    id: s.id,
    name: s.name,
    type: s.type,
    area: s.area,
    categories: s.categories ?? [],
    brands: s.brands ?? [],
    verified: Boolean(s.verified_at),
    status: s.status ?? 'active',
  }));

  const summary: ReserveDashboardSummary = {
    warehouseCount: warehouses.length,
    totalSkus: allInventory.length,
    lowStockCount: allInventory.filter((i) => i.stockStatus === 'low_stock')
      .length,
    criticalStockCount: allInventory.filter(
      (i) => i.stockStatus === 'critical_stock',
    ).length,
    outOfStockCount: allInventory.filter(
      (i) => i.stockStatus === 'out_of_stock',
    ).length,
    activeAlertsCount: allAlerts.filter(
      (a) => a.status === 'active' || a.status === 'acknowledged',
    ).length,
    pendingApprovalPosCount: allOrders.filter(
      (o) => o.status === 'pending_approval',
    ).length,
    openOrdersCount: allOrders.filter((o) =>
      OPEN_PO_STATUSES.includes(o.status),
    ).length,
  };

  const warehouseFilter = filters?.warehouseId?.trim();
  const categoryFilter = filters?.category?.trim().toLowerCase();
  const stockStatusFilter = filters?.stockStatus;
  const searchFilter = filters?.search?.trim().toLowerCase();
  const poStatusFilter = filters?.poStatus;

  const inventory = allInventory.filter((item) => {
    if (warehouseFilter && item.warehouseId !== warehouseFilter) return false;
    if (categoryFilter && item.category.toLowerCase() !== categoryFilter) {
      return false;
    }
    if (
      stockStatusFilter &&
      stockStatusFilter !== 'all' &&
      item.stockStatus !== stockStatusFilter
    ) {
      return false;
    }
    if (searchFilter) {
      const hay = [
        item.partName,
        item.partNumber,
        item.manufacturer ?? '',
        item.category,
        item.shelfLocation ?? '',
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(searchFilter)) return false;
    }
    return true;
  });

  const alerts = allAlerts.filter((alert) => {
    if (warehouseFilter && alert.warehouseId !== warehouseFilter) return false;
    return true;
  });

  const orders = allOrders.filter((order) => {
    if (warehouseFilter && order.warehouseId !== warehouseFilter) return false;
    if (categoryFilter && order.category.toLowerCase() !== categoryFilter) {
      return false;
    }
    if (
      poStatusFilter &&
      poStatusFilter !== 'all' &&
      order.status !== poStatusFilter
    ) {
      return false;
    }
    if (searchFilter) {
      const hay = [
        order.poRef,
        order.partName,
        order.partNumber,
        order.manufacturer ?? '',
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(searchFilter)) return false;
    }
    return true;
  });

  const movements = warehouseFilter
    ? allMovements.filter((m) => m.warehouseId === warehouseFilter)
    : allMovements;

  const receipts = warehouseFilter
    ? allReceipts.filter((r) => r.warehouseId === warehouseFilter)
    : allReceipts;

  return ok({
    summary,
    warehouses,
    inventory,
    alerts,
    orders,
    movements,
    eligibleSuppliers,
    auditLogs: allAuditLogs,
    receipts,
  });
}

export async function createWarehouseLocation(
  input: unknown,
  _actorId: string,
): Promise<Result<WarehouseLocation>> {
  void _actorId;
  const parsed = WarehouseLocationInputSchema.safeParse(input);
  if (!parsed.success) return zodFail(parsed.error.issues);

  const { data, error } = await admin
    .from('warehouse_locations' as never)
    .insert({
      name: parsed.data.name,
      code: parsed.data.code,
      address: parsed.data.address ?? null,
      area: parsed.data.area,
      lat: parsed.data.lat ?? null,
      lng: parsed.data.lng ?? null,
      status: parsed.data.status,
    } as never)
    .select('*')
    .single();

  if (error || !data) {
    return mapDbError(error ?? { message: 'warehouse_create_failed' });
  }
  return ok(mapWarehouse(data as WarehouseRow));
}

export async function createInventoryItem(
  input: unknown,
  actorId: string,
): Promise<Result<WarehouseInventoryItem>> {
  const parsed = WarehouseInventoryCreateSchema.safeParse(input);
  if (!parsed.success) return zodFail(parsed.error.issues);

  const partNumberNorm = normalizeReservePartNumber(parsed.data.partNumber);

  const { data, error } = await admin
    .from('warehouse_inventory' as never)
    .insert({
      warehouse_id: parsed.data.warehouseId,
      product_id: parsed.data.productId ?? null,
      part_name: parsed.data.partName,
      part_number: parsed.data.partNumber,
      part_number_norm: partNumberNorm,
      manufacturer: parsed.data.manufacturer ?? null,
      category: parsed.data.category,
      physical_quantity: parsed.data.physicalQuantity,
      reserved_quantity: parsed.data.reservedQuantity,
      pending_demand: parsed.data.pendingDemand,
      minimum_stock_level: parsed.data.minimumStockLevel,
      reorder_quantity: parsed.data.reorderQuantity,
      lead_time_days: parsed.data.leadTimeDays,
      shelf_location: parsed.data.shelfLocation ?? null,
    } as never)
    .select('*')
    .single();

  if (error || !data) {
    return mapDbError(error ?? { message: 'inventory_create_failed' });
  }

  const created = data as InventoryRow;
  if (created.physical_quantity > 0) {
    const { error: movErr } = await admin
      .from('inventory_movements' as never)
      .insert({
        warehouse_id: created.warehouse_id,
        inventory_id: created.id,
        movement_type: 'stock_received',
        quantity: created.physical_quantity,
        physical_before: 0,
        physical_after: created.physical_quantity,
        reserved_before: 0,
        reserved_after: created.reserved_quantity,
        reference_type: 'initial_stock',
        reference_id: created.id,
        performed_by: actorId,
        notes: 'Initial stock entry',
      } as never);
    if (movErr) return mapDbError(movErr);
  }

  return ok(mapInventoryItem(created));
}

export async function updateInventoryItem(
  id: string,
  input: unknown,
  _actorId: string,
): Promise<Result<WarehouseInventoryItem>> {
  void _actorId;
  const parsed = WarehouseInventoryUpdateSchema.safeParse(input);
  if (!parsed.success) return zodFail(parsed.error.issues);

  const patch: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  if (parsed.data.partName !== undefined) patch.part_name = parsed.data.partName;
  if (parsed.data.manufacturer !== undefined) {
    patch.manufacturer = parsed.data.manufacturer;
  }
  if (parsed.data.category !== undefined) patch.category = parsed.data.category;
  if (parsed.data.pendingDemand !== undefined) {
    patch.pending_demand = parsed.data.pendingDemand;
  }
  if (parsed.data.minimumStockLevel !== undefined) {
    patch.minimum_stock_level = parsed.data.minimumStockLevel;
  }
  if (parsed.data.reorderQuantity !== undefined) {
    patch.reorder_quantity = parsed.data.reorderQuantity;
  }
  if (parsed.data.leadTimeDays !== undefined) {
    patch.lead_time_days = parsed.data.leadTimeDays;
  }
  if (parsed.data.shelfLocation !== undefined) {
    patch.shelf_location = parsed.data.shelfLocation;
  }

  const { data, error } = await admin
    .from('warehouse_inventory' as never)
    .update(patch as never)
    .eq('id', id)
    .select('*')
    .maybeSingle();

  if (error) return mapDbError(error);
  if (!data) return fail('not_found', 'Inventory item not found');

  return ok(mapInventoryItem(data as InventoryRow));
}

export async function recordStockMovement(
  input: unknown,
  actorId: string,
): Promise<Result<WarehouseInventoryItem>> {
  const parsed = InventoryMovementInputSchema.safeParse(input);
  if (!parsed.success) return zodFail(parsed.error.issues);

  const { error: rpcErr } = await admin.rpc(
    'record_inventory_movement' as never,
    {
      p_warehouse_id: parsed.data.warehouseId,
      p_inventory_id: parsed.data.inventoryId,
      p_movement_type: parsed.data.movementType,
      p_quantity: parsed.data.quantity,
      p_reference_type: parsed.data.referenceType ?? null,
      p_reference_id: parsed.data.referenceId ?? null,
      p_performed_by: actorId,
      p_notes: parsed.data.notes ?? null,
    } as never,
  );

  if (rpcErr) return mapDbError(rpcErr);

  const { data, error } = await admin
    .from('warehouse_inventory' as never)
    .select('*')
    .eq('id', parsed.data.inventoryId)
    .maybeSingle();

  if (error) return mapDbError(error);
  if (!data) return fail('not_found', 'Inventory item not found');

  return ok(mapInventoryItem(data as InventoryRow));
}

export async function runStockMonitoringSweep(
  actorId?: string | null,
): Promise<Result<StockMonitorRunResult>> {
  const now = new Date();
  const nowIso = now.toISOString();

  const whRes = await admin
    .from('warehouse_locations' as never)
    .select('id')
    .eq('status', 'active');
  if (whRes.error) return mapDbError(whRes.error);

  const activeWarehouseIds = ((whRes.data ?? []) as Array<{ id: string }>).map(
    (w) => w.id,
  );
  if (activeWarehouseIds.length === 0) {
    return ok({
      checkedCount: 0,
      alertsCreated: 0,
      alertsResolved: 0,
      draftsCreated: 0,
      duplicatesSkipped: 0,
      notificationsSent: 0,
      evaluatedAt: nowIso,
    });
  }

  const [invRes, alertRes, openPoRes, supRes, histOfferRes] = await Promise.all([
    admin
      .from('warehouse_inventory' as never)
      .select('*')
      .in('warehouse_id', activeWarehouseIds),
    admin
      .from('replenishment_alerts' as never)
      .select('*')
      .in('status', ['active', 'acknowledged']),
    admin
      .from('replenishment_orders' as never)
      .select('*')
      .in('status', [...OPEN_PO_STATUSES]),
    admin
      .from('suppliers')
      .select('id, name, area, categories, brands, verified_at, status')
      .eq('status', 'active'),
    admin
      .from('offers')
      .select(
        'supplier_id, unit_price_inr, part_number_confirmed, status, responded_at, request:requests!offers_request_id_fkey(part_number_norm)',
      )
      .in('status', ['confirmed', 'accepted', 'not_selected'])
      .not('unit_price_inr', 'is', null)
      .order('responded_at', { ascending: false })
      .limit(500),
  ]);

  const firstErr =
    invRes.error ??
    alertRes.error ??
    openPoRes.error ??
    supRes.error ??
    histOfferRes.error;
  if (firstErr) return mapDbError(firstErr);

  const inventoryRows = (invRes.data ?? []) as InventoryRow[];
  const activeAlerts = (alertRes.data ?? []) as AlertRow[];
  const openOrders = (openPoRes.data ?? []) as OrderRow[];
  const activeSuppliers = (supRes.data ?? []) as SupplierRow[];

  const supplierIds = activeSuppliers.map((s) => s.id);
  const { performanceMap } = await loadSupplierPerformanceData(supplierIds);

  const performanceBySupplier: Record<string, ReserveSupplierPerformanceInput> =
    {};
  for (const [id, perf] of performanceMap.entries()) {
    performanceBySupplier[id] = {
      fulfilmentRatePct: perf.fulfilmentSuccessRatePct,
      avgResponseMin: perf.avgResponseMin,
      insufficientHistory: perf.insufficientHistory,
    };
  }

  const suppliedPartsBySupplier = new Map<string, Set<string>>();
  const quotesByPartAndSupplier = new Map<
    string,
    Record<string, ReserveSupplierQuoteInput>
  >();

  type HistOfferRow = {
    supplier_id: string;
    unit_price_inr: number | null;
    part_number_confirmed: string | null;
    request:
      | { part_number_norm: string | null }
      | Array<{ part_number_norm: string | null }>
      | null;
  };

  for (const row of (histOfferRes.data ?? []) as HistOfferRow[]) {
    const req = Array.isArray(row.request) ? row.request[0] : row.request;
    const norm = normalizeReservePartNumber(
      row.part_number_confirmed ?? req?.part_number_norm ?? '',
    );
    if (!norm) continue;

    const partSet = suppliedPartsBySupplier.get(row.supplier_id) ?? new Set();
    partSet.add(norm);
    suppliedPartsBySupplier.set(row.supplier_id, partSet);

    if (typeof row.unit_price_inr === 'number' && row.unit_price_inr > 0) {
      const partQuotes = quotesByPartAndSupplier.get(norm) ?? {};
      if (!partQuotes[row.supplier_id]) {
        partQuotes[row.supplier_id] = { unitPriceInr: Number(row.unit_price_inr) };
      }
      quotesByPartAndSupplier.set(norm, partQuotes);
    }
  }

  const supplierInputs: ReserveSupplierInput[] = activeSuppliers.map((s) => ({
    id: s.id,
    name: s.name,
    area: s.area,
    status: s.status ?? 'active',
    categories: s.categories ?? [],
    brands: s.brands ?? [],
    suppliedPartNumbersNorm: Array.from(
      suppliedPartsBySupplier.get(s.id) ?? [],
    ),
    verifiedAt: s.verified_at,
  }));

  const alertByKey = new Map<string, AlertRow>();
  for (const alert of activeAlerts) {
    alertByKey.set(`${alert.warehouse_id}:${alert.inventory_id}`, alert);
  }

  const openOrdersByKey = new Map<string, OrderRow[]>();
  for (const order of openOrders) {
    const key = `${order.warehouse_id}:${order.inventory_id}`;
    const list = openOrdersByKey.get(key) ?? [];
    list.push(order);
    openOrdersByKey.set(key, list);
  }

  let alertsCreated = 0;
  let alertsResolved = 0;
  let draftsCreated = 0;
  let duplicatesSkipped = 0;
  let notificationsSent = 0;

  for (const item of inventoryRows) {
    const key = `${item.warehouse_id}:${item.id}`;
    const existingOpenOrders = openOrdersByKey.get(key) ?? [];
    const openOrderQuantity = existingOpenOrders.reduce(
      (sum, o) => sum + Math.max(0, o.order_quantity - o.received_quantity),
      0,
    );

    const evaluation = evaluateStockCondition({
      physicalQuantity: item.physical_quantity,
      reservedQuantity: item.reserved_quantity,
      minimumStockLevel: item.minimum_stock_level,
      pendingDemand: item.pending_demand,
      openOrderQuantity,
    });

    const existingAlert = alertByKey.get(key);

    if (evaluation.status === 'normal') {
      if (existingAlert) {
        const { error: resolveErr } = await admin
          .from('replenishment_alerts' as never)
          .update({
            status: 'resolved',
            resolved_at: nowIso,
            available_quantity: evaluation.availableStock,
          } as never)
          .eq('id', existingAlert.id);
        if (resolveErr) return mapDbError(resolveErr);
        alertsResolved += 1;
      }
      continue;
    }

    let alertId: string;
    if (existingAlert) {
      const { error: updAlertErr } = await admin
        .from('replenishment_alerts' as never)
        .update({
          available_quantity: evaluation.availableStock,
          threshold: item.minimum_stock_level,
          reorder_quantity: item.reorder_quantity,
          pending_demand: item.pending_demand,
          severity: evaluation.severity ?? 'low_stock',
          stockout_risk: evaluation.stockoutRisk,
          recommended_action: evaluation.recommendedAction,
        } as never)
        .eq('id', existingAlert.id);
      if (updAlertErr) return mapDbError(updAlertErr);
      alertId = existingAlert.id;
    } else {
      const { data: newAlert, error: insAlertErr } = await admin
        .from('replenishment_alerts' as never)
        .insert({
          warehouse_id: item.warehouse_id,
          inventory_id: item.id,
          available_quantity: evaluation.availableStock,
          threshold: item.minimum_stock_level,
          reorder_quantity: item.reorder_quantity,
          pending_demand: item.pending_demand,
          severity: evaluation.severity ?? 'low_stock',
          status: 'active',
          stockout_risk: evaluation.stockoutRisk,
          recommended_action: evaluation.recommendedAction,
        } as never)
        .select('id')
        .single();
      if (insAlertErr || !newAlert) {
        return mapDbError(insAlertErr ?? { message: 'alert_insert_failed' });
      }
      alertId = (newAlert as { id: string }).id;
      alertsCreated += 1;
    }

    if (existingOpenOrders.length > 0) {
      duplicatesSkipped += 1;
      continue;
    }

    const requiredDeliveryDate = new Date(
      now.getTime() + item.lead_time_days * 86_400_000,
    ).toISOString();

    const { data: newOrderData, error: insOrderErr } = await admin
      .from('replenishment_orders' as never)
      .insert({
        warehouse_id: item.warehouse_id,
        inventory_id: item.id,
        alert_id: alertId,
        part_name: item.part_name,
        part_number: item.part_number,
        part_number_norm: item.part_number_norm,
        manufacturer: item.manufacturer,
        category: item.category,
        available_stock_at_creation: evaluation.availableStock,
        order_quantity: item.reorder_quantity,
        required_delivery_date: requiredDeliveryDate,
        status: 'pending_approval',
        approval_status: 'pending',
        created_by: actorId ?? null,
      } as never)
      .select('*')
      .single();

    if (insOrderErr || !newOrderData) {
      return mapDbError(insOrderErr ?? { message: 'order_insert_failed' });
    }

    const createdOrder = newOrderData as OrderRow;

    const candidates = recommendReplenishmentSuppliers({
      partNumber: item.part_number,
      manufacturer: item.manufacturer,
      category: item.category,
      suppliers: supplierInputs,
      performanceBySupplier,
      quoteBySupplier: quotesByPartAndSupplier.get(item.part_number_norm),
    });

    if (candidates.length > 0) {
      const supRows = candidates.map((c) => ({
        replenishment_order_id: createdOrder.id,
        supplier_id: c.supplierId,
        recommendation_rank: c.rank,
        recommendation_score: c.score,
        score_breakdown: c.scoreBreakdown,
        explanation: c.explanation,
        is_manual_selection: false,
        selection_status: 'recommended',
        quoted_price_inr: c.quotedPriceInr ?? null,
        estimated_delivery_days: c.estimatedDeliveryDays ?? null,
        supplier_response_status: 'pending',
      }));

      const { error: supInsErr } = await admin
        .from('replenishment_order_suppliers' as never)
        .insert(supRows as never);
      if (supInsErr) return mapDbError(supInsErr);
    }

    await writeAuditLog(
      createdOrder.id,
      actorId ?? null,
      actorId ? 'system_admin' : 'system_cron',
      'AUTO_DRAFT_GENERATED',
      {
        poRef: createdOrder.po_ref,
        availableStock: evaluation.availableStock,
        orderQuantity: item.reorder_quantity,
        candidateCount: candidates.length,
      },
    );

    await recordNotification({
      recipientRole: 'operator',
      eventType: 'RESERVE_DRAFT_PO_CREATED',
      title: `Replenishment PO ${createdOrder.po_ref} pending approval`,
      body: `${item.part_name} (${item.part_number}) is ${evaluation.status.replace('_', ' ')} (${evaluation.availableStock} avail). Draft for ${item.reorder_quantity} units awaits human approval.`,
    });

    draftsCreated += 1;
    notificationsSent += 1;
  }

  return ok({
    checkedCount: inventoryRows.length,
    alertsCreated,
    alertsResolved,
    draftsCreated,
    duplicatesSkipped,
    notificationsSent,
    evaluatedAt: nowIso,
  });
}

export async function updateDraftPurchaseOrder(
  orderId: string,
  input: unknown,
  actorId: string,
  actorRole: ReserveRole,
): Promise<Result<ReplenishmentOrder>> {
  const parsed = UpdateDraftPoSchema.safeParse(input);
  if (!parsed.success) return zodFail(parsed.error.issues);

  const existingRes = await loadOrderWithSuppliers(orderId);
  if (!existingRes.ok) return existingRes;
  const order = existingRes.data;

  const perm = canPerformReserveAction(
    { userId: actorId, role: actorRole },
    'edit_draft_po',
    { createdBy: order.createdBy, status: order.status },
  );
  if (!perm.allowed) {
    return fail('forbidden', perm.reason ?? 'Not permitted');
  }

  if (!EDITABLE_PO_STATUSES.includes(order.status)) {
    return fail(
      'conflict',
      `Purchase order in status ${order.status} cannot be edited`,
    );
  }

  const nextQty = parsed.data.orderQuantity ?? order.orderQuantity;
  const nextUnitPrice =
    parsed.data.estimatedUnitPriceInr !== undefined
      ? parsed.data.estimatedUnitPriceInr
      : (order.estimatedUnitPriceInr ?? null);
  const nextTotal =
    nextUnitPrice !== null && nextUnitPrice !== undefined
      ? Math.round(nextQty * nextUnitPrice * 100) / 100
      : order.estimatedTotalInr ?? null;

  const patch: Record<string, unknown> = {
    order_quantity: nextQty,
    estimated_unit_price_inr: nextUnitPrice,
    estimated_total_inr: nextTotal,
    updated_at: new Date().toISOString(),
  };
  if (parsed.data.requiredDeliveryDate !== undefined) {
    patch.required_delivery_date = parsed.data.requiredDeliveryDate;
  }
  if (parsed.data.submitForApproval) {
    patch.status = 'pending_approval';
  }

  const { error: updErr } = await admin
    .from('replenishment_orders' as never)
    .update(patch as never)
    .eq('id', orderId);
  if (updErr) return mapDbError(updErr);

  if (parsed.data.selectedSupplierIds) {
    const selectedSet = new Set(parsed.data.selectedSupplierIds);
    const existingRows = order.suppliers ?? [];
    const existingSupIds = new Set(existingRows.map((s) => s.supplierId));

    for (const row of existingRows) {
      const nextSelection: ReserveSupplierSelectionStatus = selectedSet.has(
        row.supplierId,
      )
        ? 'selected'
        : 'removed';
      const { error: rowErr } = await admin
        .from('replenishment_order_suppliers' as never)
        .update({
          selection_status: nextSelection,
          updated_at: new Date().toISOString(),
        } as never)
        .eq('id', row.id);
      if (rowErr) return mapDbError(rowErr);
    }

    const manualIds = parsed.data.selectedSupplierIds.filter(
      (id) => !existingSupIds.has(id),
    );
    if (manualIds.length > 0) {
      const manualRows = manualIds.map((supplierId) => ({
        replenishment_order_id: orderId,
        supplier_id: supplierId,
        recommendation_rank: null,
        recommendation_score: null,
        score_breakdown: {},
        explanation: 'Manually selected by operator',
        is_manual_selection: true,
        selection_status: 'selected',
        supplier_response_status: 'pending',
      }));
      const { error: insErr } = await admin
        .from('replenishment_order_suppliers' as never)
        .insert(manualRows as never);
      if (insErr) return mapDbError(insErr);
    }
  }

  await writeAuditLog(orderId, actorId, actorRole, 'DRAFT_UPDATED', {
    orderQuantity: nextQty,
    selectedSupplierIds: parsed.data.selectedSupplierIds,
  });

  return loadOrderWithSuppliers(orderId);
}

export async function approvePurchaseOrder(
  orderId: string,
  input: unknown,
  actorId: string,
  actorRole: ReserveRole,
): Promise<Result<ReplenishmentOrder>> {
  const parsed = ApprovePoSchema.safeParse(input);
  if (!parsed.success) return zodFail(parsed.error.issues);

  const existingRes = await loadOrderWithSuppliers(orderId);
  if (!existingRes.ok) return existingRes;
  const order = existingRes.data;

  const perm = canPerformReserveAction(
    { userId: actorId, role: actorRole },
    'approve_po',
    { createdBy: order.createdBy, status: order.status },
  );
  if (!perm.allowed) {
    return fail('forbidden', perm.reason ?? 'Not permitted to approve PO');
  }

  if (!canTransitionPoStatus(order.status, 'approved')) {
    return fail(
      'conflict',
      `Cannot approve PO from status ${order.status}`,
    );
  }

  const nowIso = new Date().toISOString();
  const { error: updErr } = await admin
    .from('replenishment_orders' as never)
    .update({
      status: 'approved',
      approval_status: 'approved',
      approved_by: actorId,
      approved_at: nowIso,
      updated_at: nowIso,
    } as never)
    .eq('id', orderId);

  if (updErr) return mapDbError(updErr);

  await writeAuditLog(orderId, actorId, actorRole, 'PO_APPROVED', {
    notes: parsed.data.notes ?? null,
  });

  await recordNotification({
    recipientRole: 'operator',
    eventType: 'RESERVE_PO_APPROVED',
    title: `PO ${order.poRef} approved`,
    body: `${order.partName} × ${order.orderQuantity} approved and ready for supplier submission.`,
  });

  return loadOrderWithSuppliers(orderId);
}

export async function rejectPurchaseOrder(
  orderId: string,
  input: unknown,
  actorId: string,
  actorRole: ReserveRole,
): Promise<Result<ReplenishmentOrder>> {
  const parsed = RejectPoSchema.safeParse(input);
  if (!parsed.success) return zodFail(parsed.error.issues);

  const existingRes = await loadOrderWithSuppliers(orderId);
  if (!existingRes.ok) return existingRes;
  const order = existingRes.data;

  const perm = canPerformReserveAction(
    { userId: actorId, role: actorRole },
    'reject_po',
    { createdBy: order.createdBy, status: order.status },
  );
  if (!perm.allowed) {
    return fail('forbidden', perm.reason ?? 'Not permitted to reject PO');
  }

  if (!canTransitionPoStatus(order.status, 'rejected')) {
    return fail(
      'conflict',
      `Cannot reject PO from status ${order.status}`,
    );
  }

  const { error: updErr } = await admin
    .from('replenishment_orders' as never)
    .update({
      status: 'rejected',
      approval_status: 'rejected',
      rejection_reason: parsed.data.rejectionReason,
      updated_at: new Date().toISOString(),
    } as never)
    .eq('id', orderId);

  if (updErr) return mapDbError(updErr);

  await writeAuditLog(orderId, actorId, actorRole, 'PO_REJECTED', {
    rejectionReason: parsed.data.rejectionReason,
  });

  return loadOrderWithSuppliers(orderId);
}

export async function submitPurchaseOrderToSuppliers(
  orderId: string,
  input: unknown,
  actorId: string,
  actorRole: ReserveRole,
): Promise<Result<ReplenishmentOrder>> {
  const parsed = SubmitPoSchema.safeParse(input);
  if (!parsed.success) return zodFail(parsed.error.issues);

  const existingRes = await loadOrderWithSuppliers(orderId);
  if (!existingRes.ok) return existingRes;
  const order = existingRes.data;

  const perm = canPerformReserveAction(
    { userId: actorId, role: actorRole },
    'submit_po',
    { createdBy: order.createdBy, status: order.status },
  );
  if (!perm.allowed) {
    return fail('forbidden', perm.reason ?? 'Not permitted to submit PO');
  }

  if (order.status !== 'approved' || order.approvalStatus !== 'approved') {
    return fail(
      'forbidden',
      'Purchase order must be approved by an authorized human before submission',
    );
  }

  let linkedRequestId = order.linkedRequestId ?? null;

  if (!linkedRequestId) {
    const { data: whData, error: whErr } = await admin
      .from('warehouse_locations' as never)
      .select('id, name, area')
      .eq('id', order.warehouseId)
      .maybeSingle();

    if (whErr) return mapDbError(whErr);
    const wh = whData as { id: string; name: string; area: string } | null;
    if (!wh) return fail('not_found', 'Warehouse location not found');

    const { data: buyerData, error: buyerErr } = await admin
      .from('buyers')
      .insert({
        plant_name: wh.name.slice(0, 120),
        contact_name: 'RelayReserve Warehouse',
        phone: '9999999999',
        area: wh.area.slice(0, 80),
      })
      .select('id')
      .single();

    if (buyerErr || !buyerData) {
      return mapDbError(buyerErr ?? { message: 'buyer_create_failed' });
    }

    const neededBy =
      order.requiredDeliveryDate ??
      new Date(Date.now() + 3 * 86_400_000).toISOString();

    const { data: reqData, error: reqErr } = await admin
      .from('requests')
      .insert({
        token_hash: newToken().hash,
        buyer_id: buyerData.id,
        part_text: order.partName.slice(0, 300),
        manufacturer: order.manufacturer ?? null,
        part_number: order.partNumber,
        part_number_norm: order.partNumberNorm,
        quantity: order.orderQuantity,
        needed_by: neededBy,
        urgency: 'now',
        category: order.category,
        status: 'SOURCING',
      })
      .select('id')
      .single();

    if (reqErr || !reqData) {
      return mapDbError(reqErr ?? { message: 'request_create_failed' });
    }

    linkedRequestId = reqData.id;
  }

  const offersRes = await createOffers(linkedRequestId, parsed.data.supplierIds);
  if (!offersRes.ok) return offersRes;

  const existingSuppliersById = new Map(
    (order.suppliers ?? []).map((s) => [s.supplierId, s]),
  );

  for (const link of offersRes.data) {
    const existingSup = existingSuppliersById.get(link.supplierId);
    if (existingSup) {
      const { error: supUpdErr } = await admin
        .from('replenishment_order_suppliers' as never)
        .update({
          offer_id: link.offerId,
          supplier_response_status: 'requested',
          selection_status: 'selected',
          updated_at: new Date().toISOString(),
        } as never)
        .eq('id', existingSup.id);
      if (supUpdErr) return mapDbError(supUpdErr);
    } else {
      const { error: supInsErr } = await admin
        .from('replenishment_order_suppliers' as never)
        .insert({
          replenishment_order_id: orderId,
          supplier_id: link.supplierId,
          is_manual_selection: true,
          selection_status: 'selected',
          supplier_response_status: 'requested',
          offer_id: link.offerId,
          explanation: 'Selected at PO submission',
        } as never);
      if (supInsErr) return mapDbError(supInsErr);
    }
  }

  const { error: orderUpdErr } = await admin
    .from('replenishment_orders' as never)
    .update({
      status: 'submitted',
      linked_request_id: linkedRequestId,
      updated_at: new Date().toISOString(),
    } as never)
    .eq('id', orderId);

  if (orderUpdErr) return mapDbError(orderUpdErr);

  await writeAuditLog(
    orderId,
    actorId,
    actorRole,
    'PO_SUBMITTED_TO_SUPPLIERS',
    {
      linkedRequestId,
      supplierIds: parsed.data.supplierIds,
      offerCount: offersRes.data.length,
      notes: parsed.data.notes ?? null,
    },
  );

  return loadOrderWithSuppliers(orderId);
}

export async function syncPurchaseOrderSupplierResponses(
  orderId: string,
): Promise<Result<ReplenishmentOrder>> {
  const existingRes = await loadOrderWithSuppliers(orderId);
  if (!existingRes.ok) return existingRes;
  const order = existingRes.data;

  const orderSuppliers = order.suppliers ?? [];
  const offerIds = orderSuppliers
    .map((s) => s.offerId)
    .filter((id): id is string => Boolean(id));

  if (offerIds.length === 0) {
    return ok(order);
  }

  const { data: offerRows, error: offerErr } = await admin
    .from('offers')
    .select('id, status, unit_price_inr')
    .in('id', offerIds);

  if (offerErr) return mapDbError(offerErr);

  const offerMap = new Map(
    (offerRows ?? []).map((o) => [o.id, o]),
  );

  let anyAccepted = false;
  let linkedCount = 0;
  let declinedCount = 0;

  for (const sup of orderSuppliers) {
    if (!sup.offerId) continue;
    const offer = offerMap.get(sup.offerId);
    if (!offer) continue;
    linkedCount += 1;

    let nextResp: ReserveSupplierResponseStatus = sup.supplierResponseStatus;
    if (offer.status === 'confirmed') nextResp = 'quoted';
    else if (offer.status === 'declined') nextResp = 'declined';
    else if (offer.status === 'accepted') nextResp = 'accepted';

    if (nextResp === 'accepted') anyAccepted = true;
    if (nextResp === 'declined') declinedCount += 1;

    const nextPrice =
      offer.unit_price_inr !== null && offer.unit_price_inr !== undefined
        ? Number(offer.unit_price_inr)
        : sup.quotedPriceInr ?? null;

    if (
      nextResp !== sup.supplierResponseStatus ||
      nextPrice !== sup.quotedPriceInr
    ) {
      const { error: updSupErr } = await admin
        .from('replenishment_order_suppliers' as never)
        .update({
          supplier_response_status: nextResp,
          quoted_price_inr: nextPrice,
          updated_at: new Date().toISOString(),
        } as never)
        .eq('id', sup.id);
      if (updSupErr) return mapDbError(updSupErr);
    }
  }

  let nextOrderStatus: ReservePoStatus | null = null;
  if (anyAccepted && canTransitionPoStatus(order.status, 'supplier_accepted')) {
    nextOrderStatus = 'supplier_accepted';
  } else if (
    linkedCount > 0 &&
    declinedCount === linkedCount &&
    canTransitionPoStatus(order.status, 'supplier_declined')
  ) {
    nextOrderStatus = 'supplier_declined';
  }

  if (nextOrderStatus && nextOrderStatus !== order.status) {
    const { error: updOrdErr } = await admin
      .from('replenishment_orders' as never)
      .update({
        status: nextOrderStatus,
        updated_at: new Date().toISOString(),
      } as never)
      .eq('id', orderId);
    if (updOrdErr) return mapDbError(updOrdErr);
  }

  return loadOrderWithSuppliers(orderId);
}

export async function finalizePurchaseOrderSupplier(
  orderId: string,
  input: unknown,
  actorId: string,
  actorRole: ReserveRole,
): Promise<Result<ReplenishmentOrder>> {
  const parsed = FinalizeSupplierSchema.safeParse(input);
  if (!parsed.success) return zodFail(parsed.error.issues);

  const existingRes = await loadOrderWithSuppliers(orderId);
  if (!existingRes.ok) return existingRes;
  const order = existingRes.data;

  const perm = canPerformReserveAction(
    { userId: actorId, role: actorRole },
    'submit_po',
    { createdBy: order.createdBy, status: order.status },
  );
  if (!perm.allowed) {
    return fail('forbidden', perm.reason ?? 'Not permitted');
  }

  if (
    order.status !== 'supplier_accepted' &&
    !canTransitionPoStatus(order.status, 'supplier_accepted')
  ) {
    return fail(
      'conflict',
      `Cannot finalize supplier from status ${order.status}`,
    );
  }

  const targetSup = (order.suppliers ?? []).find(
    (s) => s.supplierId === parsed.data.supplierId,
  );
  if (!targetSup) {
    return fail('not_found', 'Supplier is not associated with this PO');
  }

  const unitPrice =
    parsed.data.quotedPriceInr !== undefined
      ? parsed.data.quotedPriceInr
      : (targetSup.quotedPriceInr ?? order.estimatedUnitPriceInr ?? null);

  const { error: supUpdErr } = await admin
    .from('replenishment_order_suppliers' as never)
    .update({
      selection_status: 'finalized',
      supplier_response_status: 'accepted',
      ...(unitPrice !== null ? { quoted_price_inr: unitPrice } : {}),
      ...(parsed.data.estimatedDeliveryDays !== undefined
        ? { estimated_delivery_days: parsed.data.estimatedDeliveryDays }
        : {}),
      ...(parsed.data.notes !== undefined ? { notes: parsed.data.notes } : {}),
      updated_at: new Date().toISOString(),
    } as never)
    .eq('id', targetSup.id);

  if (supUpdErr) return mapDbError(supUpdErr);

  const totalInr =
    unitPrice !== null && unitPrice !== undefined
      ? Math.round(unitPrice * order.orderQuantity * 100) / 100
      : order.estimatedTotalInr ?? null;

  const { error: ordUpdErr } = await admin
    .from('replenishment_orders' as never)
    .update({
      status: 'supplier_accepted',
      estimated_unit_price_inr: unitPrice,
      estimated_total_inr: totalInr,
      updated_at: new Date().toISOString(),
    } as never)
    .eq('id', orderId);

  if (ordUpdErr) return mapDbError(ordUpdErr);

  await writeAuditLog(orderId, actorId, actorRole, 'SUPPLIER_FINALIZED', {
    supplierId: parsed.data.supplierId,
    quotedPriceInr: unitPrice,
    estimatedDeliveryDays: parsed.data.estimatedDeliveryDays ?? null,
  });

  return loadOrderWithSuppliers(orderId);
}

export async function verifyPurchaseOrderReceipt(
  orderId: string,
  input: unknown,
  actorId: string,
  actorRole: ReserveRole,
): Promise<Result<ReplenishmentOrder>> {
  const parsed = VerifyReceiptSchema.safeParse(input);
  if (!parsed.success) return zodFail(parsed.error.issues);

  const existingRes = await loadOrderWithSuppliers(orderId);
  if (!existingRes.ok) return existingRes;
  const order = existingRes.data;

  const perm = canPerformReserveAction(
    { userId: actorId, role: actorRole },
    'verify_receipt',
    { createdBy: order.createdBy, status: order.status },
  );
  if (!perm.allowed) {
    return fail('forbidden', perm.reason ?? 'Not permitted to verify receipt');
  }

  const { error: rpcErr } = await admin.rpc(
    'verify_replenishment_receipt' as never,
    {
      p_order_id: orderId,
      p_supplier_id: parsed.data.supplierId ?? null,
      p_received_qty: parsed.data.receivedQuantity,
      p_damaged_qty: parsed.data.damagedQuantity,
      p_invoice_ref: parsed.data.invoiceRef ?? null,
      p_notes: parsed.data.notes ?? null,
      p_received_by: actorId,
    } as never,
  );

  if (rpcErr) return mapDbError(rpcErr);

  await writeAuditLog(orderId, actorId, actorRole, 'GOODS_RECEIPT_VERIFIED', {
    receivedQuantity: parsed.data.receivedQuantity,
    damagedQuantity: parsed.data.damagedQuantity,
    acceptedQuantity:
      parsed.data.receivedQuantity - parsed.data.damagedQuantity,
    invoiceRef: parsed.data.invoiceRef ?? null,
  });

  return loadOrderWithSuppliers(orderId);
}
