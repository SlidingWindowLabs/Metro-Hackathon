import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  CreateRequestSchema,
  hasBlockedKeyword,
} from '@/lib/contracts';
import { normalizePartNumber, isExactPartMatch } from '@/lib/part-number';
import { toIndianWaDigits, waLink } from '@/lib/whatsapp';
import { formatInr, toIstLocalInput } from '@/lib/format';

describe('Audit fixes: schemas, part-number, whatsapp, format', () => {
  it('CreateRequestSchema treats blank baselineMinutes as undefined (not 0)', () => {
    const istMs = Date.now() + 120 * 60_000 + 330 * 60_000;
    const d = new Date(istMs);
    const pad = (n: number) => String(n).padStart(2, '0');
    const neededByLocal = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;

    const parsed = CreateRequestSchema.parse({
      idempotencyKey: '550e8400-e29b-41d4-a716-446655440000',
      partNumber: '6205-2RS',
      manufacturer: '',
      partText: 'Deep groove bearing',
      category: 'Bearings',
      photoPath: '',
      quantity: 2,
      neededByLocal,
      urgency: 'now',
      baselineMinutes: '',
      plantName: 'Acme Works',
      contactName: 'Rohan',
      phone: '9876543210',
      area: 'Bhosari',
      machineRef: '',
      website: '',
      consent: true,
    });

    expect(parsed.baselineMinutes).toBeUndefined();
    expect(parsed.manufacturer).toBeUndefined();
    expect(parsed.photoPath).toBeUndefined();
    expect(parsed.machineRef).toBeUndefined();
  });

  it('hasBlockedKeyword uses word boundaries and avoids false positives', () => {
    expect(hasBlockedKeyword('Fireproof gasket sheet')).toBe(false);
    expect(hasBlockedKeyword('Unbreakable plastic cover')).toBe(false);
    expect(hasBlockedKeyword('Hydraulic safety valve 20mm')).toBe(true);
    expect(hasBlockedKeyword('Emergency stop push button')).toBe(true);
  });

  it('normalizePartNumber and isExactPartMatch preserve suffixes', () => {
    expect(normalizePartNumber('6205-2RS')).toBe('62052RS');
    expect(normalizePartNumber('6205 2Z')).toBe('62052Z');
    expect(isExactPartMatch('6205-2RS', '6205 2RS')).toBe(true);
    expect(isExactPartMatch('6205-2RS', '6205-2Z')).toBe(false);
    expect(isExactPartMatch(undefined, '6205-2Z')).toBeUndefined();
  });

  it('toIndianWaDigits prepends 91 for 10-digit Indian mobiles', () => {
    expect(toIndianWaDigits('9822011001')).toBe('919822011001');
    expect(toIndianWaDigits('+91 98220-11001')).toBe('919822011001');
    expect(waLink('9822011001', 'Hello')).toBe(
      'https://wa.me/919822011001?text=Hello',
    );
  });

  it('format helpers format INR and IST local input cleanly', () => {
    expect(formatInr(124000)).toBe('Rs 1,24,000');
    expect(toIstLocalInput('2026-12-15T12:30:00.000Z')).toBe('2026-12-15T18:00');
  });
});

describe('Audit fixes: guarded ref and blocked_category', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('guarded includes ref on unexpected throw', async () => {
    const errSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const { guarded } = await import('@/server/actions/_wrap');
    const res = await guarded('testAction', async () => {
      throw new Error('boom');
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.code).toBe('internal');
      expect(res.ref).toHaveLength(8);
    }
    errSpy.mockRestore();
  });
});
