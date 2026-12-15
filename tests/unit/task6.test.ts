import { describe, it, expect, vi, beforeEach } from 'vitest';

const {
  mockDownload,
  mockRemove,
  mockCreateSignedUploadUrl,
  mockRpc,
  mockFrom,
} = vi.hoisted(() => ({
  mockDownload: vi.fn(),
  mockRemove: vi.fn(),
  mockCreateSignedUploadUrl: vi.fn(),
  mockRpc: vi.fn(),
  mockFrom: vi.fn(),
}));

vi.mock('@/server/db/admin', () => ({
  admin: {
    storage: {
      from: () => ({
        download: mockDownload,
        remove: mockRemove,
        createSignedUploadUrl: mockCreateSignedUploadUrl,
      }),
    },
    rpc: mockRpc,
    from: mockFrom,
  },
}));

import { signUpload, verifyUploaded } from '@/server/uploads';
import { createRequest } from '@/server/services/requests';
import { getBuyerStubByToken } from '@/server/views/buyer';

describe('uploads', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('signUpload creates signed URL for allowed content type and size', async () => {
    mockCreateSignedUploadUrl.mockResolvedValueOnce({
      data: {
        path: 'pending/abc.jpg',
        token: 'tok',
        signedUrl: 'https://example.com/upload',
      },
      error: null,
    });

    const res = await signUpload('request', {
      contentType: 'image/jpeg',
      size: 1024,
    });

    expect(res).toEqual({
      ok: true,
      data: {
        path: 'pending/abc.jpg',
        uploadToken: 'tok',
        signedUrl: 'https://example.com/upload',
      },
    });
  });

  it('verifyUploaded rejects wrong prefix without downloading', async () => {
    const ok = await verifyUploaded('other/file.jpg', 'pending/');
    expect(ok).toBe(false);
    expect(mockDownload).not.toHaveBeenCalled();
  });

  it('verifyUploaded accepts valid JPEG, PNG, and WebP magic bytes', async () => {
    const jpeg = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])]);
    const png = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d])]);
    const webp = new Blob([
      new Uint8Array([
        0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
      ]),
    ]);

    for (const blob of [jpeg, png, webp]) {
      mockDownload.mockResolvedValueOnce({ data: blob, error: null });
      await expect(verifyUploaded('pending/a.img', 'pending/')).resolves.toBe(
        true,
      );
      expect(mockRemove).not.toHaveBeenCalled();
    }
  });

  it('verifyUploaded removes file and returns false on bad magic bytes', async () => {
    const textBlob = new Blob([new Uint8Array([0x3c, 0x73, 0x76, 0x67])]);
    mockDownload.mockResolvedValueOnce({ data: textBlob, error: null });
    mockRemove.mockResolvedValueOnce({ data: [], error: null });

    const ok = await verifyUploaded('pending/evil.jpg', 'pending/');
    expect(ok).toBe(false);
    expect(mockRemove).toHaveBeenCalledWith(['pending/evil.jpg']);
  });
});

describe('createRequest service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const baseInput = {
    idempotencyKey: '11111111-1111-4111-8111-111111111111',
    partNumber: '6205-2RS',
    partText: 'Deep groove ball bearing',
    category: 'Bearings' as const,
    quantity: 2,
    neededByLocal: '2026-12-16T04:30:00.000Z',
    urgency: 'now' as const,
    plantName: 'Acme Plant',
    contactName: 'Rohan',
    phone: '9876543210',
    area: 'Peenya',
    consent: true as const,
  };

  it('returns token and ref on success', async () => {
    mockRpc.mockResolvedValueOnce({
      data: [{ out_id: 'req-1', out_ref: 'REQ-001' }],
      error: null,
    });

    const res = await createRequest(baseInput, { ipHash: 'iphash' });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.ref).toBe('REQ-001');
      expect(res.data.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    }
  });

  it('rotates token on 23505 idempotency_key conflict', async () => {
    mockRpc
      .mockResolvedValueOnce({
        data: null,
        error: {
          code: '23505',
          message:
            'duplicate key value violates unique constraint "requests_idempotency_key_key"',
        },
      })
      .mockResolvedValueOnce({ data: null, error: null });

    mockFrom.mockReturnValueOnce({
      select: () => ({
        eq: () => ({
          single: async () => ({
            data: { id: 'req-existing', ref: 'REQ-009' },
            error: null,
          }),
        }),
      }),
    });

    const res = await createRequest(baseInput, { ipHash: 'iphash' });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.ref).toBe('REQ-009');
      expect(res.data.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    }
    expect(mockRpc).toHaveBeenNthCalledWith(
      2,
      'replace_token',
      expect.objectContaining({
        p_kind: 'request',
        p_id: 'req-existing',
        p_actor: 'system',
      }),
    );
  });
});

describe('getBuyerStubByToken', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects malformed tokens before querying DB', async () => {
    const res = await getBuyerStubByToken('short');
    expect(res).toEqual({
      ok: false,
      code: 'not_found',
      message: 'This link is not valid',
    });
    expect(mockFrom).not.toHaveBeenCalled();
  });
});
