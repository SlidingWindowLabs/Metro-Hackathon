import 'server-only';
import { randomUUID } from 'node:crypto';
import { unstable_rethrow } from 'next/navigation';
import type { Result } from '@/lib/contracts';
import { log } from '@/server/log';

export async function guarded<T>(
  name: string,
  fn: () => Promise<Result<T>>,
): Promise<Result<T>> {
  const reqId = randomUUID().slice(0, 8);
  const start = Date.now();

  try {
    const res = await fn();
    log({
      level: res.ok ? 'info' : 'warn',
      action: name,
      reqId,
      ok: res.ok,
      ...(res.ok ? {} : { code: res.code }),
      ms: Date.now() - start,
    });
    return res;
  } catch (e) {
    unstable_rethrow(e);
    console.error('[guarded]', name, reqId, e);
    log({
      level: 'error',
      action: name,
      reqId,
      ok: false,
      code: 'internal',
      ms: Date.now() - start,
    });
    return {
      ok: false,
      code: 'internal',
      message: 'Something went wrong',
      ref: reqId,
    };
  }
}
