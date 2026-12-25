import 'server-only';
import {
  TOKEN_RE,
  type OfferStatus,
  type RequestStatus,
  type Result,
  type SupplierOfferView,
} from '@/lib/contracts';
import { admin } from '@/server/db/admin';
import { fail, mapDbError, ok } from '@/server/errors';
import { hashToken } from '@/server/tokens';
import { signPhotoUrls } from '@/server/views/_photos';

const CLOSED_OFFER_STATUSES = new Set<OfferStatus>([
  'accepted',
  'not_selected',
  'withdrawn',
]);

const CLOSED_REQUEST_STATUSES = new Set<RequestStatus>([
  'ACCEPTED',
  'READY',
  'RECEIVED',
  'CLOSED_FITTED',
  'CLOSED_MISMATCH',
  'CANCELLED',
  'NO_SUPPLY',
]);

export async function getSupplierOfferView(
  token: string,
): Promise<Result<SupplierOfferView>> {
  if (!TOKEN_RE.test(token)) {
    return fail('not_found', 'This link is not valid');
  }

  const tokenHash = hashToken(token);
  const baseCols =
    'id, status, condition, part_number_confirmed, quantity_available, unit_price_inr, delivery_mode, ready_by, photo_path, notes, expires_at, request:requests!inner(id, ref, part_text, manufacturer, part_number, quantity, needed_by, urgency, photo_path, status, is_sample, buyer:buyers!inner(area))';
  const nightShiftCols =
    'id, status, condition, part_number_confirmed, quantity_available, unit_price_inr, emergency_surcharge_inr, delivery_mode, ready_by, photo_path, notes, expires_at, request:requests!inner(id, ref, part_text, manufacturer, part_number, quantity, needed_by, urgency, is_emergency, emergency_priority, photo_path, status, is_sample, buyer:buyers!inner(area))';

  let hasViewedAtCol = true;
  let { data: offerRow, error } = await admin
    .from('offers')
    .select(`viewed_at, ${nightShiftCols}`)
    .eq('token_hash', tokenHash)
    .is('token_revoked_at', null)
    .maybeSingle();

  if (error && error.code === '42703') {
    hasViewedAtCol = false;
    const fallback = await admin
      .from('offers')
      .select(baseCols)
      .eq('token_hash', tokenHash)
      .is('token_revoked_at', null)
      .maybeSingle();
    offerRow = fallback.data
      ? ({ ...fallback.data, viewed_at: null } as unknown as typeof offerRow)
      : null;
    error = fallback.error;
  }

  if (error) {
    return mapDbError(error);
  }
  if (!offerRow) {
    return fail('not_found', 'This link is not valid');
  }

  const reqRow = Array.isArray(offerRow.request)
    ? offerRow.request[0]
    : offerRow.request;
  if (!reqRow) {
    return fail('not_found', 'This link is not valid');
  }

  const buyer = Array.isArray(reqRow.buyer) ? reqRow.buyer[0] : reqRow.buyer;
  if (!buyer) {
    return fail('not_found', 'This link is not valid');
  }

  if (
    CLOSED_OFFER_STATUSES.has(offerRow.status) ||
    CLOSED_REQUEST_STATUSES.has(reqRow.status)
  ) {
    return fail('closed', 'This request is closed');
  }

  if (Date.parse(offerRow.expires_at) < Date.now()) {
    return fail('expired', 'This link has expired');
  }

  if (hasViewedAtCol && !offerRow.viewed_at) {
    try {
      await admin
        .from('offers')
        .update({ viewed_at: new Date().toISOString() })
        .eq('id', offerRow.id)
        .is('viewed_at', null);
    } catch {
      // Non-blocking: viewing a supplier link should never fail if timestamp update fails.
    }
  }

  let state: SupplierOfferView['state'] = 'open';
  if (offerRow.status === 'confirmed') {
    state = 'submitted';
  } else if (offerRow.status === 'declined') {
    state = 'declined';
  }

  const photoUrls = await signPhotoUrls([
    reqRow.photo_path,
    offerRow.photo_path,
  ]);

  const offerPhotoUrl = offerRow.photo_path
    ? photoUrls.get(offerRow.photo_path)
    : undefined;
  const partPhotoUrl = reqRow.photo_path
    ? photoUrls.get(reqRow.photo_path)
    : undefined;

  const hasResponse = offerRow.status !== 'requested';

  const view: SupplierOfferView = {
    ref: reqRow.ref,
    state,
    part: {
      text: reqRow.part_text,
      ...(reqRow.manufacturer ? { manufacturer: reqRow.manufacturer } : {}),
      ...(reqRow.part_number ? { partNumber: reqRow.part_number } : {}),
      quantity: reqRow.quantity,
      neededBy: reqRow.needed_by,
      isEmergency: Boolean((reqRow as { is_emergency?: boolean }).is_emergency),
      ...((reqRow as { emergency_priority?: string | null }).emergency_priority
        ? {
            emergencyPriority: (reqRow as { emergency_priority: 'critical' | 'high' | 'moderate' })
              .emergency_priority,
          }
        : {}),
      buyerArea: buyer.area,
      ...(partPhotoUrl ? { photoUrl: partPhotoUrl } : {}),
    },
    expiresAt: offerRow.expires_at,
    serverTime: new Date().toISOString(),
    ...(hasResponse
      ? {
          myResponse: {
            status: offerRow.status,
            ...(offerRow.condition ? { condition: offerRow.condition } : {}),
            ...(offerRow.part_number_confirmed
              ? { partNumberConfirmed: offerRow.part_number_confirmed }
              : {}),
            ...(offerRow.quantity_available !== null
              ? { quantityAvailable: offerRow.quantity_available }
              : {}),
            ...(offerRow.unit_price_inr !== null
              ? { unitPriceInr: Number(offerRow.unit_price_inr) }
              : {}),
            ...((offerRow as { emergency_surcharge_inr?: number | null })
              .emergency_surcharge_inr !== null &&
            (offerRow as { emergency_surcharge_inr?: number | null })
              .emergency_surcharge_inr !== undefined &&
            Number(
              (offerRow as { emergency_surcharge_inr?: number })
                .emergency_surcharge_inr,
            ) > 0
              ? {
                  emergencySurchargeInr: Number(
                    (offerRow as { emergency_surcharge_inr: number })
                      .emergency_surcharge_inr,
                  ),
                }
              : {}),
            ...(offerRow.delivery_mode
              ? { deliveryMode: offerRow.delivery_mode }
              : {}),
            ...(offerRow.ready_by ? { readyBy: offerRow.ready_by } : {}),
            ...(offerPhotoUrl ? { photoUrl: offerPhotoUrl } : {}),
            ...(offerRow.photo_path ? { photoPath: offerRow.photo_path } : {}),
            ...(offerRow.notes ? { notes: offerRow.notes } : {}),
          },
        }
      : {}),
  };

  return ok(view);
}
