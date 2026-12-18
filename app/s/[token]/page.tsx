import type { Metadata } from 'next';
import { Clock3 } from 'lucide-react';
import { PublicShell } from '@/components/common/PublicShell';
import { Card, CardContent } from '@/components/ui/card';
import { SupplierConfirmClient } from '@/components/supplier/SupplierConfirmClient';
import { STRINGS } from '@/lib/strings';
import { getSupplierOfferView } from '@/server/views/supplier';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Confirm stock',
};

export default async function SupplierConfirmPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const res = await getSupplierOfferView(token);

  if (!res.ok) {
    const title =
      res.code === 'expired'
        ? STRINGS.supplier.expiredTitle
        : res.code === 'closed'
          ? STRINGS.supplier.closedTitle
          : STRINGS.buyer.invalidLinkTitle;
    const body =
      res.code === 'expired'
        ? STRINGS.supplier.expiredBody
        : res.code === 'closed'
          ? STRINGS.supplier.closedBody
          : STRINGS.buyer.invalidLinkBody;

    return (
      <PublicShell>
        <Card className="py-0 text-center">
          <CardContent className="p-6">
            <Clock3 className="mx-auto mb-3 h-6 w-6 text-link" aria-hidden="true" />
            <h1 className="font-display text-2xl font-bold text-ink">{title}</h1>
            <p className="mt-2 text-sm text-muted-foreground">{body}</p>
          </CardContent>
        </Card>
      </PublicShell>
    );
  }

  return (
    <PublicShell desktop>
      <SupplierConfirmClient token={token} initialView={res.data} />
    </PublicShell>
  );
}
