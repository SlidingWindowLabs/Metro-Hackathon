import type { CatalogPartHit, Result } from '@/lib/contracts';
import { admin } from '@/server/db/admin';
import { mapDbError, ok } from '@/server/errors';

export async function searchCatalogParts(
  q: string,
): Promise<Result<CatalogPartHit[]>> {
  const { data, error } = await admin.rpc('search_parts', {
    q,
    max_rows: 8,
  });
  if (error) {
    return mapDbError(error);
  }

  return ok(
    (data ?? []).map((row) => ({
      id: row.id,
      partNumber: row.part_number,
      manufacturer: row.manufacturer,
      category: row.category,
      description: row.description,
    })),
  );
}

export async function listCatalogParts(): Promise<Result<CatalogPartHit[]>> {
  const { data, error } = await admin
    .from('catalog_parts')
    .select('id, part_number, manufacturer, category, description')
    .order('category', { ascending: true })
    .order('part_number', { ascending: true })
    .limit(120);

  if (error) {
    return mapDbError(error);
  }

  return ok(
    (data ?? []).map((row) => ({
      id: row.id,
      partNumber: row.part_number,
      manufacturer: row.manufacturer,
      category: row.category,
      description: row.description,
    })),
  );
}
