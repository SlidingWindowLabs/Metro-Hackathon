import 'server-only';
import { randomUUID } from 'node:crypto';
import type { Result } from '@/lib/contracts';
import { admin } from '@/server/db/admin';
import { fail, ok } from '@/server/errors';
import { hashToken } from '@/server/tokens';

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
  kind: 'request' | 'offer' | 'ops',
  ctx: { offerId?: string; contentType: string; size: number },
): Promise<Result<{ path: string; uploadToken: string; signedUrl: string }>> {
  if (
    (kind !== 'request' && kind !== 'offer' && kind !== 'ops') ||
    (kind !== 'request' && !ctx.offerId) ||
    !isAllowedType(ctx.contentType) ||
    !Number.isInteger(ctx.size) ||
    ctx.size < 1 ||
    ctx.size > MAX_BYTES
  ) {
    return fail('upload_rejected', 'Invalid upload parameters');
  }

  const ext = EXT_BY_TYPE[ctx.contentType];
  const path =
    kind === 'request'
      ? `pending/${randomUUID()}.${ext}`
      : `offers/${ctx.offerId}/${randomUUID()}.${ext}`;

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
  if (
    !path ||
    path.includes('..') ||
    path.includes('\\') ||
    !path.startsWith(expectedPrefix)
  ) {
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

const CLOSED_OFFER_STATUSES = new Set(['accepted', 'not_selected', 'withdrawn']);
const CLOSED_REQUEST_STATUSES = new Set([
  'ACCEPTED',
  'READY',
  'RECEIVED',
  'CLOSED_FITTED',
  'CLOSED_MISMATCH',
  'CANCELLED',
  'NO_SUPPLY',
]);

export async function authorizeOfferUpload(
  token: string,
): Promise<Result<{ offerId: string; tokenHash: string }>> {
  const tokenHash = hashToken(token);
  const { data: offer, error } = await admin
    .from('offers')
    .select('id, status, expires_at, token_revoked_at, request:requests(status)')
    .eq('token_hash', tokenHash)
    .maybeSingle();

  if (error || !offer || offer.token_revoked_at !== null) {
    return fail('not_found', 'Offer not found');
  }

  const reqRow = Array.isArray(offer.request)
    ? offer.request[0]
    : offer.request;
  if (
    CLOSED_OFFER_STATUSES.has(offer.status) ||
    (reqRow && CLOSED_REQUEST_STATUSES.has(reqRow.status))
  ) {
    return fail('closed', 'This request is closed');
  }

  if (Date.parse(offer.expires_at) < Date.now()) {
    return fail('expired', 'This link has expired');
  }

  return ok({ offerId: offer.id, tokenHash });
}

export async function signOpsUpload(
  offerId: string,
  ctx: { contentType: string; size: number },
): Promise<Result<{ path: string; uploadToken: string; signedUrl: string }>> {
  const { data: offer, error } = await admin
    .from('offers')
    .select('id')
    .eq('id', offerId)
    .maybeSingle();

  if (error || !offer) {
    return fail('not_found', 'Offer not found');
  }

  return signUpload('ops', {
    offerId: offer.id,
    contentType: ctx.contentType,
    size: ctx.size,
  });
}
