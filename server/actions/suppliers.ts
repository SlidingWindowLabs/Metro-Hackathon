'use server';

import { headers } from 'next/headers';
import {
  CreateSupplierSchema,
  PublicSupplierRegisterSchema,
  type CreateSupplierInput,
  type OpsSupplierRow,
  type PublicSupplierRegisterInput,
  type Result,
} from '@/lib/contracts';
import { guarded } from '@/server/actions/_wrap';
import { operatorOrForbidden } from '@/server/db/session';
import { fail, zodFail } from '@/server/errors';
import { hashIp, hitRateLimit } from '@/server/rate-limit';
import {
  createSupplier,
  registerPublicSupplier,
  verifySupplier,
} from '@/server/services/suppliers';

export async function createSupplierAction(
  input: CreateSupplierInput,
): Promise<Result<OpsSupplierRow>> {
  return guarded('createSupplier', async () => {
    const auth = await operatorOrForbidden();
    if (!auth.ok) return auth;

    const parsed = CreateSupplierSchema.safeParse(input);
    if (!parsed.success) return zodFail(parsed.error.issues);

    return createSupplier(parsed.data);
  });
}

export async function registerPublicSupplierAction(
  input: PublicSupplierRegisterInput,
): Promise<Result<{ id: string; name: string }>> {
  return guarded('registerPublicSupplier', async () => {
    if (input.website && input.website.trim().length > 0) {
      return fail('validation', 'Unable to register supplier');
    }

    const headerList = await headers();
    const forwarded = headerList.get('x-forwarded-for');
    const ip = forwarded?.split(',')[0]?.trim() || '127.0.0.1';
    const ipHash = hashIp(ip);

    const allowed = await hitRateLimit(`supreg:${ipHash}`, 10, 600);
    if (!allowed) {
      return fail('rate_limited', 'Too many registration attempts. Please try later.');
    }

    const parsed = PublicSupplierRegisterSchema.safeParse(input);
    if (!parsed.success) return zodFail(parsed.error.issues);

    return registerPublicSupplier(parsed.data);
  });
}

export async function verifySupplierAction(
  supplierId: string,
  verified: boolean,
): Promise<Result<{ verifiedAt: string | null }>> {
  return guarded('verifySupplier', async () => {
    const auth = await operatorOrForbidden();
    if (!auth.ok) return auth;

    return verifySupplier(supplierId, verified);
  });
}
