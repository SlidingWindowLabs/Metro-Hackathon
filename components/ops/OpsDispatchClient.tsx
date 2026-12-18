'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Loader2,
  MapPin,
  PackageCheck,
  Truck,
  UserPlus,
} from 'lucide-react';
import { CopyButton } from '@/components/common/CopyButton';
import { OpsShell } from '@/components/common/OpsShell';
import { StatusChip } from '@/components/common/StatusChip';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import type { DeliveryStatus, OpsDispatchRow } from '@/lib/contracts';
import { formatIstDateTime } from '@/lib/format';
import { assignRunnerAction } from '@/server/actions/delivery';

const DELIVERY_BADGE: Record<
  DeliveryStatus,
  { label: string; cls: string }
> = {
  assigned: {
    label: 'Runner assigned',
    cls: 'border-blue-200 bg-blue-50 text-blue-800',
  },
  picked_up: {
    label: 'Picked up',
    cls: 'border-amber-200 bg-amber-50 text-amber-800',
  },
  delivered: {
    label: 'Delivered',
    cls: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  },
};

export function OpsDispatchClient({
  email,
  initialRows,
}: {
  email?: string;
  initialRows: OpsDispatchRow[];
}) {
  const router = useRouter();
  const [target, setTarget] = useState<OpsDispatchRow | null>(null);
  const [runnerName, setRunnerName] = useState('');
  const [runnerPhone, setRunnerPhone] = useState('');
  const [vehicleInfo, setVehicleInfo] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [createdLink, setCreatedLink] = useState<{
    ref: string;
    runnerUrl: string;
    waUrl: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  const awaitingCount = initialRows.filter((r) => !r.delivery).length;
  const inTransitCount = initialRows.filter(
    (r) =>
      r.delivery?.status === 'assigned' || r.delivery?.status === 'picked_up',
  ).length;
  const deliveredCount = initialRows.filter(
    (r) => r.delivery?.status === 'delivered' || r.requestStatus === 'RECEIVED',
  ).length;

  function openAssign(row: OpsDispatchRow) {
    setTarget(row);
    setRunnerName(row.delivery?.runnerName ?? '');
    setRunnerPhone(row.delivery?.runnerPhoneDigits ?? '');
    setVehicleInfo(row.delivery?.vehicleInfo ?? '');
    setNotes(row.delivery?.notes ?? '');
    setError(null);
  }

  function handleAssign(e: React.FormEvent) {
    e.preventDefault();
    if (!target) return;
    setError(null);

    startTransition(async () => {
      const res = await assignRunnerAction({
        requestId: target.requestId,
        runnerName,
        runnerPhone,
        vehicleInfo: vehicleInfo || undefined,
        notes: notes || undefined,
      });

      if (!res.ok) {
        setError(res.message);
        return;
      }

      const fullUrl =
        typeof window !== 'undefined'
          ? `${window.location.origin}${res.data.runnerUrl}`
          : res.data.runnerUrl;

      setCreatedLink({
        ref: target.ref,
        runnerUrl: fullUrl,
        waUrl: `${res.data.waUrl}${encodeURIComponent(` ${fullUrl}`)}`,
      });
      setTarget(null);
      router.refresh();
    });
  }

  return (
    <OpsShell email={email} liveState="live">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-[26px]">
              Dispatch &amp; Deliveries
            </h1>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {awaitingCount} awaiting runner · {inTransitCount} in transit ·{' '}
              {deliveredCount} delivered
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              nativeButton={false}
              render={<Link href="/ops" />}
            >
              Back to queue
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 divide-y divide-hairline rounded-xl border border-hairline bg-raised shadow-xs sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          <div className="p-4 sm:p-5">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>Awaiting Runner</span>
              <Clock className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
            </div>
            <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-ink">
              {awaitingCount}
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              Accepted orders needing pickup
            </div>
          </div>

          <div className="p-4 sm:p-5">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>Active Dispatches</span>
              <Truck className="h-3.5 w-3.5 text-link" aria-hidden="true" />
            </div>
            <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-ink">
              {inTransitCount}
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              Assigned or in transit
            </div>
          </div>

          <div className="p-4 sm:p-5">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>Delivered</span>
              <CheckCircle2
                className="h-3.5 w-3.5 text-success-text"
                aria-hidden="true"
              />
            </div>
            <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-ink">
              {deliveredCount}
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              Received at plant
            </div>
          </div>
        </div>

        {createdLink ? (
          <Alert className="border-blue-200 bg-blue-50">
            <PackageCheck className="h-4 w-4 text-brand" aria-hidden="true" />
            <AlertDescription className="space-y-2">
              <div className="font-semibold text-ink">
                Runner pass created for {createdLink.ref}
              </div>
              <div className="flex flex-wrap gap-2">
                <CopyButton text={createdLink.runnerUrl} label="Copy runner link" />
                <Button
                  size="sm"
                  nativeButton={false}
                  render={
                    <a
                      href={createdLink.waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    />
                  }
                >
                  <span>Send via WhatsApp</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  nativeButton={false}
                  render={
                    <a
                      href={createdLink.runnerUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    />
                  }
                >
                  Open pass
                </Button>
              </div>
            </AlertDescription>
          </Alert>
        ) : null}

        <Card className="py-0">
          <CardContent className="p-4">
            {initialRows.length === 0 ? (
              <div className="py-12 text-center text-sm text-muted-foreground">
                <Truck
                  className="mx-auto mb-2 h-6 w-6 text-muted-foreground"
                  aria-hidden="true"
                />
                <p className="font-semibold text-ink">
                  No accepted orders awaiting dispatch.
                </p>
                <p className="mt-1 text-xs">
                  Orders appear here as soon as a buyer accepts an offer.
                </p>
              </div>
            ) : (
              <Table>
                <caption className="visually-hidden">
                  Accepted orders dispatch queue
                </caption>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Order &amp; part
                    </TableHead>
                    <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Pickup (Supplier)
                    </TableHead>
                    <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Drop-off (Plant)
                    </TableHead>
                    <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Status
                    </TableHead>
                    <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Runner
                    </TableHead>
                    <TableHead className="text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Action
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {initialRows.map((row) => {
                    const delBadge = row.delivery
                      ? DELIVERY_BADGE[row.delivery.status]
                      : null;

                    return (
                      <TableRow key={row.requestId} className="hover:bg-hover">
                        <TableCell>
                          <Link
                            href={`/ops/${row.requestId}`}
                            className="font-mono text-xs font-bold text-link hover:underline"
                          >
                            {row.ref}
                          </Link>
                          <div className="mt-0.5 text-sm font-semibold text-ink">
                            {row.partNumber ? (
                              <span className="font-mono">{row.partNumber}</span>
                            ) : (
                              row.partText
                            )}{' '}
                            × {row.quantity}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            Ready {formatIstDateTime(row.readyBy)} IST ·{' '}
                            {row.deliveryMode}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="text-xs font-semibold text-ink">
                            {row.supplierName}
                          </div>
                          <div className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                            <MapPin className="h-3 w-3" aria-hidden="true" />
                            <span>{row.supplierArea}</span>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="text-xs font-semibold text-ink">
                            {row.buyerPlant}
                          </div>
                          <div className="mt-0.5 text-xs text-muted-foreground">
                            {row.buyerContact} · {row.buyerArea}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-col gap-1">
                            <StatusChip
                              status={row.requestStatus}
                              audience="operator"
                            />
                            {delBadge ? (
                              <Badge
                                className={`h-auto border px-2 py-0.5 text-[11px] font-semibold ${delBadge.cls}`}
                              >
                                {delBadge.label}
                              </Badge>
                            ) : null}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs">
                          {row.delivery ? (
                            <div>
                              <div className="font-semibold text-ink">
                                {row.delivery.runnerName}
                              </div>
                              <div className="font-mono text-muted-foreground">
                                {row.delivery.runnerPhoneDigits}
                                {row.delivery.vehicleInfo
                                  ? ` · ${row.delivery.vehicleInfo}`
                                  : ''}
                              </div>
                            </div>
                          ) : (
                            <span className="text-muted-foreground">
                              Unassigned
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            size="sm"
                            variant={row.delivery ? 'outline' : 'default'}
                            onClick={() => openAssign(row)}
                          >
                            <UserPlus
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            <span>
                              {row.delivery ? 'Reassign' : 'Assign runner'}
                            </span>
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>

      <Dialog
        open={Boolean(target)}
        onOpenChange={(open) => {
          if (!open) setTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Assign runner {target ? `· ${target.ref}` : ''}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleAssign} className="space-y-3">
            {error ? (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}
            <div className="space-y-1">
              <Label htmlFor="runner-name">Runner name *</Label>
              <Input
                id="runner-name"
                required
                value={runnerName}
                onChange={(e) => setRunnerName(e.target.value)}
                placeholder="e.g. Suresh Jadhav"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="runner-phone">Mobile *</Label>
                <Input
                  id="runner-phone"
                  type="tel"
                  required
                  value={runnerPhone}
                  onChange={(e) => setRunnerPhone(e.target.value)}
                  placeholder="10-digit mobile"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="runner-vehicle">Vehicle (optional)</Label>
                <Input
                  id="runner-vehicle"
                  value={vehicleInfo}
                  onChange={(e) => setVehicleInfo(e.target.value)}
                  placeholder="e.g. MH-14 AB 1234"
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="runner-notes">Pickup notes (optional)</Label>
              <Textarea
                id="runner-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Gate pass or counter instructions"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setTarget(null)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending ? (
                  <>
                    <Loader2
                      className="h-4 w-4 animate-spin"
                      aria-hidden="true"
                    />
                    <span>Assigning...</span>
                  </>
                ) : (
                  <span>Create runner pass</span>
                )}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </OpsShell>
  );
}
