import { describe, it, expect, vi, beforeEach } from 'vitest';

const {
  mockAdminFrom,
  mockAdminRpc,
  mockCreateSignedUrls,
  mockHitRateLimit,
  mockOperatorOrForbidden,
} = vi.hoisted(() => ({
  mockAdminFrom: vi.fn(),
  mockAdminRpc: vi.fn(),
  mockCreateSignedUrls: vi.fn(),
  mockHitRateLimit: vi.fn(),
  mockOperatorOrForbidden: vi.fn(),
}));

vi.mock('@/server/db/admin', () => ({
  admin: {
    from: mockAdminFrom,
    rpc: mockAdminRpc,
    storage: {
      from: () => ({
        createSignedUrls: mockCreateSignedUrls,
      }),
    },
  },
}));

vi.mock('@/server/rate-limit', () => ({
  hitRateLimit: mockHitRateLimit,
}));

vi.mock('@/server/db/session', () => ({
  requireOperator: vi.fn(),
  operatorOrForbidden: mockOperatorOrForbidden,
}));

import { getBuyerRequestView } from '@/server/views/buyer';
import { getSupplierOfferView } from '@/server/views/supplier';
import { getOpsRequestDetail, searchParts } from '@/server/views/ops';
import { GET as pollRequestGet } from '@/app/api/poll/request/route';

const VALID_TOKEN = 'A'.repeat(43);

function mockBuyerQueries({
  reqRow,
  offerRows = [],
  eventRows = [],
}: {
  reqRow: Record<string, unknown> | null;
  offerRows?: Array<Record<string, unknown>>;
  eventRows?: Array<Record<string, unknown>>;
}) {
  mockAdminFrom.mockImplementation((table: string) => {
    if (table === 'requests') {
      return {
        select: () => ({
          eq: () => ({
            is: () => ({
              maybeSingle: async () => ({ data: reqRow, error: null }),
            }),
          }),
        }),
      };
    }
    if (table === 'offers') {
      return {
        select: () => ({
          eq: () => ({
            in: () => ({
              order: async () => ({ data: offerRows, error: null }),
            }),
          }),
        }),
      };
    }
    if (table === 'events') {
      return {
        select: () => ({
          eq: () => ({
            order: () => ({
              order: async () => ({ data: eventRows, error: null }),
            }),
          }),
        }),
      };
    }
    throw new Error(`Unexpected table: ${table}`);
  });
}

describe('getBuyerRequestView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCreateSignedUrls.mockResolvedValue({ data: [], error: null });
  });

  it('rejects malformed tokens without querying DB', async () => {
    const res = await getBuyerRequestView('bad-token');
    expect(res).toEqual({
      ok: false,
      code: 'not_found',
      message: 'This link is not valid',
    });
    expect(mockAdminFrom).not.toHaveBeenCalled();
  });

  it('redacts supplier identity on unaccepted offers and filters buyer timeline', async () => {
    mockBuyerQueries({
      reqRow: {
        id: 'req-1',
        ref: 'REQ-001',
        status: 'OFFER_RECEIVED',
        is_sample: false,
        part_text: 'Bearing 6205',
        manufacturer: 'SKF',
        part_number: '6205-2RS',
        quantity: 2,
        needed_by: '2026-12-16T04:30:00.000Z',
        urgency: 'now',
        photo_path: 'pending/req.jpg',
        accepted_offer_id: null,
        updated_at: '2026-12-15T10:00:00.000Z',
      },
      offerRows: [
        {
          id: 'off-1',
          status: 'confirmed',
          condition: 'new_sealed',
          part_number_confirmed: '6205-2RS',
          quantity_available: 4,
          unit_price_inr: 450,
          ready_by: '2026-12-15T12:00:00.000Z',
          delivery_mode: 'pickup',
          distance_bucket: 'under_5km',
          photo_path: 'offers/off-1/img.jpg',
          responded_at: '2026-12-15T09:50:00.000Z',
          amended_count: 0,
          supplier: {
            name: 'Secret Bearings Co',
            area: 'Bhosari MIDC',
            type: 'dealer',
          },
        },
      ],
      eventRows: [
        {
          id: 2,
          type: 'MANUAL_NOTE',
          actor: 'operator',
          payload: { text: 'internal' },
          at: '2026-12-15T09:55:00.000Z',
          offer_id: null,
        },
        {
          id: 1,
          type: 'OFFER_CONFIRMED',
          actor: 'supplier',
          payload: { price: 450, qty: 4 },
          at: '2026-12-15T09:50:00.000Z',
          offer_id: 'off-1',
        },
      ],
    });

    mockCreateSignedUrls.mockResolvedValueOnce({
      data: [
        { path: 'pending/req.jpg', signedUrl: 'https://cdn/req.jpg', error: null },
        { path: 'offers/off-1/img.jpg', signedUrl: 'https://cdn/off.jpg', error: null },
      ],
      error: null,
    });

    const res = await getBuyerRequestView(VALID_TOKEN);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const json = JSON.stringify(res.data.view);
    expect(json).not.toContain('Secret Bearings Co');
    expect(res.data.view.offers[0].supplierLabel).toBe('Dealer, Bhosari MIDC');
    expect(res.data.view.acceptedOffer).toBeUndefined();
    expect(res.data.view.can).toEqual({
      accept: true,
      cancel: true,
      markReceived: false,
      reportOutcome: false,
    });
    expect(res.data.view.timeline).toEqual([
      {
        type: 'OFFER_CONFIRMED',
        label: 'A supplier confirmed stock',
        at: '2026-12-15T09:50:00.000Z',
      },
    ]);
    expect(res.data.etag).toMatch(/^[a-f0-9]{64}$/);
  });

  it('reveals acceptedOffer supplier name and area only when accepted_offer_id is set', async () => {
    mockBuyerQueries({
      reqRow: {
        id: 'req-1',
        ref: 'REQ-001',
        status: 'ACCEPTED',
        is_sample: false,
        part_text: 'Bearing 6205',
        manufacturer: null,
        part_number: null,
        quantity: 2,
        needed_by: '2026-12-16T04:30:00.000Z',
        urgency: 'now',
        photo_path: null,
        accepted_offer_id: 'off-1',
        updated_at: '2026-12-15T10:00:00.000Z',
      },
      offerRows: [
        {
          id: 'off-1',
          status: 'accepted',
          condition: 'new_sealed',
          part_number_confirmed: '6205-2RS',
          quantity_available: 4,
          unit_price_inr: 450,
          ready_by: '2026-12-15T12:00:00.000Z',
          delivery_mode: 'pickup',
          distance_bucket: 'under_5km',
          photo_path: null,
          responded_at: '2026-12-15T09:50:00.000Z',
          amended_count: 0,
          supplier: {
            name: 'Revealed Bearings Co',
            area: 'Bhosari MIDC',
            type: 'dealer',
          },
        },
      ],
    });

    const res = await getBuyerRequestView(VALID_TOKEN);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.data.view.acceptedOffer).toEqual({
      offerId: 'off-1',
      supplierName: 'Revealed Bearings Co',
      supplierArea: 'Bhosari MIDC',
    });
    expect(res.data.view.can).toEqual({
      accept: false,
      cancel: false,
      markReceived: true,
      reportOutcome: false,
    });
  });
});

describe('getSupplierOfferView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCreateSignedUrls.mockResolvedValue({ data: [], error: null });
  });

  function mockOfferQuery(offerRow: Record<string, unknown> | null) {
    mockAdminFrom.mockReturnValueOnce({
      select: () => ({
        eq: () => ({
          is: () => ({
            maybeSingle: async () => ({ data: offerRow, error: null }),
          }),
        }),
      }),
    });
  }

  it('returns closed when request or offer is closed', async () => {
    mockOfferQuery({
      id: 'off-1',
      status: 'not_selected',
      expires_at: '2099-01-01T00:00:00.000Z',
      request: {
        id: 'req-1',
        ref: 'REQ-001',
        status: 'ACCEPTED',
        part_text: 'Bearing',
        quantity: 1,
        needed_by: '2099-01-02T00:00:00.000Z',
        buyer: { area: 'Peenya' },
      },
    });

    const res = await getSupplierOfferView(VALID_TOKEN);
    expect(res).toEqual({
      ok: false,
      code: 'closed',
      message: 'This request is closed',
    });
  });

  it('returns expired when expires_at is in the past', async () => {
    mockOfferQuery({
      id: 'off-1',
      status: 'requested',
      expires_at: '2020-01-01T00:00:00.000Z',
      request: {
        id: 'req-1',
        ref: 'REQ-001',
        status: 'SOURCING',
        part_text: 'Bearing',
        quantity: 1,
        needed_by: '2099-01-02T00:00:00.000Z',
        buyer: { area: 'Peenya' },
      },
    });

    const res = await getSupplierOfferView(VALID_TOKEN);
    expect(res).toEqual({
      ok: false,
      code: 'expired',
      message: 'This link has expired',
    });
  });

  it('returns open view with buyerArea only and populates myResponse when submitted', async () => {
    mockOfferQuery({
      id: 'off-1',
      status: 'confirmed',
      condition: 'new_sealed',
      part_number_confirmed: '6205-2RS',
      quantity_available: 3,
      unit_price_inr: 500,
      delivery_mode: 'delivery',
      ready_by: '2099-01-01T10:00:00.000Z',
      photo_path: 'offers/off-1/a.jpg',
      notes: 'In stock',
      expires_at: '2099-01-01T00:00:00.000Z',
      request: {
        id: 'req-1',
        ref: 'REQ-001',
        status: 'OFFER_RECEIVED',
        part_text: 'Bearing',
        manufacturer: 'SKF',
        part_number: '6205-2RS',
        quantity: 2,
        needed_by: '2099-01-02T00:00:00.000Z',
        urgency: 'now',
        photo_path: 'pending/req.jpg',
        is_sample: false,
        buyer: { area: 'Peenya' },
      },
    });

    mockCreateSignedUrls.mockResolvedValueOnce({
      data: [
        { path: 'pending/req.jpg', signedUrl: 'https://cdn/req.jpg', error: null },
        { path: 'offers/off-1/a.jpg', signedUrl: 'https://cdn/off.jpg', error: null },
      ],
      error: null,
    });

    const res = await getSupplierOfferView(VALID_TOKEN);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.data.state).toBe('submitted');
    expect(res.data.part.buyerArea).toBe('Peenya');
    expect(res.data.myResponse).toEqual({
      status: 'confirmed',
      condition: 'new_sealed',
      partNumberConfirmed: '6205-2RS',
      quantityAvailable: 3,
      unitPriceInr: 500,
      deliveryMode: 'delivery',
      readyBy: '2099-01-01T10:00:00.000Z',
      photoUrl: 'https://cdn/off.jpg',
      photoPath: 'offers/off-1/a.jpg',
      notes: 'In stock',
    });
  });
});

describe('ops views', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCreateSignedUrls.mockResolvedValue({ data: [], error: null });
  });

  it('returns forbidden when caller is not an operator', async () => {
    mockOperatorOrForbidden.mockResolvedValue({
      ok: false,
      code: 'forbidden',
      message: 'Not allowed',
    });

    await expect(getOpsRequestDetail('req-1')).resolves.toEqual({
      ok: false,
      code: 'forbidden',
      message: 'Not allowed',
    });
    await expect(searchParts('6205')).resolves.toEqual({
      ok: false,
      code: 'forbidden',
      message: 'Not allowed',
    });
  });

  it('builds OpsRequestDetail with matchHint, phoneDigits, and allowedNext', async () => {
    const mockSupabaseFrom = vi.fn((table: string) => {
      if (table === 'requests') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: 'req-1',
                  ref: 'REQ-001',
                  status: 'OFFER_RECEIVED',
                  category: 'Bearings',
                  manufacturer: 'SKF',
                  part_text: 'Bearing 6205',
                  part_number: '6205-2RS',
                  quantity: 2,
                  needed_by: '2026-12-16T04:30:00.000Z',
                  urgency: 'now',
                  photo_path: null,
                  accepted_offer_id: null,
                  buyer_baseline_minutes: 120,
                  mismatch_count: 0,
                  is_sample: false,
                  buyer: {
                    plant_name: 'Acme Plant',
                    contact_name: 'Rohan',
                    phone: '+91 98765-43210',
                    area: 'Peenya',
                  },
                  offers: [
                    {
                      id: 'off-1',
                      supplier_id: 'sup-1',
                      status: 'confirmed',
                      source: 'link',
                      condition: 'new_sealed',
                      part_number_confirmed: '6205-2RS',
                      quantity_available: 4,
                      unit_price_inr: 450,
                      ready_by: '2026-12-15T12:00:00.000Z',
                      delivery_mode: 'pickup',
                      distance_bucket: 'under_5km',
                      photo_path: null,
                      notes: null,
                      requested_at: '2026-12-15T09:00:00.000Z',
                      responded_at: '2026-12-15T09:50:00.000Z',
                      expires_at: '2026-12-16T09:00:00.000Z',
                      supplier: {
                        name: 'Metro Bearings',
                        phone: '+91 9988776655',
                        area: 'Bhosari',
                        type: 'dealer',
                      },
                    },
                  ],
                },
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === 'events') {
        return {
          select: () => ({
            eq: () => ({
              order: () => ({
                order: async () => ({
                  data: [
                    {
                      id: 1,
                      type: 'OFFER_CONFIRMED',
                      actor: 'supplier',
                      payload: { price: 450, qty: 4 },
                      at: '2026-12-15T09:50:00.000Z',
                      offer_id: 'off-1',
                    },
                  ],
                  error: null,
                }),
              }),
            }),
          }),
        };
      }
      if (table === 'suppliers') {
        return {
          select: () => ({
            order: async () => ({
              data: [
                {
                  id: 'sup-1',
                  name: 'Metro Bearings',
                  type: 'dealer',
                  area: 'Bhosari',
                  phone: '+91 9988776655',
                  categories: ['Bearings'],
                  brands: ['SKF'],
                  is_sample: false,
                },
              ],
              error: null,
            }),
          }),
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    });

    mockOperatorOrForbidden.mockResolvedValue({
      ok: true,
      supabase: { from: mockSupabaseFrom },
      userId: 'op-1',
    });

    const res = await getOpsRequestDetail('req-1');
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.data.buyer.phoneDigits).toBe('919876543210');
    expect(res.data.offers[0].supplierPhoneDigits).toBe('919988776655');
    expect(res.data.suppliers[0].matchHint).toBe('both');
    expect(res.data.allowedNext).toEqual(['SOURCING', 'CANCELLED']);
    expect(res.data.timeline[0].label).toBe(
      'Metro Bearings confirmed at ₹450 for 4',
    );
  });

  it('searchParts calls search_parts RPC with max_rows 8', async () => {
    mockOperatorOrForbidden.mockResolvedValue({
      ok: true,
      supabase: {},
      userId: 'op-1',
    });
    mockAdminRpc.mockResolvedValueOnce({
      data: [
        {
          id: 'p-1',
          part_number: '6205-2RS',
          manufacturer: 'SKF',
          category: 'Bearings',
          description: 'Deep groove ball bearing',
          score: 0.9,
        },
      ],
      error: null,
    });

    const res = await searchParts('6205');
    expect(mockAdminRpc).toHaveBeenCalledWith('search_parts', {
      q: '6205',
      max_rows: 8,
    });
    expect(res).toEqual({
      ok: true,
      data: [
        {
          id: 'p-1',
          partNumber: '6205-2RS',
          manufacturer: 'SKF',
          category: 'Bearings',
          description: 'Deep groove ball bearing',
        },
      ],
    });
  });
});

describe('GET /api/poll/request', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCreateSignedUrls.mockResolvedValue({ data: [], error: null });
  });

  it('returns 404 when token header is missing or malformed', async () => {
    const res = await pollRequestGet(
      new Request('http://localhost/api/poll/request'),
    );
    expect(res.status).toBe(404);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('x-request-id')).toBeTruthy();
  });

  it('returns 429 when rate limited', async () => {
    mockHitRateLimit.mockResolvedValueOnce(false);
    const res = await pollRequestGet(
      new Request('http://localhost/api/poll/request', {
        headers: { 'x-request-token': VALID_TOKEN },
      }),
    );
    expect(res.status).toBe(429);
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('returns 200 with ETag and 304 when If-None-Match matches', async () => {
    mockHitRateLimit.mockResolvedValue(true);
    mockBuyerQueries({
      reqRow: {
        id: 'req-1',
        ref: 'REQ-001',
        status: 'SOURCING',
        is_sample: false,
        part_text: 'Bearing',
        manufacturer: null,
        part_number: null,
        quantity: 1,
        needed_by: '2026-12-16T04:30:00.000Z',
        urgency: 'now',
        photo_path: null,
        accepted_offer_id: null,
        updated_at: '2026-12-15T10:00:00.000Z',
      },
    });

    const res200 = await pollRequestGet(
      new Request('http://localhost/api/poll/request', {
        headers: { 'x-request-token': VALID_TOKEN },
      }),
    );
    expect(res200.status).toBe(200);
    const etag = res200.headers.get('etag');
    expect(etag).toBeTruthy();

    const res304 = await pollRequestGet(
      new Request('http://localhost/api/poll/request', {
        headers: {
          'x-request-token': VALID_TOKEN,
          'if-none-match': etag!,
        },
      }),
    );
    expect(res304.status).toBe(304);
    expect(res304.headers.get('etag')).toBe(etag);
    expect(await res304.text()).toBe('');
  });
});
