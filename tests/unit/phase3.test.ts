import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  mockOperatorOrForbidden,
  mockSessionRpc,
  mockSessionFrom,
  mockAdminFrom,
  mockGetBucket,
} = vi.hoisted(() => ({
  mockOperatorOrForbidden: vi.fn(),
  mockSessionRpc: vi.fn(),
  mockSessionFrom: vi.fn(),
  mockAdminFrom: vi.fn(),
  mockGetBucket: vi.fn(),
}));

vi.mock('@/server/db/session', () => ({
  requireOperator: vi.fn(),
  operatorOrForbidden: mockOperatorOrForbidden,
}));

vi.mock('@/server/db/admin', () => ({
  admin: {
    from: mockAdminFrom,
    storage: {
      getBucket: mockGetBucket,
    },
  },
}));

import { csvCell, toCsv } from '@/server/csv';
import { getMetricsSummary } from '@/server/views/metrics';
import { GET as exportGet } from '@/app/ops/export/route';
import { GET as healthGet } from '@/app/api/health/route';

describe('csvCell and toCsv', () => {
  it('neutralizes leading formula characters and quotes embedded quotes', () => {
    expect(csvCell('=SUM(A1:A2)')).toBe('"\'=SUM(A1:A2)"');
    expect(csvCell('+1234')).toBe('"\'+1234"');
    expect(csvCell('-5')).toBe('"\'-5"');
    expect(csvCell('@cmd')).toBe('"\'@cmd"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell(null)).toBe('""');
    expect(csvCell(undefined)).toBe('""');
    expect(csvCell(0)).toBe('"0"');
    expect(csvCell(false)).toBe('"false"');
  });

  it('builds RFC-style CSV rows', () => {
    const csv = toCsv(['ref', 'note'], [['MP-001', '=EVIL()']]);
    expect(csv).toBe('"ref","note"\r\n"MP-001","\'=EVIL()"\r\n');
  });
});

describe('getMetricsSummary', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns forbidden when operatorOrForbidden fails', async () => {
    mockOperatorOrForbidden.mockResolvedValue({
      ok: false,
      code: 'forbidden',
      message: 'Not allowed',
    });

    const res = await getMetricsSummary();
    expect(res).toEqual({
      ok: false,
      code: 'forbidden',
      message: 'Not allowed',
    });
    expect(mockSessionRpc).not.toHaveBeenCalled();
  });

  it('maps null medians and nullable fields to undefined while preserving 0, false, and n', async () => {
    mockOperatorOrForbidden.mockResolvedValue({
      ok: true,
      userId: 'op-1',
      supabase: {
        rpc: mockSessionRpc,
        from: mockSessionFrom,
      },
    });

    mockSessionRpc.mockResolvedValue({
      data: {
        includeSample: true,
        counts: {
          requests: 2,
          withConfirmedOffer: 1,
          accepted: 1,
          received: 1,
          fitted: 0,
        },
        ttfcMin: { median: null, n: 0 },
        timeToAcceptMin: { median: 0, n: 1 },
        timeToReceiptMin: { median: 42.5, n: 1 },
        fulfilment: { onTime: 0, total: 2 },
        confirmationAccuracy: { matched: 1, checked: 1 },
        technicalAcceptance: { fitted: 0, received: 1 },
        rows: [
          {
            ref: 'MP-101',
            createdAt: '2026-12-15T10:00:00Z',
            status: 'RECEIVED',
            ttfcMin: null,
            baselineMin: null,
            onTime: false,
            isSample: true,
          },
          {
            ref: 'MP-102',
            createdAt: '2026-12-15T11:00:00Z',
            status: 'NEW',
            ttfcMin: 0,
            baselineMin: 120,
            onTime: null,
            isSample: false,
          },
        ],
        suppliers: [
          {
            supplierId: 'sup-1',
            name: 'Apex',
            sent: 3,
            confirmed: 1,
            avgResponseMin: null,
          },
        ],
      },
      error: null,
    });

    const res = await getMetricsSummary(true);
    expect(mockSessionRpc).toHaveBeenCalledWith('metrics_summary', {
      p_include_sample: true,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.data.ttfcMin).toEqual({ median: undefined, n: 0 });
    expect(res.data.timeToAcceptMin).toEqual({ median: 0, n: 1 });
    expect(res.data.timeToReceiptMin).toEqual({ median: 42.5, n: 1 });
    expect(res.data.rows[0]).toEqual({
      ref: 'MP-101',
      createdAt: '2026-12-15T10:00:00Z',
      status: 'RECEIVED',
      ttfcMin: undefined,
      baselineMin: undefined,
      onTime: false,
      isSample: true,
    });
    expect(res.data.rows[1]).toEqual({
      ref: 'MP-102',
      createdAt: '2026-12-15T11:00:00Z',
      status: 'NEW',
      ttfcMin: 0,
      baselineMin: 120,
      onTime: undefined,
      isSample: false,
    });
    expect(res.data.suppliers[0]).toEqual({
      supplierId: 'sup-1',
      name: 'Apex',
      sent: 3,
      confirmed: 1,
      avgResponseMin: undefined,
    });
  });
});

describe('GET /ops/export', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 403 when caller is not an operator', async () => {
    mockOperatorOrForbidden.mockResolvedValue({
      ok: false,
      code: 'forbidden',
      message: 'Not allowed',
    });

    const res = await exportGet(new Request('http://localhost/ops/export'));
    expect(res.status).toBe(403);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({
      ok: false,
      code: 'forbidden',
      message: 'Not allowed',
    });
  });

  it('exports requests CSV without phone numbers and filters sample by default', async () => {
    const mockEq = vi.fn().mockResolvedValue({
      data: [
        {
          ref: 'MP-001',
          created_at: '2026-12-15T10:00:00.000Z',
          needed_by: '2026-12-15T14:00:00.000Z',
          status: 'OFFER_RECEIVED',
          urgency: 'now',
          part_text: '=6205 bearing',
          part_number: '6205-2RS',
          quantity: 4,
          buyer: { area: 'Peenya' },
          first_offer_at: '2026-12-15T10:15:00.000Z',
          accepted_at: null,
          received_at: null,
          buyer_baseline_minutes: 180,
          mismatch_count: 0,
          is_sample: false,
        },
      ],
      error: null,
    });
    const mockLimit = vi.fn(() => ({ eq: mockEq }));
    const mockOrder = vi.fn(() => ({ limit: mockLimit }));
    const mockSelect = vi.fn((_cols: string) => ({ order: mockOrder }));

    mockOperatorOrForbidden.mockResolvedValue({
      ok: true,
      userId: 'op-1',
      supabase: {
        from: mockSessionFrom.mockReturnValue({ select: mockSelect }),
        rpc: mockSessionRpc,
      },
    });

    const res = await exportGet(new Request('http://localhost/ops/export'));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/csv; charset=utf-8');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('content-disposition')).toMatch(
      /^attachment; filename="missing-part-requests-\d{8}\.csv"$/,
    );

    const selectArg = mockSelect.mock.calls[0][0] as string;
    expect(selectArg).not.toContain('phone');
    expect(mockEq).toHaveBeenCalledWith('is_sample', false);

    const body = await res.text();
    const [headerLine, rowLine] = body.trimEnd().split('\r\n');
    expect(headerLine).toBe(
      '"ref","created_at","needed_by","status","urgency","part_text","part_number","quantity","buyer_area","first_offer_at","accepted_at","received_at","ttfc_min","baseline_min","mismatch_count","is_sample"',
    );
    expect(rowLine).toContain('"\'=6205 bearing"');
    expect(rowLine).toContain('"Peenya"');
    expect(rowLine).toContain('"15"');
  });

  it('exports metrics CSV when type=metrics&includeSample=true', async () => {
    mockOperatorOrForbidden.mockResolvedValue({
      ok: true,
      userId: 'op-1',
      supabase: {
        rpc: mockSessionRpc,
        from: mockSessionFrom,
      },
    });
    mockSessionRpc.mockResolvedValue({
      data: {
        includeSample: true,
        counts: {
          requests: 1,
          withConfirmedOffer: 1,
          accepted: 1,
          received: 1,
          fitted: 1,
        },
        ttfcMin: { median: 12, n: 1 },
        timeToAcceptMin: { median: 20, n: 1 },
        timeToReceiptMin: { median: 60, n: 1 },
        fulfilment: { onTime: 1, total: 1 },
        confirmationAccuracy: { matched: 1, checked: 1 },
        technicalAcceptance: { fitted: 1, received: 1 },
        rows: [
          {
            ref: 'MP-200',
            createdAt: '2026-12-15T09:00:00Z',
            status: 'CLOSED_FITTED',
            ttfcMin: 12,
            baselineMin: 90,
            onTime: true,
            isSample: true,
          },
        ],
        suppliers: [],
      },
      error: null,
    });

    const res = await exportGet(
      new Request('http://localhost/ops/export?type=metrics&includeSample=true'),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('content-disposition')).toMatch(
      /^attachment; filename="missing-part-metrics-\d{8}\.csv"$/,
    );

    const body = await res.text();
    const [headerLine, rowLine] = body.trimEnd().split('\r\n');
    expect(headerLine).toBe(
      '"ref","created_at","status","ttfc_min","baseline_min","on_time","is_sample"',
    );
    expect(rowLine).toBe(
      '"MP-200","2026-12-15T09:00:00Z","CLOSED_FITTED","12","90","true","true"',
    );
  });
});

describe('GET /api/health', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 200 when db and storage are healthy', async () => {
    mockAdminFrom.mockReturnValue({
      select: () => ({
        limit: async () => ({ data: [{ from_status: 'NEW' }], error: null }),
      }),
    });
    mockGetBucket.mockResolvedValue({
      data: { id: 'part-photos' },
      error: null,
    });

    const res = await healthGet();
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const json = await res.json();
    expect(json).toEqual({
      ok: true,
      db: true,
      storage: true,
      commit: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? null,
    });
  });

  it('returns 503 without error text when db or storage fails', async () => {
    mockAdminFrom.mockReturnValue({
      select: () => ({
        limit: async () => ({
          data: null,
          error: { message: 'secret connection string' },
        }),
      }),
    });
    mockGetBucket.mockResolvedValue({
      data: null,
      error: { message: 'bucket missing' },
    });

    const res = await healthGet();
    expect(res.status).toBe(503);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const json = await res.json();
    expect(json).toEqual({
      ok: false,
      db: false,
      storage: false,
    });
  });
});
