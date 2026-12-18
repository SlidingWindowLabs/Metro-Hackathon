import type { Metadata } from 'next';
import { PublicShell } from '@/components/common/PublicShell';
import { RequestLookupClient } from '@/components/request/RequestLookupClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Track requests',
};

export default function RequestsLookupPage() {
  return (
    <PublicShell desktop sidebar>
      <RequestLookupClient />
    </PublicShell>
  );
}
