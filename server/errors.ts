import 'server-only';
import { randomUUID } from 'node:crypto';
import type { ErrorCode, Result } from '@/lib/contracts';

const BY_MESSAGE: Record<string, ErrorCode> = {
  request_not_found: 'not_found',
  offer_not_found: 'not_found',
  illegal_transition: 'conflict',
  request_not_acceptable: 'conflict',
  offer_not_confirmed: 'conflict',
  no_accepted_offer: 'conflict',
  offer_closed: 'closed',
  request_closed: 'closed',
  offer_expired: 'expired',
  max_suppliers: 'validation',
  bad_arguments: 'validation',
  reason_required: 'validation',
  use_cancel_request: 'validation',
  forbidden: 'forbidden',
};

export const ok = <T>(data: T): Result<T> => ({ ok: true, data });

export function fail(
  code: ErrorCode,
  message: string,
  fieldErrors?: Record<string, string>,
  ref?: string,
): Extract<Result<never>, { ok: false }> {
  return {
    ok: false,
    code,
    message,
    ...(fieldErrors ? { fieldErrors } : {}),
    ...(ref ? { ref } : {}),
  };
}

export function zodFail(issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>) {
  const fieldErrors: Record<string, string> = {};
  for (const issue of issues) {
    const key = issue.path.map(String).join('.') || '_form';
    if (!fieldErrors[key]) {
      fieldErrors[key] = issue.message;
    }
  }
  return fail('validation', 'Please check the highlighted fields', fieldErrors);
}

export function mapDbError(err: {
  message: string;
  code?: string;
}): Extract<Result<never>, { ok: false }> {
  const ref = randomUUID().slice(0, 8);
  const byMessage = BY_MESSAGE[err.message];
  if (byMessage) {
    return { ok: false, code: byMessage, message: err.message, ref };
  }
  if (err.code === '23514') {
    return { ok: false, code: 'validation', message: 'check_violation', ref };
  }
  if (err.code === '23505') {
    return { ok: false, code: 'validation', message: 'duplicate', ref };
  }
  // Log the Postgres code only, never the message text (it can contain data).
  console.error(`[mapDbError] ref=${ref} code=${err.code ?? 'unknown'}`);
  return { ok: false, code: 'internal', message: 'Something went wrong', ref };
}
