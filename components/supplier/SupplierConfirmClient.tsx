'use client';

import { useEffect, useState, useTransition } from 'react';
import { CheckCircle2, Clock, Loader2, Moon, XCircle } from 'lucide-react';
import { PhotoPicker } from '@/components/photo/PhotoPicker';
import { VoiceProcurementBar } from '@/components/voice/VoiceProcurementBar';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  OfferResponseSchema,
  type DeliveryMode,
  type SupplierOfferView,
} from '@/lib/contracts';
import { formatIstDateTime, toIstLocalInput } from '@/lib/format';
import { STRINGS } from '@/lib/strings';
import { submitOfferResponseAction } from '@/server/actions/supplier';

function formatCountdown(msRemaining: number): string {
  if (msRemaining <= 0) return 'Expired';
  const totalMin = Math.floor(msRemaining / 60_000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h > 0) return `${h} h ${m} min`;
  return `${m} min`;
}

export function SupplierConfirmClient({
  token,
  initialView,
}: {
  token: string;
  initialView: SupplierOfferView;
}) {
  const [viewState, setViewState] = useState<SupplierOfferView['state']>(
    initialView.state,
  );
  const [showForm, setShowForm] = useState(false);
  const [isPending, startTransition] = useTransition();

  const [condition, setCondition] = useState<'new_sealed' | 'new_open'>(
    initialView.myResponse?.condition === 'new_open' ? 'new_open' : 'new_sealed',
  );
  const [partNumberConfirmed, setPartNumberConfirmed] = useState(
    initialView.myResponse?.partNumberConfirmed ??
      initialView.part.partNumber ??
      '',
  );
  const [quantityAvailable, setQuantityAvailable] = useState(
    String(
      initialView.myResponse?.quantityAvailable ?? initialView.part.quantity,
    ),
  );
  const [unitPriceInr, setUnitPriceInr] = useState(
    initialView.myResponse?.unitPriceInr !== undefined
      ? String(initialView.myResponse.unitPriceInr)
      : '',
  );
  const [emergencySurchargeInr, setEmergencySurchargeInr] = useState(
    initialView.myResponse?.emergencySurchargeInr !== undefined
      ? String(initialView.myResponse.emergencySurchargeInr)
      : '',
  );
  const [deliveryMode, setDeliveryMode] = useState<DeliveryMode>(
    initialView.myResponse?.deliveryMode ?? 'pickup',
  );
  const [readyByLocal, setReadyByLocal] = useState(() =>
    initialView.myResponse?.readyBy
      ? toIstLocalInput(initialView.myResponse.readyBy)
      : toIstLocalInput(Date.now() + 2 * 60 * 60_000),
  );
  const [photoState, setPhotoState] = useState<{
    path?: string;
    busy: boolean;
    error?: string;
  }>({
    path: initialView.myResponse?.photoPath,
    busy: false,
  });
  const [notes, setNotes] = useState(initialView.myResponse?.notes ?? '');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const [clockOffset] = useState(
    () => Date.parse(initialView.serverTime) - Date.now(),
  );
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  const remainingMs = Date.parse(initialView.expiresAt) - (nowMs + clockOffset);
  const isExpired = remainingMs <= 0 || viewState === 'expired';

  if (isExpired) {
    return (
      <Card className="py-0 text-center">
        <CardContent className="p-6">
          <h1 className="font-display text-2xl font-bold text-ink">
            {STRINGS.supplier.expiredTitle}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {STRINGS.supplier.expiredBody}
          </p>
        </CardContent>
      </Card>
    );
  }

  function handleDecline() {
    setErrorMsg(null);
    startTransition(async () => {
      const res = await submitOfferResponseAction({
        token,
        idempotencyKey: crypto.randomUUID(),
        decision: 'decline',
      });
      if (!res.ok) {
        setErrorMsg(res.message);
        return;
      }
      setViewState('declined');
      setShowForm(false);
    });
  }

  function handleSubmitHave(e: React.FormEvent) {
    e.preventDefault();
    if (photoState.busy) return;
    setErrorMsg(null);

    const payload = {
      token,
      idempotencyKey: crypto.randomUUID(),
      decision: 'have' as const,
      condition,
      partNumberConfirmed,
      quantityAvailable,
      unitPriceInr,
      ...(emergencySurchargeInr.trim()
        ? { emergencySurchargeInr }
        : {}),
      deliveryMode,
      readyByLocal,
      photoPath: photoState.path ?? '',
      notes: notes || undefined,
    };

    const parsed = OfferResponseSchema.safeParse(payload);
    if (!parsed.success) {
      const errs: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path.map(String).join('.') || '_form';
        if (!errs[key]) errs[key] = issue.message;
      }
      setFieldErrors(errs);
      return;
    }

    setFieldErrors({});
    startTransition(async () => {
      const res = await submitOfferResponseAction(parsed.data);
      if (!res.ok) {
        if (res.fieldErrors) setFieldErrors(res.fieldErrors);
        setErrorMsg(res.message);
        return;
      }
      setViewState('submitted');
      setShowForm(false);
    });
  }

  const qtyNum = Number(quantityAvailable);

  return (
    <div className="animate-panel grid items-start gap-5 lg:grid-cols-2">
      <Card data-testid="supplier-part" className="py-0">
        <CardContent className="p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold uppercase tracking-[.17em] text-link">
              {initialView.ref}
            </p>
          </div>

          <h1 className="mt-2 font-display text-2xl font-bold tracking-tight text-ink">
            {initialView.part.isEmergency
              ? 'NightShift Emergency part request'
              : 'Urgent part request'}
          </h1>
          {initialView.part.isEmergency ? (
            <div className="mt-2 flex items-center gap-2 rounded-lg border border-indigo-300 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-950">
              <Moon className="h-4 w-4 text-indigo-700 shrink-0" />
              <span>
                NIGHTSHIFT EMERGENCY
                {initialView.part.emergencyPriority
                  ? ` (${initialView.part.emergencyPriority.toUpperCase()})`
                  : ''}
                {' '}— Confirm actual live stock, unit price, and any emergency
                surcharge.
              </span>
            </div>
          ) : null}

          <p className="mt-2 text-base font-semibold break-words text-ink">
            {initialView.part.quantity} ×{' '}
            {initialView.part.manufacturer
              ? `${initialView.part.manufacturer} `
              : ''}
            {initialView.part.partNumber ? (
              <span className="font-mono">{initialView.part.partNumber}</span>
            ) : (
              initialView.part.text
            )}
          </p>
          {initialView.part.partNumber ? (
            <p className="mt-1 text-sm break-words text-muted-foreground">
              {initialView.part.text}
            </p>
          ) : null}

          <p className="mt-2 flex items-center gap-2 text-sm text-muted-foreground">
            <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Needed by {formatIstDateTime(initialView.part.neededBy)} IST
            </span>
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            Area: {initialView.part.buyerArea}
          </p>

          {initialView.part.photoUrl ? (
            <img
              src={initialView.part.photoUrl}
              alt={initialView.part.text}
              width={320}
              height={180}
              loading="lazy"
              className="mt-4 max-h-48 w-full rounded-lg border border-hairline bg-hover object-contain"
            />
          ) : null}

          <p
            data-testid="supplier-countdown"
            className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900"
          >
            Please reply within {formatCountdown(remainingMs)}
          </p>
        </CardContent>
      </Card>

      <VoiceProcurementBar
        mode="supplier"
        onParsed={(parsed) => {
          setErrorMsg(null);
          if (parsed.decision === 'decline') {
            setShowForm(false);
            if (parsed.notes) setNotes(parsed.notes);
            return;
          }
          setShowForm(true);
          if (parsed.condition) setCondition(parsed.condition);
          if (parsed.quantityAvailable) {
            setQuantityAvailable(String(parsed.quantityAvailable));
          }
          if (parsed.unitPriceInr !== undefined) {
            setUnitPriceInr(String(parsed.unitPriceInr));
          }
          if (parsed.deliveryMode) setDeliveryMode(parsed.deliveryMode);
          if (parsed.readyByLocal) setReadyByLocal(parsed.readyByLocal);
          if (parsed.partNumberConfirmed) {
            setPartNumberConfirmed(parsed.partNumberConfirmed);
          }
          if (parsed.notes) setNotes(parsed.notes);
          setFieldErrors({});
        }}
      />

      <Card className="py-0">
        <CardContent className="p-5 sm:p-6 space-y-4">
          {errorMsg ? (
            <Alert variant="destructive">
              <AlertDescription className="text-on-signal">
                {errorMsg}
              </AlertDescription>
            </Alert>
          ) : null}

          {viewState === 'submitted' && !showForm ? (
            <div className="space-y-4">
              <CheckCircle2
                className="h-6 w-6 text-success-text"
                aria-hidden="true"
              />
              <h2 className="font-display text-xl font-bold text-ink">
                {STRINGS.supplier.thanks}
              </h2>
              <Button
                type="button"
                variant="outline"
                data-testid="supplier-edit"
                onClick={() => setShowForm(true)}
                className="w-full"
              >
                Edit my reply
              </Button>
            </div>
          ) : null}

          {viewState === 'declined' && !showForm ? (
            <div className="space-y-4">
              <XCircle
                className="h-6 w-6 text-muted-foreground"
                aria-hidden="true"
              />
              <h2 className="font-display text-xl font-bold text-ink">
                {STRINGS.supplier.declinedThanks}
              </h2>
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowForm(true)}
                className="w-full"
              >
                Change my mind
              </Button>
            </div>
          ) : null}

          {viewState === 'open' && !showForm ? (
            <div className="grid gap-3">
              <Button
                type="button"
                size="lg"
                data-testid="supplier-have"
                onClick={() => setShowForm(true)}
                className="min-h-14 w-full text-base"
              >
                {STRINGS.supplier.have}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="lg"
                disabled={isPending}
                data-testid="supplier-decline"
                onClick={handleDecline}
                className="min-h-14 w-full text-base"
              >
                {STRINGS.supplier.decline}
              </Button>
            </div>
          ) : null}

          {showForm ? (
            <form onSubmit={handleSubmitHave} noValidate className="space-y-4">
              <h2 className="font-display text-xl font-bold text-ink">
                Confirm available stock
              </h2>

              <fieldset className="space-y-1.5">
                <legend className="text-sm font-semibold text-ink">
                  Condition *
                </legend>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      ['new_sealed', 'New, sealed', 'supplier-condition-sealed'],
                      ['new_open', 'New, opened', 'supplier-condition-open'],
                    ] as const
                  ).map(([val, lbl, tid]) => (
                    <label
                      key={val}
                      className={`flex min-h-11 cursor-pointer items-center justify-center rounded-lg border text-sm font-semibold transition-colors ${
                        condition === val
                          ? 'border-brand bg-selected text-brand'
                          : 'border-line bg-raised text-muted-foreground hover:bg-hover'
                      }`}
                    >
                      <input
                        type="radio"
                        name="condition"
                        value={val}
                        checked={condition === val}
                        onChange={() => setCondition(val)}
                        data-testid={tid}
                        className="visually-hidden"
                      />
                      <span>{lbl}</span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <div className="space-y-1.5">
                <Label htmlFor="partNumberConfirmed">
                  Part number printed on the item *
                </Label>
                <Input
                  id="partNumberConfirmed"
                  type="text"
                  required
                  value={partNumberConfirmed}
                  onChange={(e) => setPartNumberConfirmed(e.target.value)}
                  data-testid="supplier-part-number"
                  className="font-mono"
                />
                {fieldErrors.partNumberConfirmed ? (
                  <p className="text-xs text-danger-text">
                    {fieldErrors.partNumberConfirmed}
                  </p>
                ) : null}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="quantityAvailable">Qty available *</Label>
                  <Input
                    id="quantityAvailable"
                    type="text"
                    inputMode="numeric"
                    required
                    value={quantityAvailable}
                    onChange={(e) => setQuantityAvailable(e.target.value)}
                    data-testid="supplier-qty"
                  />
                  {Number.isFinite(qtyNum) &&
                  qtyNum > 0 &&
                  qtyNum < initialView.part.quantity ? (
                    <p className="text-xs text-ink bg-signal-yellow/40 px-2 py-1">
                      Buyer asked for {initialView.part.quantity}. Offering{' '}
                      {qtyNum}.
                    </p>
                  ) : null}
                  {fieldErrors.quantityAvailable ? (
                    <p className="text-xs text-danger-text">
                      {fieldErrors.quantityAvailable}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="unitPriceInr">Price / piece (Rs) *</Label>
                  <Input
                    id="unitPriceInr"
                    type="text"
                    inputMode="decimal"
                    required
                    value={unitPriceInr}
                    onChange={(e) => setUnitPriceInr(e.target.value)}
                    data-testid="supplier-price"
                  />
                  {fieldErrors.unitPriceInr ? (
                    <p className="text-xs text-danger-text">
                      {fieldErrors.unitPriceInr}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="emergencySurchargeInr">
                  Emergency surcharge (Rs, optional)
                </Label>
                <Input
                  id="emergencySurchargeInr"
                  type="text"
                  inputMode="decimal"
                  value={emergencySurchargeInr}
                  onChange={(e) => setEmergencySurchargeInr(e.target.value)}
                  placeholder="e.g. 500"
                  data-testid="supplier-emergency-surcharge"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="readyByLocal">Ready by (IST) *</Label>
                <Input
                  id="readyByLocal"
                  type="datetime-local"
                  required
                  value={readyByLocal}
                  onChange={(e) => setReadyByLocal(e.target.value)}
                  data-testid="supplier-ready-by"
                  className="font-mono"
                />
                {fieldErrors.readyByLocal ? (
                  <p className="text-xs text-danger-text">
                    {fieldErrors.readyByLocal}
                  </p>
                ) : null}
              </div>

              <fieldset className="space-y-1.5">
                <legend className="text-sm font-semibold text-ink">
                  Handover *
                </legend>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      ['pickup', 'Hold for pickup', 'supplier-delivery-pickup'],
                      ['delivery', 'I can deliver', 'supplier-delivery-deliver'],
                    ] as const
                  ).map(([val, lbl, tid]) => (
                    <label
                      key={val}
                      className={`flex min-h-11 cursor-pointer items-center justify-center rounded-lg border text-sm font-semibold transition-colors ${
                        deliveryMode === val
                          ? 'border-brand bg-selected text-brand'
                          : 'border-line bg-raised text-muted-foreground hover:bg-hover'
                      }`}
                    >
                      <input
                        type="radio"
                        name="deliveryMode"
                        value={val}
                        checked={deliveryMode === val}
                        onChange={() => setDeliveryMode(val)}
                        data-testid={tid}
                        className="visually-hidden"
                      />
                      <span>{lbl}</span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <PhotoPicker
                kind="offer"
                token={token}
                label="Photo of the actual item and label *"
                hint={STRINGS.supplier.photoHint}
                initialUrl={initialView.myResponse?.photoUrl}
                initialPath={initialView.myResponse?.photoPath}
                testId="supplier-photo-input"
                onStateChange={setPhotoState}
              />
              {fieldErrors.photoPath ? (
                <p className="text-xs font-medium text-danger-text">
                  Add a photo of the actual item
                </p>
              ) : null}

              <div className="space-y-1.5">
                <Label htmlFor="notes">Notes (optional)</Label>
                <Textarea
                  id="notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  data-testid="supplier-notes"
                />
              </div>

              <div className="space-y-2">
                <Button
                  type="submit"
                  size="lg"
                  disabled={isPending || photoState.busy}
                  data-testid="supplier-submit"
                  className="w-full"
                >
                  {isPending ? (
                    <>
                      <Loader2
                        className="h-4 w-4 animate-spin"
                        aria-hidden="true"
                      />
                      <span>Sending...</span>
                    </>
                  ) : (
                    <span>Send confirmation</span>
                  )}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowForm(false)}
                  className="w-full"
                >
                  Go back
                </Button>
              </div>
            </form>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
