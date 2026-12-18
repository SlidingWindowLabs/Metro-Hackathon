import type { Metadata } from 'next';
import { Clock3 } from 'lucide-react';
import { PublicShell } from '@/components/common/PublicShell';
import { RunnerPassClient } from '@/components/delivery/RunnerPassClient';
import { Card, CardContent } from '@/components/ui/card';
import { STRINGS } from '@/lib/strings';
import { getRunnerPassView } from '@/server/views/delivery';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Delivery pass',
};

export default async function RunnerPassPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const res = await getRunnerPassView(token);

  if (!res.ok) {
    return (
      <PublicShell>
        <Card className="py-0 text-center">
          <CardContent className="p-6">
            <Clock3
              className="mx-auto mb-3 h-6 w-6 text-link"
              aria-hidden="true"
            />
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
      <RunnerPassClient token={token} initialView={res.data} />
    </PublicShell>
  );
}
