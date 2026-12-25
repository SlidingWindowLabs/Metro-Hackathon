import {
  RESERVE_PO_TRANSITIONS,
  type ReserveAlertSeverity,
  type ReservePoStatus,
  type ReserveRole,
  type ReserveStockStatus,
  type ReserveSupplierCandidate,
  type ReserveWeights,
} from '@/lib/contracts';

export const DEFAULT_RESERVE_WEIGHTS: ReserveWeights = {
  exactPartMatch: 0.3,
  fulfilmentReliability: 0.2,
  responseSpeed: 0.15,
  priceCompetitiveness: 0.15,
  deliveryLeadTime: 0.1,
  verificationStatus: 0.1,
};

export function normalizeReservePartNumber(partNumber: string): string {
  return (partNumber ?? '').toUpperCase().replace(/[ ./-]/g, '');
}

export function computeAvailableStock(
  physicalQuantity: number,
  reservedQuantity: number
): number {
  return Math.max(0, physicalQuantity - reservedQuantity);
}

export type StockEvaluationInput = {
  physicalQuantity: number;
  reservedQuantity: number;
  minimumStockLevel: number;
  pendingDemand?: number;
  openOrderQuantity?: number;
};

export type StockEvaluationResult = {
  availableStock: number;
  netProjectedStock: number;
  status: ReserveStockStatus;
  severity: ReserveAlertSeverity | null;
  stockoutRisk: string;
  needsReplenishment: boolean;
  recommendedAction: string;
};

export function evaluateStockCondition(
  input: StockEvaluationInput
): StockEvaluationResult {
  const pendingDemand = input.pendingDemand ?? 0;
  const openOrderQuantity = input.openOrderQuantity ?? 0;
  const availableStock = input.physicalQuantity - input.reservedQuantity;
  const netProjectedStock = availableStock + openOrderQuantity - pendingDemand;

  let status: ReserveStockStatus = 'normal';
  if (availableStock <= 0) {
    status = 'out_of_stock';
  } else if (
    availableStock < pendingDemand ||
    availableStock <= Math.floor(input.minimumStockLevel * 0.5)
  ) {
    status = 'critical_stock';
  } else if (availableStock <= input.minimumStockLevel) {
    status = 'low_stock';
  }

  const severity: ReserveAlertSeverity | null =
    status === 'normal' ? null : status;

  const needsReplenishment =
    status !== 'normal' &&
    (openOrderQuantity === 0 ||
      availableStock + openOrderQuantity <= input.minimumStockLevel);

  let stockoutRisk = 'Healthy: available stock is above minimum threshold';
  let recommendedAction = 'Monitor stock levels';

  if (status === 'out_of_stock') {
    stockoutRisk = 'Immediate stockout: 0 available units';
    recommendedAction =
      openOrderQuantity > 0
        ? 'Expedite open replenishment PO'
        : 'Generate urgent replenishment PO immediately';
  } else if (status === 'critical_stock') {
    stockoutRisk =
      availableStock < pendingDemand
        ? 'Critical: available stock is below pending demand'
        : 'Critical: available stock is at or below 50% of minimum threshold';
    recommendedAction =
      openOrderQuantity > 0
        ? 'Monitor and expedite open replenishment PO'
        : 'Generate and approve replenishment PO';
  } else if (status === 'low_stock') {
    stockoutRisk = 'Low: available stock is at or below minimum threshold';
    recommendedAction =
      openOrderQuantity > 0
        ? 'Open replenishment PO in progress'
        : 'Review and submit draft replenishment PO';
  }

  return {
    availableStock,
    netProjectedStock,
    status,
    severity,
    stockoutRisk,
    needsReplenishment,
    recommendedAction,
  };
}

export function canTransitionPoStatus(
  from: ReservePoStatus,
  to: ReservePoStatus
): boolean {
  const allowed = RESERVE_PO_TRANSITIONS[from];
  return Array.isArray(allowed) ? allowed.includes(to) : false;
}

export type ReserveAction =
  | 'create_warehouse'
  | 'manage_inventory'
  | 'record_movement'
  | 'create_po'
  | 'edit_draft_po'
  | 'submit_for_approval'
  | 'approve_po'
  | 'reject_po'
  | 'submit_po'
  | 'finalize_supplier'
  | 'verify_receipt'
  | 'cancel_po';

const ROLE_ACTIONS: Record<ReserveRole, readonly ReserveAction[]> = {
  warehouse_admin: [
    'create_warehouse',
    'manage_inventory',
    'record_movement',
    'verify_receipt',
  ],
  procurement_operator: [
    'manage_inventory',
    'record_movement',
    'create_po',
    'edit_draft_po',
    'submit_for_approval',
    'submit_po',
    'finalize_supplier',
    'cancel_po',
  ],
  purchase_approver: ['approve_po', 'reject_po', 'cancel_po'],
  system_admin: [
    'create_warehouse',
    'manage_inventory',
    'record_movement',
    'create_po',
    'edit_draft_po',
    'submit_for_approval',
    'approve_po',
    'reject_po',
    'submit_po',
    'finalize_supplier',
    'verify_receipt',
    'cancel_po',
  ],
};

export function canPerformReserveAction(
  actor: { userId: string; role: ReserveRole },
  action: ReserveAction,
  order?: { createdBy?: string | null; status: ReservePoStatus }
): { allowed: boolean; reason?: string } {
  const allowedForRole = ROLE_ACTIONS[actor.role]?.includes(action) ?? false;
  if (!allowedForRole) {
    return {
      allowed: false,
      reason: `Role ${actor.role} is not permitted to perform ${action}`,
    };
  }

  if (
    (action === 'approve_po' || action === 'reject_po') &&
    order?.createdBy &&
    order.createdBy === actor.userId
  ) {
    return {
      allowed: false,
      reason: 'Separation of duties: creator cannot approve or reject own PO',
    };
  }

  return { allowed: true };
}

export type ReserveSupplierInput = {
  id: string;
  name: string;
  area: string;
  status: string;
  categories?: string[];
  brands?: string[];
  suppliedPartNumbersNorm?: string[];
  verifiedAt?: string | null;
  leadTimeDays?: number | null;
};

export type ReserveSupplierPerformanceInput = {
  fulfilmentRatePct?: number;
  avgResponseMin?: number;
  insufficientHistory?: boolean;
};

export type ReserveSupplierQuoteInput = {
  unitPriceInr?: number;
  leadTimeDays?: number;
};

export function recommendReplenishmentSuppliers(params: {
  partNumber: string;
  manufacturer?: string | null;
  category: string;
  suppliers: ReserveSupplierInput[];
  performanceBySupplier?: Record<string, ReserveSupplierPerformanceInput>;
  quoteBySupplier?: Record<string, ReserveSupplierQuoteInput>;
  weights?: ReserveWeights;
}): ReserveSupplierCandidate[] {
  const weights = params.weights ?? DEFAULT_RESERVE_WEIGHTS;
  const partNorm = normalizeReservePartNumber(params.partNumber);
  const mfgLower = (params.manufacturer ?? '').trim().toLowerCase();
  const catLower = params.category.trim().toLowerCase();

  const activeSuppliers = params.suppliers.filter((s) => s.status === 'active');
  if (activeSuppliers.length === 0) return [];

  const perfMap = params.performanceBySupplier ?? {};
  const quoteMap = params.quoteBySupplier ?? {};

  const validPrices = activeSuppliers
    .map((s) => quoteMap[s.id]?.unitPriceInr)
    .filter((p): p is number => typeof p === 'number' && p > 0);
  const minPrice = validPrices.length > 0 ? Math.min(...validPrices) : null;

  const scored = activeSuppliers.map((supplier) => {
    const perf = perfMap[supplier.id];
    const quote = quoteMap[supplier.id];

    const suppliedNorms = (supplier.suppliedPartNumbersNorm ?? []).map((p) =>
      normalizeReservePartNumber(p)
    );
    const hasExactPart = partNorm.length > 0 && suppliedNorms.includes(partNorm);
    const hasBrand =
      mfgLower.length > 0 &&
      (supplier.brands ?? []).some((b) => b.trim().toLowerCase() === mfgLower);
    const hasCategory = (supplier.categories ?? []).some(
      (c) => c.trim().toLowerCase() === catLower
    );

    let exactPartMatch = 0;
    if (hasExactPart) {
      exactPartMatch = 100;
    } else if (hasBrand && hasCategory) {
      exactPartMatch = 55;
    } else if (hasCategory) {
      exactPartMatch = 25;
    }

    const fulfilmentReliability =
      typeof perf?.fulfilmentRatePct === 'number'
        ? Math.max(0, Math.min(100, perf.fulfilmentRatePct))
        : 40;

    const responseSpeed =
      typeof perf?.avgResponseMin === 'number'
        ? Math.max(
            10,
            Math.min(100, Math.round(100 - (perf.avgResponseMin - 10) * 0.6))
          )
        : 40;

    let priceCompetitiveness = 40;
    if (
      minPrice !== null &&
      typeof quote?.unitPriceInr === 'number' &&
      quote.unitPriceInr > 0
    ) {
      priceCompetitiveness = Math.max(
        10,
        Math.min(100, Math.round((minPrice / quote.unitPriceInr) * 100))
      );
    }

    const leadDays = quote?.leadTimeDays ?? supplier.leadTimeDays;
    const deliveryLeadTime =
      typeof leadDays === 'number' && leadDays > 0
        ? Math.max(10, Math.min(100, Math.round(100 - (leadDays - 1) * 8)))
        : 40;

    const verificationStatus = supplier.verifiedAt ? 100 : 20;

    const rawScore =
      exactPartMatch * weights.exactPartMatch +
      fulfilmentReliability * weights.fulfilmentReliability +
      responseSpeed * weights.responseSpeed +
      priceCompetitiveness * weights.priceCompetitiveness +
      deliveryLeadTime * weights.deliveryLeadTime +
      verificationStatus * weights.verificationStatus;

    const score = Math.round(rawScore * 100) / 100;
    const insufficientHistory =
      perf?.insufficientHistory ??
      (perf?.fulfilmentRatePct === undefined &&
        perf?.avgResponseMin === undefined);

    const reasons: string[] = [];
    if (hasExactPart) {
      reasons.push(`Exact part match (${params.partNumber})`);
    } else if (hasBrand && hasCategory) {
      reasons.push(`Brand + category match (${params.manufacturer})`);
    } else if (hasCategory) {
      reasons.push(`Category match (${params.category})`);
    } else {
      reasons.push('No prior category/part match');
    }

    reasons.push(supplier.verifiedAt ? 'Verified supplier' : 'Unverified supplier');
    if (typeof perf?.fulfilmentRatePct === 'number') {
      reasons.push(`${Math.round(perf.fulfilmentRatePct)}% fulfilment rate`);
    } else {
      reasons.push('Limited fulfilment history');
    }
    if (typeof quote?.unitPriceInr === 'number' && quote.unitPriceInr > 0) {
      reasons.push(`Quoted ₹${quote.unitPriceInr}`);
    } else {
      reasons.push('No price quote yet');
    }

    return {
      supplierId: supplier.id,
      supplierName: supplier.name,
      supplierArea: supplier.area,
      rank: 0,
      score,
      scoreBreakdown: {
        exactPartMatch,
        fulfilmentReliability,
        responseSpeed,
        priceCompetitiveness,
        deliveryLeadTime,
        verificationStatus,
      },
      insufficientHistory,
      ...(typeof quote?.unitPriceInr === 'number' && quote.unitPriceInr > 0
        ? { quotedPriceInr: quote.unitPriceInr }
        : {}),
      ...(typeof leadDays === 'number' && leadDays > 0
        ? { estimatedDeliveryDays: leadDays }
        : {}),
      explanation: reasons.join(' · '),
    };
  });

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (
      b.scoreBreakdown.verificationStatus !==
      a.scoreBreakdown.verificationStatus
    ) {
      return (
        b.scoreBreakdown.verificationStatus -
        a.scoreBreakdown.verificationStatus
      );
    }
    return a.supplierName.localeCompare(b.supplierName);
  });

  return scored.slice(0, 5).map((item, idx) => ({
    ...item,
    rank: idx + 1,
  }));
}

export function calculateReceiptOutcome(params: {
  existingPhysical: number;
  orderQuantity: number;
  alreadyReceived: number;
  receivedQuantity: number;
  damagedQuantity: number;
}): {
  acceptedQuantity: number;
  newPhysicalStock: number;
  totalReceived: number;
  outstandingQuantity: number;
  nextStatus: 'received' | 'partially_fulfilled';
} {
  const acceptedQuantity = Math.max(
    0,
    params.receivedQuantity - params.damagedQuantity
  );
  const newPhysicalStock = params.existingPhysical + acceptedQuantity;
  const totalReceived = params.alreadyReceived + acceptedQuantity;
  const outstandingQuantity = Math.max(0, params.orderQuantity - totalReceived);
  const nextStatus =
    totalReceived >= params.orderQuantity ? 'received' : 'partially_fulfilled';

  return {
    acceptedQuantity,
    newPhysicalStock,
    totalReceived,
    outstandingQuantity,
    nextStatus,
  };
}
