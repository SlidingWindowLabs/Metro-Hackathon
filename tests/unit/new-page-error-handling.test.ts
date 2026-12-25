import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/server/http', () => ({
  sameOrigin: () => true,
  getClientIp: () => '127.0.0.1',
}));

vi.mock('@/server/rate-limit', () => ({
  hashIp: () => 'test-ip-hash',
  hitRateLimit: vi.fn(),
}));

describe('/new page error handling', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('POST /api/uploads/sign returns 500 structured Result JSON when hitRateLimit throws', async () => {
    const { hitRateLimit } = await import('@/server/rate-limit');
    vi.mocked(hitRateLimit).mockRejectedValueOnce(
      new Error('Supabase rejected SUPABASE_SECRET_KEY: Unregistered API key'),
    );

    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { POST } = await import('@/app/api/uploads/sign/route');

    const req = new Request('http://localhost:3000/api/uploads/sign', {
      method: 'POST',
      headers: {
        origin: 'http://localhost:3000',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        kind: 'request',
        contentType: 'image/jpeg',
        size: 1024,
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(500);

    const json = await res.json();
    expect(json).toEqual({
      ok: false,
      code: 'internal',
      message: 'Something went wrong',
      ref: expect.stringMatching(/^[a-f0-9-]{8}$/),
    });
    expect(JSON.stringify(json)).not.toContain('SUPABASE_SECRET_KEY');
    expect(errSpy).toHaveBeenCalledWith(
      '[uploads/sign]',
      json.ref,
      expect.any(Error),
    );
    errSpy.mockRestore();
  });

  it('guarded() returns generic internal error without leaking SUPABASE_SECRET_KEY', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { guarded } = await import('@/server/actions/_wrap');

    const res = await guarded('createRequestAction', async () => {
      throw new Error(
        'Supabase rejected SUPABASE_SECRET_KEY: Unregistered API key',
      );
    });

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.code).toBe('internal');
      expect(res.message).toBe('Something went wrong');
      expect(res.message).not.toContain('SUPABASE_SECRET_KEY');
      expect(res.ref).toHaveLength(8);
    }
    expect(errSpy).toHaveBeenCalledWith(
      '[guarded]',
      'createRequestAction',
      expect.any(String),
      expect.any(Error),
    );

    logSpy.mockRestore();
    errSpy.mockRestore();
  });
});
