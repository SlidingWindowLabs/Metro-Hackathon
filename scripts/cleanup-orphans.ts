import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../lib/database.types';

const BATCH_SIZE = 100;
const PAGE_SIZE = 1000;
const ORPHAN_AGE_MS = 24 * 60 * 60 * 1000;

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

type StorageEntry = {
  name: string;
  id: string | null;
  created_at: string | null;
};

async function listAllInPrefix(
  admin: SupabaseClient<Database>,
  prefix: string,
): Promise<StorageEntry[]> {
  const entries: StorageEntry[] = [];
  let offset = 0;
  for (;;) {
    const { data, error } = await admin.storage
      .from('part-photos')
      .list(prefix, { limit: PAGE_SIZE, offset });
    if (error) throw error;
    const page = (data ?? []) as StorageEntry[];
    entries.push(...page);
    if (page.length < PAGE_SIZE) break;
    offset += page.length;
  }
  return entries;
}

async function listFilesOlderThan(
  admin: SupabaseClient<Database>,
  cutoffMs: number,
): Promise<string[]> {
  const stale: string[] = [];

  const pending = await listAllInPrefix(admin, 'pending');
  for (const item of pending) {
    if (!item.id || !item.created_at) continue;
    if (Date.parse(item.created_at) < cutoffMs) {
      stale.push(`pending/${item.name}`);
    }
  }

  const offersEntries = await listAllInPrefix(admin, 'offers');
  for (const entry of offersEntries) {
    if (entry.id) {
      if (entry.created_at && Date.parse(entry.created_at) < cutoffMs) {
        stale.push(`offers/${entry.name}`);
      }
      continue;
    }
    const subFiles = await listAllInPrefix(admin, `offers/${entry.name}`);
    for (const file of subFiles) {
      if (!file.id || !file.created_at) continue;
      if (Date.parse(file.created_at) < cutoffMs) {
        stale.push(`offers/${entry.name}/${file.name}`);
      }
    }
  }

  return stale;
}

async function main() {
  const confirm = process.argv.includes('--confirm');
  const { url, secret } = requireEnv();
  const admin = createClient<Database>(url, secret, {
    auth: { persistSession: false },
  });

  const cutoffMs = Date.now() - ORPHAN_AGE_MS;
  const stalePaths = await listFilesOlderThan(admin, cutoffMs);

  const [{ data: reqPaths, error: reqErr }, { data: offerPaths, error: offErr }] =
    await Promise.all([
      admin
        .from('requests')
        .select('photo_path')
        .not('photo_path', 'is', null),
      admin
        .from('offers')
        .select('photo_path')
        .not('photo_path', 'is', null),
    ]);

  if (reqErr) throw reqErr;
  if (offErr) throw offErr;

  const referenced = new Set<string>();
  for (const row of reqPaths ?? []) {
    if (row.photo_path) referenced.add(row.photo_path);
  }
  for (const row of offerPaths ?? []) {
    if (row.photo_path) referenced.add(row.photo_path);
  }

  const orphans = stalePaths.filter((p) => !referenced.has(p));

  const summary = {
    mode: confirm ? 'confirm' : 'dry-run',
    staleObjectsChecked: stalePaths.length,
    referencedObjectsSkipped: stalePaths.length - orphans.length,
    orphansToRemove: orphans.length,
  };

  if (!confirm) {
    console.log(JSON.stringify(summary, null, 2));
    return;
  }

  for (const batch of chunk(orphans, BATCH_SIZE)) {
    const { error: rmErr } = await admin.storage
      .from('part-photos')
      .remove(batch);
    if (rmErr) throw rmErr;
  }

  console.log(JSON.stringify(summary, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
