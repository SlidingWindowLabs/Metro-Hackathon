import type {
  CreateSupplierInput,
  OpsSupplierRow,
  PublicSupplierRegisterInput,
  Result,
} from '@/lib/contracts';
import { toIndianWaDigits } from '@/lib/whatsapp';
import { admin } from '@/server/db/admin';
import { fail, mapDbError, ok } from '@/server/errors';

export async function createSupplier(
  d: CreateSupplierInput,
): Promise<Result<OpsSupplierRow>> {
  const { data, error } = await admin
    .from('suppliers')
    .insert({
      name: d.name,
      type: d.type,
      contact_name: d.contactName || null,
      phone: toIndianWaDigits(d.phone),
      area: d.area,
      address: d.address || null,
      gst_number: d.gstNumber || null,
      categories: d.categories,
      brands: d.brands,
      verification_note: d.verificationNote || null,
      verified_at: new Date().toISOString(),
      is_sample: d.isSample,
    })
    .select('id, name, type, area, phone, categories, brands, is_sample')
    .single();

  if (error || !data) {
    return mapDbError(error ?? { message: 'create_supplier_failed' });
  }

  return ok({
    id: data.id,
    name: data.name,
    type: data.type,
    area: data.area,
    phoneDigits: toIndianWaDigits(data.phone),
    categories: data.categories ?? [],
    brands: data.brands ?? [],
    isSample: data.is_sample,
  });
}

export async function registerPublicSupplier(
  d: PublicSupplierRegisterInput,
): Promise<Result<{ id: string; name: string }>> {
  const { data, error } = await admin
    .from('suppliers')
    .insert({
      name: d.name,
      type: d.type,
      contact_name: d.contactName,
      phone: d.phone,
      area: d.area,
      address: d.address ?? null,
      categories: d.categories,
      brands: d.brands,
      is_sample: false,
    })
    .select('id, name')
    .single();

  if (error || !data) {
    return fail('internal', 'Failed to register supplier');
  }

  return ok({ id: data.id, name: data.name });
}

export async function verifySupplier(
  supplierId: string,
  verified: boolean,
): Promise<Result<{ verifiedAt: string | null }>> {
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
}
