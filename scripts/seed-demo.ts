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

function normPart(p: string): string {
  return p.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

const SAMPLE_BUYERS = [
  { plant_name: 'Kedar Precision Works', contact_name: 'Sandeep Kulkarni', phone: '9822001101', area: 'Bhosari MIDC' },
  { plant_name: 'Veda Automotive Pvt Ltd', contact_name: 'Nitin Patil', phone: '9822001102', area: 'Chakan MIDC' },
  { plant_name: 'Aarav Drives & Controls', contact_name: 'Meera Joshi', phone: '9822001103', area: 'Hinjewadi' },
  { plant_name: 'Deccan Toolworks', contact_name: 'Prashant Deshmukh', phone: '9822001104', area: 'Talawade' },
  { plant_name: 'Sahyadri Packaging', contact_name: 'Rohan Pawar', phone: '9822001105', area: 'Pimpri' },
  { plant_name: 'Indrayani CNC Systems', contact_name: 'Anjali Shinde', phone: '9822001106', area: 'Chinchwad' },
  { plant_name: 'Moshi Steel Fabricators', contact_name: 'Vijay More', phone: '9822001107', area: 'Moshi' },
  { plant_name: 'Alandi Press Components', contact_name: 'Kiran Bhosale', phone: '9822001108', area: 'Alandi Phata' },
];

type DemoReqSpec = {
  ref: string;
  buyerIdx: number;
  part_text: string;
  manufacturer: string;
  part_number: string;
  quantity: number;
  urgency: 'now' | 'today' | 'this_week';
  category: string;
  status:
    | 'NEW'
    | 'SOURCING'
    | 'OFFER_RECEIVED'
    | 'ACCEPTED'
    | 'READY'
    | 'RECEIVED'
    | 'CLOSED_FITTED'
    | 'NO_SUPPLY';
  createdMinsAgo: number;
  neededMinsAhead: number;
  baselineMinutes: number;
  machine_ref: string;
  outcome_reason?: string;
  offers: Array<{
    supplierIdx: number;
    status: 'requested' | 'confirmed' | 'declined' | 'accepted' | 'not_selected';
    source: 'supplier_link' | 'phone' | 'whatsapp';
    condition?: 'new_sealed' | 'new_open' | 'refurbished';
    qty?: number;
    price?: number;
    delivery?: 'pickup' | 'delivery';
    readyAheadMins?: number;
    distance?: 'under_5km' | '5_15km' | 'over_15km';
    notes?: string;
  }>;
};

const DEMO_REQUESTS: DemoReqSpec[] = [
  {
    ref: 'MP-DEMO01',
    buyerIdx: 0,
    part_text: 'Deep groove ball bearing 25x52x15mm double rubber seal',
    manufacturer: 'SKF',
    part_number: '6205-2RS1',
    quantity: 4,
    urgency: 'now',
    category: 'Bearings',
    status: 'NEW',
    createdMinsAgo: 12,
    neededMinsAhead: 90,
    baselineMinutes: 180,
    machine_ref: 'CNC Lathe L-04',
    offers: [],
  },
  {
    ref: 'MP-DEMO02',
    buyerIdx: 4,
    part_text: 'SIRIUS power contactor AC-3 25A 230VAC coil',
    manufacturer: 'Siemens',
    part_number: '3RT2026-1AP00',
    quantity: 2,
    urgency: 'now',
    category: 'Contactors and relays',
    status: 'NEW',
    createdMinsAgo: 3,
    neededMinsAhead: 120,
    baselineMinutes: 210,
    machine_ref: 'Main Panel P-02',
    offers: [],
  },
  {
    ref: 'MP-DEMO03',
    buyerIdx: 1,
    part_text: 'Wedge V-belt 1600mm pitch length for spindle drive',
    manufacturer: 'Fenner',
    part_number: 'SPA-1600',
    quantity: 3,
    urgency: 'today',
    category: 'Belts and pulleys',
    status: 'SOURCING',
    createdMinsAgo: 42,
    neededMinsAhead: 240,
    baselineMinutes: 150,
    machine_ref: 'VMC Line B2',
    offers: [
      { supplierIdx: 3, status: 'requested', source: 'whatsapp' },
      { supplierIdx: 8, status: 'requested', source: 'supplier_link' },
      {
        supplierIdx: 0,
        status: 'declined',
        source: 'phone',
        notes: 'Out of stock until Monday',
      },
    ],
  },
  {
    ref: 'MP-DEMO04',
    buyerIdx: 5,
    part_text: '5/2-way solenoid valve G1/8 24VDC',
    manufacturer: 'Festo',
    part_number: 'VUVG-L14-M52-AT-G18-1P3',
    quantity: 2,
    urgency: 'today',
    category: 'Pneumatic fittings and tubing',
    status: 'SOURCING',
    createdMinsAgo: 68,
    neededMinsAhead: 300,
    baselineMinutes: 240,
    machine_ref: 'Pick & Place Arm 3',
    offers: [
      { supplierIdx: 2, status: 'requested', source: 'whatsapp' },
      { supplierIdx: 6, status: 'requested', source: 'supplier_link' },
    ],
  },
  {
    ref: 'MP-DEMO05',
    buyerIdx: 0,
    part_text: 'Push-in straight union reducer 8mm to 6mm',
    manufacturer: 'Festo',
    part_number: 'QS-8-6',
    quantity: 20,
    urgency: 'now',
    category: 'Pneumatic fittings and tubing',
    status: 'OFFER_RECEIVED',
    createdMinsAgo: 28,
    neededMinsAhead: 75,
    baselineMinutes: 120,
    machine_ref: 'Press Line 1 Feeder',
    offers: [
      {
        supplierIdx: 1,
        status: 'confirmed',
        source: 'supplier_link',
        condition: 'new_sealed',
        qty: 25,
        price: 145,
        delivery: 'delivery',
        readyAheadMins: 25,
        distance: 'under_5km',
        notes: 'Sealed pack ready at counter',
      },
      {
        supplierIdx: 2,
        status: 'confirmed',
        source: 'whatsapp',
        condition: 'new_sealed',
        qty: 20,
        price: 138,
        delivery: 'pickup',
        readyAheadMins: 40,
        distance: '5_15km',
        notes: 'Original Festo stock',
      },
    ],
  },
  {
    ref: 'MP-DEMO06',
    buyerIdx: 2,
    part_text: 'TeSys D contactor 3P AC-3 18A 220VAC coil',
    manufacturer: 'Schneider',
    part_number: 'LC1D18M7',
    quantity: 1,
    urgency: 'today',
    category: 'Contactors and relays',
    status: 'OFFER_RECEIVED',
    createdMinsAgo: 54,
    neededMinsAhead: 180,
    baselineMinutes: 160,
    machine_ref: 'Conveyor Control C-01',
    offers: [
      {
        supplierIdx: 4,
        status: 'confirmed',
        source: 'supplier_link',
        condition: 'new_sealed',
        qty: 4,
        price: 1280,
        delivery: 'delivery',
        readyAheadMins: 35,
        distance: '5_15km',
        notes: 'Same-day runner dispatch available',
      },
    ],
  },
  {
    ref: 'MP-DEMO07',
    buyerIdx: 3,
    part_text: 'Spherical roller bearing 50x90x23mm',
    manufacturer: 'FAG',
    part_number: '22210-E1-XL',
    quantity: 2,
    urgency: 'now',
    category: 'Bearings',
    status: 'ACCEPTED',
    createdMinsAgo: 95,
    neededMinsAhead: 60,
    baselineMinutes: 200,
    machine_ref: 'Crusher Gearbox G-02',
    offers: [
      {
        supplierIdx: 0,
        status: 'accepted',
        source: 'supplier_link',
        condition: 'new_sealed',
        qty: 2,
        price: 4650,
        delivery: 'delivery',
        readyAheadMins: 15,
        distance: 'under_5km',
        notes: 'Packed and billed, ready for pickup',
      },
      {
        supplierIdx: 7,
        status: 'not_selected',
        source: 'phone',
        condition: 'new_open',
        qty: 2,
        price: 4900,
        delivery: 'pickup',
        readyAheadMins: 90,
        distance: 'over_15km',
      },
    ],
  },
  {
    ref: 'MP-DEMO08',
    buyerIdx: 6,
    part_text: 'HTD timing belt 5mm pitch 750mm 15mm wide',
    manufacturer: 'Gates',
    part_number: '5M-750-15',
    quantity: 2,
    urgency: 'today',
    category: 'Belts and pulleys',
    status: 'READY',
    createdMinsAgo: 140,
    neededMinsAhead: 120,
    baselineMinutes: 145,
    machine_ref: 'Shearing Table S-01',
    offers: [
      {
        supplierIdx: 3,
        status: 'accepted',
        source: 'supplier_link',
        condition: 'new_sealed',
        qty: 3,
        price: 820,
        delivery: 'pickup',
        readyAheadMins: 5,
        distance: 'under_5km',
        notes: 'Checked pitch & width at desk',
      },
    ],
  },
  {
    ref: 'MP-DEMO09',
    buyerIdx: 7,
    part_text: 'Tapered roller bearing 30x62x17.25mm',
    manufacturer: 'TIMKEN',
    part_number: '30206',
    quantity: 2,
    urgency: 'today',
    category: 'Bearings',
    status: 'RECEIVED',
    createdMinsAgo: 210,
    neededMinsAhead: 45,
    baselineMinutes: 190,
    machine_ref: 'Press Wheel Hub',
    offers: [
      {
        supplierIdx: 7,
        status: 'accepted',
        source: 'whatsapp',
        condition: 'new_sealed',
        qty: 2,
        price: 1120,
        delivery: 'delivery',
        readyAheadMins: 0,
        distance: '5_15km',
      },
    ],
  },
  {
    ref: 'MP-DEMO10',
    buyerIdx: 1,
    part_text: 'Deep groove ball bearing 20x47x14mm lip seal',
    manufacturer: 'FAG',
    part_number: '6204-2RSR',
    quantity: 4,
    urgency: 'today',
    category: 'Bearings',
    status: 'CLOSED_FITTED',
    createdMinsAgo: 320,
    neededMinsAhead: -120,
    baselineMinutes: 135,
    machine_ref: 'Coolant Pump P-11',
    offers: [
      {
        supplierIdx: 0,
        status: 'accepted',
        source: 'supplier_link',
        condition: 'new_sealed',
        qty: 6,
        price: 390,
        delivery: 'pickup',
        readyAheadMins: -240,
        distance: 'under_5km',
      },
    ],
  },
  {
    ref: 'MP-DEMO11',
    buyerIdx: 4,
    part_text: 'Plug-in DPDT relay 24VDC with LED indicator',
    manufacturer: 'Omron',
    part_number: 'MY2N-GS-24VDC',
    quantity: 5,
    urgency: 'this_week',
    category: 'Contactors and relays',
    status: 'CLOSED_FITTED',
    createdMinsAgo: 460,
    neededMinsAhead: -60,
    baselineMinutes: 110,
    machine_ref: 'Filler Panel F-04',
    offers: [
      {
        supplierIdx: 6,
        status: 'accepted',
        source: 'supplier_link',
        condition: 'new_sealed',
        qty: 10,
        price: 265,
        delivery: 'delivery',
        readyAheadMins: -380,
        distance: '5_15km',
      },
    ],
  },
  {
    ref: 'MP-DEMO12',
    buyerIdx: 3,
    part_text: 'Worm gearbox size 63 ratio 30:1 IEC80 B5',
    manufacturer: 'Bonfiglioli',
    part_number: 'W63-U-30-P80-B5',
    quantity: 1,
    urgency: 'this_week',
    category: 'Motors and gearbox parts',
    status: 'NO_SUPPLY',
    createdMinsAgo: 520,
    neededMinsAhead: 720,
    baselineMinutes: 360,
    machine_ref: 'Conveyor Elevator E-02',
    outcome_reason: 'No local dealer had ratio 30:1 in stock; factory lead time 5 days.',
    offers: [
      { supplierIdx: 9, status: 'declined', source: 'phone', notes: 'Only 1:40 ratio available' },
      { supplierIdx: 5, status: 'declined', source: 'whatsapp', notes: 'Needs housing replacement' },
    ],
  },
];

async function main() {
  // Fetch existing suppliers so we link real UUIDs
  const { data: suppliers, error: supErr } = await admin
    .from('suppliers')
    .select('id, name')
    .order('created_at', { ascending: true })
    .limit(12);

  if (supErr || !suppliers || suppliers.length < 10) {
    throw new Error(`Need at least 10 suppliers in DB first: ${supErr?.message}`);
  }

  // Idempotently ensure sample buyers exist
  const { data: existingBuyers } = await admin
    .from('buyers')
    .select('id, plant_name')
    .eq('is_sample', true);

  const buyerIdByName = new Map<string, string>();
  for (const b of existingBuyers ?? []) {
    buyerIdByName.set(b.plant_name, b.id);
  }

  const buyerIds: string[] = [];
  for (const b of SAMPLE_BUYERS) {
    const existingId = buyerIdByName.get(b.plant_name);
    if (existingId) {
      buyerIds.push(existingId);
      continue;
    }
    const { data, error } = await admin
      .from('buyers')
      .insert({ ...b, is_sample: true })
      .select('id')
      .single();
    if (error || !data) throw error ?? new Error('buyer insert failed');
    buyerIds.push(data.id);
  }

  let createdCount = 0;
  let skippedCount = 0;

  for (const spec of DEMO_REQUESTS) {
    const { data: existing } = await admin
      .from('requests')
      .select('id')
      .eq('ref', spec.ref)
      .maybeSingle();

    if (existing) {
      skippedCount++;
      continue;
    }

    const createdAt = minsAgo(spec.createdMinsAgo);
    const hasConfirmed = spec.offers.some(
      (o) => o.status === 'confirmed' || o.status === 'accepted',
    );
    const firstOfferAt = hasConfirmed
      ? minsAgo(Math.max(5, spec.createdMinsAgo - 22))
      : null;
    const isAcceptedOrLater = [
      'ACCEPTED',
      'READY',
      'RECEIVED',
      'CLOSED_FITTED',
    ].includes(spec.status);
    const acceptedAt = isAcceptedOrLater
      ? minsAgo(Math.max(4, spec.createdMinsAgo - 38))
      : null;
    const readyAt = ['READY', 'RECEIVED', 'CLOSED_FITTED'].includes(spec.status)
      ? minsAgo(Math.max(3, spec.createdMinsAgo - 60))
      : null;
    const receivedAt = ['RECEIVED', 'CLOSED_FITTED'].includes(spec.status)
      ? minsAgo(Math.max(2, spec.createdMinsAgo - 85))
      : null;
    const closedAt = ['CLOSED_FITTED', 'NO_SUPPLY'].includes(spec.status)
      ? minsAgo(Math.max(1, spec.createdMinsAgo - 110))
      : null;

    const { data: reqRow, error: reqErr } = await admin
      .from('requests')
      .insert({
        ref: spec.ref,
        token_hash: hashHex(`demo-req:${spec.ref}:${randomBytes(4).toString('hex')}`),
        buyer_id: buyerIds[spec.buyerIdx],
        part_text: spec.part_text,
        manufacturer: spec.manufacturer,
        part_number: spec.part_number,
        part_number_norm: normPart(spec.part_number),
        quantity: spec.quantity,
        needed_by: minsAhead(spec.neededMinsAhead),
        machine_ref: spec.machine_ref,
        urgency: spec.urgency,
        category: spec.category,
        status: spec.status,
        buyer_baseline_minutes: spec.baselineMinutes,
        outcome_reason: spec.outcome_reason ?? null,
        is_sample: true,
        created_at: createdAt,
        first_offer_at: firstOfferAt,
        accepted_at: acceptedAt,
        ready_at: readyAt,
        received_at: receivedAt,
        closed_at: closedAt,
        updated_at: closedAt ?? receivedAt ?? readyAt ?? acceptedAt ?? firstOfferAt ?? createdAt,
      })
      .select('id')
      .single();

    if (reqErr || !reqRow) throw reqErr ?? new Error(`req insert failed: ${spec.ref}`);

    let acceptedOfferId: string | null = null;
    const offerEvents: Array<{
      request_id: string;
      offer_id: string | null;
      type: string;
      actor: 'buyer' | 'supplier' | 'operator' | 'system';
      payload: Record<string, unknown>;
      at: string;
    }> = [
      {
        request_id: reqRow.id,
        offer_id: null,
        type: 'REQUEST_CREATED',
        actor: 'buyer',
        payload: { ref: spec.ref, urgency: spec.urgency },
        at: createdAt,
      },
    ];

    for (const o of spec.offers) {
      const sup = suppliers[o.supplierIdx % suppliers.length];
      const needsConfirmFields =
        o.status === 'confirmed' || o.status === 'accepted';
      const respondedAt =
        o.status === 'requested'
          ? null
          : minsAgo(Math.max(5, spec.createdMinsAgo - 20));

      const { data: offRow, error: offErr } = await admin
        .from('offers')
        .insert({
          token_hash: hashHex(`demo-off:${spec.ref}:${sup.id}:${randomBytes(4).toString('hex')}`),
          request_id: reqRow.id,
          supplier_id: sup.id,
          status: o.status,
          source: o.source,
          condition: needsConfirmFields ? (o.condition ?? 'new_sealed') : null,
          part_number_confirmed: needsConfirmFields ? spec.part_number : null,
          quantity_available: needsConfirmFields ? (o.qty ?? spec.quantity) : null,
          unit_price_inr: needsConfirmFields ? (o.price ?? 500) : null,
          delivery_mode: needsConfirmFields ? (o.delivery ?? 'pickup') : null,
          ready_by: needsConfirmFields ? minsAhead(o.readyAheadMins ?? 30) : null,
          photo_path: needsConfirmFields ? 'sample/demo-part.jpg' : null,
          distance_bucket: o.distance ?? '5_15km',
          notes: o.notes ?? null,
          requested_at: minsAgo(Math.max(6, spec.createdMinsAgo - 5)),
          responded_at: respondedAt,
        })
        .select('id')
        .single();

      if (offErr || !offRow) throw offErr ?? new Error(`offer insert failed: ${spec.ref}`);

      offerEvents.push({
        request_id: reqRow.id,
        offer_id: offRow.id,
        type: 'OFFER_REQUESTED',
        actor: 'operator',
        payload: { supplier: sup.name },
        at: minsAgo(Math.max(6, spec.createdMinsAgo - 5)),
      });

      if (o.status === 'confirmed' || o.status === 'accepted') {
        offerEvents.push({
          request_id: reqRow.id,
          offer_id: offRow.id,
          type: 'OFFER_CONFIRMED',
          actor: 'supplier',
          payload: { price: o.price ?? 500, qty: o.qty ?? spec.quantity },
          at: respondedAt ?? minsAgo(10),
        });
      } else if (o.status === 'declined') {
        offerEvents.push({
          request_id: reqRow.id,
          offer_id: offRow.id,
          type: 'OFFER_DECLINED',
          actor: 'supplier',
          payload: { reason: o.notes ?? 'Out of stock' },
          at: respondedAt ?? minsAgo(10),
        });
      }

      if (o.status === 'accepted') {
        acceptedOfferId = offRow.id;
        offerEvents.push({
          request_id: reqRow.id,
          offer_id: offRow.id,
          type: 'OFFER_ACCEPTED',
          actor: 'buyer',
          payload: { supplier: sup.name },
          at: acceptedAt ?? minsAgo(8),
        });
      }
    }

    if (acceptedOfferId) {
      const { error: updErr } = await admin
        .from('requests')
        .update({ accepted_offer_id: acceptedOfferId })
        .eq('id', reqRow.id);
      if (updErr) throw updErr;
    }

    if (readyAt) {
      offerEvents.push({
        request_id: reqRow.id,
        offer_id: acceptedOfferId,
        type: 'STATUS_CHANGED',
        actor: 'operator',
        payload: { from: 'ACCEPTED', to: 'READY' },
        at: readyAt,
      });
    }
    if (receivedAt) {
      offerEvents.push({
        request_id: reqRow.id,
        offer_id: acceptedOfferId,
        type: 'RECEIVED',
        actor: 'buyer',
        payload: { ref: spec.ref },
        at: receivedAt,
      });
    }
    if (spec.status === 'CLOSED_FITTED' && closedAt) {
      offerEvents.push({
        request_id: reqRow.id,
        offer_id: acceptedOfferId,
        type: 'OUTCOME_FITTED',
        actor: 'buyer',
        payload: { ref: spec.ref },
        at: closedAt,
      });
    }

    const { error: evErr } = await admin.from('events').insert(offerEvents);
    if (evErr) throw evErr;

    createdCount++;
  }

  console.log(`Seeded demo data: ${createdCount} requests created, ${skippedCount} skipped.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
