'use server';

import {
  ExcludeRecommendationSchema,
  ExpandSourcingStageSchema,
  GenerateRecommendationsSchema,
  RecommendationFeedbackSchema,
  type ExcludeRecommendationInput,
  type ExpandSourcingStageInput,
  type GenerateRecommendationsInput,
  type RecommendationFeedbackInput,
  type RelayBrainView,
  type Result,
} from '@/lib/contracts';
import { guarded } from '@/server/actions/_wrap';
import { operatorOrForbidden } from '@/server/db/session';
import { zodFail } from '@/server/errors';
import {
  expandSourcingStage,
  generateRecommendations,
  getRelayBrainView,
  setRecommendationExcluded,
  submitRecommendationFeedback,
} from '@/server/services/relaybrain';

export async function getRelayBrainViewAction(
  requestId: string,
): Promise<Result<RelayBrainView>> {
  return guarded('getRelayBrainView', async () => {
    const auth = await operatorOrForbidden();
    if (!auth.ok) return auth;
    return getRelayBrainView(requestId);
  });
}

export async function generateRecommendationsAction(
  input: GenerateRecommendationsInput,
): Promise<Result<RelayBrainView>> {
  return guarded('generateRecommendations', async () => {
    const auth = await operatorOrForbidden();
    if (!auth.ok) return auth;

    const parsed = GenerateRecommendationsSchema.safeParse(input);
    if (!parsed.success) return zodFail(parsed.error.issues);

    return generateRecommendations(parsed.data.requestId, parsed.data.config);
  });
}

export async function expandSourcingStageAction(
  input: ExpandSourcingStageInput,
): Promise<Result<RelayBrainView>> {
  return guarded('expandSourcingStage', async () => {
    const auth = await operatorOrForbidden();
    if (!auth.ok) return auth;

    const parsed = ExpandSourcingStageSchema.safeParse(input);
    if (!parsed.success) return zodFail(parsed.error.issues);

    return expandSourcingStage(
      parsed.data.requestId,
      parsed.data.targetStage,
      parsed.data.config,
    );
  });
}

export async function setRecommendationExcludedAction(
  input: ExcludeRecommendationInput,
): Promise<Result<null>> {
  return guarded('setRecommendationExcluded', async () => {
    const auth = await operatorOrForbidden();
    if (!auth.ok) return auth;

    const parsed = ExcludeRecommendationSchema.safeParse(input);
    if (!parsed.success) return zodFail(parsed.error.issues);

    return setRecommendationExcluded(
      parsed.data.recommendationId,
      parsed.data.excluded,
      parsed.data.reason,
    );
  });
}

export async function submitRecommendationFeedbackAction(
  input: RecommendationFeedbackInput,
): Promise<Result<null>> {
  return guarded('submitRecommendationFeedback', async () => {
    const auth = await operatorOrForbidden();
    if (!auth.ok) return auth;

    const parsed = RecommendationFeedbackSchema.safeParse(input);
    if (!parsed.success) return zodFail(parsed.error.issues);

    return submitRecommendationFeedback(parsed.data, auth.userId);
  });
}
