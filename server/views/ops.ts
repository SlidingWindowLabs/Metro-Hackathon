import 'server-only';
import type {
  CatalogPartHit,
  DistanceBucket,
  EventActor,
  EventType,
  OfferSource,
  OpsOfferRow,
  OpsQueueRow,
  OpsRequestDetail,
  OpsSupplierRow,
  OpsTimelineItem,
  Result,
} from '@/lib/contracts';
import { formatTimelineLabel } from '@/lib/labels';
import { getAllowedNextForOperator } from '@/lib/states';
import { admin } from '@/server/db/admin';
import { operatorOrForbidden, requireOperator } from '@/server/db/session';
import { fail, mapDbError, ok } from '@/server/errors';
import { signPhotoUrls } from '@/server/views/_photos';

export async function getOpsQueue(): Promise<OpsQueueRow[]> {
  const { supabase } = await requireOperator();

  const { data, error } = await supabase
    .from('requests')
    .select(
      'id, ref, created_at, needed_by, urgency, part_text, part_number, quantity, status, is_sample, buyer:buyers(area), offers(status)',
    )
    .order('urgency', { ascending: true })
    .order('needed_by', { ascending: true })
    .limit(200);

  if (error) {
    throw error;
  }

  return (data ?? []).map((row) => {
    const buyer = Array.isArray(row.buyer) ? row.buyer[0] : row.buyer;
    const offers = Array.isArray(row.offers) ? row.offers : [];

    return {
      id: row.id,
      ref: row.ref,
      createdAt: row.created_at,
      neededBy: row.needed_by,
      urgency: row.urgency,
      partText: row.part_text,
      partNumber: row.part_number,
      quantity: row.quantity,
      status: row.status,
      isSample: row.is_sample,
      area: buyer?.area ?? '',
      offersSent: offers.length,
      offersConfirmed: offers.filter(
        (o) => o.status === 'confirmed' || o.status === 'accepted',
      ).length,
    };
  });
}

function toPhoneDigits(phone: string | null | undefined): string {
  return phone ? phone.replace(/\D/g, '') : '';
}

function computeMatchHint(
  requestCategory: string | null,
  requestManufacturer: string | null,
  supplierCategories: string[],
  supplierBrands: string[],
): OpsSupplierRow['matchHint'] {
  const catNorm = requestCategory?.trim().toLowerCase() ?? '';
  const mfgNorm = requestManufacturer?.trim().toLowerCase() ?? '';

  const catMatch =
    catNorm.length > 0 &&
    supplierCategories.some((c) => c.trim().toLowerCase() === catNorm);
  const brandMatch =
    mfgNorm.length > 0 &&
    supplierBrands.some((b) => b.trim().toLowerCase() === mfgNorm);

  if (catMatch && brandMatch) return 'both';
  if (catMatch) return 'category';
  if (brandMatch) return 'brand';
  return undefined;
}

export async function getOpsRequestDetail(
  id: string,
): Promise<Result<OpsRequestDetail>> {
  const auth = await operatorOrForbidden();
  if (!auth.ok) {
    return auth;
  }

  const { data: reqRow, error: reqErr } = await auth.supabase
    .from('requests')
    .select(
      '*, buyer:buyers(*), offers(*, supplier:suppliers(name, phone, area, type))',
    )
    .eq('id', id)
    .maybeSingle();

  if (reqErr || !reqRow) {
    return fail('not_found', 'Request not found');
  }

  const [{ data: eventRows }, { data: supplierRows }] = await Promise.all([
    auth.supabase
      .from('events')
      .select('id, type, actor, payload, at, offer_id')
      .eq('request_id', id)
      .order('at', { ascending: false })
      .order('id', { ascending: false }),
    auth.supabase
      .from('suppliers')
      .select('id, name, type, area, phone, categories, brands, is_sample')
      .order('name', { ascending: true }),
  ]);

  const rawOffers = Array.isArray(reqRow.offers) ? reqRow.offers : [];
  const rawBuyer = Array.isArray(reqRow.buyer) ? reqRow.buyer[0] : reqRow.buyer;

  const photoUrls = await signPhotoUrls([
    reqRow.photo_path,
    ...rawOffers.map((o) => o.photo_path),
  ]);

  const supplierNameByOfferId = new Map<string, string>();
  const offers: OpsOfferRow[] = rawOffers.map((o) => {
    const supplier = Array.isArray(o.supplier) ? o.supplier[0] : o.supplier;
    const supplierName = supplier?.name ?? '';
    if (supplierName) {
      supplierNameByOfferId.set(o.id, supplierName);
    }
    const phoneDigits = toPhoneDigits(supplier?.phone);
    const offerPhotoUrl = o.photo_path
      ? photoUrls.get(o.photo_path)
      : undefined;

    return {
      id: o.id,
      supplierId: o.supplier_id,
      supplierName,
      ...(phoneDigits ? { supplierPhoneDigits: phoneDigits } : {}),
      status: o.status,
      ...(o.source ? { source: o.source as OfferSource } : {}),
      ...(o.condition ? { condition: o.condition } : {}),
      ...(o.part_number_confirmed
        ? { partNumberConfirmed: o.part_number_confirmed }
        : {}),
      ...(o.quantity_available !== null
        ? { quantityAvailable: o.quantity_available }
        : {}),
      ...(o.unit_price_inr !== null
        ? { unitPriceInr: Number(o.unit_price_inr) }
        : {}),
      ...(o.ready_by ? { readyBy: o.ready_by } : {}),
      ...(o.delivery_mode ? { deliveryMode: o.delivery_mode } : {}),
      distanceBucket: (o.distance_bucket as DistanceBucket) || 'unknown',
      ...(offerPhotoUrl ? { photoUrl: offerPhotoUrl } : {}),
      ...(o.notes ? { notes: o.notes } : {}),
      requestedAt: o.requested_at,
      ...(o.responded_at ? { respondedAt: o.responded_at } : {}),
      expiresAt: o.expires_at,
    };
  });

  const suppliers: OpsSupplierRow[] = (supplierRows ?? []).map((s) => {
    const phoneDigits = toPhoneDigits(s.phone);
    const matchHint = computeMatchHint(
      reqRow.category,
      reqRow.manufacturer,
      s.categories ?? [],
      s.brands ?? [],
    );

    return {
      id: s.id,
      name: s.name,
      type: s.type,
      area: s.area,
      ...(phoneDigits ? { phoneDigits } : {}),
      categories: s.categories ?? [],
      brands: s.brands ?? [],
      ...(matchHint ? { matchHint } : {}),
      isSample: s.is_sample,
    };
  });

  const timeline: OpsTimelineItem[] = [];
  for (const ev of eventRows ?? []) {
    const supplierName = ev.offer_id
      ? supplierNameByOfferId.get(ev.offer_id)
      : undefined;
    const label = formatTimelineLabel(
      {
        type: ev.type,
        actor: ev.actor,
        payload: ev.payload as Record<string, unknown> | null,
      },
      { audience: 'operator', supplierName },
    );
    if (label !== null) {
      timeline.push({
        type: ev.type as EventType,
        label,
        at: ev.at,
        actor: ev.actor as EventActor,
      });
    }
  }

  const partPhotoUrl = reqRow.photo_path
    ? photoUrls.get(reqRow.photo_path)
    : undefined;

  return ok({
    id: reqRow.id,
    ref: reqRow.ref,
    status: reqRow.status,
    allowedNext: getAllowedNextForOperator(
      reqRow.status,
      Boolean(reqRow.accepted_offer_id),
    ),
    part: {
      text: reqRow.part_text,
      ...(reqRow.manufacturer ? { manufacturer: reqRow.manufacturer } : {}),
      ...(reqRow.part_number ? { partNumber: reqRow.part_number } : {}),
      quantity: reqRow.quantity,
      neededBy: reqRow.needed_by,
      urgency: reqRow.urgency,
      ...(partPhotoUrl ? { photoUrl: partPhotoUrl } : {}),
    },
    buyer: {
      plantName: rawBuyer?.plant_name ?? '',
      contactName: rawBuyer?.contact_name ?? '',
      phoneDigits: toPhoneDigits(rawBuyer?.phone),
      area: rawBuyer?.area ?? '',
    },
    ...(reqRow.buyer_baseline_minutes !== null
      ? { baselineMinutes: reqRow.buyer_baseline_minutes }
      : {}),
    mismatchCount: reqRow.mismatch_count,
    isSample: reqRow.is_sample,
    offers,
    suppliers,
    timeline,
  });
}

export async function searchParts(
  q: string,
): Promise<Result<CatalogPartHit[]>> {
  const auth = await operatorOrForbidden();
  if (!auth.ok) {
    return auth;
  }

  const trimmed = q.trim();
  if (!trimmed) {
    return ok([]);
  }

  const { data, error } = await admin.rpc('search_parts', {
    q: trimmed,
    max_rows: 8,
  });

  if (error) {
    return mapDbError(error);
  }

  return ok(
    (data ?? []).map((row) => ({
      id: row.id,
      partNumber: row.part_number,
      manufacturer: row.manufacturer,
      category: row.category,
      description: row.description,
    })),
  );
}
