import { createHash, randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { REQUEST_STATUSES } from '../lib/contracts';
import type { Database } from '../lib/database.types';

const EvidenceRowSchema = z.object({
  plantName: z.string().min(2).max(120),
  contactName: z.string().min(2).max(80),
  phone: z.string().regex(/^[0-9]{10,15}$/),
  area: z.string().min(2).max(80),
  partText: z.string().min(3).max(300),
  manufacturer: z.string().optional(),
  partNumber: z.string().optional(),
  photoPath: z.string().optional(),
  quantity: z.number().int().min(1),
  urgency: z.enum(['now', 'today', 'this_week']),
  category: z.string().min(1),
  createdAt: z.string().min(1),
  neededBy: z.string().min(1),
  firstOfferAt: z.string().optional(),
  acceptedAt: z.string().optional(),
  receivedAt: z.string().optional(),
  baselineMinutes: z.number().int().min(0).optional(),
  status: z.enum(REQUEST_STATUSES),
  isSample: z.boolean(),
});

const EvidenceFileSchema = z.array(EvidenceRowSchema);

function requireEnv(): { url: string; secret: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secret) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY must be set');
  }
  return { url, secret };
}

function randomTokenHash(): string {
  return createHash('sha256').update(randomBytes(32)).digest('hex');
}

async function main() {
  const args = process.argv.slice(2);
  const confirm = args.includes('--confirm');
  const jsonPath = args.find((a) => !a.startsWith('--'));

  if (!jsonPath) {
    throw new Error(
      'usage: npx tsx scripts/import-evidence.ts <json-path> [--confirm]',
    );
  }

  const raw = await readFile(jsonPath, 'utf8');
  const rows = EvidenceFileSchema.parse(JSON.parse(raw));

  if (!confirm) {
    console.log(
      JSON.stringify(
        {
          mode: 'dry-run',
          validRows: rows.length,
          sampleRows: rows.filter((r) => r.isSample).length,
          realRows: rows.filter((r) => !r.isSample).length,
        },
        null,
        2,
      ),
    );
    return;
  }

  const { url, secret } = requireEnv();
  const admin = createClient<Database>(url, secret, {
    auth: { persistSession: false },
  });

  const revokedAt = new Date().toISOString();
  let inserted = 0;

  for (const row of rows) {
    const { data: buyer, error: buyerErr } = await admin
      .from('buyers')
      .insert({
        plant_name: row.plantName,
        contact_name: row.contactName,
        phone: row.phone,
        area: row.area,
        is_sample: row.isSample,
        created_at: row.createdAt,
      })
      .select('id')
      .single();
    if (buyerErr) throw buyerErr;

    const { data: request, error: reqErr } = await admin
      .from('requests')
      .insert({
        buyer_id: buyer.id,
        token_hash: randomTokenHash(),
        token_revoked_at: revokedAt,
        part_text: row.partText,
        manufacturer: row.manufacturer ?? null,
        part_number: row.partNumber ?? null,
        photo_path: row.photoPath ?? null,
        quantity: row.quantity,
        urgency: row.urgency,
        category: row.category,
        created_at: row.createdAt,
        needed_by: row.neededBy,
        first_offer_at: row.firstOfferAt ?? null,
        accepted_at: row.acceptedAt ?? null,
        received_at: row.receivedAt ?? null,
        buyer_baseline_minutes: row.baselineMinutes ?? null,
        status: row.status,
        is_sample: row.isSample,
      })
      .select('id')
      .single();
    if (reqErr) throw reqErr;

    const { error: eventErr } = await admin.from('events').insert({
      request_id: request.id,
      type: 'REQUEST_CREATED',
      actor: 'system',
      at: row.createdAt,
      payload: { imported: true },
    });
    if (eventErr) throw eventErr;

    inserted += 1;
  }

  console.log(
    JSON.stringify(
      {
        mode: 'confirm',
        inserted,
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
