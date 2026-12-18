import 'server-only';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import type { Result } from '@/lib/contracts';

export async function requireOperator(nextPath?: string) {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (error || claims?.app_metadata?.role !== 'operator') {
    const target =
      nextPath && nextPath.startsWith('/ops') && nextPath !== '/ops'
        ? `/ops/login?next=${encodeURIComponent(nextPath)}`
        : '/ops/login';
    redirect(target);
  }
  return {
    supabase,
    userId: claims.sub as string,
    email: claims.email as string | undefined,
  };
}

export async function operatorOrForbidden(): Promise<
  | {
      ok: true;
      supabase: Awaited<ReturnType<typeof createClient>>;
      userId: string;
    }
  | Extract<Result<never>, { ok: false }>
> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (error || claims?.app_metadata?.role !== 'operator') {
    return { ok: false, code: 'forbidden', message: 'Not allowed' };
  }
  return { ok: true, supabase, userId: claims.sub as string };
}
