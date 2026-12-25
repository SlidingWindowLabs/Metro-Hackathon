import { CATEGORIES, type DeliveryMode, type Urgency } from '@/lib/contracts';
import { toIstLocalInput } from '@/lib/format';

export type VoiceLang = 'hi-IN' | 'mr-IN' | 'en-IN';

export const VOICE_LANGUAGES: ReadonlyArray<{
  code: VoiceLang;
  label: string;
  nativeLabel: string;
}> = [
  { code: 'hi-IN', label: 'Hindi / Hinglish', nativeLabel: 'हिन्दी / Hinglish' },
  { code: 'mr-IN', label: 'Marathi', nativeLabel: 'मराठी' },
  { code: 'en-IN', label: 'English (IN)', nativeLabel: 'English' },
];

export const BUYER_VOICE_SAMPLES: Record<VoiceLang, string> = {
  'hi-IN':
    'Bhai, press machine ka bearing kharab ho gaya hai. 6205 ka hai, rubber seal wala. Do piece chahiye, ek ghante ke andar.',
  'mr-IN':
    'CNC lathe cha Siemens 3RT2026 contactor gela aahe. Don piece pahije, don taasaat Bhosari MIDC madhe.',
  'en-IN':
    'Urgent Festo QS-8-6 pneumatic fitting needed for conveyor line 2, 10 pieces today by evening in Chakan MIDC.',
};

export const SUPPLIER_VOICE_SAMPLES: Record<VoiceLang, string> = {
  'hi-IN':
    'Haan hai, 5 piece new sealed stock mein hai. Price 480 rupay per piece, 30 minute mein pickup ready ho jayega.',
  'mr-IN':
    'Ho aahe, char piece navin sealed aahe, rate 650 rupaye, ek taasaat delivery milel.',
  'en-IN':
    'In stock, 6 pieces new sealed at Rs 520 each, delivery possible within 45 minutes.',
};

export type ParsedBuyerVoice = {
  transcript: string;
  partNumber?: string;
  manufacturer?: string;
  category?: (typeof CATEGORIES)[number];
  partText?: string;
  quantity?: number;
  urgency?: Urgency;
  neededByLocal?: string;
  neededByLabel?: string;
  machineRef?: string;
  area?: string;
  extractedFields: Array<{ label: string; value: string }>;
};

export type ParsedSupplierVoice = {
  transcript: string;
  decision: 'have' | 'decline';
  condition?: 'new_sealed' | 'new_open';
  quantityAvailable?: number;
  unitPriceInr?: number;
  deliveryMode?: DeliveryMode;
  readyByLocal?: string;
  readyByLabel?: string;
  partNumberConfirmed?: string;
  notes?: string;
  extractedFields: Array<{ label: string; value: string }>;
};

const DEVANAGARI_DIGITS: Record<string, string> = {
  '०': '0',
  '१': '1',
  '२': '2',
  '३': '3',
  '४': '4',
  '५': '5',
  '६': '6',
  '७': '7',
  '८': '8',
  '९': '9',
};

const WORD_NUMBERS: Record<string, number> = {
  one: 1,
  ek: 1,
  एक: 1,
  two: 2,
  do: 2,
  don: 2,
  दो: 2,
  दोन: 2,
  three: 3,
  teen: 3,
  tin: 3,
  तीन: 3,
  four: 4,
  char: 4,
  chaar: 4,
  चार: 4,
  five: 5,
  paanch: 5,
  panch: 5,
  pach: 5,
  पाच: 5,
  पाँच: 5,
  six: 6,
  chhe: 6,
  saha: 6,
  सात: 7,
  seven: 7,
  saat: 7,
  eight: 8,
  aath: 8,
  आठ: 8,
  nine: 9,
  nau: 9,
  नऊ: 9,
  ten: 10,
  das: 10,
  daha: 10,
  दहा: 10,
  दस: 10,
  twelve: 12,
  barah: 12,
  bara: 12,
  fifteen: 15,
  pandrah: 15,
  pandhra: 15,
  twenty: 20,
  bees: 20,
  vis: 20,
  thirty: 30,
  tees: 30,
  tis: 30,
  fortyfive: 45,
};

const KNOWN_BRANDS = [
  'SKF',
  'FAG',
  'NSK',
  'NTN',
  'TIMKEN',
  'Fenner',
  'Gates',
  'Optibelt',
  'Festo',
  'SMC',
  'Janatics',
  'Schneider',
  'Siemens',
  'Omron',
  'L&T',
  'ABB',
  'Bonfiglioli',
  'Crompton',
  'Parker',
  'Elecon',
] as const;

const KNOWN_AREAS = [
  { pattern: /\bbhosari(?:\s+midc)?\b/i, label: 'Bhosari MIDC' },
  { pattern: /\bchakan(?:\s+midc)?\b/i, label: 'Chakan MIDC' },
  { pattern: /\bpimpri(?:-chinchwad)?\b/i, label: 'Pimpri' },
  { pattern: /\bchinchwad\b/i, label: 'Chinchwad' },
  { pattern: /\btalawade\b/i, label: 'Talawade' },
  { pattern: /\bmoshi\b/i, label: 'Moshi' },
  { pattern: /\bhinjewadi\b/i, label: 'Hinjewadi' },
  { pattern: /\balandi(?:\s+phata)?\b/i, label: 'Alandi Phata' },
  { pattern: /\branjangaon\b/i, label: 'Ranjangaon' },
] as const;

function normalizeSpeechText(raw: string): string {
  return raw
    .replace(/[०-९]/g, (d) => DEVANAGARI_DIGITS[d] ?? d)
    .replace(/\s+/g, ' ')
    .trim();
}

function parseNumberToken(token: string | undefined): number | undefined {
  if (!token) return undefined;
  const clean = token.trim().toLowerCase();
  if (/^\d+(?:\.\d+)?$/.test(clean)) return Number(clean);
  return WORD_NUMBERS[clean];
}

function extractManufacturer(text: string): string | undefined {
  for (const brand of KNOWN_BRANDS) {
    const escaped = brand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`\\b${escaped}\\b`, 'i').test(text)) {
      return brand;
    }
  }
  return undefined;
}

function extractCategory(text: string): (typeof CATEGORIES)[number] | undefined {
  const lower = text.toLowerCase();
  if (/(bearing|बेअरिंग|बेरिंग|ball bearing|roller bearing)/i.test(lower)) {
    return 'Bearings';
  }
  if (/(belt|pulley|पट्टा|बेल्ट|v-belt|timing belt)/i.test(lower)) {
    return 'Belts and pulleys';
  }
  if (/(pneumatic|valve|fitting|tubing|cylinder|न्यूमॅटिक|वाल्व|qs-|kq2)/i.test(lower)) {
    return 'Pneumatic fittings and tubing';
  }
  if (/(contactor|relay|switchgear|overload|कॉन्टॅक्टर|रिले|3rt|lc1d|my2n)/i.test(lower)) {
    return 'Contactors and relays';
  }
  if (/(motor|gearbox|gear box|spindle|मोटर|गिअरबॉक्स)/i.test(lower)) {
    return 'Motors and gearbox parts';
  }
  if (/(oil seal|seal|o-ring|gasket|coupling)/i.test(lower)) {
    return 'Other (not safety equipment)';
  }
  return undefined;
}

function extractPartNumber(text: string): string | undefined {
  // 1. Explicit alphanumeric industrial codes like 6205-2RS1, 3RT2026-1AP00, 3RT2026, QS-8-6, SPA-1600, LC1D18M7
  const codeMatches = text.match(
    /\b(?:[A-Z]{1,5}[- ]?\d{1,5}(?:[-/][A-Z0-9]{1,8})*|\d{1,2}[A-Z]{1,4}[-]?\d{2,5}(?:[-/][A-Z0-9]{1,8})*|\d{4,5}(?:[- ](?:2RS1|2RS|2RSR|2Z|ZZ|DDU|E1-XL|ECP)))\b/gi,
  );
  if (codeMatches) {
    for (const raw of codeMatches) {
      const cleaned = raw.trim().replace(/\s+/g, '-').toUpperCase();
      // Skip pure years or common non-part numbers
      if (/^(19|20)\d{2}$/.test(cleaned)) continue;
      if (/^\d{4,5}$/.test(cleaned)) continue;
      if (cleaned.length >= 4) return cleaned;
    }
  }

  // 2. Spoken 4-digit bearing code (e.g. "6205 ka hai, rubber seal wala")
  const bearingMatch = text.match(/\b(6[023]\d{2}|22\d{3}|30\d{3})\b/);
  if (bearingMatch) {
    const base = bearingMatch[1];
    if (/(rubber\s*seal|रबर\s*सील|2rs|sealed)/i.test(text)) {
      return `${base}-2RS`;
    }
    if (/(metal\s*shield|iron\s*seal|2z|zz|shielded)/i.test(text)) {
      return `${base}-2Z`;
    }
    return base;
  }

  return undefined;
}

function extractQuantity(text: string): number | undefined {
  const numPattern =
    '(\\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|twenty|ek|do|don|teen|tin|char|chaar|paanch|panch|pach|chhe|saha|saat|aath|nau|das|daha|bees|vis|एक|दो|दोन|तीन|चार|पाच|पाँच|आठ|दहा|दस)';
  const qtyRegex = new RegExp(
    `(?:^|\\s)${numPattern}\\s*(?:piece|pieces|pcs|pc|nos|no\\.?|unit|units|nag|नग|पीस)(?=$|\\s|[.,!?])`,
    'i',
  );
  const match = text.match(qtyRegex);
  if (match) {
    const val = parseNumberToken(match[1]);
    if (val && val >= 1 && val <= 10000) return Math.round(val);
  }
  return undefined;
}

function extractMachineRef(text: string): string | undefined {
  const patterns: Array<{ re: RegExp; format: (m: RegExpMatchArray) => string }> = [
    {
      re: /\b(cnc\s*(?:lathe|machine|mill)?(?:\s*[a-z]?-?\d+)?)\b/i,
      format: (m) => m[1].trim().replace(/^cnc/i, 'CNC'),
    },
    {
      re: /\b(vmc(?:\s*line)?(?:\s*[a-z0-9-]+)?)\b/i,
      format: (m) => m[1].trim().replace(/^vmc/i, 'VMC'),
    },
    {
      re: /\b(press\s*(?:machine|line)?(?:\s*\d+)?)\b/i,
      format: (m) =>
        m[1].trim().replace(/^./, (c) => c.toUpperCase()),
    },
    {
      re: /\b(conveyor(?:\s*(?:line|belt))?(?:\s*\d+)?)\b/i,
      format: (m) =>
        m[1].trim().replace(/^./, (c) => c.toUpperCase()),
    },
    {
      re: /\b((?:coolant|hydraulic)?\s*pump(?:\s*[a-z]?-?\d+)?)\b/i,
      format: (m) =>
        m[1].trim().replace(/^./, (c) => c.toUpperCase()),
    },
    {
      re: /\b((?:main|control|filler)\s*panel(?:\s*[a-z]?-?\d+)?)\b/i,
      format: (m) =>
        m[1].trim().replace(/^./, (c) => c.toUpperCase()),
    },
  ];

  for (const p of patterns) {
    const m = text.match(p.re);
    if (m) return p.format(m);
  }
  return undefined;
}

function extractTimeWindow(
  text: string,
  nowMs: number,
): { urgency: Urgency; neededByLocal: string; label: string } | undefined {
  const numWord =
    '(\\d+|ek|one|do|don|two|teen|tin|three|char|four|fifteen|thirty|fortyfive|एक|दो|दोन|तीन|चार)';

  // Minutes: "30 minute", "45 min"
  const minMatch = text.match(
    new RegExp(`(?:^|\\s)${numWord}\\s*(?:min|mins|minute|minutes|मिनिट|मिनट)(?=$|\\s|[.,!?])`, 'i'),
  );
  if (minMatch) {
    const mins = parseNumberToken(minMatch[1]);
    if (mins && mins >= 5 && mins <= 360) {
      return {
        urgency: mins <= 180 ? 'now' : 'today',
        neededByLocal: toIstLocalInput(nowMs + mins * 60_000),
        label: `In ${mins} min`,
      };
    }
  }

  // Hours: "ek ghante", "2 hours", "don taasaat", "1 taas", "१ तासात"
  const hrMatch = text.match(
    new RegExp(
      `(?:^|\\s)${numWord}\\s*(?:hr|hrs|hour|hours|ghanta|ghante|ghanton|taas|taasaat|tasat|तास|तासात|घंटे|घंटा)(?=$|\\s|[.,!?])`,
      'i',
    ),
  );
  if (hrMatch) {
    const hrs = parseNumberToken(hrMatch[1]);
    if (hrs && hrs >= 1 && hrs <= 48) {
      return {
        urgency: hrs <= 3 ? 'now' : hrs <= 12 ? 'today' : 'this_week',
        neededByLocal: toIstLocalInput(nowMs + hrs * 60 * 60_000),
        label: `In ${hrs} hr${hrs === 1 ? '' : 's'}`,
      };
    }
  }

  // Immediate keywords
  if (/(turant|abhi|urgent|immediately|right now|tabadtob|तातडीने|तुरंत)/i.test(text)) {
    return {
      urgency: 'now',
      neededByLocal: toIstLocalInput(nowMs + 60 * 60_000),
      label: 'Urgent (1 hr)',
    };
  }

  // Today / evening
  if (/(today|aaj|shaam|evening|sandhyakali|आज|संध्याकाळी)/i.test(text)) {
    const istNow = new Date(nowMs + 330 * 60_000);
    const pad = (n: number) => String(n).padStart(2, '0');
    const y = istNow.getUTCFullYear();
    const m = pad(istNow.getUTCMonth() + 1);
    const d = pad(istNow.getUTCDate());
    const sixPm = `${y}-${m}-${d}T18:00`;
    const sixPmMs = Date.parse(`${sixPm}:00+05:30`);
    return {
      urgency: 'today',
      neededByLocal:
        sixPmMs > nowMs + 30 * 60_000
          ? sixPm
          : toIstLocalInput(nowMs + 4 * 60 * 60_000),
      label: 'Today (6:00 PM)',
    };
  }

  // Tomorrow / this week
  if (/(tomorrow|kal|udya|week|hafte|उद्या|कल)/i.test(text)) {
    const istTomorrow = new Date(nowMs + (330 + 24 * 60) * 60_000);
    const pad = (n: number) => String(n).padStart(2, '0');
    const y = istTomorrow.getUTCFullYear();
    const m = pad(istTomorrow.getUTCMonth() + 1);
    const d = pad(istTomorrow.getUTCDate());
    return {
      urgency: 'this_week',
      neededByLocal: `${y}-${m}-${d}T10:00`,
      label: 'Tomorrow 10:00 AM',
    };
  }

  return undefined;
}

export function parseBuyerVoiceTranscript(
  rawTranscript: string,
  nowMs: number = Date.now(),
): ParsedBuyerVoice {
  const transcript = normalizeSpeechText(rawTranscript);
  const manufacturer = extractManufacturer(transcript);
  const partNumber = extractPartNumber(transcript);
  const category = extractCategory(transcript);
  const quantity = extractQuantity(transcript);
  const machineRef = extractMachineRef(transcript);
  const timeInfo = extractTimeWindow(transcript, nowMs);

  let area: string | undefined;
  for (const a of KNOWN_AREAS) {
    if (a.pattern.test(transcript)) {
      area = a.label;
      break;
    }
  }

  // Build crisp structured part description
  const descPieces: string[] = [];
  if (manufacturer) descPieces.push(manufacturer);
  if (partNumber) descPieces.push(partNumber);
  if (category === 'Bearings') {
    descPieces.push(
      /(rubber\s*seal|रबर\s*सील|2rs)/i.test(transcript)
        ? 'ball bearing (rubber seal)'
        : /(metal\s*shield|2z)/i.test(transcript)
          ? 'ball bearing (metal shield)'
          : 'industrial bearing',
    );
  } else if (category === 'Contactors and relays') {
    descPieces.push(
      /relay/i.test(transcript) ? 'industrial relay' : 'power contactor',
    );
  } else if (category === 'Pneumatic fittings and tubing') {
    descPieces.push(
      /valve/i.test(transcript) ? 'pneumatic valve' : 'pneumatic fitting',
    );
  } else if (category === 'Belts and pulleys') {
    descPieces.push('industrial drive belt');
  } else if (category === 'Motors and gearbox parts') {
    descPieces.push('motor / gearbox spare');
  }
  if (machineRef && descPieces.length > 0) {
    descPieces.push(`for ${machineRef}`);
  }
  const partText =
    descPieces.length > 0
      ? descPieces.join(' ')
      : transcript.slice(0, 140);

  const extractedFields: Array<{ label: string; value: string }> = [];
  if (partNumber) extractedFields.push({ label: 'Part code', value: partNumber });
  if (manufacturer) extractedFields.push({ label: 'Brand', value: manufacturer });
  if (category) extractedFields.push({ label: 'Category', value: category });
  if (quantity) extractedFields.push({ label: 'Qty', value: String(quantity) });
  if (timeInfo) {
    extractedFields.push({
      label: 'Deadline',
      value: `${timeInfo.label} (${timeInfo.urgency})`,
    });
  }
  if (machineRef) extractedFields.push({ label: 'Machine', value: machineRef });
  if (area) extractedFields.push({ label: 'Area', value: area });

  return {
    transcript,
    ...(partNumber ? { partNumber } : {}),
    ...(manufacturer ? { manufacturer } : {}),
    ...(category ? { category } : {}),
    ...(partText ? { partText } : {}),
    ...(quantity ? { quantity } : {}),
    ...(timeInfo
      ? {
          urgency: timeInfo.urgency,
          neededByLocal: timeInfo.neededByLocal,
          neededByLabel: timeInfo.label,
        }
      : {}),
    ...(machineRef ? { machineRef } : {}),
    ...(area ? { area } : {}),
    extractedFields,
  };
}

export function parseSupplierVoiceTranscript(
  rawTranscript: string,
  nowMs: number = Date.now(),
): ParsedSupplierVoice {
  const transcript = normalizeSpeechText(rawTranscript);

  const isDecline =
    /(nahi\s*hai|naahi|nahi\s*aahe|out\s*of\s*stock|stock\s*khatam|not\s*available|don'?t\s*have|उपलब्ध\s*नाही|नहीं\s*है)/i.test(
      transcript,
    );

  if (isDecline) {
    return {
      transcript,
      decision: 'decline',
      notes: transcript,
      extractedFields: [{ label: 'Decision', value: "Don't have stock" }],
    };
  }

  const condition: 'new_sealed' | 'new_open' =
    /(open\s*box|opened|khula|open\s*pack|उघडलेला)/i.test(transcript)
      ? 'new_open'
      : 'new_sealed';

  const quantityAvailable = extractQuantity(transcript);

  // Price extraction: "480 rupay", "₹650", "Rs 520", "rate 650", "price 480"
  let unitPriceInr: number | undefined;
  const pricePatterns = [
    /(?:₹|rs\.?|inr|price|rate|kimmat|bhav)\s*(\d+(?:\.\d{1,2})?)/i,
    /(\d+(?:\.\d{1,2})?)\s*(?:rupay|rupaye|rupees|rs\.?|₹|रुपये|रुपय)/i,
  ];
  for (const re of pricePatterns) {
    const m = transcript.match(re);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > 0 && n <= 10_000_000) {
        unitPriceInr = n;
        break;
      }
    }
  }

  const deliveryMode: DeliveryMode | undefined =
    /(delivery|bhej|pathav|dispatch|runner|drop|डिलिव्हरी|भेज)/i.test(transcript)
      ? 'delivery'
      : /(pickup|pick\s*up|counter|le\s*jao|gheu\s*shakta|पिकअप)/i.test(
            transcript,
          )
        ? 'pickup'
        : undefined;

  const timeInfo = extractTimeWindow(transcript, nowMs);
  const partNumberConfirmed = extractPartNumber(transcript);

  const extractedFields: Array<{ label: string; value: string }> = [
    { label: 'Decision', value: 'Have in stock' },
    {
      label: 'Condition',
      value: condition === 'new_sealed' ? 'New, sealed' : 'New, opened',
    },
  ];
  if (quantityAvailable) {
    extractedFields.push({ label: 'Qty', value: String(quantityAvailable) });
  }
  if (unitPriceInr !== undefined) {
    extractedFields.push({ label: 'Unit price', value: `₹${unitPriceInr}` });
  }
  if (deliveryMode) {
    extractedFields.push({
      label: 'Fulfilment',
      value: deliveryMode === 'delivery' ? 'Delivery' : 'Pickup',
    });
  }
  if (timeInfo) {
    extractedFields.push({ label: 'Ready by', value: timeInfo.label });
  }
  if (partNumberConfirmed) {
    extractedFields.push({ label: 'Part code', value: partNumberConfirmed });
  }

  return {
    transcript,
    decision: 'have',
    condition,
    ...(quantityAvailable ? { quantityAvailable } : {}),
    ...(unitPriceInr !== undefined ? { unitPriceInr } : {}),
    ...(deliveryMode ? { deliveryMode } : {}),
    ...(timeInfo
      ? {
          readyByLocal: timeInfo.neededByLocal,
          readyByLabel: timeInfo.label,
        }
      : {}),
    ...(partNumberConfirmed ? { partNumberConfirmed } : {}),
    notes: `Voice quote: ${transcript}`,
    extractedFields,
  };
}
