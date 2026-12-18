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
import { admin } from '@/server/db/admin';
import { operatorOrForbidden } from '@/server/db/session';
import { fail, ok, zodFail } from '@/server/errors';
import { hashIp, hitRateLimit } from '@/server/rate-limit';
import { createSupplier } from '@/server/services/suppliers';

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

    const { data, error } = await admin
      .from('suppliers')
      .insert({
        name: parsed.data.name,
        type: parsed.data.type,
        contact_name: parsed.data.contactName,
        phone: parsed.data.phone,
        area: parsed.data.area,
        address: parsed.data.address ?? null,
        categories: parsed.data.categories,
        brands: parsed.data.brands,
        is_sample: false,
      })
      .select('id, name')
      .single();

    if (error || !data) {
      return fail('internal', 'Failed to register supplier');
    }

    return ok({ id: data.id, name: data.name });
  });
}

export async function verifySupplierAction(
  supplierId: string,
  verified: boolean,
): Promise<Result<{ verifiedAt: string | null }>> {
  return guarded('verifySupplier', async () => {
    const auth = await operatorOrForbidden();
    if (!auth.ok) return auth;

    const verifiedAt = verified ? new Date().toISOString() : null;
    const { error } = await admin
      .from('suppliers')
      .update({
        verified_at: verifiedAt,
        verification_note: verified ? 'Verified by operator' : null,
      })
      .eq('id', supplierId);

    if (error) {
      return fail('internal', 'Failed to update supplier verification');
    }

    return ok({ verifiedAt });
  });
}
