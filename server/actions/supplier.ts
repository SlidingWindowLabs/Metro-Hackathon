'use server';

import {
  OfferResponseSchema,
  type OfferResponseInput,
  type Result,
} from '@/lib/contracts';
import { guarded } from '@/server/actions/_wrap';
import { zodFail } from '@/server/errors';
import { submitOfferResponse } from '@/server/services/offers';

export async function submitOfferResponseAction(
  input: OfferResponseInput,
): Promise<Result<{ state: 'submitted' | 'declined' | 'unchanged' }>> {
  return guarded('submitOfferResponse', async () => {
    const parsed = OfferResponseSchema.safeParse(input);
    if (!parsed.success) {
      return zodFail(parsed.error.issues);
    }

    return submitOfferResponse(parsed.data.token, parsed.data);
  });
}
