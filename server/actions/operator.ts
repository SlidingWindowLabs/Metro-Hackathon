'use server';

import { z } from 'zod';
import {
  CreateOffersSchema,
  LogEventSchema,
  ManualOfferSchema,
  SetOfferStatusSchema,
  SetRequestStatusSchema,
  UpdateOfferMetaSchema,
  type CreatedOfferLink,
  type CreateOffersInput,
  type LogEventInput,
  type ManualOfferInput,
  type RequestStatus,
  type Result,
  type SetOfferStatusInput,
  type SetRequestStatusInput,
  type UpdateOfferMetaInput,
} from '@/lib/contracts';
import { guarded } from '@/server/actions/_wrap';
import { operatorOrForbidden } from '@/server/db/session';
import { zodFail } from '@/server/errors';
import {
  createOffers,
  enterManualOffer,
  setOfferStatus,
  updateOfferMeta,
} from '@/server/services/offers';
import {
  logEvent,
  reissueLink,
  revokeLink,
  setRequestSample,
  setRequestStatus,
} from '@/server/services/requests';

const SetRequestSampleSchema = z.object({
  requestId: z.string().uuid(),
  isSample: z.boolean(),
});

const LinkTargetSchema = z.object({
  kind: z.enum(['request', 'offer']),
  id: z.string().uuid(),
});

export async function createOffersAction(
  input: CreateOffersInput,
): Promise<Result<CreatedOfferLink[]>> {
  return guarded('createOffers', async () => {
    const auth = await operatorOrForbidden();
    if (!auth.ok) return auth;

    const parsed = CreateOffersSchema.safeParse(input);
    if (!parsed.success) return zodFail(parsed.error.issues);

    return createOffers(parsed.data.requestId, parsed.data.supplierIds);
  });
}

export async function enterManualOfferAction(
  input: ManualOfferInput,
): Promise<Result<null>> {
  return guarded('enterManualOffer', async () => {
    const auth = await operatorOrForbidden();
    if (!auth.ok) return auth;

    const parsed = ManualOfferSchema.safeParse(input);
    if (!parsed.success) return zodFail(parsed.error.issues);

    return enterManualOffer(parsed.data);
  });
}

export async function setRequestStatusAction(
  input: SetRequestStatusInput,
): Promise<Result<{ status: RequestStatus }>> {
  return guarded('setRequestStatus', async () => {
    const auth = await operatorOrForbidden();
    if (!auth.ok) return auth;

    const parsed = SetRequestStatusSchema.safeParse(input);
    if (!parsed.success) return zodFail(parsed.error.issues);

    return setRequestStatus(parsed.data.requestId, parsed.data.toStatus);
  });
}

export async function setOfferStatusAction(
  input: SetOfferStatusInput,
): Promise<Result<null>> {
  return guarded('setOfferStatus', async () => {
    const auth = await operatorOrForbidden();
    if (!auth.ok) return auth;

    const parsed = SetOfferStatusSchema.safeParse(input);
    if (!parsed.success) return zodFail(parsed.error.issues);

    return setOfferStatus(parsed.data.offerId, parsed.data.toStatus);
  });
}

export async function updateOfferMetaAction(
  input: UpdateOfferMetaInput,
): Promise<Result<null>> {
  return guarded('updateOfferMeta', async () => {
    const auth = await operatorOrForbidden();
    if (!auth.ok) return auth;

    const parsed = UpdateOfferMetaSchema.safeParse(input);
    if (!parsed.success) return zodFail(parsed.error.issues);

    return updateOfferMeta(parsed.data.offerId, parsed.data.distanceBucket);
  });
}

export async function logEventAction(
  input: LogEventInput,
): Promise<Result<null>> {
  return guarded('logEvent', async () => {
    const auth = await operatorOrForbidden();
    if (!auth.ok) return auth;

    const parsed = LogEventSchema.safeParse(input);
    if (!parsed.success) return zodFail(parsed.error.issues);

    const payload =
      parsed.data.type === 'MANUAL_NOTE'
        ? { text: parsed.data.text }
        : { matches: parsed.data.matches };

    return logEvent(
      parsed.data.requestId,
      parsed.data.offerId ?? null,
      parsed.data.type,
      payload,
    );
  });
}

export async function setRequestSampleAction(
  input: z.infer<typeof SetRequestSampleSchema>,
): Promise<Result<null>> {
  return guarded('setRequestSample', async () => {
    const auth = await operatorOrForbidden();
    if (!auth.ok) return auth;

    const parsed = SetRequestSampleSchema.safeParse(input);
    if (!parsed.success) return zodFail(parsed.error.issues);

    return setRequestSample(parsed.data.requestId, parsed.data.isSample);
  });
}

export async function reissueLinkAction(
  input: z.infer<typeof LinkTargetSchema>,
): Promise<Result<{ url: string }>> {
  return guarded('reissueLink', async () => {
    const auth = await operatorOrForbidden();
    if (!auth.ok) return auth;

    const parsed = LinkTargetSchema.safeParse(input);
    if (!parsed.success) return zodFail(parsed.error.issues);

    return reissueLink(parsed.data.kind, parsed.data.id);
  });
}

export async function revokeLinkAction(
  input: z.infer<typeof LinkTargetSchema>,
): Promise<Result<null>> {
  return guarded('revokeLink', async () => {
    const auth = await operatorOrForbidden();
    if (!auth.ok) return auth;

    const parsed = LinkTargetSchema.safeParse(input);
    if (!parsed.success) return zodFail(parsed.error.issues);

    return revokeLink(parsed.data.kind, parsed.data.id);
  });
}
