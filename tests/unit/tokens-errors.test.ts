import { describe, it, expect, vi } from 'vitest';
import { hashToken, newToken } from '@/server/tokens';
import { mapDbError, ok, fail } from '@/server/errors';

describe('tokens', () => {
  it('newToken returns a 43-char base64url token and deterministic 64-char sha256 hex hash', () => {
    const { token, hash } = newToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken(token)).toBe(hash);
    expect(hashToken(token)).toBe(hashToken(token));
  });
});

describe('errors', () => {
  it('ok and fail construct Result shapes', () => {
    expect(ok({ id: '1' })).toEqual({ ok: true, data: { id: '1' } });
    expect(fail('validation', 'Bad input', { phone: 'Invalid' })).toEqual({
      ok: false,
      code: 'validation',
      message: 'Bad input',
      fieldErrors: { phone: 'Invalid' },
    });
  });

  it('mapDbError maps known messages, 23514, 23505, and unknown fallback', () => {
    expect(mapDbError({ message: 'request_not_found' })).toMatchObject({
      ok: false,
      code: 'not_found',
      message: 'request_not_found',
    });
    expect(mapDbError({ message: 'illegal_transition' })).toMatchObject({
      ok: false,
      code: 'conflict',
    });
    expect(mapDbError({ message: 'offer_closed' })).toMatchObject({
      ok: false,
      code: 'closed',
    });
    expect(mapDbError({ message: 'offer_expired' })).toMatchObject({
      ok: false,
      code: 'expired',
    });
    expect(mapDbError({ message: 'anything', code: '23514' })).toMatchObject({
      ok: false,
      code: 'validation',
      message: 'check_violation',
    });
    expect(mapDbError({ message: 'anything', code: '23505' })).toMatchObject({
      ok: false,
      code: 'validation',
      message: 'duplicate',
    });

    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const unknown = mapDbError({ message: 'secret pii leak', code: '42501' });
    expect(unknown).toMatchObject({
      ok: false,
      code: 'internal',
      message: 'Something went wrong',
    });
    expect(unknown.ref).toHaveLength(8);
    expect(errSpy).toHaveBeenCalledTimes(1);
    const logged = String(errSpy.mock.calls[0]?.[0] ?? '');
    expect(logged).not.toContain('secret pii leak');
    expect(logged).toContain('42501');
    errSpy.mockRestore();
  });
});
