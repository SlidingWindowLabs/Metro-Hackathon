import { z } from 'zod';

export type ErrorCode =
  | 'not_found'
  | 'conflict'
  | 'closed'
  | 'expired'
  | 'validation'
  | 'blocked_category'
  | 'forbidden'
  | 'rate_limited'
  | 'upload_rejected'
  | 'internal';

export type Result<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      code: ErrorCode;
      message: string;
      ref?: string;
      fieldErrors?: Record<string, string>;
    };

export type FormState<T = void> = Result<T> | null;

export const REQUEST_STATUSES = [
  'NEW',
  'SOURCING',
  'OFFER_RECEIVED',
  'ACCEPTED',
  'READY',
  'RECEIVED',
  'CLOSED_FITTED',
  'CLOSED_MISMATCH',
  'NO_SUPPLY',
  'CANCELLED',
] as const;

export type RequestStatus = (typeof REQUEST_STATUSES)[number];

export type OfferStatus =
  | 'requested'
  | 'confirmed'
  | 'declined'
  | 'no_reply'
  | 'accepted'
  | 'not_selected'
  | 'withdrawn';

export type Urgency = 'now' | 'today' | 'this_week';
export type EmergencyPriority = 'critical' | 'high' | 'moderate';
export type Condition = 'new_sealed' | 'new_open' | 'refurbished';
export type DeliveryMode = 'pickup' | 'delivery';
export type DistanceBucket = 'under_5km' | '5_15km' | 'over_15km' | 'unknown';
export type OfferSource = 'supplier_link' | 'phone' | 'whatsapp' | 'in_person';
export type EventActor = 'buyer' | 'supplier' | 'operator' | 'system';

export type EventType =
  | 'REQUEST_CREATED'
  | 'OFFER_REQUESTED'
  | 'OFFER_CONFIRMED'
  | 'OFFER_AMENDED'
  | 'OFFER_DECLINED'
  | 'OFFER_ACCEPTED'
  | 'OFFER_STATUS_CHANGED'
  | 'STATUS_CHANGED'
  | 'RECEIVED'
  | 'OUTCOME_FITTED'
  | 'OUTCOME_MISMATCH'
  | 'REQUEST_CANCELLED'
  | 'LINK_REISSUED'
  | 'LINK_REVOKED'
  | 'MANUAL_NOTE'
  | 'PHYSICAL_CHECK';

export const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

export const CATEGORIES = [
  'Bearings',
  'Belts and pulleys',
  'Pneumatic fittings and tubing',
  'Contactors and relays',
  'Motors and gearbox parts',
  'Other (not safety equipment)',
] as const;

export const BLOCKED_KEYWORDS = [
  'pressure relief',
  'relief valve',
  'safety valve',
  'brake',
  'hoist',
  'crane',
  'lifting',
  'sling',
  'interlock',
  'light curtain',
  'emergency stop',
  'fire',
  'gas detector',
] as const;

export function hasBlockedKeyword(
  ...texts: Array<string | null | undefined>
): boolean {
  const combined = texts
    .filter((t): t is string => typeof t === 'string' && t.length > 0)
    .join(' ')
    .toLowerCase();
  if (!combined) return false;
  return BLOCKED_KEYWORDS.some((kw) => {
    const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`\\b${escaped}\\b`, 'i').test(combined);
  });
}

const INDIAN_PHONE_RE = /^(?:[6-9]\d{9}|91[6-9]\d{9})$/;

export function normalizeIndianPhone(raw: string): string {
  return raw.replace(/[\s+-]/g, '');
}

const IST_LOCAL_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

export function istLocalToUtcIso(local: string): string {
  if (!IST_LOCAL_RE.test(local)) {
    throw new Error(`Invalid IST local datetime: ${local}`);
  }
  const date = new Date(`${local}:00+05:30`);
  if (Number.isNaN(date.getTime())) {
    throw new Error(`Invalid IST local datetime: ${local}`);
  }
  return date.toISOString();
}

const MIN_NEEDED_BY_MS = 15 * 60 * 1000;
const MAX_NEEDED_BY_MS = 30 * 24 * 60 * 60 * 1000;

const emptyToUndefined = (v: unknown) =>
  typeof v === 'string' && v.trim() === '' ? undefined : v;

export const CreateRequestSchema = z
  .object({
    idempotencyKey: z.string().uuid(),
    website: z.preprocess(emptyToUndefined, z.string().max(0).optional()),
    partNumber: z.preprocess(
      emptyToUndefined,
      z
        .string()
        .trim()
        .min(1)
        .max(60)
        .regex(/^[A-Za-z0-9 ./-]+$/, 'Invalid part number characters')
        .optional(),
    ),
    manufacturer: z.preprocess(
      emptyToUndefined,
      z.string().trim().max(60).optional(),
    ),
    partText: z.string().trim().min(3).max(300),
    category: z.enum(CATEGORIES),
    photoPath: z.preprocess(
      emptyToUndefined,
      z.string().startsWith('pending/').optional(),
    ),
    quantity: z.coerce.number().int().min(1).max(10000),
    neededByLocal: z
      .string()
      .regex(IST_LOCAL_RE, 'Expected YYYY-MM-DDTHH:mm')
      .transform((val, ctx) => {
        let iso: string;
        try {
          iso = istLocalToUtcIso(val);
        } catch {
          ctx.addIssue({ code: 'custom', message: 'Invalid date/time' });
          return z.NEVER;
        }
        const ms = Date.parse(iso);
        const now = Date.now();
        if (ms < now + MIN_NEEDED_BY_MS || ms > now + MAX_NEEDED_BY_MS) {
          ctx.addIssue({
            code: 'custom',
            message: 'Needed-by must be between 15 minutes and 30 days from now',
          });
          return z.NEVER;
        }
        return iso;
      }),
    urgency: z.enum(['now', 'today', 'this_week']),
    isEmergency: z.boolean().optional(),
    emergencyPriority: z.preprocess(
      emptyToUndefined,
      z.enum(['critical', 'high', 'moderate']).optional(),
    ),
    estimatedDowntimeCostInr: z.preprocess(
      emptyToUndefined,
      z.coerce.number().min(0).max(10_000_000).optional(),
    ),
    baselineMinutes: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(0).max(10080).optional(),
    ),
    plantName: z.string().trim().min(2).max(120),
    contactName: z.string().trim().min(2).max(80),
    phone: z
      .string()
      .transform(normalizeIndianPhone)
      .refine((v) => INDIAN_PHONE_RE.test(v), {
        message: 'Enter a valid 10-digit Indian mobile number',
      }),
    area: z.string().trim().min(2).max(80),
    machineRef: z.preprocess(
      emptyToUndefined,
      z.string().trim().max(80).optional(),
    ),
    consent: z.literal(true),
  })
  .superRefine((data, ctx) => {
    if (!data.partNumber && !data.photoPath) {
      ctx.addIssue({
        code: 'custom',
        path: ['partNumber'],
        message: 'Provide a part number or upload a photo',
      });
    }
  });

export type CreateRequestInput = z.infer<typeof CreateRequestSchema>;

const uploadBase = {
  contentType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  size: z
    .number()
    .int()
    .min(1)
    .max(2 * 1024 * 1024),
};

export const SignUploadSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('request'),
    idempotencyKey: z.string().uuid().optional(),
    ...uploadBase,
  }),
  z.object({
    kind: z.literal('offer'),
    token: z.string().regex(TOKEN_RE, 'This link is not valid'),
    ...uploadBase,
  }),
  z.object({
    kind: z.literal('ops'),
    offerId: z.string().uuid(),
    ...uploadBase,
  }),
]);

export type SignUploadInput = z.infer<typeof SignUploadSchema>;

const readyByLocalSchema = z
  .string()
  .regex(IST_LOCAL_RE, 'Expected YYYY-MM-DDTHH:mm')
  .transform((val, ctx) => {
    let iso: string;
    try {
      iso = istLocalToUtcIso(val);
    } catch {
      ctx.addIssue({ code: 'custom', message: 'Invalid date/time' });
      return z.NEVER;
    }
    const ms = Date.parse(iso);
    const now = Date.now();
    if (ms < now || ms > now + MAX_NEEDED_BY_MS) {
      ctx.addIssue({
        code: 'custom',
        message: 'Ready-by must not be in the past and at most 30 days away',
      });
      return z.NEVER;
    }
    return iso;
  });

const offerHaveFields = {
  condition: z.enum(['new_sealed', 'new_open']),
  partNumberConfirmed: z.string().trim().min(1).max(60),
  quantityAvailable: z.coerce.number().int().min(1).max(100000),
  unitPriceInr: z.coerce
    .number()
    .positive()
    .max(10_000_000)
    .refine((n) => Number.isFinite(n) && Number(n.toFixed(2)) === n, {
      message: 'Enter at most 2 decimal places',
    }),
  deliveryMode: z.enum(['pickup', 'delivery']),
  readyByLocal: readyByLocalSchema,
  photoPath: z.string().startsWith('offers/'),
  emergencySurchargeInr: z.preprocess(
    emptyToUndefined,
    z.coerce.number().min(0).max(1_000_000).optional(),
  ),
  notes: z.string().trim().max(300).optional(),
};

export const OfferResponseSchema = z.discriminatedUnion('decision', [
  z.object({
    token: z.string().regex(TOKEN_RE, 'This link is not valid'),
    idempotencyKey: z.string().uuid().optional(),
    decision: z.literal('decline'),
  }),
  z.object({
    token: z.string().regex(TOKEN_RE, 'This link is not valid'),
    idempotencyKey: z.string().uuid().optional(),
    decision: z.literal('have'),
    ...offerHaveFields,
  }),
]);

export type OfferResponseInput = z.infer<typeof OfferResponseSchema>;

export const ManualOfferSchema = z.object({
  offerId: z.string().uuid(),
  source: z.enum(['phone', 'whatsapp', 'in_person']),
  distanceBucket: z
    .enum(['under_5km', '5_15km', 'over_15km', 'unknown'])
    .optional(),
  ...offerHaveFields,
});

export type ManualOfferInput = z.infer<typeof ManualOfferSchema>;

export const CreateOffersSchema = z.object({
  requestId: z.string().uuid(),
  supplierIds: z.array(z.string().uuid()).min(1).max(5),
});

export type CreateOffersInput = z.infer<typeof CreateOffersSchema>;

export const AcceptOfferSchema = z.object({
  token: z.string().regex(TOKEN_RE, 'This link is not valid'),
  offerId: z.string().uuid(),
});

export type AcceptOfferInput = z.infer<typeof AcceptOfferSchema>;

export const MarkOutcomeSchema = z.discriminatedUnion('outcome', [
  z.object({
    token: z.string().regex(TOKEN_RE, 'This link is not valid'),
    outcome: z.literal('received'),
  }),
  z.object({
    token: z.string().regex(TOKEN_RE, 'This link is not valid'),
    outcome: z.literal('fitted'),
  }),
  z.object({
    token: z.string().regex(TOKEN_RE, 'This link is not valid'),
    outcome: z.literal('not_fitted'),
    reason: z
      .string()
      .trim()
      .min(5, 'Tell us briefly what was wrong')
      .max(300),
  }),
]);

export type MarkOutcomeInput = z.infer<typeof MarkOutcomeSchema>;

export const SetRequestStatusSchema = z.object({
  requestId: z.string().uuid(),
  toStatus: z.enum(REQUEST_STATUSES),
});

export type SetRequestStatusInput = z.infer<typeof SetRequestStatusSchema>;

export const SetOfferStatusSchema = z.object({
  offerId: z.string().uuid(),
  toStatus: z.enum(['no_reply', 'withdrawn']),
});

export type SetOfferStatusInput = z.infer<typeof SetOfferStatusSchema>;

export const UpdateOfferMetaSchema = z.object({
  offerId: z.string().uuid(),
  distanceBucket: z.enum(['under_5km', '5_15km', 'over_15km', 'unknown']),
});

export type UpdateOfferMetaInput = z.infer<typeof UpdateOfferMetaSchema>;

export const LogEventSchema = z.discriminatedUnion('type', [
  z.object({
    requestId: z.string().uuid(),
    offerId: z.string().uuid().nullable().optional(),
    type: z.literal('MANUAL_NOTE'),
    text: z.string().trim().min(1).max(500),
  }),
  z.object({
    requestId: z.string().uuid(),
    offerId: z.string().uuid().nullable().optional(),
    type: z.literal('PHYSICAL_CHECK'),
    matches: z.boolean(),
  }),
]);

export type LogEventInput = z.infer<typeof LogEventSchema>;

export type BuyerOfferCard = {
  id: string;
  status: 'confirmed' | 'accepted' | 'not_selected';
  supplierLabel: string;
  condition: Condition;
  partNumberConfirmed: string;
  quantityAvailable: number;
  unitPriceInr: number;
  emergencySurchargeInr?: number;
  readyBy: string;
  deliveryMode: DeliveryMode;
  distanceBucket: DistanceBucket;
  photoUrl: string;
  exactPartMatch?: boolean;
};

export type BuyerTimelineItem = {
  type: EventType;
  label: string;
  at: string;
};

export type BuyerRequestView = {
  ref: string;
  status: RequestStatus;
  isSample: boolean;
  part: {
    text: string;
    manufacturer?: string;
    partNumber?: string;
    quantity: number;
    neededBy: string;
    urgency: Urgency;
    isEmergency?: boolean;
    emergencyPriority?: EmergencyPriority;
    estimatedDowntimeCostInr?: number;
    photoUrl?: string;
  };
  offers: BuyerOfferCard[];
  acceptedOffer?: {
    offerId: string;
    supplierName: string;
    supplierArea: string;
  };
  timeline: BuyerTimelineItem[];
  can: {
    accept: boolean;
    cancel: boolean;
    markReceived: boolean;
    reportOutcome: boolean;
  };
  serverTime: string;
  etag: string;
};

export type SupplierOfferView = {
  ref: string;
  state: 'open' | 'submitted' | 'declined' | 'closed' | 'expired';
  part: {
    text: string;
    manufacturer?: string;
    partNumber?: string;
    quantity: number;
    neededBy: string;
    isEmergency?: boolean;
    emergencyPriority?: EmergencyPriority;
    buyerArea: string;
    photoUrl?: string;
  };
  expiresAt: string;
  serverTime: string;
  myResponse?: {
    status: OfferStatus;
    condition?: Condition;
    partNumberConfirmed?: string;
    quantityAvailable?: number;
    unitPriceInr?: number;
    emergencySurchargeInr?: number;
    deliveryMode?: DeliveryMode;
    readyBy?: string;
    photoUrl?: string;
    photoPath?: string;
    notes?: string;
  };
};

export type OpsQueueRow = {
  id: string;
  ref: string;
  createdAt: string;
  neededBy: string;
  urgency: Urgency;
  isEmergency?: boolean;
  emergencyPriority?: EmergencyPriority;
  partText: string;
  partNumber: string | null;
  quantity: number;
  status: string;
  isSample: boolean;
  area: string;
  offersSent: number;
  offersConfirmed: number;
};

export type OpsOfferRow = {
  id: string;
  supplierId: string;
  supplierName: string;
  supplierArea?: string;
  supplierPhoneDigits?: string;
  status: OfferStatus;
  source?: OfferSource;
  condition?: Condition;
  partNumberConfirmed?: string;
  quantityAvailable?: number;
  unitPriceInr?: number;
  emergencySurchargeInr?: number;
  readyBy?: string;
  deliveryMode?: DeliveryMode;
  distanceBucket: DistanceBucket;
  photoUrl?: string;
  notes?: string;
  requestedAt: string;
  respondedAt?: string;
  expiresAt: string;
  exactPartMatch?: boolean;
};

export type OpsTimelineItem = {
  type: EventType;
  label: string;
  at: string;
  actor: EventActor;
};

export type OpsSupplierRow = {
  id: string;
  name: string;
  type: 'dealer' | 'repair_shop' | 'factory';
  area: string;
  phoneDigits?: string;
  categories: string[];
  brands: string[];
  avgResponseMin?: number;
  matchHint?: 'category' | 'brand' | 'both';
  isSample: boolean;
  nightShiftEnabled?: boolean;
  nightShiftAvailableNow?: boolean;
};

export type OpsRequestDetail = {
  id: string;
  ref: string;
  status: RequestStatus;
  allowedNext: RequestStatus[];
  part: BuyerRequestView['part'];
  buyer: {
    plantName: string;
    contactName: string;
    phoneDigits: string;
    area: string;
  };
  baselineMinutes?: number;
  mismatchCount: number;
  isSample: boolean;
  offers: OpsOfferRow[];
  suppliers: OpsSupplierRow[];
  timeline: OpsTimelineItem[];
};

export type CatalogPartHit = {
  id: string;
  partNumber: string;
  manufacturer: string;
  category: string;
  description: string;
  specs?: Record<string, unknown>;
};

export type CreatedOfferLink = {
  offerId: string;
  supplierId: string;
  supplierName: string;
  supplierUrl: string;
  waUrl: string;
  expiresAt: string;
};

export type MetricsMedianStat = {
  median?: number;
  n: number;
};

export type MetricsSummaryRow = {
  ref: string;
  createdAt: string;
  status: RequestStatus;
  ttfcMin?: number;
  baselineMin?: number;
  onTime?: boolean;
  isSample: boolean;
};

export type MetricsSupplierRow = {
  supplierId: string;
  name: string;
  sent: number;
  confirmed: number;
  avgResponseMin?: number;
};

export type MetricsSummary = {
  includeSample: boolean;
  counts: {
    requests: number;
    withConfirmedOffer: number;
    accepted: number;
    received: number;
    fitted: number;
  };
  ttfcMin: MetricsMedianStat;
  timeToAcceptMin: MetricsMedianStat;
  timeToReceiptMin: MetricsMedianStat;
  fulfilment: {
    onTime: number;
    total: number;
  };
  confirmationAccuracy: {
    matched: number;
    checked: number;
  };
  technicalAcceptance: {
    fitted: number;
    received: number;
  };
  rows: MetricsSummaryRow[];
  suppliers: MetricsSupplierRow[];
};

export const CreateSupplierSchema = z.object({
  name: z.string().trim().min(2).max(120),
  type: z.enum(['dealer', 'repair_shop', 'factory']),
  contactName: z.string().trim().max(80).optional(),
  phone: z
    .string()
    .transform(normalizeIndianPhone)
    .refine((v) => INDIAN_PHONE_RE.test(v), {
      message: 'Enter a valid 10-digit Indian mobile number',
    }),
  area: z.string().trim().min(2).max(80),
  address: z.string().trim().max(240).optional(),
  gstNumber: z.string().trim().max(20).optional(),
  categories: z.array(z.enum(CATEGORIES)).min(1),
  brands: z.array(z.string().trim().min(1).max(60)).default([]),
  verificationNote: z.string().trim().max(300).optional(),
  isSample: z.boolean().default(false),
});

export type CreateSupplierInput = z.infer<typeof CreateSupplierSchema>;

export type OpsQueueFilters = {
  statusGroup?: 'open' | 'needs_action' | 'closed' | 'all';
  urgency?: Urgency | 'all';
  includeSample?: boolean;
  search?: string;
};

export const LookupRequestSchema = z.object({
  ref: z.string().trim().min(3, 'Enter your request reference').max(32),
  phone: z
    .string()
    .transform(normalizeIndianPhone)
    .refine((v) => INDIAN_PHONE_RE.test(v), {
      message: 'Enter a valid 10-digit Indian mobile number',
    }),
});

export type LookupRequestInput = z.infer<typeof LookupRequestSchema>;

export const PublicSupplierRegisterSchema = z.object({
  website: z.string().max(0).optional().default(''),
  name: z.string().trim().min(2, 'Enter shop or company name').max(120),
  type: z.enum(['dealer', 'repair_shop', 'factory']),
  contactName: z.string().trim().min(2, 'Enter contact person name').max(80),
  phone: z
    .string()
    .transform(normalizeIndianPhone)
    .refine((v) => INDIAN_PHONE_RE.test(v), {
      message: 'Enter a valid 10-digit Indian mobile number',
    }),
  area: z.string().trim().min(2, 'Enter MIDC / locality area').max(80),
  address: z.string().trim().max(240).optional(),
  categories: z.array(z.enum(CATEGORIES)).min(1, 'Select at least one category'),
  brands: z.array(z.string().trim().min(1).max(60)).default([]),
});

export type PublicSupplierRegisterInput = z.infer<
  typeof PublicSupplierRegisterSchema
>;

export type OpsSupplierDirectoryRow = OpsSupplierRow & {
  contactName?: string;
  verifiedAt?: string;
  verificationNote?: string;
  offersSent: number;
  offersConfirmed: number;
  createdAt: string;
  nightShift?: SupplierEmergencySettings;
};

export type DeliveryStatus = 'assigned' | 'picked_up' | 'delivered';

export const AssignRunnerSchema = z.object({
  requestId: z.string().uuid(),
  runnerName: z.string().trim().min(2, 'Enter runner name').max(80),
  runnerPhone: z
    .string()
    .transform(normalizeIndianPhone)
    .refine((v) => INDIAN_PHONE_RE.test(v), {
      message: 'Enter a valid 10-digit Indian mobile number',
    }),
  vehicleInfo: z.string().trim().max(60).optional(),
  notes: z.string().trim().max(300).optional(),
});

export type AssignRunnerInput = z.infer<typeof AssignRunnerSchema>;

export const RunnerUpdateSchema = z.object({
  token: z.string().regex(TOKEN_RE, 'Invalid runner token'),
  action: z.enum(['picked_up', 'delivered']),
  notes: z.string().trim().max(300).optional(),
});

export type RunnerUpdateInput = z.infer<typeof RunnerUpdateSchema>;

export type OpsDispatchRow = {
  requestId: string;
  ref: string;
  requestStatus: RequestStatus;
  partText: string;
  partNumber?: string;
  quantity: number;
  neededBy: string;
  supplierName: string;
  supplierArea: string;
  supplierPhoneDigits?: string;
  buyerPlant: string;
  buyerContact: string;
  buyerArea: string;
  buyerPhoneDigits: string;
  deliveryMode: DeliveryMode;
  readyBy: string;
  delivery?: {
    id: string;
    runnerName: string;
    runnerPhoneDigits: string;
    vehicleInfo?: string;
    status: DeliveryStatus;
    pickupAt?: string;
    deliveredAt?: string;
    notes?: string;
  };
};

export type DeliveryPassView = {
  ref: string;
  deliveryStatus: DeliveryStatus;
  requestStatus: RequestStatus;
  runnerName: string;
  vehicleInfo?: string;
  part: {
    text: string;
    manufacturer?: string;
    partNumber?: string;
    quantity: number;
    photoUrl?: string;
    readyBy: string;
    deliveryMode: DeliveryMode;
  };
  pickup: {
    supplierName: string;
    area: string;
    phoneDigits?: string;
  };
  dropoff: {
    plantName: string;
    contactName: string;
    area: string;
    phoneDigits?: string;
  };
  pickupAt?: string;
  deliveredAt?: string;
  notes?: string;
};

/* ---------- RelayBrain: Intelligent Supplier Discovery & Adaptive Sourcing ---------- */

export type RelayBrainWeights = {
  productRelevance: number;
  geographicalProximity: number;
  fulfilmentReliability: number;
  responseSpeed: number;
  inventoryFreshness: number;
  verification: number;
};

export const RelayBrainConfigSchema = z
  .object({
    initialRadiusKm: z.coerce.number().min(1).max(200),
    expandedRadiusKm: z.coerce.number().min(1).max(300),
    maxRadiusKm: z.coerce.number().min(1).max(500),
    waveSize: z.coerce.number().int().min(1).max(5),
    responseWaitMinutes: z.coerce.number().int().min(5).max(1440),
    maxStages: z.coerce.number().int().min(1).max(4),
  })
  .refine(
    (c) =>
      c.initialRadiusKm <= c.expandedRadiusKm &&
      c.expandedRadiusKm <= c.maxRadiusKm,
    { message: 'Radii must satisfy initial ≤ expanded ≤ max' },
  );

export type RelayBrainConfig = z.infer<typeof RelayBrainConfigSchema>;

export type SourcingStage = 1 | 2 | 3 | 4;
export type SourcingSessionStatus =
  | 'active'
  | 'paused'
  | 'exhausted'
  | 'completed';

export type DistanceSource =
  | 'exact_coords'
  | 'area_estimate'
  | 'distance_bucket'
  | 'unknown';

export type InventoryFreshnessState =
  | 'confirmed_current'
  | 'recent_evidence'
  | 'stale_evidence'
  | 'unknown';

export type RecommendationFeedbackType =
  | 'good'
  | 'irrelevant'
  | 'wrong_product'
  | 'wrong_location'
  | 'inactive'
  | 'poor_response';

export const RECOMMENDATION_FEEDBACK_TYPES = [
  'good',
  'irrelevant',
  'wrong_product',
  'wrong_location',
  'inactive',
  'poor_response',
] as const;

export type RelayBrainScoreBreakdown = {
  productRelevance: number;
  geographicalProximity: number;
  fulfilmentReliability: number;
  responseSpeed: number;
  inventoryFreshness: number;
  verification: number;
};

export type SupplierPerformanceSummary = {
  supplierId: string;
  totalRequestsReceived: number;
  totalResponded: number;
  responseRatePct?: number;
  avgResponseMin?: number;
  medianResponseMin?: number;
  acceptedCount: number;
  fulfilledCount: number;
  fulfilmentSuccessRatePct?: number;
  cancelledOrMismatchCount: number;
  cancellationRatePct?: number;
  physicalChecksTotal: number;
  physicalChecksMatched: number;
  stockAccuracyPct?: number;
  lastConfirmedAt?: string;
  lastActivityAt?: string;
  insufficientHistory: boolean;
};

export type RelayBrainResponseState =
  | 'not_contacted'
  | 'awaiting_response'
  | 'viewed_awaiting_response'
  | 'quoted'
  | 'confirmed_available'
  | 'declined'
  | 'no_response';

export type RelayBrainRecommendationRow = {
  id: string;
  supplierId: string;
  supplierName: string;
  supplierType: 'dealer' | 'repair_shop' | 'factory';
  supplierArea: string;
  phoneDigits?: string;
  categories: string[];
  brands: string[];
  verified: boolean;
  isSample: boolean;
  stage: SourcingStage;
  overallScore: number;
  scoreBreakdown: RelayBrainScoreBreakdown;
  matchStrength: 'strong' | 'moderate' | 'partial' | 'weak';
  distanceKm?: number;
  distanceSource: DistanceSource;
  inventoryFreshnessState: InventoryFreshnessState;
  reasons: string[];
  weaknesses: string[];
  excluded: boolean;
  excludedReason?: string;
  alreadyContacted: boolean;
  responseState: RelayBrainResponseState;
  responseTimeMin?: number;
  performance: SupplierPerformanceSummary;
  feedback?: {
    type: RecommendationFeedbackType;
    notes?: string;
    createdAt: string;
  };
};

export type RelayBrainSessionSummary = {
  id: string;
  requestId: string;
  currentStage: SourcingStage;
  currentRadiusKm: number;
  status: SourcingSessionStatus;
  config: RelayBrainConfig;
  updatedAt: string;
};

export type RelayBrainAlternativeCandidate = {
  id: string;
  manufacturer: string;
  partNumber: string;
  description: string;
  category: string;
};

export type RelayBrainView = {
  session?: RelayBrainSessionSummary;
  recommendations: RelayBrainRecommendationRow[];
  totalEligibleCount: number;
  contactedSupplierCount: number;
  unansweredCount: number;
  oldestUnansweredMinutes?: number;
  escalationDue?: boolean;
  persistenceMode?: 'database' | 'live_compute';
  canExpandStage: boolean;
  nextStage?: SourcingStage;
  alternatives: RelayBrainAlternativeCandidate[];
  hasSufficientSpecsForAlternatives: boolean;
};

export const GenerateRecommendationsSchema = z.object({
  requestId: z.string().uuid(),
  config: RelayBrainConfigSchema.optional(),
});

export const ExpandSourcingStageSchema = z.object({
  requestId: z.string().uuid(),
  targetStage: z.union([z.literal(2), z.literal(3), z.literal(4)]).optional(),
  config: RelayBrainConfigSchema.optional(),
});

export const ExcludeRecommendationSchema = z.object({
  recommendationId: z.string().uuid(),
  excluded: z.boolean(),
  reason: z.string().trim().max(240).optional(),
});

export const RecommendationFeedbackSchema = z.object({
  recommendationId: z.string().uuid(),
  feedbackType: z.enum(RECOMMENDATION_FEEDBACK_TYPES),
  notes: z.string().trim().max(500).optional(),
});

export type GenerateRecommendationsInput = z.infer<
  typeof GenerateRecommendationsSchema
>;
export type ExpandSourcingStageInput = z.infer<
  typeof ExpandSourcingStageSchema
>;
export type ExcludeRecommendationInput = z.infer<
  typeof ExcludeRecommendationSchema
>;
export type RecommendationFeedbackInput = z.infer<
  typeof RecommendationFeedbackSchema
>;

/* ---------- NightShift: 24/7 Emergency Sourcing ---------- */

export const NIGHTSHIFT_DAY_CODES = [
  'mon',
  'tue',
  'wed',
  'thu',
  'fri',
  'sat',
  'sun',
] as const;

export const AvailabilityWindowSchema = z.object({
  start: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'Use HH:mm 24h format'),
  end: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'Use HH:mm 24h format'),
});

export const SupplierEmergencySettingsSchema = z.object({
  supplierId: z.string().uuid(),
  enabled: z.boolean(),
  availableDays: z.array(z.enum(NIGHTSHIFT_DAY_CODES)).default(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']),
  availabilityWindows: z.array(AvailabilityWindowSchema).max(6).default([{ start: '20:00', end: '06:00' }]),
  weekendAvailable: z.boolean().default(true),
  holidayAvailable: z.boolean().default(false),
  emergencyRadiusKm: z.coerce.number().min(1).max(200).default(15),
  expectedResponseMinutes: z.coerce.number().int().min(1).max(240).default(20),
  supportedCategories: z.array(z.enum(CATEGORIES)).default([]),
  emergencyFeeType: z.enum(['none', 'fixed', 'percent', 'both']).default('none'),
  emergencyFixedFeeInr: z.coerce.number().min(0).max(50_000).default(0),
  emergencyPercentSurcharge: z.coerce.number().min(0).max(200).default(0),
  pickupAvailable: z.boolean().default(true),
  deliveryAvailable: z.boolean().default(false),
});

export type SupplierEmergencySettings = z.infer<
  typeof SupplierEmergencySettingsSchema
>;

export type SupplierEmergencySettingsWithStatus = SupplierEmergencySettings & {
  isAvailableNow: boolean;
  availabilityReason: string;
  activeWindowLabel?: string;
  updatedAt?: string;
};

export type NightShiftWeights = {
  productRelevance: number;
  distance: number;
  inventoryEvidence: number;
  fulfilmentReliability: number;
  responseSpeed: number;
  emergencyCommitment: number;
  emergencySurcharge: number;
};

export type NightShiftScoreBreakdown = {
  productRelevance: number;
  distance: number;
  inventoryEvidence: number;
  fulfilmentReliability: number;
  responseSpeed: number;
  emergencyCommitment: number;
  emergencySurcharge: number;
};

export type NightShiftRecommendationRow = {
  id: string;
  supplierId: string;
  supplierName: string;
  supplierType: 'dealer' | 'repair_shop' | 'factory';
  supplierArea: string;
  phoneDigits?: string;
  verified: boolean;
  isSample: boolean;
  stage: SourcingStage;
  isAvailableNow: boolean;
  availabilityReason: string;
  activeWindowLabel?: string;
  distanceKm?: number;
  distanceSource: DistanceSource;
  supportedCategories: string[];
  categoryMatchStrength: 'strong' | 'moderate' | 'partial' | 'weak';
  inventoryFreshnessState: InventoryFreshnessState;
  expectedResponseMinutes: number;
  emergencyFeeType: 'none' | 'fixed' | 'percent' | 'both';
  emergencyFixedFeeInr: number;
  emergencyPercentSurcharge: number;
  pickupAvailable: boolean;
  deliveryAvailable: boolean;
  overallScore: number;
  scoreBreakdown: NightShiftScoreBreakdown;
  reasons: string[];
  weaknesses: string[];
  excluded: boolean;
  excludedReason?: string;
  alreadyContacted: boolean;
  responseState: RelayBrainResponseState;
  performance: SupplierPerformanceSummary;
  emergencyPerformance?: {
    emergencyRequestsReceived: number;
    emergencyResponseRatePct?: number;
    avgEmergencyResponseMin?: number;
    emergencyFulfilmentSuccessPct?: number;
    emergencyCancellationRatePct?: number;
    availabilityAccuracyPct?: number;
    insufficientHistory: boolean;
  };
};

export type NightShiftView = {
  requestId: string;
  isEmergency: boolean;
  emergencyPriority?: EmergencyPriority;
  session?: RelayBrainSessionSummary;
  recommendations: NightShiftRecommendationRow[];
  totalAvailableNowCount: number;
  contactedCount: number;
  unansweredCount: number;
  canExpandStage: boolean;
  nextStage?: SourcingStage;
  noSuppliersMessage?: string;
  persistenceMode: 'database' | 'live_compute';
  evaluatedAt: string;
};

export type NotificationItem = {
  id: string;
  recipientRole: 'operator' | 'supplier';
  requestId?: string;
  offerId?: string;
  eventType: string;
  title: string;
  body: string;
  channel: 'in_app' | 'whatsapp_link';
  readAt?: string;
  createdAt: string;
};

/* ---------- RelayReserve: Warehouse Inventory & Replenishment ---------- */

export const RESERVE_STOCK_STATUSES = [
  'normal',
  'low_stock',
  'critical_stock',
  'out_of_stock',
] as const;
export type ReserveStockStatus = (typeof RESERVE_STOCK_STATUSES)[number];

export const RESERVE_MOVEMENT_TYPES = [
  'stock_received',
  'stock_issued',
  'stock_reserved',
  'reservation_released',
  'stock_adjustment',
  'damaged_stock',
] as const;
export type ReserveMovementType = (typeof RESERVE_MOVEMENT_TYPES)[number];

export const RESERVE_ALERT_SEVERITIES = [
  'low_stock',
  'critical_stock',
  'out_of_stock',
] as const;
export type ReserveAlertSeverity = (typeof RESERVE_ALERT_SEVERITIES)[number];

export const RESERVE_ALERT_STATUSES = [
  'active',
  'acknowledged',
  'resolved',
] as const;
export type ReserveAlertStatus = (typeof RESERVE_ALERT_STATUSES)[number];

export const RESERVE_PO_STATUSES = [
  'draft_generated',
  'pending_approval',
  'approved',
  'submitted',
  'supplier_accepted',
  'partially_fulfilled',
  'fulfilled',
  'received',
  'closed',
  'rejected',
  'cancelled',
  'supplier_declined',
  'expired',
] as const;
export type ReservePoStatus = (typeof RESERVE_PO_STATUSES)[number];

export const RESERVE_APPROVAL_STATUSES = [
  'pending',
  'approved',
  'rejected',
] as const;
export type ReserveApprovalStatus = (typeof RESERVE_APPROVAL_STATUSES)[number];

export const RESERVE_SUPPLIER_SELECTION_STATUSES = [
  'recommended',
  'selected',
  'removed',
  'replaced',
  'finalized',
] as const;
export type ReserveSupplierSelectionStatus =
  (typeof RESERVE_SUPPLIER_SELECTION_STATUSES)[number];

export const RESERVE_SUPPLIER_RESPONSE_STATUSES = [
  'pending',
  'requested',
  'quoted',
  'accepted',
  'declined',
] as const;
export type ReserveSupplierResponseStatus =
  (typeof RESERVE_SUPPLIER_RESPONSE_STATUSES)[number];

export const RESERVE_ROLES = [
  'warehouse_admin',
  'procurement_operator',
  'purchase_approver',
  'system_admin',
] as const;
export type ReserveRole = (typeof RESERVE_ROLES)[number];

export const RESERVE_PO_TRANSITIONS: Record<
  ReservePoStatus,
  readonly ReservePoStatus[]
> = {
  draft_generated: ['pending_approval', 'cancelled'],
  pending_approval: ['approved', 'rejected', 'cancelled'],
  approved: ['submitted', 'cancelled'],
  submitted: ['supplier_accepted', 'supplier_declined', 'expired', 'cancelled'],
  supplier_accepted: ['partially_fulfilled', 'fulfilled', 'received', 'cancelled'],
  partially_fulfilled: ['partially_fulfilled', 'fulfilled', 'received', 'cancelled'],
  fulfilled: ['received', 'closed'],
  received: ['closed'],
  closed: [],
  rejected: [],
  cancelled: [],
  supplier_declined: ['submitted', 'cancelled'],
  expired: [],
};

export const WarehouseLocationInputSchema = z.object({
  name: z.string().trim().min(2).max(120),
  code: z
    .string()
    .trim()
    .min(2)
    .max(32)
    .regex(/^[A-Za-z0-9_-]+$/),
  address: z.string().trim().max(300).optional(),
  area: z.string().trim().min(2).max(120),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  status: z.enum(['active', 'inactive']).default('active'),
});

export const WarehouseInventoryCreateSchema = z.object({
  warehouseId: z.string().uuid(),
  productId: z.string().uuid().optional().nullable(),
  partName: z.string().trim().min(2).max(200),
  partNumber: z.string().trim().min(1).max(100),
  manufacturer: z.string().trim().max(120).optional().nullable(),
  category: z.string().trim().min(2).max(120),
  physicalQuantity: z.number().int().min(0),
  reservedQuantity: z.number().int().min(0).default(0),
  pendingDemand: z.number().int().min(0).default(0),
  minimumStockLevel: z.number().int().min(0),
  reorderQuantity: z.number().int().min(1),
  leadTimeDays: z.number().int().min(1).max(365).default(3),
  shelfLocation: z.string().trim().max(64).optional().nullable(),
});

export const WarehouseInventoryUpdateSchema = z
  .object({
    partName: z.string().trim().min(2).max(200).optional(),
    manufacturer: z.string().trim().max(120).optional().nullable(),
    category: z.string().trim().min(2).max(120).optional(),
    pendingDemand: z.number().int().min(0).optional(),
    minimumStockLevel: z.number().int().min(0).optional(),
    reorderQuantity: z.number().int().min(1).optional(),
    leadTimeDays: z.number().int().min(1).max(365).optional(),
    shelfLocation: z.string().trim().max(64).optional().nullable(),
  })
  .refine((v) => Object.keys(v).length > 0, {
    message: 'At least one field must be provided',
  });

export const InventoryMovementInputSchema = z.object({
  warehouseId: z.string().uuid(),
  inventoryId: z.string().uuid(),
  movementType: z.enum(RESERVE_MOVEMENT_TYPES),
  quantity: z.number().int(),
  referenceType: z.string().trim().max(64).optional().nullable(),
  referenceId: z.string().trim().max(128).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
});

export const ReserveWeightsSchema = z
  .object({
    exactPartMatch: z.number().min(0).max(1),
    fulfilmentReliability: z.number().min(0).max(1),
    responseSpeed: z.number().min(0).max(1),
    priceCompetitiveness: z.number().min(0).max(1),
    deliveryLeadTime: z.number().min(0).max(1),
    verificationStatus: z.number().min(0).max(1),
  })
  .refine(
    (w) => {
      const sum =
        w.exactPartMatch +
        w.fulfilmentReliability +
        w.responseSpeed +
        w.priceCompetitiveness +
        w.deliveryLeadTime +
        w.verificationStatus;
      return Math.abs(sum - 1) < 0.01;
    },
    { message: 'Weights must sum to 1.0' }
  );

export const UpdateDraftPoSchema = z.object({
  orderQuantity: z.number().int().min(1).optional(),
  requiredDeliveryDate: z.string().datetime().optional().nullable(),
  estimatedUnitPriceInr: z.number().min(0).optional().nullable(),
  submitForApproval: z.boolean().optional(),
  selectedSupplierIds: z.array(z.string().uuid()).max(10).optional(),
});

export const ApprovePoSchema = z.object({
  notes: z.string().trim().max(500).optional(),
});

export const RejectPoSchema = z.object({
  rejectionReason: z.string().trim().min(3).max(500),
});

export const SubmitPoSchema = z.object({
  supplierIds: z.array(z.string().uuid()).min(1).max(5),
  notes: z.string().trim().max(500).optional(),
});

export const FinalizeSupplierSchema = z.object({
  supplierId: z.string().uuid(),
  quotedPriceInr: z.number().min(0).optional().nullable(),
  estimatedDeliveryDays: z.number().int().min(1).max(365).optional().nullable(),
  notes: z.string().trim().max(500).optional(),
});

export const VerifyReceiptSchema = z
  .object({
    supplierId: z.string().uuid().optional().nullable(),
    receivedQuantity: z.number().int().min(0),
    damagedQuantity: z.number().int().min(0).default(0),
    invoiceRef: z.string().trim().max(120).optional().nullable(),
    notes: z.string().trim().max(500).optional().nullable(),
  })
  .refine((v) => v.damagedQuantity <= v.receivedQuantity, {
    message: 'Damaged quantity cannot exceed received quantity',
    path: ['damagedQuantity'],
  });

export type ReserveWeights = z.infer<typeof ReserveWeightsSchema>;

export type WarehouseLocation = {
  id: string;
  name: string;
  code: string;
  address?: string | null;
  area: string;
  lat?: number | null;
  lng?: number | null;
  status: 'active' | 'inactive';
  createdAt: string;
};

export type WarehouseInventoryItem = {
  id: string;
  warehouseId: string;
  productId?: string | null;
  partName: string;
  partNumber: string;
  partNumberNorm: string;
  manufacturer?: string | null;
  category: string;
  physicalQuantity: number;
  reservedQuantity: number;
  availableQuantity: number;
  pendingDemand: number;
  minimumStockLevel: number;
  reorderQuantity: number;
  leadTimeDays: number;
  shelfLocation?: string | null;
  stockStatus: ReserveStockStatus;
  updatedAt: string;
  createdAt: string;
};

export type InventoryMovementRecord = {
  id: string;
  warehouseId: string;
  inventoryId: string;
  movementType: ReserveMovementType;
  quantity: number;
  physicalBefore: number;
  physicalAfter: number;
  reservedBefore: number;
  reservedAfter: number;
  referenceType?: string | null;
  referenceId?: string | null;
  performedBy?: string | null;
  notes?: string | null;
  createdAt: string;
};

export type ReplenishmentAlert = {
  id: string;
  warehouseId: string;
  inventoryId: string;
  availableQuantity: number;
  threshold: number;
  reorderQuantity: number;
  pendingDemand: number;
  severity: ReserveAlertSeverity;
  status: ReserveAlertStatus;
  stockoutRisk?: string | null;
  recommendedAction?: string | null;
  createdAt: string;
  resolvedAt?: string | null;
};

export type ReplenishmentOrderSupplier = {
  id: string;
  replenishmentOrderId: string;
  supplierId: string;
  supplierName?: string;
  supplierArea?: string;
  recommendationRank?: number | null;
  recommendationScore?: number | null;
  scoreBreakdown: Record<string, number>;
  explanation?: string | null;
  isManualSelection: boolean;
  selectionStatus: ReserveSupplierSelectionStatus;
  quotedPriceInr?: number | null;
  estimatedDeliveryDays?: number | null;
  supplierResponseStatus: ReserveSupplierResponseStatus;
  offerId?: string | null;
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ReplenishmentOrder = {
  id: string;
  poRef: string;
  warehouseId: string;
  inventoryId: string;
  alertId?: string | null;
  partName: string;
  partNumber: string;
  partNumberNorm: string;
  manufacturer?: string | null;
  category: string;
  availableStockAtCreation: number;
  orderQuantity: number;
  receivedQuantity: number;
  damagedQuantity: number;
  requiredDeliveryDate?: string | null;
  estimatedUnitPriceInr?: number | null;
  estimatedTotalInr?: number | null;
  status: ReservePoStatus;
  approvalStatus: ReserveApprovalStatus;
  createdBy?: string | null;
  approvedBy?: string | null;
  approvedAt?: string | null;
  rejectionReason?: string | null;
  linkedRequestId?: string | null;
  createdAt: string;
  updatedAt: string;
  suppliers?: ReplenishmentOrderSupplier[];
};

export type ReplenishmentReceipt = {
  id: string;
  replenishmentOrderId: string;
  warehouseId: string;
  inventoryId: string;
  supplierId?: string | null;
  receivedQuantity: number;
  damagedQuantity: number;
  acceptedQuantity: number;
  invoiceRef?: string | null;
  notes?: string | null;
  receivedBy?: string | null;
  receivedAt: string;
};

export type ReplenishmentAuditLog = {
  id: string;
  replenishmentOrderId: string;
  actorId?: string | null;
  actorRole?: string | null;
  action: string;
  details: Record<string, unknown>;
  createdAt: string;
};

export type ReserveDashboardSummary = {
  warehouseCount: number;
  totalSkus: number;
  lowStockCount: number;
  criticalStockCount: number;
  outOfStockCount: number;
  activeAlertsCount: number;
  pendingApprovalPosCount: number;
  openOrdersCount: number;
};

export type ReserveSupplierCandidate = {
  supplierId: string;
  supplierName: string;
  supplierArea: string;
  rank: number;
  score: number;
  scoreBreakdown: {
    exactPartMatch: number;
    fulfilmentReliability: number;
    responseSpeed: number;
    priceCompetitiveness: number;
    deliveryLeadTime: number;
    verificationStatus: number;
  };
  insufficientHistory: boolean;
  quotedPriceInr?: number;
  estimatedDeliveryDays?: number;
  explanation: string;
};

export type ReserveEligibleSupplier = {
  id: string;
  name: string;
  type: 'dealer' | 'repair_shop' | 'factory';
  area: string;
  categories: string[];
  brands: string[];
  verified: boolean;
  status: string;
};

export type ReserveDashboardFilters = {
  warehouseId?: string;
  category?: string;
  stockStatus?: ReserveStockStatus | 'all';
  search?: string;
  poStatus?: ReservePoStatus | 'all';
};

export type StockMonitorRunResult = {
  checkedCount: number;
  alertsCreated: number;
  alertsResolved: number;
  draftsCreated: number;
  duplicatesSkipped: number;
  notificationsSent: number;
  evaluatedAt: string;
};

export type ReserveDashboardView = {
  summary: ReserveDashboardSummary;
  warehouses: WarehouseLocation[];
  inventory: WarehouseInventoryItem[];
  alerts: ReplenishmentAlert[];
  orders: ReplenishmentOrder[];
  movements: InventoryMovementRecord[];
  eligibleSuppliers: ReserveEligibleSupplier[];
  auditLogs: ReplenishmentAuditLog[];
  receipts: ReplenishmentReceipt[];
};
