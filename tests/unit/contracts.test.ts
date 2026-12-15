import { describe, it, expect } from 'vitest';
import {
  CreateRequestSchema,
  SignUploadSchema,
  hasBlockedKeyword,
  istLocalToUtcIso,
  normalizeIndianPhone,
} from '@/lib/contracts';

function futureIstLocal(offsetMinutes: number): string {
  const istMs = Date.now() + offsetMinutes * 60_000 + 330 * 60_000;
  const d = new Date(istMs);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

function validPayload(overrides: Record<string, unknown> = {}) {
  return {
    idempotencyKey: '550e8400-e29b-41d4-a716-446655440000',
    partNumber: 'SKF 6205-2RS',
    manufacturer: 'SKF',
    partText: 'Deep groove ball bearing 25x52x15mm',
    category: 'Bearings',
    quantity: 4,
    neededByLocal: futureIstLocal(120),
    urgency: 'now',
    plantName: 'Pune Auto Components',
    contactName: 'Ramesh Patil',
    phone: '+91 98765-43210',
    area: 'Bhosari MIDC',
    consent: true,
    ...overrides,
  };
}

describe('istLocalToUtcIso', () => {
  it('converts IST YYYY-MM-DDTHH:mm (+05:30) to UTC ISO string', () => {
    expect(istLocalToUtcIso('2026-12-15T18:00')).toBe('2026-12-15T12:30:00.000Z');
  });

  it('rejects malformed strings', () => {
    expect(() => istLocalToUtcIso('2026-12-15')).toThrow();
  });
});

describe('normalizeIndianPhone', () => {
  it('strips spaces, +, and -', () => {
    expect(normalizeIndianPhone('+91 98765-43210')).toBe('919876543210');
    expect(normalizeIndianPhone(' 98765 43210 ')).toBe('9876543210');
  });
});

describe('hasBlockedKeyword', () => {
  it('matches blocked keywords case-insensitively across fields', () => {
    expect(hasBlockedKeyword('SKF Bearing', 'Standard')).toBe(false);
    expect(hasBlockedKeyword('Hydraulic Safety Valve', null)).toBe(true);
    expect(hasBlockedKeyword(undefined, 'EMERGENCY STOP button')).toBe(true);
    expect(hasBlockedKeyword('Normal part', 'Crane Line 2')).toBe(true);
  });
});

describe('CreateRequestSchema', () => {
  it('accepts a valid payload, normalizes phone, and converts neededByLocal to UTC ISO', () => {
    const neededByLocal = futureIstLocal(180);
    const parsed = CreateRequestSchema.parse(validPayload({ neededByLocal }));
    expect(parsed.phone).toBe('919876543210');
    expect(parsed.neededByLocal).toBe(istLocalToUtcIso(neededByLocal));
  });

  it('accepts photoPath without partNumber', () => {
    const parsed = CreateRequestSchema.parse(
      validPayload({
        partNumber: undefined,
        photoPath: 'pending/550e8400-e29b-41d4-a716-446655440000.jpg',
      }),
    );
    expect(parsed.photoPath).toMatch(/^pending\//);
  });

  it('rejects when both partNumber and photoPath are missing', () => {
    const res = CreateRequestSchema.safeParse(
      validPayload({ partNumber: undefined, photoPath: undefined }),
    );
    expect(res.success).toBe(false);
  });

  it('rejects invalid Indian mobile numbers', () => {
    const res = CreateRequestSchema.safeParse(validPayload({ phone: '1234567890' }));
    expect(res.success).toBe(false);
  });

  it('rejects neededByLocal in the past or < 15 minutes ahead', () => {
    const res = CreateRequestSchema.safeParse(
      validPayload({ neededByLocal: futureIstLocal(5) }),
    );
    expect(res.success).toBe(false);
  });
});

describe('SignUploadSchema', () => {
  it('accepts valid request upload metadata and rejects >2MB', () => {
    expect(
      SignUploadSchema.safeParse({
        kind: 'request',
        contentType: 'image/webp',
        size: 1024,
      }).success,
    ).toBe(true);

    expect(
      SignUploadSchema.safeParse({
        kind: 'request',
        contentType: 'image/jpeg',
        size: 2 * 1024 * 1024 + 1,
      }).success,
    ).toBe(false);
  });
});
