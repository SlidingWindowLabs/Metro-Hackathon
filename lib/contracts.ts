import { z } from 'zod';

export type ErrorCode =
  | 'not_found'
  | 'conflict'
  | 'closed'
  | 'expired'
  | 'validation'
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
  return BLOCKED_KEYWORDS.some((kw) => combined.includes(kw));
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

export const CreateRequestSchema = z
  .object({
    idempotencyKey: z.string().uuid(),
    website: z.string().max(0).optional(),
    partNumber: z
      .string()
      .trim()
      .min(1)
      .max(60)
      .regex(/^[A-Za-z0-9 ./-]+$/, 'Invalid part number characters')
      .optional(),
    manufacturer: z.string().trim().max(60).optional(),
    partText: z.string().trim().min(3).max(300),
    category: z.enum(CATEGORIES),
    photoPath: z.string().startsWith('pending/').optional(),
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
    baselineMinutes: z.coerce.number().int().min(0).max(10080).optional(),
    plantName: z.string().trim().min(2).max(120),
    contactName: z.string().trim().min(2).max(80),
    phone: z
      .string()
      .transform(normalizeIndianPhone)
      .refine((v) => INDIAN_PHONE_RE.test(v), {
        message: 'Enter a valid 10-digit Indian mobile number',
      }),
    area: z.string().trim().min(2).max(80),
    machineRef: z.string().trim().max(80).optional(),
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

export const SignUploadSchema = z.object({
  kind: z.literal('request'),
  contentType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  size: z
    .number()
    .int()
    .min(1)
    .max(2 * 1024 * 1024),
});

export type SignUploadInput = z.infer<typeof SignUploadSchema>;

export type OpsQueueRow = {
  id: string;
  ref: string;
  createdAt: string;
  neededBy: string;
  urgency: 'now' | 'today' | 'this_week';
  partText: string;
  partNumber: string | null;
  quantity: number;
  status: string;
  isSample: boolean;
  area: string;
  offersSent: number;
  offersConfirmed: number;
};
