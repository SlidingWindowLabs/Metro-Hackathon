import type { Metadata } from 'next';
import { PublicShell } from '@/components/common/PublicShell';
import { RequestForm } from '@/components/new/RequestForm';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Request an urgent part',
};

export default function NewRequestPage() {
  return (
    <PublicShell>
      <RequestForm />
    </PublicShell>
  );
}
