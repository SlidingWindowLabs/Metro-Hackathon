import 'server-only';
import { createHash } from 'node:crypto';
import {
  TOKEN_RE,
  type BuyerOfferCard,
  type BuyerRequestView,
  type BuyerTimelineItem,
  type DistanceBucket,
  type EventType,
  type Result,
} from '@/lib/contracts';
import { formatTimelineLabel } from '@/lib/labels';
import { isExactPartMatch } from '@/lib/part-number';
import { admin } from '@/server/db/admin';
import { fail, mapDbError, ok } from '@/server/errors';
import { hashToken } from '@/server/tokens';
import { signPhotoUrls } from '@/server/views/_photos';

const SUPPLIER_TYPE_LABELS: Record<
  'dealer' | 'repair_shop' | 'factory',
  string
> = {
  dealer: 'Dealer',
  repair_shop: 'Repair shop',
  factory: 'Factory',
};

export type BuyerStub = {
  ref: string;
  status: string;
  partText: string;
  partNumber: string | null;
  quantity: number;
  neededBy: string;
  createdAt: string;
  isSample: boolean;
};

export async function getBuyerStubByToken(
  token: string,
): Promise<Result<BuyerStub>> {
  if (!TOKEN_RE.test(token)) {
    return fail('not_found', 'This link is not valid');
  }

  const { data, error } = await admin
    .from('requests')
    .select(
      'ref, status, part_text, part_number, quantity, needed_by, created_at, is_sample',
    )
    .eq('token_hash', hashToken(token))
    .is('token_revoked_at', null)
    .maybeSingle();

  if (error || !data) {
    return fail('not_found', 'This link is not valid');
  }

  return ok({
    ref: data.ref,
    status: data.status,
    partText: data.part_text,
    partNumber: data.part_number,
    quantity: data.quantity,
    neededBy: data.needed_by,
    createdAt: data.created_at,
    isSample: data.is_sample,
  });
}

export async function getBuyerRequestView(
  token: string,
): Promise<Result<{ view: BuyerRequestView; etag: string }>> {
  if (!TOKEN_RE.test(token)) {
    return fail('not_found', 'This link is not valid');
  }

  const { data: reqRow, error: reqErr } = await admin
    .from('requests')
    .select(
      'id, ref, status, is_sample, part_text, manufacturer, part_number, quantity, needed_by, urgency, photo_path, accepted_offer_id, updated_at',
    )
    .eq('token_hash', hashToken(token))
    .is('token_revoked_at', null)
    .maybeSingle();

  if (reqErr) {
    return mapDbError(reqErr);
  }
  if (!reqRow) {
    return fail('not_found', 'This link is not valid');
  }

  const [{ data: offerRows }, { data: eventRows }] = await Promise.all([
    admin
      .from('offers')
      .select(
        'id, status, condition, part_number_confirmed, quantity_available, unit_price_inr, ready_by, delivery_mode, distance_bucket, photo_path, responded_at, amended_count, supplier:suppliers(name, area, type)',
      )
      .eq('request_id', reqRow.id)
      .in('status', ['confirmed', 'accepted', 'not_selected'])
      .order('id', { ascending: true }),
    admin
      .from('events')
      .select('id, type, actor, payload, at, offer_id')
      .eq('request_id', reqRow.id)
      .order('at', { ascending: false })
      .order('id', { ascending: false }),
  ]);

  const safeOffers = offerRows ?? [];
  const safeEvents = eventRows ?? [];

  const sortedOffers = [...safeOffers].sort((a, b) => {
    const rb = (a.ready_by ?? '').localeCompare(b.ready_by ?? '');
    if (rb !== 0) return rb;
    return Number(a.unit_price_inr ?? 0) - Number(b.unit_price_inr ?? 0);
  });

  const visibleOffers =
    reqRow.status === 'SOURCING'
      ? sortedOffers.filter((o) => o.status !== 'not_selected')
      : sortedOffers;

  const photoUrls = await signPhotoUrls([
    reqRow.photo_path,
    ...visibleOffers.map((o) => o.photo_path),
  ]);

  const supplierNameByOfferId = new Map<string, string>();
  const offerCards: BuyerOfferCard[] = [];
  let acceptedOffer: BuyerRequestView['acceptedOffer'];

  for (const o of visibleOffers) {
    const supplier = Array.isArray(o.supplier) ? o.supplier[0] : o.supplier;
    if (supplier?.name) {
      supplierNameByOfferId.set(o.id, supplier.name);
    }

    const supplierType = supplier?.type as
      | keyof typeof SUPPLIER_TYPE_LABELS
      | undefined;
    const typeLabel = supplierType
      ? (SUPPLIER_TYPE_LABELS[supplierType] ?? 'Supplier')
      : 'Supplier';
    const supplierLabel = supplier?.area
      ? `${typeLabel}, ${supplier.area}`
      : typeLabel;

    const exactPartMatch = isExactPartMatch(
      reqRow.part_number,
      o.part_number_confirmed,
    );

    offerCards.push({
      id: o.id,
      status: o.status as BuyerOfferCard['status'],
      supplierLabel,
      condition: o.condition ?? 'new_sealed',
      partNumberConfirmed: o.part_number_confirmed ?? '',
      quantityAvailable: o.quantity_available ?? 0,
      unitPriceInr: Number(o.unit_price_inr ?? 0),
      readyBy: o.ready_by ?? '',
      deliveryMode: o.delivery_mode ?? 'pickup',
      distanceBucket: (o.distance_bucket as DistanceBucket) || 'unknown',
      photoUrl: o.photo_path ? (photoUrls.get(o.photo_path) ?? '') : '',
      ...(exactPartMatch !== undefined ? { exactPartMatch } : {}),
    });

    if (
      reqRow.accepted_offer_id &&
      o.id === reqRow.accepted_offer_id &&
      supplier
    ) {
      acceptedOffer = {
        offerId: o.id,
        supplierName: supplier.name,
        supplierArea: supplier.area,
      };
    }
  }

  const timeline: BuyerTimelineItem[] = [];
  for (const ev of safeEvents) {
    const supplierName = ev.offer_id
      ? supplierNameByOfferId.get(ev.offer_id)
      : undefined;
    const label = formatTimelineLabel(
      {
        type: ev.type,
        actor: ev.actor,
        payload: ev.payload as Record<string, unknown> | null,
      },
      { audience: 'buyer', supplierName },
    );
    if (label !== null) {
      timeline.push({
        type: ev.type as EventType,
        label,
        at: ev.at,
      });
    }
  }

  const etag = createHash('sha256')
    .update(
      JSON.stringify({
        updatedAt: reqRow.updated_at,
        offers: visibleOffers.map((o) => ({
          id: o.id,
          status: o.status,
          respondedAt: o.responded_at,
          amendedCount: o.amended_count,
          distanceBucket: o.distance_bucket,
          unitPriceInr: o.unit_price_inr,
          readyBy: o.ready_by,
        })),
        eventCount: safeEvents.length,
      }),
    )
    .digest('hex');

  const hasConfirmedOffer = offerCards.some((o) => o.status === 'confirmed');
  const status = reqRow.status;

  const view: BuyerRequestView = {
    ref: reqRow.ref,
    status,
    isSample: reqRow.is_sample,
    part: {
      text: reqRow.part_text,
      ...(reqRow.manufacturer ? { manufacturer: reqRow.manufacturer } : {}),
      ...(reqRow.part_number ? { partNumber: reqRow.part_number } : {}),
      quantity: reqRow.quantity,
      neededBy: reqRow.needed_by,
      urgency: reqRow.urgency,
      ...(reqRow.photo_path && photoUrls.get(reqRow.photo_path)
        ? { photoUrl: photoUrls.get(reqRow.photo_path) }
        : {}),
    },
    offers: offerCards,
    ...(acceptedOffer ? { acceptedOffer } : {}),
    timeline,
    can: {
      accept: status === 'OFFER_RECEIVED' && hasConfirmedOffer,
      cancel:
        status === 'NEW' ||
        status === 'SOURCING' ||
        status === 'OFFER_RECEIVED',
      markReceived: status === 'ACCEPTED' || status === 'READY',
      reportOutcome: status === 'RECEIVED',
    },
    serverTime: new Date().toISOString(),
    etag,
  };

  return ok({ view, etag });
}
