import { createClient } from '@supabase/supabase-js';
import type { Database } from '../lib/database.types';

const BATCH_SIZE = 100;

function requireEnv(): { url: string; secret: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secret) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY must be set');
  }
  return { url, secret };
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

async function main() {
  const confirm = process.argv.includes('--confirm');
  const { url, secret } = requireEnv();
  const admin = createClient<Database>(url, secret, {
    auth: { persistSession: false },
  });

  const now = Date.now();
  const rateLimitCutoff = new Date(now - 24 * 60 * 60 * 1000).toISOString();
  const ipHashCutoff = new Date(now - 30 * 24 * 60 * 60 * 1000).toISOString();

  const { data: realRequests, error: reqErr } = await admin
    .from('requests')
    .select('id, buyer_id, photo_path')
    .eq('is_sample', false);
  if (reqErr) throw reqErr;

  const requestRows = realRequests ?? [];
  const requestIds = requestRows.map((r) => r.id);

  const photoSet = new Set<string>();
  for (const row of requestRows) {
    if (row.photo_path) photoSet.add(row.photo_path);
  }

  for (const idBatch of chunk(requestIds, BATCH_SIZE)) {
    const { data: offerRows, error: offerErr } = await admin
      .from('offers')
      .select('photo_path')
      .in('request_id', idBatch)
      .not('photo_path', 'is', null);
    if (offerErr) throw offerErr;
    for (const offer of offerRows ?? []) {
      if (offer.photo_path) photoSet.add(offer.photo_path);
    }
  }

  const photos = Array.from(photoSet);

  const { data: nonSampleBuyers, error: buyerErr } = await admin
    .from('buyers')
    .select('id')
    .eq('is_sample', false);
  if (buyerErr) throw buyerErr;

  const { data: sampleBuyerRefs, error: sampleRefErr } = await admin
    .from('requests')
    .select('buyer_id')
    .eq('is_sample', true);
  if (sampleRefErr) throw sampleRefErr;

  const buyersWithSampleRequests = new Set(
    (sampleBuyerRefs ?? []).map((r) => r.buyer_id),
  );
  const orphanBuyerIds = (nonSampleBuyers ?? [])
    .map((b) => b.id)
    .filter((id) => !buyersWithSampleRequests.has(id));

  const { count: oldRateLimitsCount, error: rlCountErr } = await admin
    .from('rate_limits')
    .select('key', { count: 'exact', head: true })
    .lt('window_start', rateLimitCutoff);
  if (rlCountErr) throw rlCountErr;

  const { count: oldIpHashCount, error: ipCountErr } = await admin
    .from('requests')
    .select('id', { count: 'exact', head: true })
    .lt('created_at', ipHashCutoff)
    .not('ip_hash', 'is', null);
  if (ipCountErr) throw ipCountErr;

  const summary = {
    mode: confirm ? 'confirm' : 'dry-run',
    photosToRemove: photos.length,
    requestsToDelete: requestIds.length,
    orphanBuyersToDelete: orphanBuyerIds.length,
    rateLimitsToDelete: oldRateLimitsCount ?? 0,
    ipHashesToNull: oldIpHashCount ?? 0,
  };

  if (!confirm) {
    console.log(JSON.stringify(summary, null, 2));
    return;
  }

  for (const batch of chunk(photos, BATCH_SIZE)) {
    const { error: rmErr } = await admin.storage
      .from('part-photos')
      .remove(batch);
    if (rmErr) throw rmErr;
  }

  for (const idBatch of chunk(requestIds, BATCH_SIZE)) {
    const { error: delReqErr } = await admin
      .from('requests')
      .delete()
      .in('id', idBatch);
    if (delReqErr) throw delReqErr;
  }

  for (const buyerBatch of chunk(orphanBuyerIds, BATCH_SIZE)) {
    const { error: delBuyerErr } = await admin
      .from('buyers')
      .delete()
      .in('id', buyerBatch);
    if (delBuyerErr) throw delBuyerErr;
  }

  const { error: delRlErr } = await admin
    .from('rate_limits')
    .delete()
    .lt('window_start', rateLimitCutoff);
  if (delRlErr) throw delRlErr;

  const { error: nullIpErr } = await admin
    .from('requests')
    .update({ ip_hash: null })
    .lt('created_at', ipHashCutoff)
    .not('ip_hash', 'is', null);
  if (nullIpErr) throw nullIpErr;

  console.log(JSON.stringify(summary, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
