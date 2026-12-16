import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TOKEN_RE, type CreateRequestInput } from '@/lib/contracts';

const hasLiveEnv = Boolean(
  process.env.SUPABASE_SECRET_KEY &&
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.RATE_LIMIT_SALT,
);

const MINIMAL_JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

function extractToken(url: string): string {
  const idx = url.lastIndexOf('/s/');
  if (idx === -1) throw new Error(`Unexpected supplierUrl: ${url}`);
  return url.slice(idx + 3);
}

describe.skipIf(!hasLiveEnv)('live Supabase backend integration', () => {
  let admin: (typeof import('@/server/db/admin'))['admin'];
  let createRequest: (typeof import('@/server/services/requests'))['createRequest'];
  let acceptOffer: (typeof import('@/server/services/requests'))['acceptOffer'];
  let createOffers: (typeof import('@/server/services/offers'))['createOffers'];
  let submitOfferResponse: (typeof import('@/server/services/offers'))['submitOfferResponse'];
  let getBuyerStubByToken: (typeof import('@/server/views/buyer'))['getBuyerStubByToken'];

  const createdRequestIds: string[] = [];
  const createdBuyerIds: string[] = [];
  const createdSupplierIds: string[] = [];
  const uploadedPhotoPaths: string[] = [];

  beforeAll(async () => {
    ({ admin } = await import('@/server/db/admin'));
    ({ createRequest, acceptOffer } = await import('@/server/services/requests'));
    ({ createOffers, submitOfferResponse } = await import(
      '@/server/services/offers'
    ));
    ({ getBuyerStubByToken } = await import('@/server/views/buyer'));
  });

  afterAll(async () => {
    if (uploadedPhotoPaths.length > 0) {
      await admin.storage.from('part-photos').remove(uploadedPhotoPaths);
    }
    if (createdRequestIds.length > 0) {
      await admin.from('requests').delete().in('id', createdRequestIds);
    }
    if (createdBuyerIds.length > 0) {
      await admin.from('buyers').delete().in('id', createdBuyerIds);
    }
    if (createdSupplierIds.length > 0) {
      await admin.from('suppliers').delete().in('id', createdSupplierIds);
    }
  });

  it('rotates buyer token on idempotency replay and races acceptOffer safely', async () => {
    const idempotencyKey = randomUUID();
    const neededByIso = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    const readyByIso = new Date(Date.now() + 60 * 60 * 1000).toISOString();

    const input: CreateRequestInput = {
      idempotencyKey,
      partText: 'SKF 6205-2RS deep groove ball bearing',
      manufacturer: 'SKF',
      partNumber: '6205-2RS',
      quantity: 2,
      category: 'Bearings',
      neededByLocal: neededByIso,
      urgency: 'now',
      plantName: 'Test Integration Plant',
      contactName: 'Test Buyer',
      phone: '9876543210',
      area: 'Peenya',
      consent: true,
    };

    const first = await createRequest(input, { ipHash: 'test-ip-hash' });
    expect(first.ok).toBe(true);
    if (!first.ok) return;

    const replay = await createRequest(input, { ipHash: 'test-ip-hash' });
    expect(replay.ok).toBe(true);
    if (!replay.ok) return;

    expect(replay.data.ref).toBe(first.data.ref);
    expect(replay.data.token).not.toBe(first.data.token);

    const oldLookup = await getBuyerStubByToken(first.data.token);
    expect(oldLookup.ok).toBe(false);
    if (!oldLookup.ok) {
      expect(oldLookup.code).toBe('not_found');
    }

    const newLookup = await getBuyerStubByToken(replay.data.token);
    expect(newLookup.ok).toBe(true);

    const { data: reqRow, error: reqErr } = await admin
      .from('requests')
      .select('id, buyer_id, token_hash')
      .eq('ref', replay.data.ref)
      .single();
    expect(reqErr).toBeNull();
    expect(reqRow).toBeTruthy();
    if (!reqRow) return;

    createdRequestIds.push(reqRow.id);
    createdBuyerIds.push(reqRow.buyer_id);

    await admin
      .from('requests')
      .update({ is_sample: true })
      .eq('id', reqRow.id);
    await admin
      .from('buyers')
      .update({ is_sample: true })
      .eq('id', reqRow.buyer_id);

    const { data: suppliers, error: supErr } = await admin
      .from('suppliers')
      .insert([
        {
          name: 'Test Supplier A',
          type: 'dealer',
          phone: '9811111111',
          area: 'Peenya',
          is_sample: true,
        },
        {
          name: 'Test Supplier B',
          type: 'dealer',
          phone: '9822222222',
          area: 'Bommasandra',
          is_sample: true,
        },
      ])
      .select('id');
    expect(supErr).toBeNull();
    expect(suppliers).toHaveLength(2);
    if (!suppliers || suppliers.length < 2) return;

    createdSupplierIds.push(suppliers[0].id, suppliers[1].id);

    const offersResult = await createOffers(
      reqRow.id,
      suppliers.map((s) => s.id),
    );
    expect(offersResult.ok).toBe(true);
    if (!offersResult.ok) return;
    expect(offersResult.data).toHaveLength(2);

    for (const offer of offersResult.data) {
      const photoPath = `offers/${offer.offerId}/test.jpg`;
      const { error: uploadErr } = await admin.storage
        .from('part-photos')
        .upload(photoPath, MINIMAL_JPEG, { contentType: 'image/jpeg' });
      expect(uploadErr).toBeNull();
      uploadedPhotoPaths.push(photoPath);

      const offerToken = extractToken(offer.supplierUrl);
      const res = await submitOfferResponse(offerToken, {
        token: offerToken,
        decision: 'have',
        condition: 'new_sealed',
        partNumberConfirmed: '6205-2RS',
        quantityAvailable: 2,
        unitPriceInr: 450,
        deliveryMode: 'pickup',
        readyByLocal: readyByIso,
        photoPath,
      });
      expect(res.ok).toBe(true);
    }

    const [accept1, accept2] = await Promise.all([
      acceptOffer(replay.data.token, offersResult.data[0].offerId),
      acceptOffer(replay.data.token, offersResult.data[1].offerId),
    ]);

    const outcomes = [accept1, accept2];
    const successes = outcomes.filter((r) => r.ok);
    const conflicts = outcomes.filter((r) => !r.ok && r.code === 'conflict');
    expect(successes).toHaveLength(1);
    expect(conflicts).toHaveLength(1);

    // AC-001: no raw 43-char base64url token stored in requests.token_hash or offers.token_hash
    const { data: reqHashRow } = await admin
      .from('requests')
      .select('token_hash')
      .eq('id', reqRow.id)
      .single();
    expect(reqHashRow?.token_hash).toBeTruthy();
    expect(TOKEN_RE.test(reqHashRow!.token_hash)).toBe(false);

    const { data: offerHashRows } = await admin
      .from('offers')
      .select('token_hash')
      .eq('request_id', reqRow.id);
    expect(offerHashRows).toHaveLength(2);
    for (const row of offerHashRows ?? []) {
      expect(TOKEN_RE.test(row.token_hash)).toBe(false);
    }
  }, 30_000);
});
