import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ReserveWeightsSchema,
  VerifyReceiptSchema,
} from '@/lib/contracts';
import {
  calculateReceiptOutcome,
  canPerformReserveAction,
  canTransitionPoStatus,
  computeAvailableStock,
  DEFAULT_RESERVE_WEIGHTS,
  evaluateStockCondition,
  recommendReplenishmentSuppliers,
  type ReserveSupplierInput,
} from '@/lib/relayreserve-logic';

type Row = Record<string, unknown>;

function createInMemoryDb() {
  let seq = 1;
  const nextId = (_prefix: string) => {
    void _prefix;
    return `00000000-0000-4000-8000-${String(seq++).padStart(12, '0')}`;
  };

  const tables: Record<string, Row[]> = {
    warehouse_locations: [],
    warehouse_inventory: [],
    inventory_movements: [],
    replenishment_alerts: [],
    replenishment_orders: [],
    replenishment_order_suppliers: [],
    replenishment_receipts: [],
    replenishment_audit_logs: [],
    suppliers: [],
    offers: [],
    buyers: [],
    requests: [],
  };

  function makeQuery(tableName: string) {
    const filters: Array<(r: Row) => boolean> = [];
    let orderField: string | null = null;
    let orderAsc = true;
    let limitCount: number | null = null;
    let mode: 'select' | 'insert' | 'update' = 'select';
    let payload: Row | Row[] | null = null;

    const execute = (): { data: unknown; error: null | { message: string } } => {
      const rows = tables[tableName] ?? [];
      const now = new Date().toISOString();

      if (mode === 'insert') {
        const items = Array.isArray(payload) ? payload : [payload!];
        const inserted = items.map((item) => {
          const rec: Row = {
            id: (item.id as string) ?? nextId(tableName.slice(0, 4)),
            created_at: (item.created_at as string) ?? now,
            updated_at: (item.updated_at as string) ?? now,
            ...(tableName === 'replenishment_orders'
              ? {
                  po_ref: (item.po_ref as string) ?? `PO-T${seq}`,
                  received_quantity: item.received_quantity ?? 0,
                  damaged_quantity: item.damaged_quantity ?? 0,
                }
              : {}),
            ...item,
          };
          rows.push(rec);
          return rec;
        });
        return { data: Array.isArray(payload) ? inserted : inserted[0], error: null };
      }

      const matched = rows.filter((r) => filters.every((fn) => fn(r)));

      if (mode === 'update') {
        for (const r of matched) {
          Object.assign(r, payload, { updated_at: now });
        }
        return { data: matched, error: null };
      }

      let result: Row[] = matched.map((r) => {
        if (tableName === 'replenishment_order_suppliers') {
          const sup = tables.suppliers.find((s) => s.id === r.supplier_id);
          return {
            ...r,
            supplier: sup ? { name: sup.name, area: sup.area } : null,
          } as Row;
        }
        return { ...r };
      });

      if (orderField) {
        result.sort((a, b) => {
          const av = a[orderField!] as string | number | null;
          const bv = b[orderField!] as string | number | null;
          if (av === bv) return 0;
          if (av === null || av === undefined) return 1;
          if (bv === null || bv === undefined) return -1;
          return (av < bv ? -1 : 1) * (orderAsc ? 1 : -1);
        });
      }
      if (limitCount !== null) {
        result = result.slice(0, limitCount);
      }
      return { data: result, error: null };
    };

    const builder = {
      select: () => builder,
      insert: (data: Row | Row[]) => {
        mode = 'insert';
        payload = data;
        return builder;
      },
      update: (data: Row) => {
        mode = 'update';
        payload = data;
        return builder;
      },
      eq: (col: string, val: unknown) => {
        filters.push((r) => r[col] === val);
        return builder;
      },
      in: (col: string, vals: unknown[]) => {
        filters.push((r) => vals.includes(r[col]));
        return builder;
      },
      not: (col: string, op: string, val: unknown) => {
        if (op === 'is' && val === null) {
          filters.push((r) => r[col] !== null && r[col] !== undefined);
        }
        return builder;
      },
      order: (col: string, opts?: { ascending?: boolean }) => {
        orderField = col;
        orderAsc = opts?.ascending ?? true;
        return builder;
      },
      limit: (n: number) => {
        limitCount = n;
        return builder;
      },
      single: async () => {
        const res = execute();
        const arr = Array.isArray(res.data) ? res.data : [res.data];
        return { data: arr[0] ?? null, error: res.error };
      },
      maybeSingle: async () => {
        const res = execute();
        const arr = Array.isArray(res.data) ? res.data : [res.data];
        return { data: arr[0] ?? null, error: res.error };
      },
      then: (resolve: (val: unknown) => void) => {
        resolve(execute());
      },
    };
    return builder;
  }

  return {
    tables,
    from: (tableName: string) => makeQuery(tableName),
    rpc: async (fn: string, args: Row) => {
      if (fn === 'verify_replenishment_receipt') {
        const order = tables.replenishment_orders.find(
          (o) => o.id === args.p_order_id,
        );
        if (!order) return { data: null, error: { message: 'order_not_found' } };
        const inv = tables.warehouse_inventory.find(
          (i) => i.id === order.inventory_id,
        );
        if (!inv) return { data: null, error: { message: 'inv_not_found' } };

        const recQty = Number(args.p_received_qty);
        const dmgQty = Number(args.p_damaged_qty);
        const accepted = recQty - dmgQty;
        const physBefore = Number(inv.physical_quantity);
        const physAfter = physBefore + accepted;
        const totalReceived = Number(order.received_quantity) + accepted;
        const nextStatus =
          totalReceived >= Number(order.order_quantity)
            ? 'received'
            : 'partially_fulfilled';

        const receiptId = nextId('rcpt');
        tables.replenishment_receipts.push({
          id: receiptId,
          replenishment_order_id: order.id,
          warehouse_id: order.warehouse_id,
          inventory_id: order.inventory_id,
          supplier_id: args.p_supplier_id ?? null,
          received_quantity: recQty,
          damaged_quantity: dmgQty,
          accepted_quantity: accepted,
          invoice_ref: args.p_invoice_ref ?? null,
          notes: args.p_notes ?? null,
          received_by: args.p_received_by ?? null,
          received_at: new Date().toISOString(),
        });

        inv.physical_quantity = physAfter;
        order.received_quantity = totalReceived;
        order.damaged_quantity = Number(order.damaged_quantity) + dmgQty;
        order.status = nextStatus;

        if (accepted > 0) {
          tables.inventory_movements.push({
            id: nextId('mov'),
            warehouse_id: order.warehouse_id,
            inventory_id: order.inventory_id,
            movement_type: 'stock_received',
            quantity: accepted,
            physical_before: physBefore,
            physical_after: physAfter,
            reserved_before: inv.reserved_quantity,
            reserved_after: inv.reserved_quantity,
            reference_type: 'replenishment_receipt',
            reference_id: receiptId,
            performed_by: args.p_received_by ?? null,
            notes: args.p_notes ?? null,
            created_at: new Date().toISOString(),
          });
        }

        if (
          physAfter - Number(inv.reserved_quantity) >
          Number(inv.minimum_stock_level)
        ) {
          for (const a of tables.replenishment_alerts) {
            if (
              a.warehouse_id === order.warehouse_id &&
              a.inventory_id === order.inventory_id &&
              (a.status === 'active' || a.status === 'acknowledged')
            ) {
              a.status = 'resolved';
              a.resolved_at = new Date().toISOString();
            }
          }
        }

        return {
          data: [
            {
              receipt_id: receiptId,
              accepted_quantity: accepted,
              new_physical_quantity: physAfter,
              order_status: nextStatus,
            },
          ],
          error: null,
        };
      }
      return { data: null, error: null };
    },
  };
}

let mockDb = createInMemoryDb();
const mockNotifications: Row[] = [];

vi.mock('@/server/db/admin', () => ({
  admin: {
    from: (table: string) => mockDb.from(table),
    rpc: (fn: string, args: Row) => mockDb.rpc(fn, args),
  },
}));

vi.mock('@/server/services/notifications', () => ({
  recordNotification: async (n: Row) => {
    mockNotifications.push(n);
  },
}));

vi.mock('@/server/services/relaybrain-metrics', () => ({
  loadSupplierPerformanceData: async () => ({
    performanceMap: new Map(),
    latestOffersBySupplier: new Map(),
  }),
}));

vi.mock('@/server/services/offers', () => ({
  createOffers: async (requestId: string, supplierIds: string[]) => ({
    ok: true as const,
    data: supplierIds.map((supId, idx) => {
      const offerId = `offer-${idx + 1}`;
      mockDb.tables.offers.push({
        id: offerId,
        request_id: requestId,
        supplier_id: supId,
        status: 'requested',
        unit_price_inr: null,
      });
      return {
        offerId,
        supplierId: supId,
        supplierName: `Supplier ${supId}`,
        supplierUrl: `https://example.com/s/tok-${idx + 1}`,
        waUrl: `https://wa.me/919999999999`,
        expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      };
    }),
  }),
}));

import {
  approvePurchaseOrder,
  createInventoryItem,
  createWarehouseLocation,
  finalizePurchaseOrderSupplier,
  getReserveDashboardView,
  runStockMonitoringSweep,
  submitPurchaseOrderToSuppliers,
  syncPurchaseOrderSupplierResponses,
  updateDraftPurchaseOrder,
  verifyPurchaseOrderReceipt,
} from '@/server/services/relayreserve';

function makeSupplier(
  id: string,
  overrides: Partial<ReserveSupplierInput> = {}
): ReserveSupplierInput {
  return {
    id,
    name: `Supplier ${id}`,
    area: 'Bhosari MIDC',
    status: 'active',
    categories: ['Bearings'],
    brands: ['SKF'],
    suppliedPartNumbersNorm: ['62052RS'],
    verifiedAt: '2026-01-01T00:00:00Z',
    leadTimeDays: 2,
    ...overrides,
  };
}

describe('RelayReserve stock evaluation', () => {
  it('computes available stock clamped at 0', () => {
    expect(computeAvailableStock(20, 5)).toBe(15);
    expect(computeAvailableStock(5, 10)).toBe(0);
  });

  it('returns normal when available stock is above minimum', () => {
    const res = evaluateStockCondition({
      physicalQuantity: 30,
      reservedQuantity: 5,
      minimumStockLevel: 10,
      pendingDemand: 4,
      openOrderQuantity: 0,
    });
    expect(res.availableStock).toBe(25);
    expect(res.status).toBe('normal');
    expect(res.severity).toBeNull();
    expect(res.needsReplenishment).toBe(false);
  });

  it('returns low_stock at reorder threshold when above 50% and above demand', () => {
    const res = evaluateStockCondition({
      physicalQuantity: 15,
      reservedQuantity: 5,
      minimumStockLevel: 10,
      pendingDemand: 5,
      openOrderQuantity: 0,
    });
    expect(res.availableStock).toBe(10);
    expect(res.status).toBe('low_stock');
    expect(res.severity).toBe('low_stock');
    expect(res.needsReplenishment).toBe(true);
  });

  it('returns critical_stock when available <= 50% of minimum or below pending demand', () => {
    const byHalf = evaluateStockCondition({
      physicalQuantity: 5,
      reservedQuantity: 0,
      minimumStockLevel: 10,
      pendingDemand: 0,
      openOrderQuantity: 0,
    });
    expect(byHalf.status).toBe('critical_stock');
    expect(byHalf.needsReplenishment).toBe(true);

    const byDemand = evaluateStockCondition({
      physicalQuantity: 12,
      reservedQuantity: 4,
      minimumStockLevel: 10,
      pendingDemand: 10,
      openOrderQuantity: 0,
    });
    expect(byDemand.availableStock).toBe(8);
    expect(byDemand.status).toBe('critical_stock');
  });

  it('returns out_of_stock when available stock is zero', () => {
    const res = evaluateStockCondition({
      physicalQuantity: 6,
      reservedQuantity: 6,
      minimumStockLevel: 10,
      pendingDemand: 2,
      openOrderQuantity: 0,
    });
    expect(res.availableStock).toBe(0);
    expect(res.status).toBe('out_of_stock');
    expect(res.severity).toBe('out_of_stock');
    expect(res.needsReplenishment).toBe(true);
  });

  it('suppresses needsReplenishment when open PO covers above minimum', () => {
    const res = evaluateStockCondition({
      physicalQuantity: 8,
      reservedQuantity: 2,
      minimumStockLevel: 10,
      pendingDemand: 2,
      openOrderQuantity: 15,
    });
    expect(res.status).toBe('low_stock');
    expect(res.needsReplenishment).toBe(false);
    expect(res.netProjectedStock).toBe(19);
  });
});

describe('RelayReserve PO state machine', () => {
  it('allows valid lifecycle transitions', () => {
    expect(canTransitionPoStatus('draft_generated', 'pending_approval')).toBe(true);
    expect(canTransitionPoStatus('pending_approval', 'approved')).toBe(true);
    expect(canTransitionPoStatus('approved', 'submitted')).toBe(true);
    expect(canTransitionPoStatus('submitted', 'supplier_accepted')).toBe(true);
    expect(canTransitionPoStatus('supplier_accepted', 'partially_fulfilled')).toBe(true);
    expect(canTransitionPoStatus('partially_fulfilled', 'received')).toBe(true);
    expect(canTransitionPoStatus('received', 'closed')).toBe(true);
  });

  it('blocks skipping approval or mutating terminal states', () => {
    expect(canTransitionPoStatus('draft_generated', 'submitted')).toBe(false);
    expect(canTransitionPoStatus('draft_generated', 'approved')).toBe(false);
    expect(canTransitionPoStatus('pending_approval', 'submitted')).toBe(false);
    expect(canTransitionPoStatus('rejected', 'approved')).toBe(false);
    expect(canTransitionPoStatus('closed', 'received')).toBe(false);
  });
});

describe('RelayReserve supplier ranking', () => {
  it('returns top 5 ranked candidates when 5+ eligible active suppliers exist', () => {
    const suppliers = [
      makeSupplier('s1'),
      makeSupplier('s2'),
      makeSupplier('s3'),
      makeSupplier('s4'),
      makeSupplier('s5'),
      makeSupplier('s6'),
    ];
    const ranked = recommendReplenishmentSuppliers({
      partNumber: '6205-2RS',
      manufacturer: 'SKF',
      category: 'Bearings',
      suppliers,
      performanceBySupplier: {
        s1: { fulfilmentRatePct: 98, avgResponseMin: 10 },
        s2: { fulfilmentRatePct: 90, avgResponseMin: 20 },
        s3: { fulfilmentRatePct: 80, avgResponseMin: 30 },
        s4: { fulfilmentRatePct: 70, avgResponseMin: 40 },
        s5: { fulfilmentRatePct: 60, avgResponseMin: 50 },
        s6: { fulfilmentRatePct: 50, avgResponseMin: 60 },
      },
      quoteBySupplier: {
        s1: { unitPriceInr: 250, leadTimeDays: 1 },
        s2: { unitPriceInr: 270, leadTimeDays: 2 },
      },
    });

    expect(ranked).toHaveLength(5);
    expect(ranked.map((r) => r.rank)).toEqual([1, 2, 3, 4, 5]);
    expect(ranked[0].supplierId).toBe('s1');
    expect(ranked[0].quotedPriceInr).toBe(250);
    expect(ranked[2].quotedPriceInr).toBeUndefined();
  });

  it('excludes inactive suppliers and never fabricates missing candidates or prices', () => {
    const suppliers = [
      makeSupplier('s1', { status: 'active' }),
      makeSupplier('s2', { status: 'suspended' }),
      makeSupplier('s3', { status: 'inactive' }),
    ];
    const ranked = recommendReplenishmentSuppliers({
      partNumber: '6205-2RS',
      manufacturer: 'SKF',
      category: 'Bearings',
      suppliers,
    });

    expect(ranked).toHaveLength(1);
    expect(ranked[0].supplierId).toBe('s1');
    expect(ranked[0].quotedPriceInr).toBeUndefined();
    expect(ranked[0].insufficientHistory).toBe(true);
  });

  it('scores brand+category and category-only fallbacks when no exact part match exists', () => {
    const suppliers = [
      makeSupplier('s_brand', {
        suppliedPartNumbersNorm: [],
        brands: ['SKF'],
        categories: ['Bearings'],
      }),
      makeSupplier('s_cat', {
        suppliedPartNumbersNorm: [],
        brands: ['FAG'],
        categories: ['Bearings'],
      }),
      makeSupplier('s_none', {
        suppliedPartNumbersNorm: [],
        brands: ['ABB'],
        categories: ['Contactors and relays'],
      }),
    ];

    const ranked = recommendReplenishmentSuppliers({
      partNumber: '6205-2RS',
      manufacturer: 'SKF',
      category: 'Bearings',
      suppliers,
      weights: DEFAULT_RESERVE_WEIGHTS,
    });

    expect(ranked.map((r) => r.supplierId)).toEqual([
      's_brand',
      's_cat',
      's_none',
    ]);
    expect(ranked[0].scoreBreakdown.exactPartMatch).toBe(55);
    expect(ranked[1].scoreBreakdown.exactPartMatch).toBe(25);
    expect(ranked[2].scoreBreakdown.exactPartMatch).toBe(0);
  });
});

describe('RelayReserve RBAC & separation of duties', () => {
  it('enforces role permissions and blocks self-approval', () => {
    const wh = canPerformReserveAction(
      { userId: 'u1', role: 'warehouse_admin' },
      'approve_po',
      { createdBy: 'u2', status: 'pending_approval' }
    );
    expect(wh.allowed).toBe(false);

    const opCreate = canPerformReserveAction(
      { userId: 'u2', role: 'procurement_operator' },
      'create_po'
    );
    expect(opCreate.allowed).toBe(true);

    const selfApprove = canPerformReserveAction(
      { userId: 'u2', role: 'purchase_approver' },
      'approve_po',
      { createdBy: 'u2', status: 'pending_approval' }
    );
    expect(selfApprove.allowed).toBe(false);

    const adminSelfApprove = canPerformReserveAction(
      { userId: 'u2', role: 'system_admin' },
      'approve_po',
      { createdBy: 'u2', status: 'pending_approval' }
    );
    expect(adminSelfApprove.allowed).toBe(false);

    const validApprove = canPerformReserveAction(
      { userId: 'u3', role: 'purchase_approver' },
      'approve_po',
      { createdBy: 'u2', status: 'pending_approval' }
    );
    expect(validApprove.allowed).toBe(true);
  });
});

describe('RelayReserve receipt outcome & schemas', () => {
  it('excludes damaged quantity from accepted and physical stock', () => {
    const partial = calculateReceiptOutcome({
      existingPhysical: 4,
      orderQuantity: 20,
      alreadyReceived: 0,
      receivedQuantity: 12,
      damagedQuantity: 2,
    });
    expect(partial.acceptedQuantity).toBe(10);
    expect(partial.newPhysicalStock).toBe(14);
    expect(partial.totalReceived).toBe(10);
    expect(partial.outstandingQuantity).toBe(10);
    expect(partial.nextStatus).toBe('partially_fulfilled');

    const full = calculateReceiptOutcome({
      existingPhysical: 14,
      orderQuantity: 20,
      alreadyReceived: 10,
      receivedQuantity: 10,
      damagedQuantity: 0,
    });
    expect(full.acceptedQuantity).toBe(10);
    expect(full.newPhysicalStock).toBe(24);
    expect(full.outstandingQuantity).toBe(0);
    expect(full.nextStatus).toBe('received');
  });

  it('validates VerifyReceiptSchema and ReserveWeightsSchema', () => {
    expect(
      VerifyReceiptSchema.safeParse({
        receivedQuantity: 5,
        damagedQuantity: 6,
      }).success
    ).toBe(false);

    expect(
      ReserveWeightsSchema.safeParse(DEFAULT_RESERVE_WEIGHTS).success
    ).toBe(true);

    expect(
      ReserveWeightsSchema.safeParse({
        ...DEFAULT_RESERVE_WEIGHTS,
        exactPartMatch: 0.9,
      }).success
    ).toBe(false);
  });
});

describe('RelayReserve service workflow & idempotency', () => {
  const actorCreator = '11111111-1111-4111-8111-111111111111';
  const actorApprover = '22222222-2222-4222-8222-222222222222';
  const supIds = [
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4',
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5',
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa6',
  ];

  beforeEach(() => {
    mockDb = createInMemoryDb();
    mockNotifications.length = 0;
    for (let i = 0; i < supIds.length; i++) {
      mockDb.tables.suppliers.push({
        id: supIds[i],
        name: `Metro Supplier ${i + 1}`,
        type: 'dealer',
        area: 'Bhosari MIDC',
        categories: ['Bearings'],
        brands: ['SKF'],
        verified_at: '2026-01-01T00:00:00Z',
        status: 'active',
      });
    }
  });

  async function seedWarehouseAndLowSku() {
    const whRes = await createWarehouseLocation(
      { name: 'PCMC Depot', code: 'PCMC-01', area: 'Bhosari MIDC' },
      actorCreator,
    );
    expect(whRes.ok).toBe(true);
    if (!whRes.ok) throw new Error('wh failed');

    const invRes = await createInventoryItem(
      {
        warehouseId: whRes.data.id,
        partName: 'SKF Deep Groove Bearing',
        partNumber: '6205-2RS',
        manufacturer: 'SKF',
        category: 'Bearings',
        physicalQuantity: 4,
        reservedQuantity: 0,
        pendingDemand: 2,
        minimumStockLevel: 10,
        reorderQuantity: 20,
        leadTimeDays: 3,
      },
      actorCreator,
    );
    expect(invRes.ok).toBe(true);
    if (!invRes.ok) throw new Error('inv failed');

    return { warehouse: whRes.data, item: invRes.data };
  }

  it('returns empty dashboard view with zero summary when no warehouse exists', async () => {
    const res = await getReserveDashboardView();
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.warehouses).toEqual([]);
    expect(res.data.inventory).toEqual([]);
    expect(res.data.orders).toEqual([]);
    expect(res.data.summary.warehouseCount).toBe(0);
    expect(res.data.summary.totalSkus).toBe(0);
  });

  it('runs idempotent monitoring sweep, creates 1 draft PO with top 5 suppliers, and prevents duplicates', async () => {
    await seedWarehouseAndLowSku();

    const first = await runStockMonitoringSweep(actorCreator);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.data.checkedCount).toBe(1);
    expect(first.data.alertsCreated).toBe(1);
    expect(first.data.draftsCreated).toBe(1);
    expect(first.data.duplicatesSkipped).toBe(0);
    expect(first.data.notificationsSent).toBe(1);

    expect(mockDb.tables.replenishment_orders).toHaveLength(1);
    expect(mockDb.tables.replenishment_orders[0].status).toBe('pending_approval');
    expect(mockDb.tables.replenishment_orders[0].approval_status).toBe('pending');
    expect(mockDb.tables.replenishment_order_suppliers).toHaveLength(5);
    expect(mockDb.tables.replenishment_audit_logs[0].action).toBe('AUTO_DRAFT_GENERATED');

    const second = await runStockMonitoringSweep(actorCreator);
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.data.alertsCreated).toBe(0);
    expect(second.data.draftsCreated).toBe(0);
    expect(second.data.duplicatesSkipped).toBe(1);
    expect(mockDb.tables.replenishment_orders).toHaveLength(1);
  });

  it('auto-resolves active alerts when stock returns to normal', async () => {
    const { item } = await seedWarehouseAndLowSku();

    await runStockMonitoringSweep(actorCreator);
    expect(mockDb.tables.replenishment_alerts[0].status).toBe('active');

    mockDb.tables.warehouse_inventory[0].physical_quantity = 25;
    const sweep2 = await runStockMonitoringSweep(actorCreator);
    expect(sweep2.ok).toBe(true);
    if (!sweep2.ok) return;
    expect(sweep2.data.alertsResolved).toBe(1);
    expect(mockDb.tables.replenishment_alerts[0].status).toBe('resolved');
    expect(item.id).toBe(mockDb.tables.warehouse_inventory[0].id);
  });

  it('never modifies already approved or submitted POs during sweep', async () => {
    await seedWarehouseAndLowSku();
    await runStockMonitoringSweep(actorCreator);

    const orderId = mockDb.tables.replenishment_orders[0].id as string;
    const appRes = await approvePurchaseOrder(
      orderId,
      { notes: 'Approved' },
      actorApprover,
      'purchase_approver',
    );
    expect(appRes.ok).toBe(true);

    const sweep2 = await runStockMonitoringSweep(actorCreator);
    expect(sweep2.ok).toBe(true);
    if (!sweep2.ok) return;
    expect(sweep2.data.duplicatesSkipped).toBe(1);
    expect(mockDb.tables.replenishment_orders[0].status).toBe('approved');
    expect(mockDb.tables.replenishment_orders[0].approval_status).toBe('approved');
  });

  it('blocks submission of unapproved POs and submits once human-approved', async () => {
    await seedWarehouseAndLowSku();
    await runStockMonitoringSweep(actorCreator);
    const orderId = mockDb.tables.replenishment_orders[0].id as string;

    const blocked = await submitPurchaseOrderToSuppliers(
      orderId,
      { supplierIds: [supIds[0]] },
      actorCreator,
      'procurement_operator',
    );
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.code).toBe('forbidden');
    }

    const approved = await approvePurchaseOrder(
      orderId,
      {},
      actorApprover,
      'purchase_approver',
    );
    expect(approved.ok).toBe(true);

    const submitted = await submitPurchaseOrderToSuppliers(
      orderId,
      { supplierIds: [supIds[0], supIds[1]] },
      actorCreator,
      'procurement_operator',
    );
    expect(submitted.ok).toBe(true);
    if (!submitted.ok) return;
    expect(submitted.data.status).toBe('submitted');
    expect(submitted.data.linkedRequestId).toBeTruthy();
    expect(
      submitted.data.suppliers?.filter(
        (s) => s.supplierResponseStatus === 'requested',
      ),
    ).toHaveLength(2);
  });

  it('retains original recommendation rank & score when operator overrides suppliers', async () => {
    await seedWarehouseAndLowSku();
    await runStockMonitoringSweep(actorCreator);
    const orderId = mockDb.tables.replenishment_orders[0].id as string;

    const updated = await updateDraftPurchaseOrder(
      orderId,
      {
        orderQuantity: 25,
        selectedSupplierIds: [supIds[0], supIds[5]],
      },
      actorCreator,
      'procurement_operator',
    );
    expect(updated.ok).toBe(true);
    if (!updated.ok) return;
    expect(updated.data.orderQuantity).toBe(25);

    const sups = updated.data.suppliers ?? [];
    const manual = sups.find((s) => s.supplierId === supIds[5]);
    const removed = sups.find((s) => s.supplierId === supIds[1]);
    expect(manual?.isManualSelection).toBe(true);
    expect(manual?.selectionStatus).toBe('selected');
    expect(removed?.selectionStatus).toBe('removed');
    expect(removed?.recommendationRank).toBe(2);
    expect(removed?.recommendationScore).toBeGreaterThan(0);
  });

  it('handles supplier decline, acceptance sync, and supplier finalization', async () => {
    await seedWarehouseAndLowSku();
    await runStockMonitoringSweep(actorCreator);
    const orderId = mockDb.tables.replenishment_orders[0].id as string;
    await approvePurchaseOrder(orderId, {}, actorApprover, 'purchase_approver');
    await submitPurchaseOrderToSuppliers(
      orderId,
      { supplierIds: [supIds[0], supIds[1]] },
      actorCreator,
      'procurement_operator',
    );

    mockDb.tables.offers[0].status = 'declined';
    mockDb.tables.offers[1].status = 'accepted';
    mockDb.tables.offers[1].unit_price_inr = 240;
    const acceptedSync = await syncPurchaseOrderSupplierResponses(orderId);
    expect(acceptedSync.ok).toBe(true);
    if (!acceptedSync.ok) return;
    expect(acceptedSync.data.status).toBe('supplier_accepted');

    const finalized = await finalizePurchaseOrderSupplier(
      orderId,
      { supplierId: supIds[1], quotedPriceInr: 235, estimatedDeliveryDays: 2 },
      actorCreator,
      'procurement_operator',
    );
    expect(finalized.ok).toBe(true);
    if (!finalized.ok) return;
    expect(finalized.data.estimatedUnitPriceInr).toBe(235);
    expect(finalized.data.estimatedTotalInr).toBe(235 * 20);

    // Separate PO where all suppliers decline -> supplier_declined
    mockDb.tables.replenishment_orders[0].status = 'submitted';
    mockDb.tables.offers[0].status = 'declined';
    mockDb.tables.offers[1].status = 'declined';
    const declinedSync = await syncPurchaseOrderSupplierResponses(orderId);
    expect(declinedSync.ok).toBe(true);
    if (!declinedSync.ok) return;
    expect(declinedSync.data.status).toBe('supplier_declined');
  });

  it('verifies partial and full receipts and resolves active alert once above minimum', async () => {
    await seedWarehouseAndLowSku();
    await runStockMonitoringSweep(actorCreator);
    const orderId = mockDb.tables.replenishment_orders[0].id as string;
    await approvePurchaseOrder(orderId, {}, actorApprover, 'purchase_approver');
    await submitPurchaseOrderToSuppliers(
      orderId,
      { supplierIds: [supIds[0]] },
      actorCreator,
      'procurement_operator',
    );

    const partial = await verifyPurchaseOrderReceipt(
      orderId,
      { supplierId: supIds[0], receivedQuantity: 8, damagedQuantity: 2 },
      actorCreator,
      'warehouse_admin',
    );
    expect(partial.ok).toBe(true);
    if (!partial.ok) return;
    expect(partial.data.status).toBe('partially_fulfilled');
    expect(partial.data.receivedQuantity).toBe(6);
    expect(mockDb.tables.warehouse_inventory[0].physical_quantity).toBe(10);
    expect(mockDb.tables.replenishment_alerts[0].status).toBe('active');

    const full = await verifyPurchaseOrderReceipt(
      orderId,
      { supplierId: supIds[0], receivedQuantity: 14, damagedQuantity: 0 },
      actorCreator,
      'warehouse_admin',
    );
    expect(full.ok).toBe(true);
    if (!full.ok) return;
    expect(full.data.status).toBe('received');
    expect(full.data.receivedQuantity).toBe(20);
    expect(mockDb.tables.warehouse_inventory[0].physical_quantity).toBe(24);
    expect(mockDb.tables.replenishment_alerts[0].status).toBe('resolved');
  });
});
