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
import {
  buildEmergencySupplierRequestMessage,
  buildSupplierRequestMessage,
  waLink,
} from '@/lib/whatsapp';
import { admin } from '@/server/db/admin';
import { env } from '@/server/env';
import { fail, mapDbError, ok } from '@/server/errors';
import { recordNotification } from '@/server/services/notifications';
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

type OfferRequestRow = {
  id: string;
  ref: string;
  part_text: string;
  manufacturer: string | null;
  part_number: string | null;
  quantity: number;
  needed_by: string;
  is_emergency?: boolean;
  emergency_priority?: string | null;
  buyer: { area: string } | Array<{ area: string }>;
};

async function loadRequestForOffer(
  requestId: string,
): Promise<Result<OfferRequestRow>> {
  const primaryReq = await admin
    .from('requests')
    .select(
      'id, ref, part_text, manufacturer, part_number, quantity, needed_by, is_emergency, emergency_priority, buyer:buyers(area)',
    )
    .eq('id', requestId)
    .maybeSingle();

  if (primaryReq.error && primaryReq.error.code === '42703') {
    const fallbackReq = await admin
      .from('requests')
      .select(
        'id, ref, part_text, manufacturer, part_number, quantity, needed_by, buyer:buyers(area)',
      )
      .eq('id', requestId)
      .maybeSingle();
    if (fallbackReq.error) return mapDbError(fallbackReq.error);
    if (!fallbackReq.data) return fail('not_found', 'Request not found');
    return ok(fallbackReq.data as unknown as OfferRequestRow);
  }

  if (primaryReq.error) return mapDbError(primaryReq.error);
  if (!primaryReq.data) return fail('not_found', 'Request not found');
  return ok(primaryReq.data as unknown as OfferRequestRow);
}

export async function createOffers(
  requestId: string,
  supplierIds: string[],
): Promise<Result<CreatedOfferLink[]>> {
  const reqRes = await loadRequestForOffer(requestId);
  if (!reqRes.ok) return reqRes;
  const reqRow = reqRes.data;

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

  const isEmergency = Boolean(reqRow.is_emergency);
  const links: CreatedOfferLink[] = data.map((row, idx) => {
    const supplier = supplierMap.get(row.out_supplier_id);
    const token = tokens[idx].token;
    const supplierUrl = `${baseUrl}/s/${token}`;
    const waText = isEmergency
      ? buildEmergencySupplierRequestMessage({
          area,
          partLabel,
          quantity: reqRow.quantity,
          neededBy,
          priority: reqRow.emergency_priority ?? undefined,
          supplierUrl,
        })
      : buildSupplierRequestMessage({
          area,
          partLabel,
          quantity: reqRow.quantity,
          neededBy,
          supplierUrl,
        });
    return {
      offerId: row.out_offer_id,
      supplierId: row.out_supplier_id,
      supplierName: supplier?.name ?? '',
      supplierUrl,
      waUrl: waLink(supplier?.phone ?? '', waText),
      expiresAt: row.out_expires_at,
    };
  });

  if (isEmergency) {
    for (const link of links) {
      await recordNotification({
        recipientRole: 'supplier',
        recipientId: link.supplierId,
        requestId,
        offerId: link.offerId,
        eventType: 'NIGHTSHIFT_OUTREACH_SENT',
        title: `NightShift emergency enquiry (${reqRow.ref})`,
        body: `${partLabel} × ${reqRow.quantity} needed near ${area} by ${neededBy}.`,
        channel: 'whatsapp_link',
      });
    }
  }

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
    .select('id, photo_path')
    .eq('token_hash', hash)
    .is('token_revoked_at', null)
    .maybeSingle();

  if (offerErr) return mapDbError(offerErr);
  if (!offer) return fail('not_found', 'This link is not valid');

  if (input.decision === 'have' && offer.photo_path !== input.photoPath) {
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

  if (isHave && input.emergencySurchargeInr && input.emergencySurchargeInr > 0) {
    try {
      await admin
        .from('offers')
        .update({ emergency_surcharge_inr: input.emergencySurchargeInr } as never)
        .eq('id', offer.id);
    } catch {
      // Graceful fallback on unmigrated schema
    }
  }

  if (data !== 'unchanged') {
    await recordNotification({
      recipientRole: 'operator',
      offerId: offer.id,
      eventType: data === 'declined' ? 'OFFER_DECLINED' : 'OFFER_CONFIRMED',
      title:
        data === 'declined'
          ? 'Supplier declined stock request'
          : 'Supplier submitted stock quotation',
      body:
        data === 'declined'
          ? 'A supplier declined availability on an active sourcing link.'
          : `Confirmed ${input.decision === 'have' ? `${input.quantityAvailable} pcs at ₹${input.unitPriceInr}` : ''}.`,
    });
  }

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

  if (input.emergencySurchargeInr && input.emergencySurchargeInr > 0) {
    try {
      await admin
        .from('offers')
        .update({ emergency_surcharge_inr: input.emergencySurchargeInr } as never)
        .eq('id', input.offerId);
    } catch {
      // Graceful fallback on unmigrated schema
    }
  }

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
