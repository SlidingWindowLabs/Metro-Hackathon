import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockCreateSignedUploadUrl } = vi.hoisted(() => ({
  mockCreateSignedUploadUrl: vi.fn(),
}));

vi.mock('@/server/db/admin', () => ({
  admin: {
    storage: {
      from: () => ({
        createSignedUploadUrl: mockCreateSignedUploadUrl,
      }),
    },
  },
}));

import {
  AcceptOfferSchema,
  CreateOffersSchema,
  LogEventSchema,
  ManualOfferSchema,
  MarkOutcomeSchema,
  OfferResponseSchema,
  SetOfferStatusSchema,
  SetRequestStatusSchema,
  SignUploadSchema,
  UpdateOfferMetaSchema,
} from '@/lib/contracts';
import { formatTimelineLabel } from '@/lib/labels';
import { getAllowedNextForOperator, REQUEST_TRANSITIONS } from '@/lib/states';
import { signUpload } from '@/server/uploads';

const VALID_TOKEN = 'A'.repeat(43);
const VALID_UUID = '550e8400-e29b-41d4-a716-446655440000';

function futureIstLocal(offsetMinutes: number): string {
  const istMs = Date.now() + offsetMinutes * 60_000 + 330 * 60_000;
  const d = new Date(istMs);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

describe('Phase 2 SignUploadSchema', () => {
  it('validates request, offer, and ops variants', () => {
    expect(
      SignUploadSchema.safeParse({
        kind: 'request',
        contentType: 'image/jpeg',
        size: 1024,
      }).success,
    ).toBe(true);

    expect(
      SignUploadSchema.safeParse({
        kind: 'offer',
        token: VALID_TOKEN,
        contentType: 'image/png',
        size: 1024,
      }).success,
    ).toBe(true);

    expect(
      SignUploadSchema.safeParse({
        kind: 'offer',
        token: 'short',
        contentType: 'image/png',
        size: 1024,
      }).success,
    ).toBe(false);

    expect(
      SignUploadSchema.safeParse({
        kind: 'ops',
        offerId: VALID_UUID,
        contentType: 'image/webp',
        size: 2048,
      }).success,
    ).toBe(true);

    expect(
      SignUploadSchema.safeParse({
        kind: 'ops',
        offerId: 'not-a-uuid',
        contentType: 'image/webp',
        size: 2048,
      }).success,
    ).toBe(false);
  });
});

describe('Phase 2 Zod schemas', () => {
  it('OfferResponseSchema handles decline and have with bounds', () => {
    expect(
      OfferResponseSchema.safeParse({
        token: VALID_TOKEN,
        decision: 'decline',
      }).success,
    ).toBe(true);

    const haveValid = OfferResponseSchema.safeParse({
      token: VALID_TOKEN,
      idempotencyKey: VALID_UUID,
      decision: 'have',
      condition: 'new_sealed',
      partNumberConfirmed: 'SKF 6205-2RS',
      quantityAvailable: 5,
      unitPriceInr: 450.5,
      deliveryMode: 'delivery',
      readyByLocal: futureIstLocal(30),
      photoPath: `offers/${VALID_UUID}/pic.jpg`,
      notes: 'In stock',
    });
    expect(haveValid.success).toBe(true);

    expect(
      OfferResponseSchema.safeParse({
        token: VALID_TOKEN,
        decision: 'have',
        condition: 'new_sealed',
        partNumberConfirmed: 'SKF 6205-2RS',
        quantityAvailable: 5,
        unitPriceInr: 450.123,
        deliveryMode: 'delivery',
        readyByLocal: futureIstLocal(30),
        photoPath: `offers/${VALID_UUID}/pic.jpg`,
      }).success,
    ).toBe(false);

    expect(
      OfferResponseSchema.safeParse({
        token: VALID_TOKEN,
        decision: 'have',
        condition: 'new_sealed',
        partNumberConfirmed: 'SKF 6205-2RS',
        quantityAvailable: 5,
        unitPriceInr: 450,
        deliveryMode: 'delivery',
        readyByLocal: futureIstLocal(-10),
        photoPath: `offers/${VALID_UUID}/pic.jpg`,
      }).success,
    ).toBe(false);
  });

  it('ManualOfferSchema, CreateOffersSchema, AcceptOfferSchema, SetRequestStatusSchema, SetOfferStatusSchema, UpdateOfferMetaSchema', () => {
    expect(
      ManualOfferSchema.safeParse({
        offerId: VALID_UUID,
        source: 'whatsapp',
        distanceBucket: 'under_5km',
        condition: 'new_open',
        partNumberConfirmed: '6205',
        quantityAvailable: 2,
        unitPriceInr: 19.99,
        deliveryMode: 'pickup',
        readyByLocal: futureIstLocal(60),
        photoPath: `offers/${VALID_UUID}/a.png`,
      }).success,
    ).toBe(true);

    expect(
      CreateOffersSchema.safeParse({
        requestId: VALID_UUID,
        supplierIds: [VALID_UUID],
      }).success,
    ).toBe(true);

    expect(
      CreateOffersSchema.safeParse({
        requestId: VALID_UUID,
        supplierIds: [],
      }).success,
    ).toBe(false);

    expect(
      AcceptOfferSchema.safeParse({ token: VALID_TOKEN, offerId: VALID_UUID })
        .success,
    ).toBe(true);

    expect(
      SetRequestStatusSchema.safeParse({
        requestId: VALID_UUID,
        toStatus: 'NO_SUPPLY',
      }).success,
    ).toBe(true);

    expect(
      SetOfferStatusSchema.safeParse({
        offerId: VALID_UUID,
        toStatus: 'no_reply',
      }).success,
    ).toBe(true);

    expect(
      UpdateOfferMetaSchema.safeParse({
        offerId: VALID_UUID,
        distanceBucket: '5_15km',
      }).success,
    ).toBe(true);
  });

  it('MarkOutcomeSchema enforces reason for not_fitted', () => {
    expect(
      MarkOutcomeSchema.safeParse({ token: VALID_TOKEN, outcome: 'received' })
        .success,
    ).toBe(true);
    expect(
      MarkOutcomeSchema.safeParse({
        token: VALID_TOKEN,
        outcome: 'not_fitted',
        reason: 'ok',
      }).success,
    ).toBe(false);
    expect(
      MarkOutcomeSchema.safeParse({
        token: VALID_TOKEN,
        outcome: 'not_fitted',
        reason: 'Shaft bore was 20mm not 25mm',
      }).success,
    ).toBe(true);
  });

  it('LogEventSchema validates payload per type', () => {
    expect(
      LogEventSchema.safeParse({
        requestId: VALID_UUID,
        type: 'MANUAL_NOTE',
        text: 'Called dealer',
      }).success,
    ).toBe(true);
    expect(
      LogEventSchema.safeParse({
        requestId: VALID_UUID,
        type: 'MANUAL_NOTE',
      }).success,
    ).toBe(false);
    expect(
      LogEventSchema.safeParse({
        requestId: VALID_UUID,
        offerId: VALID_UUID,
        type: 'PHYSICAL_CHECK',
        matches: true,
      }).success,
    ).toBe(true);
    expect(
      LogEventSchema.safeParse({
        requestId: VALID_UUID,
        type: 'PHYSICAL_CHECK',
      }).success,
    ).toBe(false);
  });
});

describe('formatTimelineLabel', () => {
  it('hides internal events from buyer and shows plain language', () => {
    expect(
      formatTimelineLabel(
        { type: 'OFFER_DECLINED', actor: 'supplier' },
        { audience: 'buyer', supplierName: 'Apex' },
      ),
    ).toBeNull();
    expect(
      formatTimelineLabel(
        { type: 'OFFER_STATUS_CHANGED', actor: 'operator', payload: { to: 'no_reply' } },
        { audience: 'buyer', supplierName: 'Apex' },
      ),
    ).toBeNull();
    expect(
      formatTimelineLabel(
        { type: 'STATUS_CHANGED', actor: 'operator', payload: { to: 'SOURCING' } },
        { audience: 'buyer' },
      ),
    ).toBeNull();
    expect(
      formatTimelineLabel(
        { type: 'STATUS_CHANGED', actor: 'operator', payload: { to: 'READY' } },
        { audience: 'buyer' },
      ),
    ).toBe('Your part is ready or on its way');
  });

  it('formats operator labels with supplier name and payload', () => {
    expect(
      formatTimelineLabel(
        { type: 'OFFER_STATUS_CHANGED', actor: 'operator', payload: { to: 'no_reply' } },
        { audience: 'operator', supplierName: 'Apex Bearings' },
      ),
    ).toBe('Apex Bearings marked no_reply');
    expect(
      formatTimelineLabel(
        { type: 'OFFER_CONFIRMED', actor: 'supplier', payload: { price: 450, qty: 4 } },
        { audience: 'operator', supplierName: 'Apex Bearings' },
      ),
    ).toBe('Apex Bearings confirmed at ₹450 for 4');
    expect(
      formatTimelineLabel(
        { type: 'PHYSICAL_CHECK', actor: 'operator', payload: { matches: false } },
        { audience: 'operator' },
      ),
    ).toBe('Physical check: does not match');
  });
});

describe('REQUEST_TRANSITIONS and getAllowedNextForOperator', () => {
  it('contains all 22 seeded transitions', () => {
    expect(REQUEST_TRANSITIONS).toHaveLength(22);
  });

  it('filters operator transitions properly', () => {
    expect(getAllowedNextForOperator('NEW', false)).toEqual([
      'SOURCING',
      'NO_SUPPLY',
      'CANCELLED',
    ]);
    expect(getAllowedNextForOperator('OFFER_RECEIVED', false)).toEqual([
      'SOURCING',
      'CANCELLED',
    ]);
    expect(getAllowedNextForOperator('ACCEPTED', false)).toEqual([
      'RECEIVED',
      'CANCELLED',
    ]);
    expect(getAllowedNextForOperator('ACCEPTED', true)).toEqual([
      'READY',
      'RECEIVED',
      'CANCELLED',
    ]);
    expect(getAllowedNextForOperator('RECEIVED', true)).toEqual([
      'CLOSED_FITTED',
      'CLOSED_MISMATCH',
      'CANCELLED',
    ]);
  });
});

describe('signUpload for offer and ops', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('signs offers/<offerId>/<uuid>.<ext> for offer and ops', async () => {
    mockCreateSignedUploadUrl.mockImplementation(async (path: string) => ({
      data: { path, token: 'tok', signedUrl: 'https://example.com/upload' },
      error: null,
    }));

    const offerRes = await signUpload('offer', {
      offerId: VALID_UUID,
      contentType: 'image/png',
      size: 512,
    });
    expect(offerRes.ok).toBe(true);
    if (offerRes.ok) {
      expect(offerRes.data.path).toMatch(
        new RegExp(`^offers/${VALID_UUID}/[0-9a-f-]+\\.png$`),
      );
    }

    const opsRes = await signUpload('ops', {
      offerId: VALID_UUID,
      contentType: 'image/webp',
      size: 512,
    });
    expect(opsRes.ok).toBe(true);
    if (opsRes.ok) {
      expect(opsRes.data.path).toMatch(
        new RegExp(`^offers/${VALID_UUID}/[0-9a-f-]+\\.webp$`),
      );
    }

    const missingId = await signUpload('offer', {
      contentType: 'image/png',
      size: 512,
    });
    expect(missingId.ok).toBe(false);
    if (!missingId.ok) {
      expect(missingId.code).toBe('upload_rejected');
    }
  });
});
