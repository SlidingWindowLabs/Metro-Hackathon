import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { TOKEN_RE } from '@/lib/contracts';
import { fail, ok } from '@/server/errors';
import { hitRateLimit } from '@/server/rate-limit';
import { hashToken } from '@/server/tokens';
import { getBuyerRequestView } from '@/server/views/buyer';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function buildHeaders(
  reqId: string,
  extra?: Record<string, string>,
): Record<string, string> {
  return {
    'Cache-Control': 'no-store',
    'x-request-id': reqId,
    ...extra,
  };
}

export async function GET(req: Request) {
  const reqId = randomUUID().slice(0, 8);
  const token = req.headers.get('x-request-token') ?? '';

  if (!TOKEN_RE.test(token)) {
    return NextResponse.json(fail('not_found', 'This link is not valid'), {
      status: 404,
      headers: buildHeaders(reqId),
    });
  }

  const tokenHash = hashToken(token);
  const allowed = await hitRateLimit(`poll:${tokenHash}`, 12, 60);
  if (!allowed) {
    return NextResponse.json(
      fail('rate_limited', 'Too many requests. Please wait.'),
      {
        status: 429,
        headers: buildHeaders(reqId),
      },
    );
  }

  const res = await getBuyerRequestView(token);
  if (!res.ok) {
    const status = res.code === 'not_found' ? 404 : 500;
    return NextResponse.json(res, {
      status,
      headers: buildHeaders(reqId),
    });
  }

  const ifNoneMatch = req.headers.get('if-none-match')?.trim();
  const normalizedInm = ifNoneMatch
    ?.replace(/^W\//, '')
    .replace(/^"|"$/g, '');

  if (
    ifNoneMatch &&
    (ifNoneMatch === res.data.etag || normalizedInm === res.data.etag)
  ) {
    return new NextResponse(null, {
      status: 304,
      headers: buildHeaders(reqId, { ETag: res.data.etag }),
    });
  }

  return NextResponse.json(ok(res.data.view), {
    status: 200,
    headers: buildHeaders(reqId, { ETag: res.data.etag }),
  });
}
