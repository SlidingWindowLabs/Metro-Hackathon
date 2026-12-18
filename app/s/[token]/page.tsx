import type { Metadata } from 'next';
import { PublicShell } from '@/components/common/PublicShell';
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
      <PublicShell showHeader={false}>
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <h1 className="text-xl font-bold text-slate-900">{title}</h1>
          <p className="mt-2 text-sm text-slate-600">{body}</p>
        </div>
      </PublicShell>
    );
  }

  return (
    <PublicShell showHeader={false}>
      <SupplierConfirmClient token={token} initialView={res.data} />
    </PublicShell>
  );
}
