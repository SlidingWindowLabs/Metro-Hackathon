import 'server-only';
import {
  istLocalToUtcIso,
  TOKEN_RE,
  type CreatedOfferLink,
  type DistanceBucket,
  type ManualOfferInput,
  type OfferResponseInput,
  type Result,
} from '@/lib/contracts';
import { admin } from '@/server/db/admin';
import { env } from '@/server/env';
import { fail, mapDbError, ok } from '@/server/errors';
import { hashToken, newToken } from '@/server/tokens';
import { verifyUploaded } from '@/server/uploads';

const IST_LOCAL_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

function toUtcIso(value: string): string {
  return IST_LOCAL_RE.test(value) ? istLocalToUtcIso(value) : value;
}

function formatNeededByIst(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

function buildSupplierWaUrl(
  phone: string,
  params: {
    area: string;
    partLabel: string;
    quantity: number;
    neededBy: string;
    supplierUrl: string;
  },
): string {
  const phoneDigits = phone.replace(/\D/g, '');
  const msg = `Urgent part needed near ${params.area}: ${params.partLabel}, quantity ${params.quantity}, needed by ${params.neededBy}. Please reply on this link with stock, price and a photo of the item: ${params.supplierUrl}`;
  return `https://wa.me/${phoneDigits}?text=${encodeURIComponent(msg)}`;
}

export async function createOffers(
  requestId: string,
  supplierIds: string[],
): Promise<Result<CreatedOfferLink[]>> {
  const { data: reqRow, error: reqErr } = await admin
    .from('requests')
    .select(
      'id, ref, part_text, manufacturer, part_number, quantity, needed_by, buyer:buyers(area)',
    )
    .eq('id', requestId)
    .maybeSingle();

  if (reqErr) return mapDbError(reqErr);
  if (!reqRow) return fail('not_found', 'Request not found');

  const { data: supplierRows, error: supErr } = await admin
    .from('suppliers')
    .select('id, name, phone')
    .in('id', supplierIds);

  if (supErr) return mapDbError(supErr);

  const supplierMap = new Map(
    (supplierRows ?? []).map((s) => [s.id, s]),
  );
  for (const id of supplierIds) {
    if (!supplierMap.has(id)) {
      return fail('validation', 'One or more suppliers were not found');
    }
  }

  const tokens = supplierIds.map(() => newToken());
  const { data, error } = await admin.rpc('create_offers', {
    p_request_id: requestId,
    p_supplier_ids: supplierIds,
    p_token_hashes: tokens.map((t) => t.hash),
  });

  if (error || !data) {
    return mapDbError(error ?? { message: 'create_offers_failed' });
  }

  const buyer = Array.isArray(reqRow.buyer) ? reqRow.buyer[0] : reqRow.buyer;
  const area = buyer?.area ?? '';
  const partLabel =
    [reqRow.manufacturer, reqRow.part_number]
      .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      .join(' ')
      .trim() || reqRow.part_text;
  const neededBy = formatNeededByIst(reqRow.needed_by);
  const baseUrl = env.APP_BASE_URL.replace(/\/+$/, '');

  const links: CreatedOfferLink[] = data.map((row, idx) => {
    const supplier = supplierMap.get(row.out_supplier_id);
    const token = tokens[idx].token;
    const supplierUrl = `${baseUrl}/s/${token}`;
    return {
      offerId: row.out_offer_id,
      supplierId: row.out_supplier_id,
      supplierName: supplier?.name ?? '',
      supplierUrl,
      waUrl: buildSupplierWaUrl(supplier?.phone ?? '', {
        area,
        partLabel,
        quantity: reqRow.quantity,
        neededBy,
        supplierUrl,
      }),
      expiresAt: row.out_expires_at,
    };
  });

  return ok(links);
}

export async function submitOfferResponse(
  token: string,
  input: OfferResponseInput,
): Promise<Result<{ state: 'submitted' | 'declined' | 'unchanged' }>> {
  if (!TOKEN_RE.test(token)) {
    return fail('not_found', 'This link is not valid');
  }

  const hash = hashToken(token);
  const { data: offer, error: offerErr } = await admin
    .from('offers')
    .select('id')
    .eq('token_hash', hash)
    .is('token_revoked_at', null)
    .maybeSingle();

  if (offerErr) return mapDbError(offerErr);
  if (!offer) return fail('not_found', 'This link is not valid');

  if (input.decision === 'have') {
    const valid = await verifyUploaded(
      input.photoPath,
      `offers/${offer.id}/`,
    );
    if (!valid) {
      return fail(
        'upload_rejected',
        'The photo did not finish uploading. Try again.',
      );
    }
  }

  const isHave = input.decision === 'have';
  const { data, error } = await admin.rpc('record_offer_response', {
    p_offer_id: offer.id,
    p_actor: 'supplier',
    p_source: 'supplier_link',
    p_idempotency_key: (input.idempotencyKey ?? null) as unknown as string,
    p_decision: input.decision,
    p_condition: (isHave ? input.condition : null) as unknown as 'new_sealed',
    p_part_number: (isHave ? input.partNumberConfirmed : null) as unknown as string,
    p_qty: (isHave ? input.quantityAvailable : null) as unknown as number,
    p_price: (isHave ? input.unitPriceInr : null) as unknown as number,
    p_mode: (isHave ? input.deliveryMode : null) as unknown as 'pickup',
    p_ready_by: (isHave ? toUtcIso(input.readyByLocal) : null) as unknown as string,
    p_photo_path: (isHave ? input.photoPath : null) as unknown as string,
    p_notes: (isHave ? (input.notes ?? null) : null) as unknown as string,
  });

  if (error) return mapDbError(error);

  if (data === 'unchanged') return ok({ state: 'unchanged' });
  if (data === 'declined') return ok({ state: 'declined' });
  return ok({ state: 'submitted' });
}

export async function enterManualOffer(
  input: ManualOfferInput,
): Promise<Result<null>> {
  const valid = await verifyUploaded(
    input.photoPath,
    `offers/${input.offerId}/`,
  );
  if (!valid) {
    return fail(
      'upload_rejected',
      'The photo did not finish uploading. Try again.',
    );
  }

  const { error } = await admin.rpc('record_offer_response', {
    p_offer_id: input.offerId,
    p_actor: 'operator',
    p_source: input.source,
    p_idempotency_key: null as unknown as string,
    p_decision: 'have',
    p_condition: input.condition,
    p_part_number: input.partNumberConfirmed,
    p_qty: input.quantityAvailable,
    p_price: input.unitPriceInr,
    p_mode: input.deliveryMode,
    p_ready_by: toUtcIso(input.readyByLocal),
    p_photo_path: input.photoPath,
    p_notes: (input.notes ?? null) as unknown as string,
  });

  if (error) return mapDbError(error);

  if (input.distanceBucket) {
    const { error: metaErr } = await admin.rpc('update_offer_meta', {
      p_offer_id: input.offerId,
      p_distance_bucket: input.distanceBucket,
    });
    if (metaErr) return mapDbError(metaErr);
  }

  return ok(null);
}

export async function setOfferStatus(
  offerId: string,
  toStatus: 'no_reply' | 'withdrawn',
): Promise<Result<null>> {
  const { error } = await admin.rpc('set_offer_status', {
    p_offer_id: offerId,
    p_to: toStatus,
  });
  if (error) return mapDbError(error);
  return ok(null);
}

export async function updateOfferMeta(
  offerId: string,
  distanceBucket: DistanceBucket,
): Promise<Result<null>> {
  const { error } = await admin.rpc('update_offer_meta', {
    p_offer_id: offerId,
    p_distance_bucket: distanceBucket,
  });
  if (error) return mapDbError(error);
  return ok(null);
}
