import 'server-only';
import {
  istLocalToUtcIso,
  TOKEN_RE,
  type CreateRequestInput,
  type RequestStatus,
  type Result,
} from '@/lib/contracts';
import type { Json } from '@/lib/database.types';
import { getAllowedNextForOperator } from '@/lib/states';
import { admin } from '@/server/db/admin';
import { fail, mapDbError, ok } from '@/server/errors';
import { hashToken, newToken } from '@/server/tokens';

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
    isEmergency: Boolean(input.isEmergency),
    emergencyPriority: input.isEmergency ? (input.emergencyPriority ?? 'high') : null,
    estimatedDowntimeCostInr:
      input.isEmergency && input.estimatedDowntimeCostInr !== undefined
        ? input.estimatedDowntimeCostInr
        : null,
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

async function findRequestIdByToken(
  token: string,
): Promise<Result<{ id: string }>> {
  if (!TOKEN_RE.test(token)) {
    return fail('not_found', 'This link is not valid');
  }

  const hash = hashToken(token);
  const { data, error } = await admin
    .from('requests')
    .select('id')
    .eq('token_hash', hash)
    .is('token_revoked_at', null)
    .maybeSingle();

  if (error) return mapDbError(error);
  if (!data) return fail('not_found', 'This link is not valid');
  return ok({ id: data.id });
}

export async function acceptOffer(
  token: string,
  offerId: string,
): Promise<Result<{ status: 'ACCEPTED' }>> {
  const req = await findRequestIdByToken(token);
  if (!req.ok) return req;

  const { error } = await admin.rpc('accept_offer', {
    p_request_id: req.data.id,
    p_offer_id: offerId,
  });
  if (error) return mapDbError(error);
  return ok({ status: 'ACCEPTED' });
}

export async function markOutcome(
  token: string,
  outcome: 'received' | 'fitted' | 'not_fitted',
  reason?: string,
): Promise<Result<{ status: RequestStatus }>> {
  const req = await findRequestIdByToken(token);
  if (!req.ok) return req;

  const { data, error } = await admin.rpc('mark_outcome', {
    p_request_id: req.data.id,
    p_outcome: outcome,
    p_reason: (reason ?? null) as unknown as string,
    p_actor: 'buyer',
  });
  if (error || !data) {
    return mapDbError(error ?? { message: 'mark_outcome_failed' });
  }
  return ok({ status: data });
}

export async function cancelRequest(
  token: string,
): Promise<Result<{ status: 'CANCELLED' }>> {
  const req = await findRequestIdByToken(token);
  if (!req.ok) return req;

  const { error } = await admin.rpc('cancel_request', {
    p_request_id: req.data.id,
    p_actor: 'buyer',
  });
  if (error) return mapDbError(error);
  return ok({ status: 'CANCELLED' });
}

export async function setRequestStatus(
  requestId: string,
  toStatus: RequestStatus,
): Promise<Result<{ status: RequestStatus }>> {
  const { data: current, error: curErr } = await admin
    .from('requests')
    .select('status, accepted_offer_id')
    .eq('id', requestId)
    .maybeSingle();

  if (curErr) return mapDbError(curErr);
  if (!current) return fail('not_found', 'Request not found');

  const allowed = getAllowedNextForOperator(
    current.status,
    Boolean(current.accepted_offer_id),
  );
  if (!allowed.includes(toStatus)) {
    return fail('conflict', 'This transition is not allowed');
  }

  if (toStatus === 'CANCELLED') {
    const { error } = await admin.rpc('cancel_request', {
      p_request_id: requestId,
      p_actor: 'operator',
    });
    if (error) return mapDbError(error);
    return ok({ status: 'CANCELLED' });
  }

  const { data, error } = await admin.rpc('set_request_status', {
    p_request_id: requestId,
    p_to: toStatus,
  });
  if (error || !data) {
    return mapDbError(error ?? { message: 'set_request_status_failed' });
  }
  return ok({ status: data });
}

export async function logEvent(
  requestId: string,
  offerId: string | null,
  type: 'MANUAL_NOTE' | 'PHYSICAL_CHECK',
  payload: Record<string, unknown>,
): Promise<Result<null>> {
  const { error } = await admin.rpc('log_event', {
    p_request_id: requestId,
    p_offer_id: offerId as unknown as string,
    p_type: type,
    p_payload: payload as Json,
  });
  if (error) return mapDbError(error);
  return ok(null);
}

export async function setRequestSample(
  requestId: string,
  isSample: boolean,
): Promise<Result<null>> {
  const { error } = await admin.rpc('set_request_sample', {
    p_request_id: requestId,
    p_is_sample: isSample,
  });
  if (error) return mapDbError(error);
  return ok(null);
}

export async function reissueLink(
  kind: 'request' | 'offer',
  id: string,
): Promise<Result<{ url: string }>> {
  const { token, hash } = newToken();
  const { error } = await admin.rpc('replace_token', {
    p_kind: kind,
    p_id: id,
    p_new_hash: hash,
    p_actor: 'operator',
  });
  if (error) return mapDbError(error);
  const { env } = await import('@/server/env');
  const baseUrl = env.APP_BASE_URL.replace(/\/+$/, '');
  return ok({ url: `${baseUrl}/${kind === 'request' ? 'r' : 's'}/${token}` });
}

export async function revokeLink(
  kind: 'request' | 'offer',
  id: string,
): Promise<Result<null>> {
  const { error } = await admin.rpc('replace_token', {
    p_kind: kind,
    p_id: id,
    p_new_hash: null as unknown as string,
    p_actor: 'operator',
  });
  if (error) return mapDbError(error);
  return ok(null);
}

export async function lookupBuyerRequest(
  ref: string,
  phone: string,
): Promise<Result<{ redirectUrl: string }>> {
  const normalizedRef = ref.toUpperCase();
  const { data: req } = await admin
    .from('requests')
    .select('id, ref, buyer_id, token_revoked_at')
    .eq('ref', normalizedRef)
    .maybeSingle();

  if (!req || req.token_revoked_at) {
    return fail(
      'not_found',
      'No active request matched that reference and mobile number.',
    );
  }

  const { data: buyer } = await admin
    .from('buyers')
    .select('phone')
    .eq('id', req.buyer_id)
    .maybeSingle();

  if (!buyer || buyer.phone !== phone) {
    return fail(
      'not_found',
      'No active request matched that reference and mobile number.',
    );
  }

  const { token, hash } = newToken();
  const { error: updErr } = await admin.rpc('replace_token', {
    p_kind: 'request',
    p_id: req.id,
    p_new_hash: hash,
    p_actor: 'buyer',
  });

  if (updErr) {
    return fail('internal', 'Unable to open tracking link right now.');
  }

  return ok({ redirectUrl: `/r/${token}` });
}
