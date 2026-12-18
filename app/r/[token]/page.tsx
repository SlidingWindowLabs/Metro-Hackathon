import type { Metadata } from 'next';
import { PublicShell } from '@/components/common/PublicShell';
import { BuyerTrackingClient } from '@/components/request/BuyerTrackingClient';
import { STRINGS } from '@/lib/strings';
import { getBuyerRequestView } from '@/server/views/buyer';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Track request',
};

export default async function BuyerTrackingPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ new?: string }>;
}) {
  const { token } = await params;
  const { new: isNew } = await searchParams;
  const res = await getBuyerRequestView(token);

  if (!res.ok) {
    return (
      <PublicShell showHeader={false}>
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <h1 className="text-xl font-bold text-slate-900">
            {STRINGS.buyer.invalidLinkTitle}
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            {STRINGS.buyer.invalidLinkBody}
          </p>
        </div>
      </PublicShell>
    );
  }

  return (
    <PublicShell showHeader={false}>
      <BuyerTrackingClient
        token={token}
        initialView={res.data.view}
        initialIsNew={isNew === '1'}
      />
    </PublicShell>
  );
}
