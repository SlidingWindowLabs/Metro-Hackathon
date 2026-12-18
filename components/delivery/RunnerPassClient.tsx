'use client';

import { useState, useTransition } from 'react';
import {
  CheckCircle2,
  Clock,
  Loader2,
  MapPin,
  PackageCheck,
  Phone,
  Truck,
} from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import type { DeliveryPassView, DeliveryStatus } from '@/lib/contracts';
import { formatIstDateTime } from '@/lib/format';
import { runnerUpdateStatusAction } from '@/server/actions/delivery';

const STATUS_BADGE: Record<DeliveryStatus, { label: string; cls: string }> = {
  assigned: {
    label: 'Ready for pickup',
    cls: 'border-blue-200 bg-blue-50 text-blue-800',
  },
  picked_up: {
    label: 'In transit to plant',
    cls: 'border-amber-200 bg-amber-50 text-amber-800',
  },
  delivered: {
    label: 'Delivered',
    cls: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  },
};

export function RunnerPassClient({
  token,
  initialView,
}: {
  token: string;
  initialView: DeliveryPassView;
}) {
  const [status, setStatus] = useState<DeliveryStatus>(
    initialView.deliveryStatus,
  );
  const [notes, setNotes] = useState(initialView.notes ?? '');
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const badge = STATUS_BADGE[status];

  function handleUpdate(action: 'picked_up' | 'delivered') {
    setError(null);
    startTransition(async () => {
      const res = await runnerUpdateStatusAction({
        token,
        action,
        notes: notes.trim() || undefined,
      });
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setStatus(res.data.status);
    });
  }

  return (
    <div className="animate-panel space-y-4">
      <Card className="py-0">
        <CardContent className="p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-sm font-bold text-ink">
              Delivery Pass · {initialView.ref}
            </span>
            <Badge className={`border ${badge.cls}`}>{badge.label}</Badge>
          </div>

          <div>
            <h1 className="font-display text-xl font-bold text-ink">
              {initialView.part.quantity} ×{' '}
              {initialView.part.manufacturer
                ? `${initialView.part.manufacturer} `
                : ''}
              {initialView.part.partNumber ? (
                <span className="font-mono">{initialView.part.partNumber}</span>
              ) : (
                initialView.part.text
              )}
            </h1>
            {initialView.part.partNumber ? (
              <p className="mt-0.5 text-sm text-muted-foreground">
                {initialView.part.text}
              </p>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              Ready by {formatIstDateTime(initialView.part.readyBy)} IST
            </span>
            <span className="inline-flex items-center gap-1">
              <Truck className="h-3.5 w-3.5" aria-hidden="true" />
              Runner: {initialView.runnerName}
              {initialView.vehicleInfo ? ` (${initialView.vehicleInfo})` : ''}
            </span>
          </div>

          {initialView.part.photoUrl ? (
            <img
              src={initialView.part.photoUrl}
              alt={initialView.part.text}
              width={320}
              height={180}
              className="max-h-44 w-full rounded-lg border border-hairline bg-panel object-contain"
            />
          ) : null}
        </CardContent>
      </Card>

      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Card className="py-0">
          <CardContent className="p-4 space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-link">
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Stop 1 · Pickup</span>
            </div>
            <div className="text-base font-bold text-ink">
              {initialView.pickup.supplierName}
            </div>
            <div className="text-sm text-muted-foreground">
              {initialView.pickup.area}
            </div>
            {initialView.pickup.phoneDigits ? (
              <Button
                size="sm"
                variant="outline"
                nativeButton={false}
                render={
                  <a href={`tel:+91${initialView.pickup.phoneDigits}`} />
                }
              >
                <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Call supplier</span>
              </Button>
            ) : null}
          </CardContent>
        </Card>

        <Card className="py-0">
          <CardContent className="p-4 space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-success-text">
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Stop 2 · Drop-off</span>
            </div>
            <div className="text-base font-bold text-ink">
              {initialView.dropoff.plantName}
            </div>
            <div className="text-sm text-muted-foreground">
              {initialView.dropoff.contactName} · {initialView.dropoff.area}
            </div>
            {initialView.dropoff.phoneDigits ? (
              <Button
                size="sm"
                variant="outline"
                nativeButton={false}
                render={
                  <a href={`tel:+91${initialView.dropoff.phoneDigits}`} />
                }
              >
                <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Call plant contact</span>
              </Button>
            ) : null}
          </CardContent>
        </Card>
      </div>

      {status === 'delivered' ? (
        <Alert className="border-emerald-200 bg-emerald-50 text-emerald-900">
          <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
          <AlertDescription className="font-semibold">
            Delivery completed. Thank you.
          </AlertDescription>
        </Alert>
      ) : (
        <Card className="py-0">
          <CardContent className="p-5 space-y-3">
            <Textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional handover notes (e.g. Left at Gate 2 security)"
            />
            {status === 'assigned' ? (
              <Button
                size="lg"
                disabled={isPending}
                onClick={() => handleUpdate('picked_up')}
                className="min-h-12 w-full text-base"
              >
                {isPending ? (
                  <Loader2
                    className="h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <PackageCheck className="h-5 w-5" aria-hidden="true" />
                )}
                <span>Confirm pickup from supplier</span>
              </Button>
            ) : (
              <Button
                size="lg"
                disabled={isPending}
                onClick={() => handleUpdate('delivered')}
                className="min-h-12 w-full bg-success text-base hover:bg-success/90"
              >
                {isPending ? (
                  <Loader2
                    className="h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                )}
                <span>Confirm delivery to plant</span>
              </Button>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
