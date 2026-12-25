import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { SignUploadSchema, type ErrorCode, type Result } from '@/lib/contracts';
import { operatorOrForbidden } from '@/server/db/session';
import { fail } from '@/server/errors';
import { getClientIp, sameOrigin } from '@/server/http';
import { hashIp, hitRateLimit } from '@/server/rate-limit';
import {
  authorizeOfferUpload,
  signOpsUpload,
  signUpload,
} from '@/server/uploads';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const STATUS_BY_CODE: Record<ErrorCode, number> = {
  validation: 400,
  blocked_category: 400,
  upload_rejected: 400,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  closed: 410,
  expired: 410,
  rate_limited: 429,
  internal: 500,
};

function respond(body: unknown, status: number, reqId: string) {
  return NextResponse.json(body, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      'x-request-id': reqId,
    },
  });
}

export async function POST(req: Request) {
  const reqId = randomUUID().slice(0, 8);

  if (!sameOrigin(req)) {
    return respond(fail('forbidden', 'Forbidden'), 403, reqId);
  }

  const contentType = req.headers.get('content-type') ?? '';
  if (!contentType.includes('application/json')) {
    return respond(
      fail('validation', 'Content-Type must be application/json'),
      400,
      reqId,
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return respond(fail('validation', 'Invalid JSON body'), 400, reqId);
  }

  const parsed = SignUploadSchema.safeParse(body);
  if (!parsed.success) {
    return respond(fail('upload_rejected', 'Invalid upload request'), 400, reqId);
  }

  const data = parsed.data;
  let res: Result<{ path: string; uploadToken: string; signedUrl: string }>;

  try {
    if (data.kind === 'request') {
      const ipHash = hashIp(getClientIp(req));
      const allowed = await hitRateLimit(`sign:${ipHash}`, 30, 3600);
      if (!allowed) {
        return respond(
          fail('rate_limited', 'Too many upload requests. Please wait.'),
          429,
          reqId,
        );
      }
      res = await signUpload('request', {
        contentType: data.contentType,
        size: data.size,
      });
    } else if (data.kind === 'offer') {
      const authOffer = await authorizeOfferUpload(data.token);
      if (!authOffer.ok) {
        return respond(authOffer, STATUS_BY_CODE[authOffer.code], reqId);
      }
      const allowed = await hitRateLimit(`sign:${authOffer.data.tokenHash}`, 20, 3600);
      if (!allowed) {
        return respond(
          fail('rate_limited', 'Too many upload requests. Please wait.'),
          429,
          reqId,
        );
      }
      res = await signUpload('offer', {
        offerId: authOffer.data.offerId,
        contentType: data.contentType,
        size: data.size,
      });
    } else {
      const auth = await operatorOrForbidden();
      if (!auth.ok) {
        return respond(auth, 403, reqId);
      }
      res = await signOpsUpload(data.offerId, {
        contentType: data.contentType,
        size: data.size,
      });
    }

    if (!res.ok) {
      return respond(res, STATUS_BY_CODE[res.code], reqId);
    }

    return respond(res, 200, reqId);
  } catch (e) {
    console.error('[uploads/sign]', reqId, e);
    return respond(
      fail('internal', 'Something went wrong', undefined, reqId),
      500,
      reqId,
    );
  }
}
