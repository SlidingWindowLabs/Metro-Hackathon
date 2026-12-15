import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { SignUploadSchema } from '@/lib/contracts';
import { fail } from '@/server/errors';
import { getClientIp, sameOrigin } from '@/server/http';
import { hashIp, hitRateLimit } from '@/server/rate-limit';
import { signUpload } from '@/server/uploads';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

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

  const ipHash = hashIp(getClientIp(req));
  const allowed = await hitRateLimit(`sign:${ipHash}`, 30, 3600);
  if (!allowed) {
    return respond(
      fail('rate_limited', 'Too many upload requests. Please wait.'),
      429,
      reqId,
    );
  }

  const res = await signUpload(parsed.data.kind, {
    contentType: parsed.data.contentType,
    size: parsed.data.size,
  });

  if (!res.ok) {
    const status = res.code === 'upload_rejected' ? 400 : 500;
    return respond(res, status, reqId);
  }

  return respond(res, 200, reqId);
}
