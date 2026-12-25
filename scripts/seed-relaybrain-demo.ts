import { createClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;

if (!url || !secret) {
  throw new Error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY must be set');
}

const admin = createClient(url, secret, { auth: { persistSession: false } });

async function main() {
  // 1. Deduplicate unused duplicate sample suppliers
  const { data: sups, error: supErr } = await admin
    .from('suppliers')
    .select('id, name, type, area, verified_at, is_sample, created_at')
    .order('created_at', { ascending: true });
  if (supErr) throw supErr;

  const { data: offs, error: offErr } = await admin
    .from('offers')
    .select('id, supplier_id, request_id, status, responded_at, requested_at');
  if (offErr) throw offErr;

  const offerCount = new Map<string, number>();
  for (const o of offs ?? []) {
    offerCount.set(o.supplier_id, (offerCount.get(o.supplier_id) ?? 0) + 1);
  }

  const byName = new Map<string, NonNullable<typeof sups>>();
  for (const s of sups ?? []) {
    const arr = byName.get(s.name) ?? [];
    arr.push(s);
    byName.set(s.name, arr);
  }

  let deletedDups = 0;
  for (const list of byName.values()) {
    if (list.length <= 1) continue;
    list.sort(
      (a, b) =>
        (offerCount.get(b.id) ?? 0) - (offerCount.get(a.id) ?? 0) ||
        (b.verified_at ? 1 : 0) - (a.verified_at ? 1 : 0),
    );
    for (let i = 1; i < list.length; i++) {
      if ((offerCount.get(list[i].id) ?? 0) === 0 && list[i].is_sample) {
        const { error } = await admin
          .from('suppliers')
          .delete()
          .eq('id', list[i].id);
        if (!error) deletedDups++;
      }
    }
  }

  // 2. Verify primary sample dealers/specialists while leaving 3 unverified for 0/5 demo
  const unverifiedNames = new Set([
    'Moshi Mill Stores',
    'Alandi Gearbox Works',
    'Pune Industrial Sealings',
  ]);
  const { data: cleanSups } = await admin
    .from('suppliers')
    .select('id, name, verified_at')
    .eq('is_sample', true);

  let verifiedUpdated = 0;
  for (const s of cleanSups ?? []) {
    if (!unverifiedNames.has(s.name) && !s.verified_at) {
      const { error } = await admin
        .from('suppliers')
        .update({
          verified_at: '2026-12-15T09:00:00.000Z',
          verification_note: 'Verified MIDC counter & GST check (sample)',
        })
        .eq('id', s.id);
      if (!error) verifiedUpdated++;
    }
  }

  // 3. Seed 3 Factory Surplus suppliers (Stage 3 adaptive sourcing channel)
  const factorySpecs: Array<{
    name: string;
    type: 'factory';
    contact_name: string;
    phone: string;
    area: string;
    categories: string[];
    brands: string[];
    verified_at: string | null;
    verification_note: string | null;
    is_sample: boolean;
  }> = [
    {
      name: 'Bhosari Auto Plant MRO Surplus',
      type: 'factory' as const,
      contact_name: 'Girish Deshpande',
      phone: '9822011021',
      area: 'Bhosari MIDC',
      categories: [
        'Bearings',
        'Motors and gearbox parts',
        'Belts and pulleys',
      ],
      brands: ['SKF', 'FAG', 'Bonfiglioli', 'Fenner'],
      verified_at: '2026-12-14T10:00:00.000Z',
      verification_note: 'OEM plant surplus store — Stage 3 emergency release',
      is_sample: true,
    },
    {
      name: 'Chakan Stamping Works Surplus Store',
      type: 'factory' as const,
      contact_name: 'Vivek Tambe',
      phone: '9822011022',
      area: 'Chakan MIDC',
      categories: ['Pneumatic fittings and tubing', 'Contactors and relays'],
      brands: ['Festo', 'SMC', 'Siemens', 'Schneider'],
      verified_at: '2026-12-14T11:30:00.000Z',
      verification_note: 'Plant maintenance surplus cage',
      is_sample: true,
    },
    {
      name: 'Ranjangaon Heavy Press Spares Surplus',
      type: 'factory' as const,
      contact_name: 'Santosh Gaikwad',
      phone: '9822011023',
      area: 'Ranjangaon',
      categories: [
        'Bearings',
        'Motors and gearbox parts',
        'Contactors and relays',
      ],
      brands: ['TIMKEN', 'SKF', 'ABB', 'Siemens'],
      verified_at: null,
      verification_note: null,
      is_sample: true,
    },
  ];

  const existingNames = new Set((cleanSups ?? []).map((s) => s.name));
  let factoriesAdded = 0;
  for (const f of factorySpecs) {
    if (!existingNames.has(f.name)) {
      const { error } = await admin.from('suppliers').insert(f);
      if (!error) factoriesAdded++;
    }
  }

  // 4. Seed PHYSICAL_CHECK events on confirmed/accepted sample offers
  const { count: checkCount } = await admin
    .from('events')
    .select('*', { count: 'exact', head: true })
    .eq('type', 'PHYSICAL_CHECK');

  let checksAdded = 0;
  if ((checkCount ?? 0) === 0) {
    const confirmedOffers = (offs ?? []).filter(
      (o) => o.status === 'confirmed' || o.status === 'accepted',
    );
    const checkEvents = confirmedOffers.map((o, idx) => ({
      request_id: o.request_id,
      offer_id: o.id,
      type: 'PHYSICAL_CHECK',
      actor: 'operator' as const,
      payload: { matches: idx % 5 !== 4 },
      at: o.responded_at ?? new Date().toISOString(),
    }));
    if (checkEvents.length > 0) {
      const { error } = await admin.from('events').insert(checkEvents);
      if (!error) checksAdded = checkEvents.length;
    }
  }

  console.log('RelayBrain Supabase enrichment complete:', {
    deletedDups,
    verifiedUpdated,
    factoriesAdded,
    checksAdded,
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
