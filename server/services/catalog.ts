import type { CatalogPartHit, Result } from '@/lib/contracts';
import { createClient } from '@/lib/supabase/server';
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
    // Fallback to session client (e.g. operator session) if admin key is unavailable
    try {
      const sessionClient = await createClient();
      const { data: fallbackRows, error: fbErr } = await sessionClient
        .from('catalog_parts')
        .select('id, part_number, manufacturer, category, description')
        .or(
          `part_number.ilike.%${q}%,manufacturer.ilike.%${q}%,description.ilike.%${q}%`,
        )
        .limit(8);
      if (!fbErr && fallbackRows) {
        return ok(
          fallbackRows.map((row) => ({
            id: row.id,
            partNumber: row.part_number,
            manufacturer: row.manufacturer,
            category: row.category,
            description: row.description,
          })),
        );
      }
    } catch {
      // Ignore fallback failure and return original error
    }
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
  let { data, error } = await admin
    .from('catalog_parts')
    .select('id, part_number, manufacturer, category, description')
    .order('category', { ascending: true })
    .order('part_number', { ascending: true })
    .limit(120);

  if (error) {
    try {
      const sessionClient = await createClient();
      const fallback = await sessionClient
        .from('catalog_parts')
        .select('id, part_number, manufacturer, category, description')
        .order('category', { ascending: true })
        .order('part_number', { ascending: true })
        .limit(120);
      if (!fallback.error && fallback.data) {
        data = fallback.data;
        error = null;
      }
    } catch {
      // Ignore fallback failure
    }
  }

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
