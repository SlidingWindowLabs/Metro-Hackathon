import 'server-only';
import { admin } from '@/server/db/admin';

const SIGNED_URL_TTL_SECONDS = 3600;

export async function signPhotoUrls(
  paths: Array<string | null | undefined>,
): Promise<Map<string, string>> {
  const uniquePaths = Array.from(
    new Set(
      paths.filter((p): p is string => typeof p === 'string' && p.length > 0),
    ),
  );

  const result = new Map<string, string>();
  if (uniquePaths.length === 0) {
    return result;
  }

  const { data, error } = await admin.storage
    .from('part-photos')
    .createSignedUrls(uniquePaths, SIGNED_URL_TTL_SECONDS);

  if (error || !data) {
    return result;
  }

  for (const item of data) {
    if (item.path && item.signedUrl && !item.error) {
      result.set(item.path, item.signedUrl);
    }
  }

  return result;
}
