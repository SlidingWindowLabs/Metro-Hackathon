import type { Metadata } from 'next';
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
    <main className="min-h-screen w-full">
      <LoginForm nextPath={next} />
    </main>
  );
}
