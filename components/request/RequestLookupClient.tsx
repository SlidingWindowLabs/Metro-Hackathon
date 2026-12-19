'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useSyncExternalStore, useTransition } from 'react';
import { ArrowRight, Clock, Loader2, Search } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { lookupBuyerRequestAction } from '@/server/actions/requests';

type RecentRequestItem = {
  ref: string;
  partText: string;
  url: string;
  savedAt: string;
};

const STORAGE_KEY = 'msp_recent_requests';
const EMPTY_RECENT_RAW = '[]';

function subscribeStorage(callback: () => void) {
  window.addEventListener('storage', callback);
  return () => window.removeEventListener('storage', callback);
}

function getRecentSnapshot(): string {
  try {
    return localStorage.getItem(STORAGE_KEY) ?? EMPTY_RECENT_RAW;
  } catch {
    return EMPTY_RECENT_RAW;
  }
}

export function RequestLookupClient() {
  const router = useRouter();
  const [refCode, setRefCode] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string | null>(null);
  const recentRaw = useSyncExternalStore(
    subscribeStorage,
    getRecentSnapshot,
    () => EMPTY_RECENT_RAW,
  );
  let recent: RecentRequestItem[] = [];
  try {
    const parsed = JSON.parse(recentRaw);
    if (Array.isArray(parsed)) {
      recent = parsed.slice(0, 8);
    }
  } catch {
    recent = [];
  }
  const [isPending, startTransition] = useTransition();

  function handleLookup(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await lookupBuyerRequestAction({ ref: refCode, phone });
      if (!res.ok) {
        setError(res.message);
        return;
      }
      router.push(res.data.redirectUrl);
    });
  }

  return (
    <div className="animate-panel space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Track your requests
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Reopen a recent request or recover your tracking link using your reference code.
          </p>
        </div>
        <Button nativeButton={false} render={<Link href="/new" />}>
          <span>New urgent request</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="flex h-full flex-col py-0">
          <CardContent className="flex-1 p-5 sm:p-6 space-y-4">
            <div>
              <h2 className="font-display text-lg font-bold text-ink">
                Find by reference code
              </h2>
              <p className="mt-1 text-xs text-muted-foreground">
                Enter the request reference and the mobile number used when submitting.
              </p>
            </div>

            {error ? (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}

            <form onSubmit={handleLookup} className="space-y-3.5">
              <div className="space-y-1.5">
                <Label htmlFor="lookup-ref">Request reference *</Label>
                <Input
                  id="lookup-ref"
                  type="text"
                  required
                  value={refCode}
                  onChange={(e) => setRefCode(e.target.value)}
                  placeholder="e.g. MP-7K4Q2"
                  className="font-mono uppercase"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="lookup-phone">Registered mobile number *</Label>
                <Input
                  id="lookup-phone"
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="10-digit mobile number"
                />
              </div>

              <Button type="submit" disabled={isPending} className="w-full">
                {isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Finding request...</span>
                  </>
                ) : (
                  <>
                    <Search className="h-4 w-4" aria-hidden="true" />
                    <span>Open tracking page</span>
                  </>
                )}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="py-0">
          <CardContent className="p-5 sm:p-6 space-y-4">
            <div>
              <h2 className="font-display text-lg font-bold text-ink">
                Recent requests on this device
              </h2>
              <p className="mt-1 text-xs text-muted-foreground">
                Saved automatically in your browser when you view a tracking link.
              </p>
            </div>

            {recent.length === 0 ? (
              <div className="rounded-lg border border-hairline bg-panel p-5 text-center text-sm text-muted-foreground">
                <Clock className="mx-auto mb-2 h-5 w-5 text-muted-foreground" aria-hidden="true" />
                <p>No recent requests saved on this browser yet.</p>
              </div>
            ) : (
              <ul className="space-y-2.5">
                {recent.map((item) => (
                  <li
                    key={item.ref}
                    className="flex items-center justify-between gap-3 rounded-lg border border-hairline bg-panel p-3"
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-xs font-bold text-ink">
                        {item.ref}
                      </div>
                      <div className="truncate text-sm text-muted-foreground">
                        {item.partText}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      nativeButton={false}
                      render={<Link href={item.url} />}
                    >
                      <span>Open</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
