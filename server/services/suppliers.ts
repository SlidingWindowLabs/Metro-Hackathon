import type { CreateSupplierInput, OpsSupplierRow, Result } from '@/lib/contracts';
import { toIndianWaDigits } from '@/lib/whatsapp';
import { admin } from '@/server/db/admin';
import { mapDbError, ok } from '@/server/errors';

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
