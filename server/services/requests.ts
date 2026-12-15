import 'server-only';
import {
  istLocalToUtcIso,
  type CreateRequestInput,
  type Result,
} from '@/lib/contracts';
import { admin } from '@/server/db/admin';
import { mapDbError, ok } from '@/server/errors';
import { newToken } from '@/server/tokens';

const IST_LOCAL_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

function toPayload(input: CreateRequestInput) {
  const neededBy = IST_LOCAL_RE.test(input.neededByLocal)
    ? istLocalToUtcIso(input.neededByLocal)
    : input.neededByLocal;

  return {
    idempotencyKey: input.idempotencyKey,
    plantName: input.plantName,
    contactName: input.contactName,
    phone: input.phone,
    area: input.area,
    partText: input.partText,
    manufacturer: input.manufacturer ?? null,
    partNumber: input.partNumber ?? null,
    quantity: input.quantity,
    neededBy,
    machineRef: input.machineRef ?? null,
    photoPath: input.photoPath ?? null,
    urgency: input.urgency,
    category: input.category,
    baselineMinutes: input.baselineMinutes ?? null,
  };
}

export async function createRequest(
  input: CreateRequestInput,
  ctx: { ipHash: string },
): Promise<Result<{ token: string; ref: string }>> {
  const { token, hash } = newToken();

  const { data, error } = await admin.rpc('create_request', {
    p: toPayload(input),
    p_token_hash: hash,
    p_ip_hash: ctx.ipHash,
  });

  if (!error && data && data.length > 0) {
    return ok({ token, ref: data[0].out_ref });
  }

  if (
    error?.code === '23505' &&
    error.message?.includes('idempotency_key')
  ) {
    const { data: existing, error: lookupError } = await admin
      .from('requests')
      .select('id, ref')
      .eq('idempotency_key', input.idempotencyKey)
      .single();

    if (lookupError || !existing) {
      return mapDbError(lookupError ?? error);
    }

    const fresh = newToken();
    const { error: replaceError } = await admin.rpc('replace_token', {
      p_kind: 'request',
      p_id: existing.id,
      p_new_hash: fresh.hash,
      p_actor: 'system',
    });

    if (replaceError) {
      return mapDbError(replaceError);
    }

    return ok({ token: fresh.token, ref: existing.ref });
  }

  return mapDbError(error ?? { message: 'create_request_failed' });
}
