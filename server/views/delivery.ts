import 'server-only';
import {
  TOKEN_RE,
  type DeliveryMode,
  type DeliveryPassView,
  type DeliveryStatus,
  type RequestStatus,
  type Result,
} from '@/lib/contracts';
import { admin } from '@/server/db/admin';
import { fail, ok } from '@/server/errors';
import { hashToken } from '@/server/tokens';
import { signPhotoUrls } from '@/server/views/_photos';

type DeliveryRow = {
  id: string;
  request_id: string;
  offer_id: string;
  runner_name: string;
  runner_phone: string;
  vehicle_info: string | null;
  status: DeliveryStatus;
  pickup_at: string | null;
  delivered_at: string | null;
  notes: string | null;
};

export async function getRunnerPassView(
  token: string,
): Promise<Result<DeliveryPassView>> {
  if (!TOKEN_RE.test(token)) {
    return fail('not_found', 'Invalid delivery link');
  }

  const tokenHash = hashToken(token);
  const { data: delRaw, error: delErr } = await (admin as any)
    .from('deliveries')
    .select(
      'id, request_id, offer_id, runner_name, runner_phone, vehicle_info, status, pickup_at, delivered_at, notes',
    )
    .eq('token_hash', tokenHash)
    .maybeSingle();

  if (delErr || !delRaw) {
    return fail('not_found', 'Delivery pass not found');
  }
  const delivery = delRaw as DeliveryRow;

  const [{ data: req }, { data: offer }] = await Promise.all([
    admin
      .from('requests')
      .select(
        'id, ref, status, part_text, manufacturer, part_number, quantity, photo_path, buyer_id',
      )
      .eq('id', delivery.request_id)
      .maybeSingle(),
    admin
      .from('offers')
      .select(
        'id, supplier_id, ready_by, delivery_mode, photo_path, part_number_confirmed',
      )
      .eq('id', delivery.offer_id)
      .maybeSingle(),
  ]);

  if (!req || !offer) {
    return fail('not_found', 'Delivery details unavailable');
  }

  const [{ data: buyer }, { data: supplier }] = await Promise.all([
    admin
      .from('buyers')
      .select('plant_name, contact_name, area, phone')
      .eq('id', req.buyer_id)
      .maybeSingle(),
    admin
      .from('suppliers')
      .select('name, area, phone')
      .eq('id', offer.supplier_id)
      .maybeSingle(),
  ]);

  const photoPath = offer.photo_path ?? req.photo_path;
  const signedMap = await signPhotoUrls([photoPath]);

  return ok({
    ref: req.ref,
    deliveryStatus: delivery.status,
    requestStatus: req.status as RequestStatus,
    runnerName: delivery.runner_name,
    vehicleInfo: delivery.vehicle_info ?? undefined,
    part: {
      text: req.part_text,
      manufacturer: req.manufacturer ?? undefined,
      partNumber: offer.part_number_confirmed ?? req.part_number ?? undefined,
      quantity: req.quantity,
      photoUrl: photoPath ? signedMap.get(photoPath) : undefined,
      readyBy: offer.ready_by ?? new Date().toISOString(),
      deliveryMode: (offer.delivery_mode ?? 'pickup') as DeliveryMode,
    },
    pickup: {
      supplierName: supplier?.name ?? 'Confirmed Supplier',
      area: supplier?.area ?? 'Pune MIDC',
      phoneDigits: supplier?.phone ?? undefined,
    },
    dropoff: {
      plantName: buyer?.plant_name ?? 'Maintenance Plant',
      contactName: buyer?.contact_name ?? 'Site Contact',
      area: buyer?.area ?? 'Pune MIDC',
      phoneDigits: buyer?.phone ?? undefined,
    },
    pickupAt: delivery.pickup_at ?? undefined,
    deliveredAt: delivery.delivered_at ?? undefined,
    notes: delivery.notes ?? undefined,
  });
}
