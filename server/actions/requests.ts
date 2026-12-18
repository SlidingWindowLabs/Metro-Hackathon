'use server';

import { headers } from 'next/headers';
import { redirect, RedirectType } from 'next/navigation';
import {
  AcceptOfferSchema,
  CreateRequestSchema,
  hasBlockedKeyword,
  LookupRequestSchema,
  MarkOutcomeSchema,
  TOKEN_RE,
  type AcceptOfferInput,
  type CatalogPartHit,
  type CreateRequestInput,
  type LookupRequestInput,
  type MarkOutcomeInput,
  type RequestStatus,
  type Result,
} from '@/lib/contracts';
import { guarded } from '@/server/actions/_wrap';
import { admin } from '@/server/db/admin';
import { env } from '@/server/env';
import { fail, ok, zodFail } from '@/server/errors';
import { hashIp, hitRateLimit } from '@/server/rate-limit';
import { searchCatalogParts } from '@/server/services/catalog';
import {
  acceptOffer,
  cancelRequest,
  createRequest,
  markOutcome,
} from '@/server/services/requests';
import { hashToken, newToken } from '@/server/tokens';
import { verifyUploaded } from '@/server/uploads';

export async function createRequestAction(
  input: CreateRequestInput,
): Promise<Result<never>> {
  return guarded('createRequest', async () => {
    if (input.website && input.website.trim().length > 0) {
      return fail('validation', 'Unable to submit request');
    }

    const parsed = CreateRequestSchema.safeParse(input);
    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path.join('.') || '_form';
        if (!fieldErrors[key]) {
          fieldErrors[key] = issue.message;
        }
      }
      return fail(
        'validation',
        'Please check the highlighted fields',
        fieldErrors,
      );
    }

    if (
      hasBlockedKeyword(
        parsed.data.partText,
        parsed.data.partNumber,
        parsed.data.manufacturer,
        parsed.data.machineRef,
      )
    ) {
      return fail(
        'blocked_category',
        'We cannot help with safety-critical parts in this demo. Please contact your usual supplier or call us.',
      );
    }

    const headerList = await headers();
    const forwarded = headerList.get('x-forwarded-for');
    const ip = forwarded?.split(',')[0]?.trim() || '127.0.0.1';
    const ipHash = hashIp(ip);

    const allowed = await hitRateLimit(
      `req:${ipHash}`,
      env.RATE_LIMIT_PER_HOUR,
      3600,
    );
    if (!allowed) {
      return fail(
        'rate_limited',
        'Too many requests. Please wait and try again.',
      );
    }

    if (parsed.data.photoPath) {
      const valid = await verifyUploaded(parsed.data.photoPath, 'pending/');
      if (!valid) {
        return fail(
          'upload_rejected',
          'The photo did not finish uploading. Try again or remove it.',
        );
      }
    }

    const res = await createRequest(parsed.data, { ipHash });
    if (!res.ok) {
      return res;
    }

    redirect(`/r/${res.data.token}?new=1`, RedirectType.replace);
  });
}

async function guardBuyerToken(
  token: string,
): Promise<Extract<Result<never>, { ok: false }> | null> {
  if (!TOKEN_RE.test(token)) {
    return fail('not_found', 'This link is not valid');
  }
  const allowed = await hitRateLimit(`act:${hashToken(token)}`, 12, 60);
  if (!allowed) {
    return fail('rate_limited', 'Too many requests. Please wait and try again.');
  }
  return null;
}

export async function acceptOfferAction(
  input: AcceptOfferInput,
): Promise<Result<{ status: 'ACCEPTED' }>> {
  return guarded('acceptOffer', async () => {
    const blocked = await guardBuyerToken(input?.token ?? '');
    if (blocked) return blocked;

    const parsed = AcceptOfferSchema.safeParse(input);
    if (!parsed.success) {
      return zodFail(parsed.error.issues);
    }

    return acceptOffer(parsed.data.token, parsed.data.offerId);
  });
}

export async function markOutcomeAction(
  input: MarkOutcomeInput,
): Promise<Result<{ status: RequestStatus }>> {
  return guarded('markOutcome', async () => {
    const blocked = await guardBuyerToken(input?.token ?? '');
    if (blocked) return blocked;

    const parsed = MarkOutcomeSchema.safeParse(input);
    if (!parsed.success) {
      return zodFail(parsed.error.issues);
    }

    return markOutcome(
      parsed.data.token,
      parsed.data.outcome,
      parsed.data.outcome === 'not_fitted' ? parsed.data.reason : undefined,
    );
  });
}

export async function cancelRequestAction(
  token: string,
): Promise<Result<{ status: 'CANCELLED' }>> {
  return guarded('cancelRequest', async () => {
    const blocked = await guardBuyerToken(token ?? '');
    if (blocked) return blocked;

    return cancelRequest(token);
  });
}

export async function searchCatalogAction(
  query: string,
): Promise<Result<CatalogPartHit[]>> {
  return guarded('searchCatalog', async () => {
    const q = query.trim();
    if (q.length < 2) {
      return ok([]);
    }

    const headerList = await headers();
    const forwarded = headerList.get('x-forwarded-for');
    const ip = forwarded?.split(',')[0]?.trim() || '127.0.0.1';
    const ipHash = hashIp(ip);

    const allowed = await hitRateLimit(`cat:${ipHash}`, 60, 60);
    if (!allowed) {
      return fail('rate_limited', 'Too many searches. Please wait.');
    }

    return searchCatalogParts(q);
  });
}

export async function lookupBuyerRequestAction(
  input: LookupRequestInput,
): Promise<Result<{ redirectUrl: string }>> {
  return guarded('lookupBuyerRequest', async () => {
    const headerList = await headers();
    const forwarded = headerList.get('x-forwarded-for');
    const ip = forwarded?.split(',')[0]?.trim() || '127.0.0.1';
    const ipHash = hashIp(ip);

    const allowed = await hitRateLimit(`lookup:${ipHash}`, 12, 300);
    if (!allowed) {
      return fail(
        'rate_limited',
        'Too many lookup attempts. Please wait a few minutes.',
      );
    }

    const parsed = LookupRequestSchema.safeParse(input);
    if (!parsed.success) {
      return zodFail(parsed.error.issues);
    }

    const normalizedRef = parsed.data.ref.toUpperCase();
    const { data: req } = await admin
      .from('requests')
      .select('id, ref, buyer_id, token_revoked_at')
      .eq('ref', normalizedRef)
      .maybeSingle();

    if (!req || req.token_revoked_at) {
      return fail('not_found', 'No active request matched that reference and mobile number.');
    }

    const { data: buyer } = await admin
      .from('buyers')
      .select('phone')
      .eq('id', req.buyer_id)
      .maybeSingle();

    if (!buyer || buyer.phone !== parsed.data.phone) {
      return fail('not_found', 'No active request matched that reference and mobile number.');
    }

    const { token, hash } = newToken();
    const { error: updErr } = await admin
      .from('requests')
      .update({ token_hash: hash })
      .eq('id', req.id);

    if (updErr) {
      return fail('internal', 'Unable to open tracking link right now.');
    }

    await admin.from('events').insert({
      request_id: req.id,
      type: 'LINK_REISSUED',
      actor: 'buyer',
      payload: { label: 'Buyer recovered tracking link via lookup' },
    });

    return ok({ redirectUrl: `/r/${token}` });
  });
}
