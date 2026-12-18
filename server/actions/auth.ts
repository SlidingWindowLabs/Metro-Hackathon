'use server';

import { redirect } from 'next/navigation';
import type { Result } from '@/lib/contracts';
import { createClient } from '@/lib/supabase/server';
import { guarded } from '@/server/actions/_wrap';
import { fail } from '@/server/errors';

function safeNextPath(next?: string | null): string {
  if (typeof next === 'string' && next.startsWith('/ops') && !next.startsWith('//')) {
    return next;
  }
  return '/ops';
}

export async function signInAction(input: {
  email: string;
  password: string;
  next?: string;
}): Promise<Result<never>> {
  return guarded('signIn', async () => {
    const supabase = await createClient();
    const { error } = await supabase.auth.signInWithPassword({
      email: input.email,
      password: input.password,
    });

    if (error) {
      return fail('forbidden', 'Email or password is incorrect');
    }

    const { data, error: claimsError } = await supabase.auth.getClaims();
    if (claimsError || data?.claims?.app_metadata?.role !== 'operator') {
      await supabase.auth.signOut();
      return fail('forbidden', 'Email or password is incorrect');
    }

    redirect(safeNextPath(input.next));
  });
}

export async function signOutAction(): Promise<never> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect('/ops/login');
}
