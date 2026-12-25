'use client';

import { useMemo, useState, useTransition } from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  CheckCircle2,
  ClipboardCheck,
  History,
  Package,
  Pencil,
  Plus,
  Radar,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  Truck,
  Warehouse,
  XCircle,
} from 'lucide-react';
import { OpsShell } from '@/components/common/OpsShell';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import {
  RESERVE_MOVEMENT_TYPES,
  RESERVE_PO_STATUSES,
  RESERVE_STOCK_STATUSES,
  type ReplenishmentAlert,
  type ReplenishmentOrder,
  type ReplenishmentOrderSupplier,
  type ReserveAlertSeverity,
  type ReserveDashboardFilters,
  type ReserveDashboardView,
  type ReserveMovementType,
  type ReservePoStatus,
  type ReserveStockStatus,
  type WarehouseInventoryItem,
} from '@/lib/contracts';
import {
  approvePurchaseOrderAction,
  createInventoryItemAction,
  createWarehouseLocationAction,
  finalizePurchaseOrderSupplierAction,
  getReserveDashboardAction,
  recordStockMovementAction,
  rejectPurchaseOrderAction,
  runStockMonitoringSweepAction,
  submitPurchaseOrderAction,
  syncPurchaseOrderResponsesAction,
  updateDraftPurchaseOrderAction,
  updateInventoryItemAction,
  verifyPurchaseOrderReceiptAction,
} from '@/server/actions/relayreserve';

type ReserveTab = 'inventory' | 'alerts' | 'approvals' | 'tracking';

const STOCK_STATUS_META: Record<
  ReserveStockStatus,
  { label: string; badgeCls: string }
> = {
  normal: {
    label: 'Normal',
    badgeCls: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  },
  low_stock: {
    label: 'Low Stock',
    badgeCls: 'border-amber-200 bg-amber-50 text-amber-800',
  },
  critical_stock: {
    label: 'Critical Stock',
    badgeCls: 'border-orange-300 bg-orange-100 text-orange-900',
  },
  out_of_stock: {
    label: 'Out of Stock',
    badgeCls: 'border-red-300 bg-red-100 text-red-900',
  },
};

const ALERT_SEVERITY_META: Record<
  ReserveAlertSeverity,
  { label: string; cls: string }
> = {
  low_stock: {
    label: 'Low Stock',
    cls: 'border-amber-300 bg-amber-50 text-amber-900',
  },
  critical_stock: {
    label: 'Critical Stock',
    cls: 'border-orange-300 bg-orange-100 text-orange-900',
  },
  out_of_stock: {
    label: 'Out of Stock',
    cls: 'border-red-300 bg-red-100 text-red-900',
  },
};

const PO_STATUS_META: Record<
  ReservePoStatus,
  { label: string; cls: string }
> = {
  draft_generated: {
    label: 'Draft Generated',
    cls: 'border-slate-200 bg-slate-100 text-slate-800',
  },
  pending_approval: {
    label: 'Pending Approval',
    cls: 'border-amber-200 bg-amber-50 text-amber-900',
  },
  approved: {
    label: 'Approved',
    cls: 'border-blue-200 bg-blue-50 text-blue-900',
  },
  submitted: {
    label: 'Submitted',
    cls: 'border-indigo-200 bg-indigo-50 text-indigo-900',
  },
  supplier_accepted: {
    label: 'Supplier Accepted',
    cls: 'border-cyan-200 bg-cyan-50 text-cyan-900',
  },
  partially_fulfilled: {
    label: 'Partially Fulfilled',
    cls: 'border-amber-200 bg-amber-50 text-amber-900',
  },
  fulfilled: {
    label: 'Fulfilled',
    cls: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  },
  received: {
    label: 'Received',
    cls: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  },
  closed: {
    label: 'Closed',
    cls: 'border-slate-300 bg-slate-200 text-slate-800',
  },
  rejected: {
    label: 'Rejected',
    cls: 'border-red-200 bg-red-50 text-red-800',
  },
  cancelled: {
    label: 'Cancelled',
    cls: 'border-red-200 bg-red-50 text-red-800',
  },
  supplier_declined: {
    label: 'Supplier Declined',
    cls: 'border-orange-200 bg-orange-50 text-orange-900',
  },
  expired: {
    label: 'Expired',
    cls: 'border-stone-200 bg-stone-100 text-stone-700',
  },
};

const MOVEMENT_LABELS: Record<ReserveMovementType, string> = {
  stock_received: 'Stock Received (+)',
  stock_issued: 'Stock Issued (-)',
  stock_reserved: 'Stock Reserved',
  reservation_released: 'Reservation Released',
  stock_adjustment: 'Stock Adjustment (+/-)',
  damaged_stock: 'Damaged Stock (-)',
};

const SELECT_CLS =
  'h-10 w-full rounded-lg border border-line bg-raised px-3 text-sm text-ink shadow-xs focus:border-brand focus:outline-none';

function formatDate(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function formatInr(amount?: number | null): string {
  if (amount == null || Number.isNaN(amount)) return 'No quote yet';
  return `₹${amount.toLocaleString('en-IN')}`;
}

function toDateInputValue(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

export function OpsReserveClient({
  email,
  initialData,
  initialError,
}: {
  email?: string;
  initialData: ReserveDashboardView;
  initialError?: string;
}) {
  const [data, setData] = useState<ReserveDashboardView>(initialData);
  const [activeTab, setActiveTab] = useState<ReserveTab>('inventory');
  const [highlightedPoId, setHighlightedPoId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(
    initialError ? { type: 'error', text: initialError } : null,
  );
  const [isPending, startTransition] = useTransition();

  // Inventory filters
  const [warehouseFilter, setWarehouseFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<ReserveStockStatus | 'all'>('all');
  const [searchFilter, setSearchFilter] = useState<string>('');

  // PO tracking status filter
  const [poStatusFilter, setPoStatusFilter] = useState<ReservePoStatus | 'all'>('all');

  // Add Warehouse Dialog
  const [warehouseDialogOpen, setWarehouseDialogOpen] = useState(false);
  const [whName, setWhName] = useState('');
  const [whCode, setWhCode] = useState('');
  const [whArea, setWhArea] = useState('');
  const [whAddress, setWhAddress] = useState('');

  // Add Spare Part Dialog
  const [partDialogOpen, setPartDialogOpen] = useState(false);
  const [partWarehouseId, setPartWarehouseId] = useState(
    initialData.warehouses[0]?.id ?? '',
  );
  const [partName, setPartName] = useState('');
  const [partNumber, setPartNumber] = useState('');
  const [partManufacturer, setPartManufacturer] = useState('');
  const [partCategory, setPartCategory] = useState('');
  const [partPhysical, setPartPhysical] = useState('0');
  const [partReserved, setPartReserved] = useState('0');
  const [partPendingDemand, setPartPendingDemand] = useState('0');
  const [partMinLevel, setPartMinLevel] = useState('5');
  const [partReorderQty, setPartReorderQty] = useState('10');
  const [partLeadTime, setPartLeadTime] = useState('3');
  const [partShelf, setPartShelf] = useState('');

  // Row action dialogs
  const [movementItem, setMovementItem] = useState<WarehouseInventoryItem | null>(null);
  const [movementType, setMovementType] = useState<ReserveMovementType>('stock_received');
  const [movementQty, setMovementQty] = useState('1');
  const [movementRefId, setMovementRefId] = useState('');
  const [movementNotes, setMovementNotes] = useState('');

  const [editItem, setEditItem] = useState<WarehouseInventoryItem | null>(null);
  const [editMinLevel, setEditMinLevel] = useState('0');
  const [editReorderQty, setEditReorderQty] = useState('1');
  const [editLeadTime, setEditLeadTime] = useState('3');
  const [editPendingDemand, setEditPendingDemand] = useState('0');
  const [editShelf, setEditShelf] = useState('');

  const [historyItem, setHistoryItem] = useState<WarehouseInventoryItem | null>(null);

  // PO Draft editing state keyed by orderId
  const [poEdits, setPoEdits] = useState<
    Record<
      string,
      {
        orderQuantity: number;
        requiredDeliveryDate: string;
        selectedSupplierIds: string[];
      }
    >
  >({});
  const [supplierSearchByOrder, setSupplierSearchByOrder] = useState<
    Record<string, string>
  >({});

  // Approval / Reject / Submit dialogs
  const [approveTarget, setApproveTarget] = useState<ReplenishmentOrder | null>(null);
  const [approveNotes, setApproveNotes] = useState('');
  const [rejectTarget, setRejectTarget] = useState<ReplenishmentOrder | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [submitTarget, setSubmitTarget] = useState<ReplenishmentOrder | null>(null);
  const [submitNotes, setSubmitNotes] = useState('');

  // Tracking: Finalize supplier & Goods receipt dialogs
  const [finalizeTarget, setFinalizeTarget] = useState<ReplenishmentOrder | null>(null);
  const [finalizeSupplierId, setFinalizeSupplierId] = useState('');
  const [finalizePrice, setFinalizePrice] = useState('');
  const [finalizeDays, setFinalizeDays] = useState('');
  const [finalizeNotes, setFinalizeNotes] = useState('');

  const [receiptTarget, setReceiptTarget] = useState<ReplenishmentOrder | null>(null);
  const [receiptSupplierId, setReceiptSupplierId] = useState('');
  const [receiptReceivedQty, setReceiptReceivedQty] = useState('0');
  const [receiptDamagedQty, setReceiptDamagedQty] = useState('0');
  const [receiptInvoiceRef, setReceiptInvoiceRef] = useState('');
  const [receiptNotes, setReceiptNotes] = useState('');

  const warehouseMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const w of data.warehouses) {
      map.set(w.id, `${w.name} (${w.code})`);
    }
    return map;
  }, [data.warehouses]);

  const inventoryMap = useMemo(() => {
    const map = new Map<string, WarehouseInventoryItem>();
    for (const item of data.inventory) {
      map.set(item.id, item);
    }
    return map;
  }, [data.inventory]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const item of data.inventory) {
      if (item.category) set.add(item.category);
    }
    return Array.from(set).sort();
  }, [data.inventory]);

  const filteredInventory = useMemo(() => {
    const q = searchFilter.trim().toLowerCase();
    return data.inventory.filter((item) => {
      if (warehouseFilter !== 'all' && item.warehouseId !== warehouseFilter) {
        return false;
      }
      if (categoryFilter !== 'all' && item.category !== categoryFilter) {
        return false;
      }
      if (statusFilter !== 'all' && item.stockStatus !== statusFilter) {
        return false;
      }
      if (q) {
        const match =
          item.partName.toLowerCase().includes(q) ||
          item.partNumber.toLowerCase().includes(q) ||
          (item.manufacturer ?? '').toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [data.inventory, warehouseFilter, categoryFilter, statusFilter, searchFilter]);

  const approvalOrders = useMemo(
    () =>
      data.orders.filter(
        (o) =>
          o.status === 'draft_generated' ||
          o.status === 'pending_approval' ||
          o.status === 'approved',
      ),
    [data.orders],
  );

  const trackingOrders = useMemo(() => {
    return data.orders.filter((o) => {
      if (poStatusFilter !== 'all') {
        return o.status === poStatusFilter;
      }
      return (
        o.status !== 'draft_generated' && o.status !== 'pending_approval'
      );
    });
  }, [data.orders, poStatusFilter]);

  const normalStockCount = useMemo(() => {
    return Math.max(
      0,
      data.summary.totalSkus -
        data.summary.lowStockCount -
        data.summary.criticalStockCount -
        data.summary.outOfStockCount,
    );
  }, [data.summary]);

  const itemHistoryMovements = useMemo(() => {
    if (!historyItem) return [];
    return data.movements.filter((m) => m.inventoryId === historyItem.id);
  }, [data.movements, historyItem]);

  function currentFilters(): ReserveDashboardFilters {
    return {
      warehouseId: warehouseFilter === 'all' ? undefined : warehouseFilter,
      category: categoryFilter === 'all' ? undefined : categoryFilter,
      stockStatus: statusFilter,
      search: searchFilter.trim() || undefined,
      poStatus: poStatusFilter,
    };
  }

  async function refreshDashboard(filters?: ReserveDashboardFilters) {
    const res = await getReserveDashboardAction(filters ?? currentFilters());
    if (res.ok) {
      setData(res.data);
      if (!partWarehouseId && res.data.warehouses[0]?.id) {
        setPartWarehouseId(res.data.warehouses[0].id);
      }
    } else {
      setBanner({ type: 'error', text: res.message });
    }
  }

  function getPoDraftState(order: ReplenishmentOrder) {
    const existing = poEdits[order.id];
    if (existing) return existing;
    const initialSelected = (order.suppliers ?? [])
      .filter((s) => s.selectionStatus !== 'removed' && s.selectionStatus !== 'replaced')
      .map((s) => s.supplierId);
    return {
      orderQuantity: order.orderQuantity,
      requiredDeliveryDate: toDateInputValue(order.requiredDeliveryDate),
      selectedSupplierIds: initialSelected,
    };
  }

  function updatePoDraftState(
    order: ReplenishmentOrder,
    patch: Partial<{
      orderQuantity: number;
      requiredDeliveryDate: string;
      selectedSupplierIds: string[];
    }>,
  ) {
    const base = getPoDraftState(order);
    setPoEdits((prev) => ({
      ...prev,
      [order.id]: { ...base, ...patch },
    }));
  }

  function toggleSupplierForOrder(order: ReplenishmentOrder, supplierId: string) {
    const draft = getPoDraftState(order);
    const exists = draft.selectedSupplierIds.includes(supplierId);
    const next = exists
      ? draft.selectedSupplierIds.filter((id) => id !== supplierId)
      : [...draft.selectedSupplierIds, supplierId];
    updatePoDraftState(order, { selectedSupplierIds: next });
  }

  function handleRunStockMonitor() {
    startTransition(async () => {
      setBanner(null);
      const res = await runStockMonitoringSweepAction();
      if (!res.ok) {
        setBanner({ type: 'error', text: res.message });
        return;
      }
      const r = res.data;
      setBanner({
        type: 'success',
        text: `Stock monitor sweep complete: checked ${r.checkedCount} SKUs, created ${r.alertsCreated} alerts, resolved ${r.alertsResolved} alerts, generated ${r.draftsCreated} draft POs.`,
      });
      await refreshDashboard({});
    });
  }

  function handleCreateWarehouse(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      setBanner(null);
      const res = await createWarehouseLocationAction({
        name: whName.trim(),
        code: whCode.trim(),
        area: whArea.trim(),
        address: whAddress.trim() || undefined,
        status: 'active',
      });
      if (!res.ok) {
        setBanner({ type: 'error', text: res.message });
        return;
      }
      setWarehouseDialogOpen(false);
      setWhName('');
      setWhCode('');
      setWhArea('');
      setWhAddress('');
      setBanner({ type: 'success', text: `Warehouse "${res.data.name}" created.` });
      await refreshDashboard({});
    });
  }

  function handleCreateSparePart(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      setBanner(null);
      const targetWh = partWarehouseId || data.warehouses[0]?.id;
      if (!targetWh) {
        setBanner({ type: 'error', text: 'Create a warehouse first.' });
        return;
      }
      const res = await createInventoryItemAction({
        warehouseId: targetWh,
        partName: partName.trim(),
        partNumber: partNumber.trim(),
        manufacturer: partManufacturer.trim() || null,
        category: partCategory.trim(),
        physicalQuantity: Number(partPhysical) || 0,
        reservedQuantity: Number(partReserved) || 0,
        pendingDemand: Number(partPendingDemand) || 0,
        minimumStockLevel: Number(partMinLevel) || 0,
        reorderQuantity: Math.max(1, Number(partReorderQty) || 1),
        leadTimeDays: Math.max(1, Number(partLeadTime) || 1),
        shelfLocation: partShelf.trim() || null,
      });
      if (!res.ok) {
        setBanner({ type: 'error', text: res.message });
        return;
      }
      setPartDialogOpen(false);
      setPartName('');
      setPartNumber('');
      setPartManufacturer('');
      setPartCategory('');
      setPartPhysical('0');
      setPartReserved('0');
      setPartPendingDemand('0');
      setPartShelf('');
      setBanner({ type: 'success', text: `Added spare part "${res.data.partName}".` });
      await refreshDashboard({});
    });
  }

  function handleRecordMovement(e: React.FormEvent) {
    e.preventDefault();
    if (!movementItem) return;
    startTransition(async () => {
      setBanner(null);
      const res = await recordStockMovementAction({
        warehouseId: movementItem.warehouseId,
        inventoryId: movementItem.id,
        movementType,
        quantity: Number(movementQty) || 0,
        referenceId: movementRefId.trim() || null,
        notes: movementNotes.trim() || null,
      });
      if (!res.ok) {
        setBanner({ type: 'error', text: res.message });
        return;
      }
      setMovementItem(null);
      setMovementQty('1');
      setMovementRefId('');
      setMovementNotes('');
      setBanner({
        type: 'success',
        text: `Recorded ${MOVEMENT_LABELS[movementType]} for ${movementItem.partNumber}.`,
      });
      await refreshDashboard({});
    });
  }

  function handleUpdateThresholds(e: React.FormEvent) {
    e.preventDefault();
    if (!editItem) return;
    startTransition(async () => {
      setBanner(null);
      const res = await updateInventoryItemAction(editItem.id, {
        minimumStockLevel: Math.max(0, Number(editMinLevel) || 0),
        reorderQuantity: Math.max(1, Number(editReorderQty) || 1),
        leadTimeDays: Math.max(1, Number(editLeadTime) || 1),
        pendingDemand: Math.max(0, Number(editPendingDemand) || 0),
        shelfLocation: editShelf.trim() || null,
      });
      if (!res.ok) {
        setBanner({ type: 'error', text: res.message });
        return;
      }
      setEditItem(null);
      setBanner({
        type: 'success',
        text: `Updated thresholds for ${editItem.partNumber}.`,
      });
      await refreshDashboard({});
    });
  }

  function handleSaveDraftPo(order: ReplenishmentOrder, submitForApproval = false) {
    const draft = getPoDraftState(order);
    startTransition(async () => {
      setBanner(null);
      const isoDate = draft.requiredDeliveryDate
        ? new Date(`${draft.requiredDeliveryDate}T00:00:00.000Z`).toISOString()
        : null;
      const res = await updateDraftPurchaseOrderAction(order.id, {
        orderQuantity: Math.max(1, Number(draft.orderQuantity) || 1),
        requiredDeliveryDate: isoDate,
        selectedSupplierIds: draft.selectedSupplierIds,
        submitForApproval,
      });
      if (!res.ok) {
        setBanner({ type: 'error', text: res.message });
        return;
      }
      setBanner({
        type: 'success',
        text: submitForApproval
          ? `${order.poRef} saved and moved to Pending Approval.`
          : `Saved draft changes for ${order.poRef}.`,
      });
      await refreshDashboard({});
    });
  }

  function handleApprovePo() {
    if (!approveTarget) return;
    const target = approveTarget;
    startTransition(async () => {
      setBanner(null);
      const res = await approvePurchaseOrderAction(target.id, {
        notes: approveNotes.trim() || undefined,
      });
      if (!res.ok) {
        setBanner({ type: 'error', text: res.message });
        return;
      }
      setApproveTarget(null);
      setApproveNotes('');
      setBanner({
        type: 'success',
        text: `Approved ${target.poRef}. Ready to submit to selected suppliers.`,
      });
      await refreshDashboard({});
    });
  }

  function handleRejectPo(e: React.FormEvent) {
    e.preventDefault();
    if (!rejectTarget) return;
    const target = rejectTarget;
    startTransition(async () => {
      setBanner(null);
      const res = await rejectPurchaseOrderAction(target.id, {
        rejectionReason: rejectReason.trim(),
      });
      if (!res.ok) {
        setBanner({ type: 'error', text: res.message });
        return;
      }
      setRejectTarget(null);
      setRejectReason('');
      setBanner({ type: 'success', text: `Rejected ${target.poRef}.` });
      await refreshDashboard({});
    });
  }

  function handleSubmitPo() {
    if (!submitTarget) return;
    const target = submitTarget;
    const draft = getPoDraftState(target);
    const supplierIds =
      draft.selectedSupplierIds.length > 0
        ? draft.selectedSupplierIds
        : (target.suppliers ?? []).slice(0, 5).map((s) => s.supplierId);
    startTransition(async () => {
      setBanner(null);
      const res = await submitPurchaseOrderAction(target.id, {
        supplierIds: supplierIds.slice(0, 5),
        notes: submitNotes.trim() || undefined,
      });
      if (!res.ok) {
        setBanner({ type: 'error', text: res.message });
        return;
      }
      setSubmitTarget(null);
      setSubmitNotes('');
      setBanner({
        type: 'success',
        text: `Submitted ${target.poRef} to ${Math.min(5, supplierIds.length)} supplier(s).`,
      });
      setActiveTab('tracking');
      await refreshDashboard({});
    });
  }

  function handleSyncQuotes(order: ReplenishmentOrder) {
    startTransition(async () => {
      setBanner(null);
      const res = await syncPurchaseOrderResponsesAction(order.id);
      if (!res.ok) {
        setBanner({ type: 'error', text: res.message });
        return;
      }
      setBanner({
        type: 'success',
        text: `Synced supplier responses for ${order.poRef}.`,
      });
      await refreshDashboard({});
    });
  }

  function handleFinalizeSupplier(e: React.FormEvent) {
    e.preventDefault();
    if (!finalizeTarget || !finalizeSupplierId) return;
    const target = finalizeTarget;
    startTransition(async () => {
      setBanner(null);
      const res = await finalizePurchaseOrderSupplierAction(target.id, {
        supplierId: finalizeSupplierId,
        quotedPriceInr: finalizePrice ? Number(finalizePrice) : null,
        estimatedDeliveryDays: finalizeDays ? Number(finalizeDays) : null,
        notes: finalizeNotes.trim() || undefined,
      });
      if (!res.ok) {
        setBanner({ type: 'error', text: res.message });
        return;
      }
      setFinalizeTarget(null);
      setFinalizeSupplierId('');
      setFinalizePrice('');
      setFinalizeDays('');
      setFinalizeNotes('');
      setBanner({
        type: 'success',
        text: `Finalized supplier for ${target.poRef}.`,
      });
      await refreshDashboard({});
    });
  }

  function handleVerifyReceipt(e: React.FormEvent) {
    e.preventDefault();
    if (!receiptTarget) return;
    const target = receiptTarget;
    const receivedQuantity = Math.max(0, Number(receiptReceivedQty) || 0);
    const damagedQuantity = Math.max(0, Number(receiptDamagedQty) || 0);
    startTransition(async () => {
      setBanner(null);
      const res = await verifyPurchaseOrderReceiptAction(target.id, {
        supplierId: receiptSupplierId || null,
        receivedQuantity,
        damagedQuantity,
        invoiceRef: receiptInvoiceRef.trim() || null,
        notes: receiptNotes.trim() || null,
      });
      if (!res.ok) {
        setBanner({ type: 'error', text: res.message });
        return;
      }
      setReceiptTarget(null);
      setReceiptSupplierId('');
      setReceiptReceivedQty('0');
      setReceiptDamagedQty('0');
      setReceiptInvoiceRef('');
      setReceiptNotes('');
      setBanner({
        type: 'success',
        text: `Recorded goods receipt for ${target.poRef} (${Math.max(0, receivedQuantity - damagedQuantity)} accepted).`,
      });
      await refreshDashboard({});
    });
  }

  function jumpToLinkedPo(alert: ReplenishmentAlert) {
    const linked = data.orders.find(
      (o) => o.alertId === alert.id || o.inventoryId === alert.inventoryId,
    );
    if (!linked) {
      setBanner({
        type: 'error',
        text: 'No Purchase Order linked to this alert yet. Run Stock Monitor to generate a draft PO.',
      });
      return;
    }
    setHighlightedPoId(linked.id);
    if (
      linked.status === 'draft_generated' ||
      linked.status === 'pending_approval' ||
      linked.status === 'approved'
    ) {
      setActiveTab('approvals');
    } else {
      setActiveTab('tracking');
    }
  }

  const previewReceived = Math.max(0, Number(receiptReceivedQty) || 0);
  const previewDamaged = Math.max(0, Number(receiptDamagedQty) || 0);
  const previewAccepted = Math.max(0, previewReceived - previewDamaged);

  return (
    <OpsShell email={email} liveState="live">
      <div className="space-y-6">
        {/* Top Header */}
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-brand uppercase">
              <Warehouse className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Warehouse &amp; Replenishment Control</span>
            </div>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-ink">
              RelayReserve — Government Warehouse &amp; Replenishment
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Monitor spare-part stock levels, automate replenishment alerts, rank suppliers, and verify goods receipts.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => startTransition(() => refreshDashboard())}
              disabled={isPending}
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Refresh
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setWarehouseDialogOpen(true)}
              disabled={isPending}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add Warehouse
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setPartDialogOpen(true)}
              disabled={isPending || data.warehouses.length === 0}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add Spare Part
            </Button>
            <Button
              type="button"
              onClick={handleRunStockMonitor}
              disabled={isPending}
            >
              <Radar className="h-4 w-4" aria-hidden="true" />
              Run Stock Monitor
            </Button>
          </div>
        </div>

        {banner ? (
          <Alert variant={banner.type === 'error' ? 'destructive' : 'default'}>
            {banner.type === 'error' ? (
              <ShieldAlert className="h-4 w-4" />
            ) : (
              <CheckCircle2 className="h-4 w-4" />
            )}
            <AlertTitle>
              {banner.type === 'error' ? 'Action Failed' : 'RelayReserve Update'}
            </AlertTitle>
            <AlertDescription>{banner.text}</AlertDescription>
          </Alert>
        ) : null}

        {/* Summary Cards */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          <Card size="sm">
            <CardHeader className="pb-1">
              <CardDescription>Total SKUs</CardDescription>
              <CardTitle className="font-mono text-2xl font-bold">
                {data.summary.totalSkus}
              </CardTitle>
            </CardHeader>
          </Card>
          <Card size="sm">
            <CardHeader className="pb-1">
              <CardDescription>Normal Stock</CardDescription>
              <CardTitle className="font-mono text-2xl font-bold text-emerald-700">
                {normalStockCount}
              </CardTitle>
            </CardHeader>
          </Card>
          <Card size="sm">
            <CardHeader className="pb-1">
              <CardDescription>Low Stock</CardDescription>
              <CardTitle className="font-mono text-2xl font-bold text-amber-700">
                {data.summary.lowStockCount}
              </CardTitle>
            </CardHeader>
          </Card>
          <Card size="sm">
            <CardHeader className="pb-1">
              <CardDescription>Critical Stock</CardDescription>
              <CardTitle className="font-mono text-2xl font-bold text-orange-700">
                {data.summary.criticalStockCount}
              </CardTitle>
            </CardHeader>
          </Card>
          <Card size="sm">
            <CardHeader className="pb-1">
              <CardDescription>Out of Stock</CardDescription>
              <CardTitle className="font-mono text-2xl font-bold text-red-700">
                {data.summary.outOfStockCount}
              </CardTitle>
            </CardHeader>
          </Card>
          <Card size="sm">
            <CardHeader className="pb-1">
              <CardDescription>Pending POs</CardDescription>
              <CardTitle className="font-mono text-2xl font-bold text-ink">
                {data.summary.openOrdersCount}
              </CardTitle>
            </CardHeader>
          </Card>
          <Card size="sm">
            <CardHeader className="pb-1">
              <CardDescription>Awaiting Approval</CardDescription>
              <CardTitle className="font-mono text-2xl font-bold text-brand">
                {data.summary.pendingApprovalPosCount}
              </CardTitle>
            </CardHeader>
          </Card>
        </div>

        {/* 4 Main Tabs */}
        <Tabs
          value={activeTab}
          onValueChange={(val) => setActiveTab(val as ReserveTab)}
          className="space-y-4"
        >
          <TabsList className="flex flex-wrap h-auto gap-1 p-1">
            <TabsTrigger value="inventory" className="px-3 py-1.5">
              <Package className="h-4 w-4" aria-hidden="true" />
              Inventory &amp; Movements
            </TabsTrigger>
            <TabsTrigger value="alerts" className="px-3 py-1.5">
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              RelayReserve – Inventory Alerts ({data.alerts.length})
            </TabsTrigger>
            <TabsTrigger value="approvals" className="px-3 py-1.5">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              Pending Purchase Orders ({approvalOrders.length})
            </TabsTrigger>
            <TabsTrigger value="tracking" className="px-3 py-1.5">
              <Truck className="h-4 w-4" aria-hidden="true" />
              PO Tracking &amp; Receiving ({trackingOrders.length})
            </TabsTrigger>
          </TabsList>

          {/* TAB 1: Inventory & Movements */}
          <TabsContent value="inventory" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>Warehouse Spare-Part Inventory</CardTitle>
                <CardDescription>
                  Filter by warehouse, category, stock status, or part number. Record movements or adjust reorder thresholds inline.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="space-y-1">
                    <Label htmlFor="inv-wh-filter">Warehouse</Label>
                    <select
                      id="inv-wh-filter"
                      value={warehouseFilter}
                      onChange={(e) => setWarehouseFilter(e.target.value)}
                      className={SELECT_CLS}
                    >
                      <option value="all">All Warehouses ({data.warehouses.length})</option>
                      {data.warehouses.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name} ({w.code})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="inv-cat-filter">Category</Label>
                    <select
                      id="inv-cat-filter"
                      value={categoryFilter}
                      onChange={(e) => setCategoryFilter(e.target.value)}
                      className={SELECT_CLS}
                    >
                      <option value="all">All Categories</option>
                      {categories.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="inv-status-filter">Stock Status</Label>
                    <select
                      id="inv-status-filter"
                      value={statusFilter}
                      onChange={(e) =>
                        setStatusFilter(e.target.value as ReserveStockStatus | 'all')
                      }
                      className={SELECT_CLS}
                    >
                      <option value="all">All Statuses</option>
                      {RESERVE_STOCK_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {STOCK_STATUS_META[s].label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="inv-search-filter">Part Number / Search</Label>
                    <div className="relative">
                      <Search
                        className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <Input
                        id="inv-search-filter"
                        value={searchFilter}
                        onChange={(e) => setSearchFilter(e.target.value)}
                        placeholder="Part name, number, brand..."
                        className="pl-9"
                      />
                    </div>
                  </div>
                </div>

                <div className="overflow-x-auto rounded-lg border border-hairline">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Part Name</TableHead>
                        <TableHead>Part Number</TableHead>
                        <TableHead>Manufacturer</TableHead>
                        <TableHead>Category</TableHead>
                        <TableHead className="text-right">Physical</TableHead>
                        <TableHead className="text-right">Reserved</TableHead>
                        <TableHead className="text-right">Available</TableHead>
                        <TableHead className="text-right">Minimum</TableHead>
                        <TableHead className="text-right">Reorder Qty</TableHead>
                        <TableHead className="text-right">Lead Time</TableHead>
                        <TableHead>Shelf</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredInventory.length === 0 ? (
                        <TableRow>
                          <TableCell
                            colSpan={13}
                            className="py-8 text-center text-sm text-muted-foreground"
                          >
                            No inventory items match the current filters.
                          </TableCell>
                        </TableRow>
                      ) : (
                        filteredInventory.map((item) => {
                          const meta = STOCK_STATUS_META[item.stockStatus];
                          return (
                            <TableRow key={item.id}>
                              <TableCell className="font-medium">
                                <div>{item.partName}</div>
                                <div className="text-xs text-muted-foreground">
                                  {warehouseMap.get(item.warehouseId) ?? item.warehouseId}
                                </div>
                              </TableCell>
                              <TableCell className="font-mono text-xs">
                                {item.partNumber}
                              </TableCell>
                              <TableCell>{item.manufacturer || '—'}</TableCell>
                              <TableCell>{item.category}</TableCell>
                              <TableCell className="text-right font-mono">
                                {item.physicalQuantity}
                              </TableCell>
                              <TableCell className="text-right font-mono">
                                {item.reservedQuantity}
                              </TableCell>
                              <TableCell className="text-right font-mono font-semibold">
                                {item.availableQuantity}
                              </TableCell>
                              <TableCell className="text-right font-mono">
                                {item.minimumStockLevel}
                              </TableCell>
                              <TableCell className="text-right font-mono">
                                {item.reorderQuantity}
                              </TableCell>
                              <TableCell className="text-right font-mono">
                                {item.leadTimeDays}d
                              </TableCell>
                              <TableCell className="font-mono text-xs">
                                {item.shelfLocation || '—'}
                              </TableCell>
                              <TableCell>
                                <Badge variant="outline" className={meta.badgeCls}>
                                  {meta.label}
                                </Badge>
                              </TableCell>
                              <TableCell className="text-right">
                                <div className="flex justify-end gap-1">
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    onClick={() => {
                                      setMovementItem(item);
                                      setMovementType('stock_received');
                                      setMovementQty('1');
                                      setMovementRefId('');
                                      setMovementNotes('');
                                    }}
                                  >
                                    <ArrowDownUp className="h-3.5 w-3.5" aria-hidden="true" />
                                    Record Movement
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    onClick={() => {
                                      setEditItem(item);
                                      setEditMinLevel(String(item.minimumStockLevel));
                                      setEditReorderQty(String(item.reorderQuantity));
                                      setEditLeadTime(String(item.leadTimeDays));
                                      setEditPendingDemand(String(item.pendingDemand));
                                      setEditShelf(item.shelfLocation ?? '');
                                    }}
                                  >
                                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                    Edit Thresholds
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => setHistoryItem(item)}
                                  >
                                    <History className="h-3.5 w-3.5" aria-hidden="true" />
                                    View History
                                  </Button>
                                </div>
                              </TableCell>
                            </TableRow>
                          );
                        })
                      )}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 2: RelayReserve – Inventory Alerts */}
          <TabsContent value="alerts" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>RelayReserve – Inventory Alerts</CardTitle>
                <CardDescription>
                  Automated low-stock, critical-stock, and stockout alerts generated by the stock monitoring sweep.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {data.alerts.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-hairline p-8 text-center text-sm text-muted-foreground">
                    No active inventory alerts. Click &ldquo;Run Stock Monitor&rdquo; to evaluate warehouse thresholds.
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-lg border border-hairline">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Severity</TableHead>
                          <TableHead>Part Name &amp; Number</TableHead>
                          <TableHead>Warehouse</TableHead>
                          <TableHead className="text-right">Available</TableHead>
                          <TableHead className="text-right">Minimum</TableHead>
                          <TableHead className="text-right">Reorder Qty</TableHead>
                          <TableHead className="text-right">Pending Demand</TableHead>
                          <TableHead>Stockout Risk</TableHead>
                          <TableHead>Recommended Action</TableHead>
                          <TableHead>Created At</TableHead>
                          <TableHead className="text-right">Linked PO</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {data.alerts.map((alert) => {
                          const sev = ALERT_SEVERITY_META[alert.severity];
                          const inv = inventoryMap.get(alert.inventoryId);
                          const linkedPo = data.orders.find(
                            (o) =>
                              o.alertId === alert.id ||
                              o.inventoryId === alert.inventoryId,
                          );
                          return (
                            <TableRow key={alert.id}>
                              <TableCell>
                                <Badge variant="outline" className={sev.cls}>
                                  {sev.label}
                                </Badge>
                              </TableCell>
                              <TableCell>
                                <div className="font-medium">
                                  {inv?.partName ?? 'Unknown Part'}
                                </div>
                                <div className="font-mono text-xs text-muted-foreground">
                                  {inv?.partNumber ?? alert.inventoryId}
                                </div>
                              </TableCell>
                              <TableCell>
                                {warehouseMap.get(alert.warehouseId) ?? alert.warehouseId}
                              </TableCell>
                              <TableCell className="text-right font-mono font-semibold">
                                {alert.availableQuantity}
                              </TableCell>
                              <TableCell className="text-right font-mono">
                                {alert.threshold}
                              </TableCell>
                              <TableCell className="text-right font-mono">
                                {alert.reorderQuantity}
                              </TableCell>
                              <TableCell className="text-right font-mono">
                                {alert.pendingDemand}
                              </TableCell>
                              <TableCell className="max-w-[200px] text-xs">
                                {alert.stockoutRisk || 'Threshold breached'}
                              </TableCell>
                              <TableCell className="max-w-[220px] text-xs">
                                {alert.recommendedAction || 'Review & approve draft PO'}
                              </TableCell>
                              <TableCell className="text-xs text-muted-foreground">
                                {formatDate(alert.createdAt)}
                              </TableCell>
                              <TableCell className="text-right">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => jumpToLinkedPo(alert)}
                                >
                                  {linkedPo ? `Open ${linkedPo.poRef}` : 'Find PO'}
                                </Button>
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 3: Pending Purchase Orders – Awaiting Approval */}
          <TabsContent value="approvals" className="space-y-4">
            {approvalOrders.length === 0 ? (
              <Card>
                <CardContent className="py-10 text-center text-sm text-muted-foreground">
                  No Purchase Orders awaiting approval or submission.
                </CardContent>
              </Card>
            ) : (
              approvalOrders.map((order) => {
                const inv = inventoryMap.get(order.inventoryId);
                const draft = getPoDraftState(order);
                const poMeta = PO_STATUS_META[order.status];
                const rankedSuppliers = [...(order.suppliers ?? [])].sort(
                  (a, b) =>
                    (a.recommendationRank ?? 999) - (b.recommendationRank ?? 999),
                );
                const topFive = rankedSuppliers
                  .filter((s) => s.selectionStatus !== 'removed')
                  .slice(0, 5);
                const extraSelectedIds = draft.selectedSupplierIds.filter(
                  (id) => !topFive.some((s) => s.supplierId === id),
                );
                const supplierQuery = (
                  supplierSearchByOrder[order.id] ?? ''
                )
                  .trim()
                  .toLowerCase();
                const searchableEligible = data.eligibleSuppliers
                  .filter((sup) => {
                    if (!supplierQuery) return false;
                    return (
                      sup.name.toLowerCase().includes(supplierQuery) ||
                      sup.area.toLowerCase().includes(supplierQuery) ||
                      sup.categories.some((c) =>
                        c.toLowerCase().includes(supplierQuery),
                      )
                    );
                  })
                  .slice(0, 8);
                const isHighlighted = highlightedPoId === order.id;

                return (
                  <Card
                    key={order.id}
                    className={
                      isHighlighted
                        ? 'ring-2 ring-brand'
                        : undefined
                    }
                  >
                    <CardHeader className="border-b border-hairline pb-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-sm font-bold text-ink">
                              {order.poRef}
                            </span>
                            <Badge variant="outline" className={poMeta.cls}>
                              {poMeta.label}
                            </Badge>
                            <span className="text-xs text-muted-foreground">
                              {warehouseMap.get(order.warehouseId) ?? order.warehouseId}
                            </span>
                          </div>
                          <CardTitle className="mt-1 text-lg">
                            {order.partName} ({order.partNumber})
                          </CardTitle>
                          <CardDescription>
                            {order.category} • {order.manufacturer || 'Generic'} • Created{' '}
                            {formatDate(order.createdAt)}
                          </CardDescription>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {order.status !== 'approved' ? (
                            <>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={isPending}
                                onClick={() => handleSaveDraftPo(order, false)}
                              >
                                Save Draft
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                disabled={isPending}
                                onClick={() => {
                                  setApproveTarget(order);
                                  setApproveNotes('');
                                }}
                              >
                                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                                Approve PO
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="destructive"
                                disabled={isPending}
                                onClick={() => {
                                  setRejectTarget(order);
                                  setRejectReason('');
                                }}
                              >
                                <XCircle className="h-4 w-4" aria-hidden="true" />
                                Reject
                              </Button>
                            </>
                          ) : (
                            <Button
                              type="button"
                              size="sm"
                              disabled={isPending || draft.selectedSupplierIds.length === 0}
                              onClick={() => {
                                setSubmitTarget(order);
                                setSubmitNotes('');
                              }}
                            >
                              <Send className="h-4 w-4" aria-hidden="true" />
                              Submit to Selected Suppliers ({draft.selectedSupplierIds.length})
                            </Button>
                          )}
                        </div>
                      </div>
                    </CardHeader>

                    <CardContent className="space-y-5 pt-4">
                      {/* Inventory & Purchase Info */}
                      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                        <div className="rounded-lg border border-hairline bg-panel p-3.5">
                          <div className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                            Inventory Snapshot
                          </div>
                          <div className="mt-2 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                            <div>
                              <span className="text-muted-foreground">Available:</span>{' '}
                              <span className="font-mono font-semibold">
                                {inv?.availableQuantity ?? order.availableStockAtCreation}
                              </span>
                            </div>
                            <div>
                              <span className="text-muted-foreground">Min Level:</span>{' '}
                              <span className="font-mono font-semibold">
                                {inv?.minimumStockLevel ?? '—'}
                              </span>
                            </div>
                            <div>
                              <span className="text-muted-foreground">Reorder Qty:</span>{' '}
                              <span className="font-mono font-semibold">
                                {inv?.reorderQuantity ?? '—'}
                              </span>
                            </div>
                            <div>
                              <span className="text-muted-foreground">Pending Demand:</span>{' '}
                              <span className="font-mono font-semibold">
                                {inv?.pendingDemand ?? 0}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="rounded-lg border border-hairline bg-panel p-3.5">
                          <div className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                            Purchase Parameters
                          </div>
                          <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-3">
                            <div className="space-y-1">
                              <Label htmlFor={`po-qty-${order.id}`} className="text-xs">
                                Order Quantity
                              </Label>
                              <Input
                                id={`po-qty-${order.id}`}
                                type="number"
                                min={1}
                                value={draft.orderQuantity}
                                disabled={order.status === 'approved'}
                                onChange={(e) =>
                                  updatePoDraftState(order, {
                                    orderQuantity: Math.max(1, Number(e.target.value) || 1),
                                  })
                                }
                              />
                            </div>
                            <div className="space-y-1">
                              <Label htmlFor={`po-date-${order.id}`} className="text-xs">
                                Required Delivery Date
                              </Label>
                              <Input
                                id={`po-date-${order.id}`}
                                type="date"
                                value={draft.requiredDeliveryDate}
                                disabled={order.status === 'approved'}
                                onChange={(e) =>
                                  updatePoDraftState(order, {
                                    requiredDeliveryDate: e.target.value,
                                  })
                                }
                              />
                            </div>
                            <div className="space-y-1">
                              <span className="text-xs text-muted-foreground">
                                Estimated Total
                              </span>
                              <div className="flex h-10 items-center font-mono text-sm font-semibold">
                                {order.estimatedTotalInr != null
                                  ? formatInr(order.estimatedTotalInr)
                                  : order.estimatedUnitPriceInr != null
                                    ? formatInr(
                                        order.estimatedUnitPriceInr * draft.orderQuantity,
                                      )
                                    : 'Pending quotes'}
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Top 5 Recommended Suppliers */}
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="text-sm font-semibold text-ink">
                            Top Recommended Suppliers (Select 1–5 to request quotes / submit)
                          </h3>
                          <span className="text-xs text-muted-foreground">
                            {draft.selectedSupplierIds.length} selected
                          </span>
                        </div>

                        {topFive.length === 0 ? (
                          <div className="rounded-lg border border-dashed border-hairline p-4 text-xs text-muted-foreground">
                            No ranked suppliers attached yet. Search eligible suppliers below to add one manually.
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {topFive.map((sup: ReplenishmentOrderSupplier, idx: number) => {
                              const checked = draft.selectedSupplierIds.includes(
                                sup.supplierId,
                              );
                              const breakdownEntries = Object.entries(
                                sup.scoreBreakdown ?? {},
                              );
                              return (
                                <div
                                  key={sup.id}
                                  className={`flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between ${
                                    checked
                                      ? 'border-brand/50 bg-selected/40'
                                      : 'border-hairline bg-raised'
                                  }`}
                                >
                                  <div className="flex items-start gap-3">
                                    <Checkbox
                                      checked={checked}
                                      onCheckedChange={() =>
                                        toggleSupplierForOrder(order, sup.supplierId)
                                      }
                                      aria-label={`Select ${sup.supplierName ?? sup.supplierId}`}
                                    />
                                    <div className="space-y-1">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <span className="font-mono text-xs font-bold text-brand">
                                          #{sup.recommendationRank ?? idx + 1}
                                        </span>
                                        <span className="font-medium text-ink">
                                          {sup.supplierName ?? sup.supplierId}
                                        </span>
                                        {sup.supplierArea ? (
                                          <span className="text-xs text-muted-foreground">
                                            ({sup.supplierArea})
                                          </span>
                                        ) : null}
                                        <Badge variant="secondary" className="font-mono">
                                          {sup.recommendationScore ?? 0}/100
                                        </Badge>
                                        <span className="font-mono text-xs font-semibold text-ink">
                                          {formatInr(sup.quotedPriceInr)}
                                        </span>
                                        {sup.estimatedDeliveryDays != null ? (
                                          <span className="text-xs text-muted-foreground">
                                            Lead: {sup.estimatedDeliveryDays}d
                                          </span>
                                        ) : null}
                                      </div>
                                      {sup.explanation ? (
                                        <p className="text-xs text-muted-foreground">
                                          {sup.explanation}
                                        </p>
                                      ) : null}
                                      {breakdownEntries.length > 0 ? (
                                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                                          {breakdownEntries.map(([k, v]) => (
                                            <span
                                              key={k}
                                              className="rounded bg-panel px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground"
                                            >
                                              {k}: {Math.round(Number(v) * 100)}%
                                            </span>
                                          ))}
                                        </div>
                                      ) : null}
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-2 self-end sm:self-center">
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="ghost"
                                      onClick={() =>
                                        updatePoDraftState(order, {
                                          selectedSupplierIds:
                                            draft.selectedSupplierIds.filter(
                                              (id) => id !== sup.supplierId,
                                            ),
                                        })
                                      }
                                    >
                                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                      Remove
                                    </Button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {/* Manually added suppliers outside top 5 */}
                        {extraSelectedIds.length > 0 ? (
                          <div className="flex flex-wrap gap-2">
                            {extraSelectedIds.map((supId) => {
                              const sup = data.eligibleSuppliers.find(
                                (s) => s.id === supId,
                              );
                              return (
                                <Badge
                                  key={supId}
                                  variant="outline"
                                  className="gap-1.5 py-1"
                                >
                                  <span>Manual: {sup?.name ?? supId}</span>
                                  <button
                                    type="button"
                                    onClick={() => toggleSupplierForOrder(order, supId)}
                                    className="ml-1 text-muted-foreground hover:text-ink"
                                    aria-label={`Remove ${sup?.name ?? supId}`}
                                  >
                                    ×
                                  </button>
                                </Badge>
                              );
                            })}
                          </div>
                        ) : null}

                        {/* Search all eligibleSuppliers to add/replace */}
                        <div className="rounded-lg border border-hairline bg-panel p-3">
                          <Label
                            htmlFor={`sup-search-${order.id}`}
                            className="text-xs font-medium"
                          >
                            Add or Replace Supplier Outside Top 5
                          </Label>
                          <div className="mt-1.5 flex items-center gap-2">
                            <Input
                              id={`sup-search-${order.id}`}
                              value={supplierSearchByOrder[order.id] ?? ''}
                              onChange={(e) =>
                                setSupplierSearchByOrder((prev) => ({
                                  ...prev,
                                  [order.id]: e.target.value,
                                }))
                              }
                              placeholder="Search eligible suppliers by name, area, or category..."
                            />
                          </div>
                          {searchableEligible.length > 0 ? (
                            <div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                              {searchableEligible.map((sup) => {
                                const already = draft.selectedSupplierIds.includes(
                                  sup.id,
                                );
                                return (
                                  <div
                                    key={sup.id}
                                    className="flex items-center justify-between rounded border border-hairline bg-raised px-2.5 py-1.5 text-xs"
                                  >
                                    <div className="truncate">
                                      <span className="font-medium">{sup.name}</span>{' '}
                                      <span className="text-muted-foreground">
                                        ({sup.area})
                                      </span>
                                    </div>
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant={already ? 'secondary' : 'outline'}
                                      onClick={() =>
                                        toggleSupplierForOrder(order, sup.id)
                                      }
                                    >
                                      {already ? 'Selected' : 'Add'}
                                    </Button>
                                  </div>
                                );
                              })}
                            </div>
                          ) : null}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                );
              })
            )}
          </TabsContent>

          {/* TAB 4: PO Tracking & Receiving */}
          <TabsContent value="tracking" className="space-y-4">
            <Card>
              <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <CardTitle>Purchase Order Tracking &amp; Goods Receiving</CardTitle>
                  <CardDescription>
                    Sync supplier quotes, finalize winning suppliers, and verify physical goods receipts.
                  </CardDescription>
                </div>
                <div className="w-full sm:w-56">
                  <select
                    aria-label="Filter PO status"
                    value={poStatusFilter}
                    onChange={(e) =>
                      setPoStatusFilter(e.target.value as ReservePoStatus | 'all')
                    }
                    className={SELECT_CLS}
                  >
                    <option value="all">All Tracked Statuses</option>
                    {RESERVE_PO_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {PO_STATUS_META[st].label}
                      </option>
                    ))}
                  </select>
                </div>
              </CardHeader>

              <CardContent className="space-y-4">
                {trackingOrders.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-hairline p-8 text-center text-sm text-muted-foreground">
                    No Purchase Orders match the selected status filter.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {trackingOrders.map((order) => {
                      const poMeta = PO_STATUS_META[order.status];
                      const outstanding = Math.max(
                        0,
                        order.orderQuantity - order.receivedQuantity,
                      );
                      const suppliers = order.suppliers ?? [];
                      const hasQuoted = suppliers.some(
                        (s) =>
                          s.supplierResponseStatus === 'quoted' ||
                          s.quotedPriceInr != null,
                      );
                      const canReceive =
                        order.status === 'submitted' ||
                        order.status === 'supplier_accepted' ||
                        order.status === 'partially_fulfilled' ||
                        order.status === 'fulfilled';

                      return (
                        <div
                          key={order.id}
                          className={`rounded-xl border border-hairline bg-raised p-4 ${
                            highlightedPoId === order.id ? 'ring-2 ring-brand' : ''
                          }`}
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono text-sm font-bold">
                                  {order.poRef}
                                </span>
                                <Badge variant="outline" className={poMeta.cls}>
                                  {poMeta.label}
                                </Badge>
                                <span className="text-xs text-muted-foreground">
                                  {warehouseMap.get(order.warehouseId) ?? order.warehouseId}
                                </span>
                              </div>
                              <div className="mt-1 font-medium text-ink">
                                {order.partName} ({order.partNumber})
                              </div>
                            </div>

                            <div className="flex flex-wrap gap-2">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={isPending}
                                onClick={() => handleSyncQuotes(order)}
                              >
                                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                                Sync Supplier Quotes
                              </Button>
                              {hasQuoted ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  disabled={isPending}
                                  onClick={() => {
                                    const firstQuoted =
                                      suppliers.find((s) => s.quotedPriceInr != null) ??
                                      suppliers[0];
                                    setFinalizeTarget(order);
                                    setFinalizeSupplierId(
                                      firstQuoted?.supplierId ?? '',
                                    );
                                    setFinalizePrice(
                                      firstQuoted?.quotedPriceInr != null
                                        ? String(firstQuoted.quotedPriceInr)
                                        : '',
                                    );
                                    setFinalizeDays(
                                      firstQuoted?.estimatedDeliveryDays != null
                                        ? String(firstQuoted.estimatedDeliveryDays)
                                        : '',
                                    );
                                    setFinalizeNotes('');
                                  }}
                                >
                                  <CheckCircle2
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  Finalize Supplier
                                </Button>
                              ) : null}
                              {canReceive ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  disabled={isPending}
                                  onClick={() => {
                                    const finalized =
                                      suppliers.find(
                                        (s) => s.selectionStatus === 'finalized',
                                      ) ?? suppliers[0];
                                    setReceiptTarget(order);
                                    setReceiptSupplierId(finalized?.supplierId ?? '');
                                    setReceiptReceivedQty(String(outstanding));
                                    setReceiptDamagedQty('0');
                                    setReceiptInvoiceRef('');
                                    setReceiptNotes('');
                                  }}
                                >
                                  <ClipboardCheck
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  Verify &amp; Record Goods Receipt
                                </Button>
                              ) : null}
                            </div>
                          </div>

                          <div className="mt-3 grid grid-cols-2 gap-3 rounded-lg border border-hairline bg-panel p-3 text-xs sm:grid-cols-4">
                            <div>
                              <span className="text-muted-foreground">Approved Qty:</span>{' '}
                              <span className="font-mono font-semibold">
                                {order.orderQuantity}
                              </span>
                            </div>
                            <div>
                              <span className="text-muted-foreground">Received Qty:</span>{' '}
                              <span className="font-mono font-semibold text-emerald-700">
                                {order.receivedQuantity}
                              </span>
                            </div>
                            <div>
                              <span className="text-muted-foreground">Damaged Qty:</span>{' '}
                              <span className="font-mono font-semibold text-red-700">
                                {order.damagedQuantity}
                              </span>
                            </div>
                            <div>
                              <span className="text-muted-foreground">Outstanding Qty:</span>{' '}
                              <span className="font-mono font-semibold">
                                {outstanding}
                              </span>
                            </div>
                          </div>

                          {suppliers.length > 0 ? (
                            <div className="mt-3 space-y-1.5">
                              <div className="text-xs font-semibold text-muted-foreground">
                                Selected Suppliers &amp; Quotes
                              </div>
                              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                                {suppliers.map((s) => (
                                  <div
                                    key={s.id}
                                    className="flex items-center justify-between rounded-lg border border-hairline bg-panel px-3 py-2 text-xs"
                                  >
                                    <div>
                                      <div className="font-medium text-ink">
                                        {s.supplierName ?? s.supplierId}
                                      </div>
                                      <div className="text-muted-foreground">
                                        {s.selectionStatus} • {s.supplierResponseStatus}
                                      </div>
                                    </div>
                                    <div className="text-right font-mono font-semibold">
                                      {formatInr(s.quotedPriceInr)}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Recent Receipt History & Audit Log */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Recent Receipt History</CardTitle>
                </CardHeader>
                <CardContent>
                  {data.receipts.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      No goods receipts recorded yet.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {data.receipts.slice(0, 8).map((rc) => (
                        <div
                          key={rc.id}
                          className="flex items-center justify-between rounded-lg border border-hairline bg-panel px-3 py-2 text-xs"
                        >
                          <div>
                            <div className="font-medium">
                              Accepted {rc.acceptedQuantity} / Received{' '}
                              {rc.receivedQuantity} (Damaged: {rc.damagedQuantity})
                            </div>
                            <div className="text-muted-foreground">
                              {rc.invoiceRef ? `Invoice: ${rc.invoiceRef} • ` : ''}
                              {formatDate(rc.receivedAt)}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Replenishment Audit Log</CardTitle>
                </CardHeader>
                <CardContent>
                  {data.auditLogs.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      No audit events recorded yet.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {data.auditLogs.slice(0, 8).map((log) => (
                        <div
                          key={log.id}
                          className="flex items-center justify-between rounded-lg border border-hairline bg-panel px-3 py-2 text-xs"
                        >
                          <div>
                            <div className="font-medium">{log.action}</div>
                            <div className="text-muted-foreground">
                              {log.actorRole ?? 'operator'} • {formatDate(log.createdAt)}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </TabsContent>
        </Tabs>
      </div>

      {/* Dialog: Add Warehouse */}
      <Dialog open={warehouseDialogOpen} onOpenChange={setWarehouseDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Government Warehouse</DialogTitle>
            <DialogDescription>
              Register a warehouse location to track spare-part inventory.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateWarehouse} className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="wh-name">Warehouse Name</Label>
              <Input
                id="wh-name"
                required
                value={whName}
                onChange={(e) => setWhName(e.target.value)}
                placeholder="Central Metro Depot"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="wh-code">Code</Label>
                <Input
                  id="wh-code"
                  required
                  value={whCode}
                  onChange={(e) => setWhCode(e.target.value)}
                  placeholder="DEPOT-01"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="wh-area">Area</Label>
                <Input
                  id="wh-area"
                  required
                  value={whArea}
                  onChange={(e) => setWhArea(e.target.value)}
                  placeholder="Okhla Phase II"
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="wh-address">Address (optional)</Label>
              <Input
                id="wh-address"
                value={whAddress}
                onChange={(e) => setWhAddress(e.target.value)}
                placeholder="Plot 14, Industrial Estate"
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setWarehouseDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isPending}>
                Create Warehouse
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog: Add Spare Part */}
      <Dialog open={partDialogOpen} onOpenChange={setPartDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Add Spare Part to Warehouse</DialogTitle>
            <DialogDescription>
              Create an inventory SKU with initial stock and reorder thresholds.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateSparePart} className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="part-wh">Warehouse</Label>
              <select
                id="part-wh"
                value={partWarehouseId}
                onChange={(e) => setPartWarehouseId(e.target.value)}
                className={SELECT_CLS}
              >
                {data.warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} ({w.code})
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="part-name">Part Name</Label>
                <Input
                  id="part-name"
                  required
                  value={partName}
                  onChange={(e) => setPartName(e.target.value)}
                  placeholder="Traction Inverter IGBT"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="part-num">Part Number</Label>
                <Input
                  id="part-num"
                  required
                  value={partNumber}
                  onChange={(e) => setPartNumber(e.target.value)}
                  placeholder="IGBT-900-A"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="part-mfg">Manufacturer</Label>
                <Input
                  id="part-mfg"
                  value={partManufacturer}
                  onChange={(e) => setPartManufacturer(e.target.value)}
                  placeholder="ABB / Siemens"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="part-cat">Category</Label>
                <Input
                  id="part-cat"
                  required
                  value={partCategory}
                  onChange={(e) => setPartCategory(e.target.value)}
                  placeholder="Power Electronics"
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label htmlFor="part-phys">Physical Qty</Label>
                <Input
                  id="part-phys"
                  type="number"
                  min={0}
                  required
                  value={partPhysical}
                  onChange={(e) => setPartPhysical(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="part-res">Reserved Qty</Label>
                <Input
                  id="part-res"
                  type="number"
                  min={0}
                  value={partReserved}
                  onChange={(e) => setPartReserved(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="part-dem">Pending Demand</Label>
                <Input
                  id="part-dem"
                  type="number"
                  min={0}
                  value={partPendingDemand}
                  onChange={(e) => setPartPendingDemand(e.target.value)}
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label htmlFor="part-min">Min Threshold</Label>
                <Input
                  id="part-min"
                  type="number"
                  min={0}
                  required
                  value={partMinLevel}
                  onChange={(e) => setPartMinLevel(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="part-reord">Reorder Qty</Label>
                <Input
                  id="part-reord"
                  type="number"
                  min={1}
                  required
                  value={partReorderQty}
                  onChange={(e) => setPartReorderQty(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="part-lead">Lead Time (d)</Label>
                <Input
                  id="part-lead"
                  type="number"
                  min={1}
                  required
                  value={partLeadTime}
                  onChange={(e) => setPartLeadTime(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="part-shelf">Shelf Location</Label>
              <Input
                id="part-shelf"
                value={partShelf}
                onChange={(e) => setPartShelf(e.target.value)}
                placeholder="Aisle B / Rack 04"
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setPartDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isPending}>
                Add Spare Part
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog: Record Stock Movement */}
      <Dialog
        open={Boolean(movementItem)}
        onOpenChange={(open) => {
          if (!open) setMovementItem(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record Stock Movement</DialogTitle>
            <DialogDescription>
              {movementItem
                ? `${movementItem.partName} (${movementItem.partNumber}) — Available: ${movementItem.availableQuantity}`
                : ''}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleRecordMovement} className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="mov-type">Movement Type</Label>
              <select
                id="mov-type"
                value={movementType}
                onChange={(e) =>
                  setMovementType(e.target.value as ReserveMovementType)
                }
                className={SELECT_CLS}
              >
                {RESERVE_MOVEMENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {MOVEMENT_LABELS[t]}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="mov-qty">Quantity</Label>
                <Input
                  id="mov-qty"
                  type="number"
                  required
                  value={movementQty}
                  onChange={(e) => setMovementQty(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="mov-ref">Reference ID (optional)</Label>
                <Input
                  id="mov-ref"
                  value={movementRefId}
                  onChange={(e) => setMovementRefId(e.target.value)}
                  placeholder="WO-2026-104"
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="mov-notes">Notes (optional)</Label>
              <Textarea
                id="mov-notes"
                value={movementNotes}
                onChange={(e) => setMovementNotes(e.target.value)}
                placeholder="Reason for movement..."
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setMovementItem(null)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isPending}>
                Record Movement
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog: Edit Thresholds */}
      <Dialog
        open={Boolean(editItem)}
        onOpenChange={(open) => {
          if (!open) setEditItem(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Inventory Thresholds</DialogTitle>
            <DialogDescription>
              {editItem ? `${editItem.partName} (${editItem.partNumber})` : ''}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleUpdateThresholds} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="edit-min">Minimum Stock Level</Label>
                <Input
                  id="edit-min"
                  type="number"
                  min={0}
                  required
                  value={editMinLevel}
                  onChange={(e) => setEditMinLevel(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-reord">Reorder Quantity</Label>
                <Input
                  id="edit-reord"
                  type="number"
                  min={1}
                  required
                  value={editReorderQty}
                  onChange={(e) => setEditReorderQty(e.target.value)}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="edit-lead">Lead Time (Days)</Label>
                <Input
                  id="edit-lead"
                  type="number"
                  min={1}
                  required
                  value={editLeadTime}
                  onChange={(e) => setEditLeadTime(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-dem">Pending Demand</Label>
                <Input
                  id="edit-dem"
                  type="number"
                  min={0}
                  required
                  value={editPendingDemand}
                  onChange={(e) => setEditPendingDemand(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="edit-shelf">Shelf Location</Label>
              <Input
                id="edit-shelf"
                value={editShelf}
                onChange={(e) => setEditShelf(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditItem(null)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isPending}>
                Save Thresholds
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog: View Movement History */}
      <Dialog
        open={Boolean(historyItem)}
        onOpenChange={(open) => {
          if (!open) setHistoryItem(null);
        }}
      >
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Inventory Movement History</DialogTitle>
            <DialogDescription>
              {historyItem
                ? `${historyItem.partName} (${historyItem.partNumber})`
                : ''}
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-96 overflow-y-auto rounded-lg border border-hairline">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Type</TableHead>
                  <TableHead className="text-right">Qty</TableHead>
                  <TableHead>Physical</TableHead>
                  <TableHead>Reserved</TableHead>
                  <TableHead>Notes</TableHead>
                  <TableHead>When</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {itemHistoryMovements.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={6}
                      className="py-6 text-center text-xs text-muted-foreground"
                    >
                      No movements recorded for this item yet.
                    </TableCell>
                  </TableRow>
                ) : (
                  itemHistoryMovements.map((m) => (
                    <TableRow key={m.id}>
                      <TableCell className="text-xs font-medium">
                        {MOVEMENT_LABELS[m.movementType]}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs">
                        {m.quantity}
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {m.physicalBefore} → {m.physicalAfter}
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {m.reservedBefore} → {m.reservedAfter}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {m.notes || m.referenceId || '—'}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {formatDate(m.createdAt)}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setHistoryItem(null)}
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* AlertDialog: Approve PO */}
      <AlertDialog
        open={Boolean(approveTarget)}
        onOpenChange={(open) => {
          if (!open) setApproveTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Approve {approveTarget?.poRef ?? 'Purchase Order'}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Approve this Purchase Order? No financial commitment is made until submitted.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-1">
            <Label htmlFor="approve-notes" className="text-xs">
              Approval Notes (optional)
            </Label>
            <Textarea
              id="approve-notes"
              value={approveNotes}
              onChange={(e) => setApproveNotes(e.target.value)}
              placeholder="Optional approval remarks..."
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleApprovePo} disabled={isPending}>
              Confirm Approval
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Dialog: Reject PO */}
      <Dialog
        open={Boolean(rejectTarget)}
        onOpenChange={(open) => {
          if (!open) setRejectTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reject {rejectTarget?.poRef ?? 'Purchase Order'}</DialogTitle>
            <DialogDescription>
              Provide a clear rejection reason for the replenishment audit log.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleRejectPo} className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="reject-reason">Rejection Reason</Label>
              <Textarea
                id="reject-reason"
                required
                minLength={3}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Explain why this PO is rejected..."
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setRejectTarget(null)}
              >
                Cancel
              </Button>
              <Button type="submit" variant="destructive" disabled={isPending}>
                Reject Purchase Order
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* AlertDialog: Submit Approved PO */}
      <AlertDialog
        open={Boolean(submitTarget)}
        onOpenChange={(open) => {
          if (!open) setSubmitTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Submit {submitTarget?.poRef ?? 'Purchase Order'} to Suppliers?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This will dispatch quote/order requests to the selected suppliers and move the PO into active tracking.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-1">
            <Label htmlFor="submit-notes" className="text-xs">
              Submission Notes (optional)
            </Label>
            <Textarea
              id="submit-notes"
              value={submitNotes}
              onChange={(e) => setSubmitNotes(e.target.value)}
              placeholder="Delivery instructions or notes for suppliers..."
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleSubmitPo} disabled={isPending}>
              Submit to Suppliers
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Dialog: Finalize Supplier */}
      <Dialog
        open={Boolean(finalizeTarget)}
        onOpenChange={(open) => {
          if (!open) setFinalizeTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Finalize Supplier for {finalizeTarget?.poRef ?? 'PO'}
            </DialogTitle>
            <DialogDescription>
              Lock in the winning supplier quote for fulfilment and goods receiving.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleFinalizeSupplier} className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="fin-sup">Supplier</Label>
              <select
                id="fin-sup"
                required
                value={finalizeSupplierId}
                onChange={(e) => setFinalizeSupplierId(e.target.value)}
                className={SELECT_CLS}
              >
                <option value="">Select supplier...</option>
                {(finalizeTarget?.suppliers ?? []).map((s) => (
                  <option key={s.supplierId} value={s.supplierId}>
                    {s.supplierName ?? s.supplierId} ({formatInr(s.quotedPriceInr)})
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="fin-price">Quoted Price (INR)</Label>
                <Input
                  id="fin-price"
                  type="number"
                  min={0}
                  value={finalizePrice}
                  onChange={(e) => setFinalizePrice(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="fin-days">Estimated Delivery (Days)</Label>
                <Input
                  id="fin-days"
                  type="number"
                  min={1}
                  value={finalizeDays}
                  onChange={(e) => setFinalizeDays(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="fin-notes">Notes (optional)</Label>
              <Textarea
                id="fin-notes"
                value={finalizeNotes}
                onChange={(e) => setFinalizeNotes(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setFinalizeTarget(null)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isPending}>
                Finalize Supplier
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog: Verify & Record Goods Receipt */}
      <Dialog
        open={Boolean(receiptTarget)}
        onOpenChange={(open) => {
          if (!open) setReceiptTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Verify &amp; Record Goods Receipt ({receiptTarget?.poRef ?? 'PO'})
            </DialogTitle>
            <DialogDescription>
              Accepted quantity is automatically added to warehouse physical stock.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleVerifyReceipt} className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="rc-sup">Supplier (optional)</Label>
              <select
                id="rc-sup"
                value={receiptSupplierId}
                onChange={(e) => setReceiptSupplierId(e.target.value)}
                className={SELECT_CLS}
              >
                <option value="">Unspecified / Warehouse direct</option>
                {(receiptTarget?.suppliers ?? []).map((s) => (
                  <option key={s.supplierId} value={s.supplierId}>
                    {s.supplierName ?? s.supplierId}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="rc-rec">Received Quantity</Label>
                <Input
                  id="rc-rec"
                  type="number"
                  min={0}
                  required
                  value={receiptReceivedQty}
                  onChange={(e) => setReceiptReceivedQty(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="rc-dmg">Damaged Quantity</Label>
                <Input
                  id="rc-dmg"
                  type="number"
                  min={0}
                  max={previewReceived}
                  required
                  value={receiptDamagedQty}
                  onChange={(e) => setReceiptDamagedQty(e.target.value)}
                />
              </div>
            </div>
            <div className="rounded-lg border border-hairline bg-panel px-3 py-2 text-xs font-medium">
              Accepted = Received ({previewReceived}) − Damaged ({previewDamaged}) ={' '}
              <span className="font-mono font-bold text-emerald-700">
                {previewAccepted}
              </span>
            </div>
            <div className="space-y-1">
              <Label htmlFor="rc-inv">Invoice Reference (optional)</Label>
              <Input
                id="rc-inv"
                value={receiptInvoiceRef}
                onChange={(e) => setReceiptInvoiceRef(e.target.value)}
                placeholder="INV-2026-8841"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="rc-notes">Inspection Notes (optional)</Label>
              <Textarea
                id="rc-notes"
                value={receiptNotes}
                onChange={(e) => setReceiptNotes(e.target.value)}
                placeholder="Condition check, seal verification..."
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setReceiptTarget(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isPending || previewDamaged > previewReceived}
              >
                Verify &amp; Record Receipt
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </OpsShell>
  );
}
