import type { Metadata } from 'next';
import { Clock3 } from 'lucide-react';
import { PublicShell } from '@/components/common/PublicShell';
import { Card, CardContent } from '@/components/ui/card';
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
      <PublicShell>
        <Card className="py-0 text-center">
          <CardContent className="p-6">
            <Clock3 className="mx-auto mb-3 h-6 w-6 text-link" aria-hidden="true" />
            <h1 className="font-display text-2xl font-bold text-ink">
              {STRINGS.buyer.invalidLinkTitle}
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {STRINGS.buyer.invalidLinkBody}
            </p>
          </CardContent>
        </Card>
      </PublicShell>
    );
  }

  return (
    <PublicShell desktop>
      <BuyerTrackingClient
        token={token}
        initialView={res.data.view}
        initialIsNew={isNew === '1'}
      />
    </PublicShell>
  );
}
