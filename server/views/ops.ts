import 'server-only';
import type { OpsQueueRow } from '@/lib/contracts';
import { requireOperator } from '@/server/db/session';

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
