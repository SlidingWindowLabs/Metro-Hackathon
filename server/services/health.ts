import 'server-only';
import { admin } from '@/server/db/admin';

export type HealthCheckResult =
  | { ok: true; db: true; storage: true; commit: string | null }
  | { ok: false; db: boolean; storage: boolean };

export async function checkHealth(): Promise<HealthCheckResult> {
  const [dbResult, storageResult] = await Promise.all([
    admin
      .from('request_transitions')
      .select('from_status')
      .limit(1)
      .then(
        (res) => !res.error,
        () => false,
      ),
    admin.storage.getBucket('part-photos').then(
      (res) => !res.error && Boolean(res.data),
      () => false,
    ),
  ]);

  if (dbResult && storageResult) {
    return {
      ok: true,
      db: true,
      storage: true,
      commit: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? null,
    };
  }

  return {
    ok: false,
    db: dbResult,
    storage: storageResult,
  };
}
