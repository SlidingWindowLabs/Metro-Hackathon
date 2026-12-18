'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import { CheckCircle2, Clock, Loader2, XCircle } from 'lucide-react';
import { PhotoPicker } from '@/components/photo/PhotoPicker';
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
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <h1 className="text-xl font-bold text-slate-900">
          {STRINGS.supplier.expiredTitle}
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          {STRINGS.supplier.expiredBody}
        </p>
      </div>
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

  const inputCls =
    'min-h-12 w-full rounded-lg border border-slate-300 bg-white px-3.5 text-base text-slate-900 focus:border-[#1D4ED8] focus:outline-none';
  const qtyNum = Number(quantityAvailable);

  return (
    <div className="animate-panel space-y-4">
      <section
        data-testid="supplier-part"
        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-[#1D4ED8]">
            Urgent part request
          </span>
          <span className="font-mono text-xs font-bold text-slate-700">
            {initialView.ref}
          </span>
        </div>

        <h1 className="mt-2 text-lg font-extrabold text-slate-900">
          {initialView.part.manufacturer
            ? `${initialView.part.manufacturer} `
            : ''}
          {initialView.part.partNumber ? (
            <span className="font-mono">{initialView.part.partNumber}</span>
          ) : (
            initialView.part.text
          )}{' '}
          × {initialView.part.quantity}
        </h1>
        {initialView.part.partNumber ? (
          <p className="mt-0.5 text-sm text-slate-600">
            {initialView.part.text}
          </p>
        ) : null}

        {initialView.part.photoUrl ? (
          <img
            src={initialView.part.photoUrl}
            alt={initialView.part.text}
            width={160}
            height={120}
            loading="lazy"
            className="mt-3 max-h-40 w-auto rounded-xl border border-slate-200 object-cover"
          />
        ) : null}

        <div className="mt-3 space-y-1 text-xs text-slate-600">
          <div>
            Needed by {formatIstDateTime(initialView.part.neededBy)} ·{' '}
            {initialView.part.buyerArea}
          </div>
          <div
            data-testid="supplier-countdown"
            className="inline-flex items-center gap-1 font-semibold text-amber-800"
          >
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Please reply within {formatCountdown(remainingMs)}</span>
          </div>
        </div>
      </section>

      {errorMsg ? (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-900"
        >
          {errorMsg}
        </div>
      ) : null}

      {viewState === 'submitted' && !showForm ? (
        <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-950">
          <div className="flex items-center gap-2 font-bold">
            <CheckCircle2 className="h-5 w-5 text-emerald-700" aria-hidden="true" />
            <span>Confirmation sent</span>
          </div>
          <p className="mt-1 text-sm">{STRINGS.supplier.thanks}</p>
          <button
            type="button"
            data-testid="supplier-edit"
            onClick={() => setShowForm(true)}
            className="mt-4 min-h-11 rounded-lg border border-emerald-300 bg-white px-4 text-sm font-semibold text-emerald-900 hover:bg-emerald-100"
          >
            Edit my reply
          </button>
        </section>
      ) : null}

      {viewState === 'declined' && !showForm ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2 font-bold text-slate-900">
            <XCircle className="h-5 w-5 text-slate-500" aria-hidden="true" />
            <span>{STRINGS.supplier.declinedThanks}</span>
          </div>
          <button
            type="button"
            onClick={() => setShowForm(true)}
            className="mt-3 text-sm font-semibold text-[#1D4ED8] hover:underline"
          >
            Change my mind
          </button>
        </section>
      ) : null}

      {(viewState === 'open' || showForm) && !showForm ? (
        <div className="space-y-3">
          <button
            type="button"
            data-testid="supplier-have"
            onClick={() => setShowForm(true)}
            className="flex min-h-14 w-full items-center justify-center rounded-xl bg-[#1D4ED8] px-5 text-base font-bold text-white shadow-xs hover:bg-[#1E40AF]"
          >
            {STRINGS.supplier.have}
          </button>
          <button
            type="button"
            disabled={isPending}
            data-testid="supplier-decline"
            onClick={handleDecline}
            className="flex min-h-14 w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-5 text-base font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
          >
            {STRINGS.supplier.decline}
          </button>
        </div>
      ) : null}

      {showForm ? (
        <form
          onSubmit={handleSubmitHave}
          noValidate
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
        >
          <h2 className="text-base font-bold text-slate-900">
            Confirm available stock
          </h2>

          <fieldset>
            <legend className="text-sm font-semibold text-slate-900">
              Condition *
            </legend>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {(
                [
                  ['new_sealed', 'New, sealed', 'supplier-condition-sealed'],
                  ['new_open', 'New, opened', 'supplier-condition-open'],
                ] as const
              ).map(([val, lbl, tid]) => (
                <label
                  key={val}
                  className={`flex min-h-12 cursor-pointer items-center justify-center rounded-lg border text-sm font-semibold ${
                    condition === val
                      ? 'border-[#1D4ED8] bg-blue-50 text-[#1D4ED8]'
                      : 'border-slate-300 bg-white text-slate-700'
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

          <div>
            <label
              htmlFor="partNumberConfirmed"
              className="block text-sm font-semibold text-slate-900"
            >
              Part number printed on the item *
            </label>
            <input
              id="partNumberConfirmed"
              type="text"
              required
              value={partNumberConfirmed}
              onChange={(e) => setPartNumberConfirmed(e.target.value)}
              data-testid="supplier-part-number"
              className={`${inputCls} mt-1.5 font-mono`}
            />
            {fieldErrors.partNumberConfirmed ? (
              <p className="mt-1 text-xs text-red-700">
                {fieldErrors.partNumberConfirmed}
              </p>
            ) : null}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="quantityAvailable"
                className="block text-sm font-semibold text-slate-900"
              >
                Qty available *
              </label>
              <input
                id="quantityAvailable"
                type="text"
                inputMode="numeric"
                required
                value={quantityAvailable}
                onChange={(e) => setQuantityAvailable(e.target.value)}
                data-testid="supplier-qty"
                className={`${inputCls} mt-1.5`}
              />
              {Number.isFinite(qtyNum) &&
              qtyNum > 0 &&
              qtyNum < initialView.part.quantity ? (
                <p className="mt-1 text-xs text-amber-800">
                  Buyer asked for {initialView.part.quantity}. You are offering{' '}
                  {qtyNum}.
                </p>
              ) : null}
              {fieldErrors.quantityAvailable ? (
                <p className="mt-1 text-xs text-red-700">
                  {fieldErrors.quantityAvailable}
                </p>
              ) : null}
            </div>

            <div>
              <label
                htmlFor="unitPriceInr"
                className="block text-sm font-semibold text-slate-900"
              >
                Price / piece (Rs) *
              </label>
              <input
                id="unitPriceInr"
                type="text"
                inputMode="decimal"
                required
                value={unitPriceInr}
                onChange={(e) => setUnitPriceInr(e.target.value)}
                data-testid="supplier-price"
                className={`${inputCls} mt-1.5`}
              />
              {fieldErrors.unitPriceInr ? (
                <p className="mt-1 text-xs text-red-700">
                  {fieldErrors.unitPriceInr}
                </p>
              ) : null}
            </div>
          </div>

          <div>
            <label
              htmlFor="readyByLocal"
              className="block text-sm font-semibold text-slate-900"
            >
              Ready by (IST) *
            </label>
            <input
              id="readyByLocal"
              type="datetime-local"
              required
              value={readyByLocal}
              onChange={(e) => setReadyByLocal(e.target.value)}
              data-testid="supplier-ready-by"
              className={`${inputCls} mt-1.5`}
            />
            {fieldErrors.readyByLocal ? (
              <p className="mt-1 text-xs text-red-700">
                {fieldErrors.readyByLocal}
              </p>
            ) : null}
          </div>

          <fieldset>
            <legend className="text-sm font-semibold text-slate-900">
              Handover *
            </legend>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {(
                [
                  ['pickup', 'Hold for pickup', 'supplier-delivery-pickup'],
                  ['delivery', 'I can deliver', 'supplier-delivery-deliver'],
                ] as const
              ).map(([val, lbl, tid]) => (
                <label
                  key={val}
                  className={`flex min-h-12 cursor-pointer items-center justify-center rounded-lg border text-sm font-semibold ${
                    deliveryMode === val
                      ? 'border-[#1D4ED8] bg-blue-50 text-[#1D4ED8]'
                      : 'border-slate-300 bg-white text-slate-700'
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
            <p className="text-xs font-medium text-red-700">
              Add a photo of the actual item
            </p>
          ) : null}

          <div>
            <label
              htmlFor="notes"
              className="block text-sm font-semibold text-slate-900"
            >
              Notes (optional)
            </label>
            <textarea
              id="notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              data-testid="supplier-notes"
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white p-3 text-base text-slate-900"
            />
          </div>

          <button
            type="submit"
            disabled={isPending || photoState.busy}
            data-testid="supplier-submit"
            className="flex min-h-13 w-full items-center justify-center gap-2 rounded-xl bg-[#1D4ED8] px-5 text-base font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-50"
          >
            {isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Sending...</span>
              </>
            ) : (
              <span>Send confirmation</span>
            )}
          </button>
        </form>
      ) : null}
    </div>
  );
}
