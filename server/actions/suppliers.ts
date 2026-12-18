'use server';

import {
  CreateSupplierSchema,
  type CreateSupplierInput,
  type OpsSupplierRow,
  type Result,
} from '@/lib/contracts';
import { guarded } from '@/server/actions/_wrap';
import { operatorOrForbidden } from '@/server/db/session';
import { zodFail } from '@/server/errors';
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
