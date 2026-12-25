import { createHash, randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;

if (!url || !secret) {
  throw new Error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY must be set');
}

const admin = createClient(url, secret, { auth: { persistSession: false } });

function hashHex(seed: string): string {
  return createHash('sha256').update(seed).digest('hex');
}

function minsAgo(m: number): string {
  return new Date(Date.now() - m * 60_000).toISOString();
}

function minsAhead(m: number): string {
  return new Date(Date.now() + m * 60_000).toISOString();
}

async function main() {
  // 1. Load existing suppliers & buyers
  const [{ data: suppliers, error: supErr }, { data: buyers, error: buyErr }] =
    await Promise.all([
      admin
        .from('suppliers')
        .select('id, name, type, area, categories, verified_at')
        .order('created_at', { ascending: true }),
      admin
        .from('buyers')
        .select('id, plant_name, area')
        .eq('is_sample', true)
        .limit(8),
    ]);

  if (supErr || !suppliers?.length) throw supErr ?? new Error('No suppliers found');
  if (buyErr || !buyers?.length) throw buyErr ?? new Error('No sample buyers found');

  // 2. Seed supplier_emergency_availability for 8 verified suppliers (24/7 + night-only mix)
  const verifiedSups = suppliers.filter((s) => s.verified_at !== null);
  const availConfigs = [
    {
      windows: [{ start: '00:00', end: '23:59' }],
      radius: 15,
      respMin: 12,
      feeType: 'fixed',
      fixedInr: 350,
      pct: 0,
      pickup: true,
      delivery: true,
    },
    {
      windows: [{ start: '00:00', end: '23:59' }],
      radius: 20,
      respMin: 15,
      feeType: 'percent',
      fixedInr: 0,
      pct: 10,
      pickup: true,
      delivery: true,
    },
    {
      windows: [{ start: '00:00', end: '23:59' }],
      radius: 25,
      respMin: 18,
      feeType: 'fixed',
      fixedInr: 500,
      pct: 0,
      pickup: true,
      delivery: false,
    },
    {
      windows: [{ start: '00:00', end: '23:59' }],
      radius: 30,
      respMin: 20,
      feeType: 'none',
      fixedInr: 0,
      pct: 0,
      pickup: true,
      delivery: true,
    },
    {
      windows: [{ start: '00:00', end: '23:59' }],
      radius: 18,
      respMin: 14,
      feeType: 'both',
      fixedInr: 250,
      pct: 8,
      pickup: true,
      delivery: true,
    },
    {
      windows: [{ start: '20:00', end: '06:00' }],
      radius: 25,
      respMin: 22,
      feeType: 'fixed',
      fixedInr: 400,
      pct: 0,
      pickup: true,
      delivery: false,
    },
    {
      windows: [{ start: '00:00', end: '23:59' }],
      radius: 35,
      respMin: 25,
      feeType: 'percent',
      fixedInr: 0,
      pct: 12,
      pickup: true,
      delivery: true,
    },
    {
      windows: [{ start: '00:00', end: '23:59' }],
      radius: 20,
      respMin: 16,
      feeType: 'fixed',
      fixedInr: 300,
      pct: 0,
      pickup: true,
      delivery: true,
    },
  ];

  let availUpserted = 0;
  for (let i = 0; i < Math.min(verifiedSups.length, availConfigs.length); i++) {
    const sup = verifiedSups[i];
    const cfg = availConfigs[i];
    const { error } = await admin.from('supplier_emergency_availability').upsert(
      {
        supplier_id: sup.id,
        enabled: true,
        available_days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'],
        availability_windows: cfg.windows,
        weekend_available: true,
        holiday_available: true,
        emergency_radius_km: cfg.radius,
        expected_response_minutes: cfg.respMin,
        supported_categories: sup.categories ?? [],
        emergency_fee_type: cfg.feeType,
        emergency_fixed_fee_inr: cfg.fixedInr,
        emergency_percent_surcharge: cfg.pct,
        pickup_available: cfg.pickup,
        delivery_available: cfg.delivery,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'supplier_id' },
    );
    if (error) throw error;
    availUpserted++;
  }

  // 3. Seed 3 NightShift emergency requests
  const buyerByArea = (areaSub: string) =>
    buyers.find((b) => b.area.toLowerCase().includes(areaSub)) ?? buyers[0];

  const supByCat = (catSub: string) =>
    verifiedSups.filter((s) =>
      (s.categories ?? []).some((c: string) =>
        c.toLowerCase().includes(catSub),
      ),
    );

  const emergencySpecs = [
    {
      ref: 'MP-NS001',
      buyerId: buyerByArea('bhosari').id,
      part_text: 'CRITICAL night-shift spindle bearing failure — 6205-2RS1 double rubber seal',
      manufacturer: 'SKF',
      part_number: '6205-2RS1',
      part_number_norm: '62052RS1',
      quantity: 2,
      urgency: 'now' as const,
      category: 'Bearings',
      status: 'NEW' as const,
      is_emergency: true,
      emergency_priority: 'critical' as const,
      estimated_downtime_cost_inr: 45000,
      machine_ref: 'Press Line 3 Main Spindle',
      createdMinsAgo: 7,
      neededMinsAhead: 60,
      baselineMinutes: 240,
      offers: [] as Array<{
        supplierId: string;
        status: 'requested' | 'confirmed';
        price?: number;
        surcharge?: number;
        readyAheadMins?: number;
        delivery?: 'pickup' | 'delivery';
        distance?: 'under_5km' | '5_15km';
        notes?: string;
      }>,
    },
    {
      ref: 'MP-NS002',
      buyerId: buyerByArea('pimpri').id,
      part_text: 'EMERGENCY main feeder panel contactor burnout — SIRIUS 25A 230VAC',
      manufacturer: 'Siemens',
      part_number: '3RT2026-1AP00',
      part_number_norm: '3RT20261AP00',
      quantity: 1,
      urgency: 'now' as const,
      category: 'Contactors and relays',
      status: 'OFFER_RECEIVED' as const,
      is_emergency: true,
      emergency_priority: 'critical' as const,
      estimated_downtime_cost_inr: 60000,
      machine_ref: 'CNC Transfer Line Panel A',
      createdMinsAgo: 22,
      neededMinsAhead: 50,
      baselineMinutes: 210,
      offers: [
        {
          supplierId: (supByCat('contactor')[0] ?? verifiedSups[0]).id,
          status: 'confirmed' as const,
          price: 2950,
          surcharge: 350,
          readyAheadMins: 20,
          delivery: 'delivery' as const,
          distance: 'under_5km' as const,
          notes: 'NightShift on-call runner ready in 20 min with sealed Siemens unit',
        },
        {
          supplierId: (supByCat('contactor')[1] ?? verifiedSups[1]).id,
          status: 'confirmed' as const,
          price: 2450,
          surcharge: 0,
          readyAheadMins: 150,
          delivery: 'pickup' as const,
          distance: '5_15km' as const,
          notes: 'Standard morning counter rate, ready in 2.5 hrs',
        },
      ],
    },
    {
      ref: 'MP-NS003',
      buyerId: buyerByArea('chakan').id,
      part_text: 'NightShift pneumatic manifold valve leak — Festo QS-8-6 union reducer',
      manufacturer: 'Festo',
      part_number: 'QS-8-6',
      part_number_norm: 'QS86',
      quantity: 10,
      urgency: 'now' as const,
      category: 'Pneumatic fittings and tubing',
      status: 'SOURCING' as const,
      is_emergency: true,
      emergency_priority: 'high' as const,
      estimated_downtime_cost_inr: 25000,
      machine_ref: 'Robotic Weld Cell 2',
      createdMinsAgo: 18,
      neededMinsAhead: 90,
      baselineMinutes: 180,
      offers: [
        {
          supplierId: (supByCat('pneumatic')[0] ?? verifiedSups[2]).id,
          status: 'requested' as const,
          distance: 'under_5km' as const,
        },
        {
          supplierId: (supByCat('pneumatic')[1] ?? verifiedSups[3]).id,
          status: 'requested' as const,
          distance: '5_15km' as const,
        },
      ],
    },
  ];

  let reqCreated = 0;
  let reqSkipped = 0;
  let notifsCreated = 0;

  for (const spec of emergencySpecs) {
    const { data: existing } = await admin
      .from('requests')
      .select('id')
      .eq('ref', spec.ref)
      .maybeSingle();

    if (existing) {
      reqSkipped++;
      continue;
    }

    const createdAt = minsAgo(spec.createdMinsAgo);
    const hasConfirmed = spec.offers.some((o) => o.status === 'confirmed');
    const firstOfferAt = hasConfirmed
      ? minsAgo(Math.max(4, spec.createdMinsAgo - 12))
      : null;

    const { data: reqRow, error: reqErr } = await admin
      .from('requests')
      .insert({
        ref: spec.ref,
        token_hash: hashHex(`ns-req:${spec.ref}:${randomBytes(4).toString('hex')}`),
        buyer_id: spec.buyerId,
        part_text: spec.part_text,
        manufacturer: spec.manufacturer,
        part_number: spec.part_number,
        part_number_norm: spec.part_number_norm,
        quantity: spec.quantity,
        needed_by: minsAhead(spec.neededMinsAhead),
        machine_ref: spec.machine_ref,
        urgency: spec.urgency,
        category: spec.category,
        status: spec.status,
        buyer_baseline_minutes: spec.baselineMinutes,
        is_emergency: spec.is_emergency,
        emergency_priority: spec.emergency_priority,
        estimated_downtime_cost_inr: spec.estimated_downtime_cost_inr,
        is_sample: true,
        created_at: createdAt,
        first_offer_at: firstOfferAt,
        updated_at: firstOfferAt ?? createdAt,
      })
      .select('id')
      .single();

    if (reqErr || !reqRow) throw reqErr ?? new Error(`Failed to insert ${spec.ref}`);

    await admin.from('events').insert({
      request_id: reqRow.id,
      type: 'REQUEST_CREATED',
      actor: 'buyer',
      payload: {
        is_emergency: true,
        emergency_priority: spec.emergency_priority,
      },
      at: createdAt,
    });

    for (const o of spec.offers) {
      const isConf = o.status === 'confirmed';
      const { data: offRow, error: offErr } = await admin
        .from('offers')
        .insert({
          token_hash: hashHex(`ns-off:${spec.ref}:${o.supplierId}:${randomBytes(4).toString('hex')}`),
          request_id: reqRow.id,
          supplier_id: o.supplierId,
          status: o.status,
          source: 'supplier_link',
          condition: isConf ? 'new_sealed' : null,
          part_number_confirmed: isConf ? spec.part_number : null,
          quantity_available: isConf ? spec.quantity : null,
          unit_price_inr: isConf ? (o.price ?? 1000) : null,
          emergency_surcharge_inr: isConf ? (o.surcharge ?? 0) : 0,
          is_emergency_outreach: true,
          delivery_mode: isConf ? (o.delivery ?? 'delivery') : null,
          ready_by: isConf ? minsAhead(o.readyAheadMins ?? 25) : null,
          photo_path: isConf ? 'sample/demo-part.jpg' : null,
          distance_bucket: o.distance ?? 'under_5km',
          notes: o.notes ?? null,
          requested_at: minsAgo(Math.max(5, spec.createdMinsAgo - 3)),
          responded_at: isConf ? minsAgo(Math.max(3, spec.createdMinsAgo - 12)) : null,
        })
        .select('id')
        .single();

      if (offErr || !offRow) throw offErr ?? new Error(`Failed offer for ${spec.ref}`);

      await admin.from('events').insert({
        request_id: reqRow.id,
        offer_id: offRow.id,
        type: isConf ? 'OFFER_CONFIRMED' : 'OFFER_REQUESTED',
        actor: isConf ? 'supplier' : 'operator',
        payload: { is_emergency_outreach: true },
        at: isConf
          ? minsAgo(Math.max(3, spec.createdMinsAgo - 12))
          : minsAgo(Math.max(5, spec.createdMinsAgo - 3)),
      });
    }

    // Create operator notification for NightShift dashboard bell
    const { error: notifErr } = await admin.from('notifications').insert({
      recipient_role: 'operator',
      request_id: reqRow.id,
      event_type: hasConfirmed
        ? 'NIGHTSHIFT_OFFER_CONFIRMED'
        : 'NIGHTSHIFT_EMERGENCY_CREATED',
      title: `${spec.emergency_priority.toUpperCase()} NightShift · ${spec.ref}`,
      body: hasConfirmed
        ? `2 emergency offers received for ${spec.manufacturer} ${spec.part_number} (₹${spec.estimated_downtime_cost_inr.toLocaleString('en-IN')}/hr downtime).`
        : `${spec.part_text} — est. ₹${spec.estimated_downtime_cost_inr.toLocaleString('en-IN')}/hr line loss.`,
      channel: 'in_app',
    });
    if (!notifErr) notifsCreated++;

    reqCreated++;
  }

  console.log('NightShift demo seed complete:', {
    availUpserted,
    reqCreated,
    reqSkipped,
    notifsCreated,
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
