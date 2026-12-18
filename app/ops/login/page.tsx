import type { Metadata } from 'next';
import { PublicShell } from '@/components/common/PublicShell';
import { LoginForm } from '@/components/ops/LoginForm';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Operator sign in',
};

export default async function OpsLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  return (
    <PublicShell>
      <LoginForm nextPath={next} />
    </PublicShell>
  );
}
