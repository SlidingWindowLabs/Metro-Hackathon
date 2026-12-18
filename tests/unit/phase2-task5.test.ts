import { describe, it, expect, vi, beforeEach } from 'vitest';

const {
  mockRpc,
  mockFrom,
  mockVerifyUploaded,
  mockHitRateLimit,
  mockOperatorOrForbidden,
} = vi.hoisted(() => ({
  mockRpc: vi.fn(),
  mockFrom: vi.fn(),
  mockVerifyUploaded: vi.fn(),
  mockHitRateLimit: vi.fn(),
  mockOperatorOrForbidden: vi.fn(),
}));

vi.mock('@/server/db/admin', () => ({
  admin: {
    rpc: mockRpc,
    from: mockFrom,
  },
}));

vi.mock('@/server/env', () => ({
  env: {
    APP_BASE_URL: 'https://part.example.com',
    RATE_LIMIT_SALT: 'test-salt-1234567890',
    RATE_LIMIT_PER_HOUR: 10,
  },
}));

vi.mock('@/server/uploads', () => ({
  verifyUploaded: mockVerifyUploaded,
}));

vi.mock('@/server/rate-limit', () => ({
  hashIp: vi.fn(() => 'iphash'),
  hitRateLimit: mockHitRateLimit,
}));

vi.mock('@/server/db/session', () => ({
  operatorOrForbidden: mockOperatorOrForbidden,
}));

import {
  createOffers,
  submitOfferResponse,
  enterManualOffer,
} from '@/server/services/offers';
import {
  acceptOffer,
  reissueLink,
  revokeLink,
  setRequestStatus,
} from '@/server/services/requests';
import {
  acceptOfferAction,
  cancelRequestAction,
} from '@/server/actions/requests';
import * as operatorActions from '@/server/actions/operator';

const VALID_TOKEN = 'A'.repeat(43);
const REQ_ID = '11111111-1111-4111-8111-111111111111';
const SUP_ID = '22222222-2222-4222-8222-222222222222';
const OFFER_ID = '33333333-3333-4333-8333-333333333333';

describe('Phase 2 Task 5 services and actions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockHitRateLimit.mockResolvedValue(true);
    mockVerifyUploaded.mockResolvedValue(true);
  });

  it('createOffers builds supplierUrl and waUrl from template', async () => {
    mockFrom.mockImplementation((table: string) => {
      if (table === 'requests') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: REQ_ID,
                  ref: 'MP-1234',
                  part_text: '6205 bearing',
                  manufacturer: 'SKF',
                  part_number: '6205-2RS',
                  quantity: 4,
                  needed_by: '2026-12-15T12:30:00.000Z',
                  buyer: { area: 'Peenya' },
                },
                error: null,
              }),
            }),
          }),
        };
      }
      return {
        select: () => ({
          in: async () => ({
            data: [{ id: SUP_ID, name: 'Sri Bearings', phone: '+91 98765 43210' }],
            error: null,
          }),
        }),
      };
    });

    mockRpc.mockResolvedValueOnce({
      data: [
        {
          out_offer_id: OFFER_ID,
          out_supplier_id: SUP_ID,
          out_expires_at: '2026-12-16T12:30:00.000Z',
        },
      ],
      error: null,
    });

    const res = await createOffers(REQ_ID, [SUP_ID]);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data).toHaveLength(1);
    expect(res.data[0].supplierUrl).toMatch(/^https:\/\/part\.example\.com\/s\/[A-Za-z0-9_-]{43}$/);
    expect(res.data[0].waUrl).toMatch(/^https:\/\/wa\.me\/919876543210\?text=/);
    const decoded = decodeURIComponent(res.data[0].waUrl.split('?text=')[1]);
    expect(decoded).toContain('Urgent part needed near Peenya: SKF 6205-2RS, quantity 4, needed by');
    expect(decoded).toContain(res.data[0].supplierUrl);
  });

  it('submitOfferResponse rejects bad token and maps confirmed to submitted', async () => {
    const bad = await submitOfferResponse('short', {
      token: 'short',
      decision: 'decline',
    });
    expect(bad).toEqual({
      ok: false,
      code: 'not_found',
      message: 'This link is not valid',
    });

    mockFrom.mockReturnValueOnce({
      select: () => ({
        eq: () => ({
          is: () => ({
            maybeSingle: async () => ({ data: { id: OFFER_ID }, error: null }),
          }),
        }),
      }),
    });
    mockRpc.mockResolvedValueOnce({ data: 'confirmed', error: null });

    const okRes = await submitOfferResponse(VALID_TOKEN, {
      token: VALID_TOKEN,
      decision: 'have',
      condition: 'new_sealed',
      partNumberConfirmed: '6205-2RS',
      quantityAvailable: 4,
      unitPriceInr: 450,
      deliveryMode: 'pickup',
      readyByLocal: '2026-12-15T18:00',
      photoPath: `offers/${OFFER_ID}/photo.jpg`,
    });

    expect(okRes).toEqual({ ok: true, data: { state: 'submitted' } });
    expect(mockVerifyUploaded).toHaveBeenCalledWith(
      `offers/${OFFER_ID}/photo.jpg`,
      `offers/${OFFER_ID}/`,
    );
  });

  it('enterManualOffer rejects unverified upload and updates meta when distanceBucket set', async () => {
    mockVerifyUploaded.mockResolvedValueOnce(false);
    const rejected = await enterManualOffer({
      offerId: OFFER_ID,
      source: 'phone',
      condition: 'new_sealed',
      partNumberConfirmed: '6205-2RS',
      quantityAvailable: 2,
      unitPriceInr: 500,
      deliveryMode: 'delivery',
      readyByLocal: '2026-12-15T18:00',
      photoPath: `offers/${OFFER_ID}/p.jpg`,
    });
    expect(rejected.ok).toBe(false);
    if (!rejected.ok) expect(rejected.code).toBe('upload_rejected');

    mockVerifyUploaded.mockResolvedValueOnce(true);
    mockRpc.mockResolvedValue({ data: 'confirmed', error: null });
    const okRes = await enterManualOffer({
      offerId: OFFER_ID,
      source: 'whatsapp',
      distanceBucket: 'under_5km',
      condition: 'new_sealed',
      partNumberConfirmed: '6205-2RS',
      quantityAvailable: 2,
      unitPriceInr: 500,
      deliveryMode: 'delivery',
      readyByLocal: '2026-12-15T18:00',
      photoPath: `offers/${OFFER_ID}/p.jpg`,
    });
    expect(okRes).toEqual({ ok: true, data: null });
    expect(mockRpc).toHaveBeenCalledWith('update_offer_meta', {
      p_offer_id: OFFER_ID,
      p_distance_bucket: 'under_5km',
    });
  });

  it('setRequestStatus routes CANCELLED to cancel_request and reissue/revoke call replace_token', async () => {
    mockFrom.mockReturnValueOnce({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: { status: 'SOURCING', accepted_offer_id: null },
            error: null,
          }),
        }),
      }),
    });
    mockRpc.mockResolvedValue({ data: null, error: null });
    const cancelled = await setRequestStatus(REQ_ID, 'CANCELLED');
    expect(cancelled).toEqual({ ok: true, data: { status: 'CANCELLED' } });
    expect(mockRpc).toHaveBeenCalledWith('cancel_request', {
      p_request_id: REQ_ID,
      p_actor: 'operator',
    });

    const reissued = await reissueLink('offer', OFFER_ID);
    expect(reissued.ok).toBe(true);
    if (reissued.ok) {
      expect(reissued.data.url).toMatch(/^https:\/\/part\.example\.com\/s\/[A-Za-z0-9_-]{43}$/);
    }

    const revoked = await revokeLink('request', REQ_ID);
    expect(revoked).toEqual({ ok: true, data: null });
    expect(mockRpc).toHaveBeenLastCalledWith('replace_token', {
      p_kind: 'request',
      p_id: REQ_ID,
      p_new_hash: null,
      p_actor: 'operator',
    });
  });

  it('buyer actions enforce TOKEN_RE and rate limit', async () => {
    const bad = await acceptOfferAction({ token: 'bad', offerId: OFFER_ID });
    expect(bad).toEqual({
      ok: false,
      code: 'not_found',
      message: 'This link is not valid',
    });

    mockHitRateLimit.mockResolvedValueOnce(false);
    const limited = await cancelRequestAction(VALID_TOKEN);
    expect(limited.ok).toBe(false);
    if (!limited.ok) expect(limited.code).toBe('rate_limited');
  });

  it('acceptOffer resolves token and calls accept_offer RPC', async () => {
    mockFrom.mockReturnValueOnce({
      select: () => ({
        eq: () => ({
          is: () => ({
            maybeSingle: async () => ({ data: { id: REQ_ID }, error: null }),
          }),
        }),
      }),
    });
    mockRpc.mockResolvedValueOnce({ data: null, error: null });
    const res = await acceptOffer(VALID_TOKEN, OFFER_ID);
    expect(res).toEqual({ ok: true, data: { status: 'ACCEPTED' } });
  });

  it('every export of server/actions/operator.ts calls operatorOrForbidden first', async () => {
    mockOperatorOrForbidden.mockResolvedValue({
      ok: false,
      code: 'forbidden',
      message: 'Not allowed',
    });

    const exportsList = Object.entries(operatorActions);
    expect(exportsList.length).toBe(9);

    for (const [, fn] of exportsList) {
      const res = await (fn as (arg: unknown) => Promise<{ ok: boolean; code?: string }>)({});
      expect(res).toEqual({
        ok: false,
        code: 'forbidden',
        message: 'Not allowed',
      });
    }
    expect(mockOperatorOrForbidden).toHaveBeenCalledTimes(9);
  });
});
