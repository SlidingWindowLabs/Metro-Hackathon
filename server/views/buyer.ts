import 'server-only';
import type { Result } from '@/lib/contracts';
import { admin } from '@/server/db/admin';
import { fail, ok } from '@/server/errors';
import { hashToken } from '@/server/tokens';

const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

export type BuyerStub = {
  ref: string;
  status: string;
  partText: string;
  partNumber: string | null;
  quantity: number;
  neededBy: string;
  createdAt: string;
  isSample: boolean;
};

export async function getBuyerStubByToken(
  token: string,
): Promise<Result<BuyerStub>> {
  if (!TOKEN_RE.test(token)) {
    return fail('not_found', 'This link is not valid');
  }

  const { data, error } = await admin
    .from('requests')
    .select(
      'ref, status, part_text, part_number, quantity, needed_by, created_at, is_sample',
    )
    .eq('token_hash', hashToken(token))
    .is('token_revoked_at', null)
    .maybeSingle();

  if (error || !data) {
    return fail('not_found', 'This link is not valid');
  }

  return ok({
    ref: data.ref,
    status: data.status,
    partText: data.part_text,
    partNumber: data.part_number,
    quantity: data.quantity,
    neededBy: data.needed_by,
    createdAt: data.created_at,
    isSample: data.is_sample,
  });
}
