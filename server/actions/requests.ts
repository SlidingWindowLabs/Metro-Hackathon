'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import {
  CreateRequestSchema,
  hasBlockedKeyword,
  type CreateRequestInput,
  type Result,
} from '@/lib/contracts';
import { guarded } from '@/server/actions/_wrap';
import { env } from '@/server/env';
import { fail } from '@/server/errors';
import { hashIp, hitRateLimit } from '@/server/rate-limit';
import { createRequest } from '@/server/services/requests';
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
        parsed.data.manufacturer,
        parsed.data.machineRef,
      )
    ) {
      return fail(
        'validation',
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

    redirect(`/r/${res.data.token}?new=1`);
  });
}
