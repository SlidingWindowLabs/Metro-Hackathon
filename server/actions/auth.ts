'use server';

import { redirect } from 'next/navigation';
import type { Result } from '@/lib/contracts';
import { createClient } from '@/lib/supabase/server';
import { guarded } from '@/server/actions/_wrap';
import { fail } from '@/server/errors';

export async function signInAction(input: {
  email: string;
  password: string;
}): Promise<Result<never>> {
  return guarded('signIn', async () => {
    const supabase = await createClient();
    const { error } = await supabase.auth.signInWithPassword({
      email: input.email,
      password: input.password,
    });

    if (error) {
      return fail('forbidden', 'Invalid email or password');
    }

    const { data, error: claimsError } = await supabase.auth.getClaims();
    if (claimsError || data?.claims?.app_metadata?.role !== 'operator') {
      await supabase.auth.signOut();
      return fail('forbidden', 'Not allowed');
    }

    redirect('/ops');
  });
}

export async function signOutAction(): Promise<never> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect('/ops/login');
}
