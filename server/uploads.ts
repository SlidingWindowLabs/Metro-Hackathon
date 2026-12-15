import 'server-only';
import { randomUUID } from 'node:crypto';
import type { Result } from '@/lib/contracts';
import { admin } from '@/server/db/admin';
import { fail, ok } from '@/server/errors';

export const ALLOWED = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const MAX_BYTES = 2 * 1024 * 1024;

const EXT_BY_TYPE: Record<(typeof ALLOWED)[number], string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

function isAllowedType(
  contentType: string,
): contentType is (typeof ALLOWED)[number] {
  return (ALLOWED as readonly string[]).includes(contentType);
}

function hasValidMagicBytes(buf: Uint8Array): boolean {
  const isJpeg =
    buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  if (isJpeg) return true;

  const isPng =
    buf.length >= 4 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47;
  if (isPng) return true;

  const isWebp =
    buf.length >= 12 &&
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50;
  return isWebp;
}

export async function signUpload(
  kind: 'request',
  ctx: { contentType: string; size: number },
): Promise<Result<{ path: string; uploadToken: string; signedUrl: string }>> {
  if (
    kind !== 'request' ||
    !isAllowedType(ctx.contentType) ||
    !Number.isInteger(ctx.size) ||
    ctx.size < 1 ||
    ctx.size > MAX_BYTES
  ) {
    return fail('upload_rejected', 'Invalid upload parameters');
  }

  const ext = EXT_BY_TYPE[ctx.contentType];
  const path = `pending/${randomUUID()}.${ext}`;

  const { data, error } = await admin.storage
    .from('part-photos')
    .createSignedUploadUrl(path);

  if (error || !data) {
    return fail('internal', 'Failed to create upload URL');
  }

  return ok({
    path: data.path,
    uploadToken: data.token,
    signedUrl: data.signedUrl,
  });
}

export async function verifyUploaded(
  path: string,
  expectedPrefix: string,
): Promise<boolean> {
  if (!path.startsWith(expectedPrefix)) {
    return false;
  }

  const { data, error } = await admin.storage
    .from('part-photos')
    .download(path);

  if (error || !data || data.size < 1 || data.size > MAX_BYTES) {
    await admin.storage.from('part-photos').remove([path]);
    return false;
  }

  const header = new Uint8Array(await data.slice(0, 12).arrayBuffer());
  if (!hasValidMagicBytes(header)) {
    await admin.storage.from('part-photos').remove([path]);
    return false;
  }

  return true;
}
