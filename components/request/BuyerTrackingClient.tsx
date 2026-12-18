'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
} from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  Share2,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { CopyButton } from '@/components/common/CopyButton';
import { SampleBadge } from '@/components/common/DemoBanner';
import { StatusChip } from '@/components/common/StatusChip';
import { usePoll } from '@/components/common/use-poll';
import type { BuyerOfferCard, BuyerRequestView, Result } from '@/lib/contracts';
import { formatInr, formatIstDateTime, formatIstTime } from '@/lib/format';
import { STRINGS } from '@/lib/strings';
import {
  acceptOfferAction,
  cancelRequestAction,
  markOutcomeAction,
} from '@/server/actions/requests';

const TERMINAL = new Set([
  'CLOSED_FITTED',
  'CLOSED_MISMATCH',
  'NO_SUPPLY',
  'CANCELLED',
]);

const DISTANCE_LABEL: Record<BuyerOfferCard['distanceBucket'], string> = {
  under_5km: 'Under 5 km',
  '5_15km': '5–15 km',
  over_15km: 'Over 15 km',
  unknown: 'Distance pending',
};

const CONDITION_LABEL: Record<BuyerOfferCard['condition'], string> = {
  new_sealed: 'New, sealed',
  new_open: 'New, opened',
  refurbished: 'Refurbished',
};

export function BuyerTrackingClient({
  token,
  initialView,
  initialIsNew,
}: {
  token: string;
  initialView: BuyerRequestView;
  initialIsNew: boolean;
}) {
  const [view, setView] = useState<BuyerRequestView>(initialView);
  const [showSaveLink, setShowSaveLink] = useState(initialIsNew);
  const [lastUpdatedAt, setLastUpdatedAt] = useState(() => new Date().toISOString());
  const [pollFailures, setPollFailures] = useState(0);
  const [banner, setBanner] = useState<string | null>(null);

  const [acceptTarget, setAcceptTarget] = useState<BuyerOfferCard | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [fitNoOpen, setFitNoOpen] = useState(false);
  const [mismatchReason, setMismatchReason] = useState('');
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const lightboxRef = useRef<HTMLDialogElement>(null);

  const [isPending, startTransition] = useTransition();
  const isClient = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const shareUrl = isClient ? `${window.location.origin}/r/${token}` : `/r/${token}`;
  const canShare = isClient && typeof navigator.share === 'function';

  useEffect(() => {
    const el = lightboxRef.current;
    if (!el) return;
    if (lightboxUrl && !el.open) el.showModal();
    if (!lightboxUrl && el.open) el.close();
  }, [lightboxUrl]);

  const pollNow = useCallback(async () => {
    try {
      const res = await fetch('/api/poll/request', {
        headers: {
          'x-request-token': token,
          'If-None-Match': view.etag,
        },
        cache: 'no-store',
      });
      if (res.status === 304) {
        setPollFailures(0);
        setLastUpdatedAt(new Date().toISOString());
        return;
      }
      if (!res.ok) {
        setPollFailures((n) => n + 1);
        return;
      }
      const json = (await res.json()) as Result<BuyerRequestView>;
      if (json.ok) {
        setView(json.data);
        setPollFailures(0);
        setLastUpdatedAt(new Date().toISOString());
      } else {
        setPollFailures((n) => n + 1);
      }
    } catch {
      setPollFailures((n) => n + 1);
    }
  }, [token, view.etag]);

  const isTerminal = TERMINAL.has(view.status);
  const pollInterval =
    pollFailures >= 3 ? Math.min(60000, 10000 * 2 ** (pollFailures - 2)) : 10000;
  usePoll(pollNow, pollInterval, !isTerminal);

  function dismissSaveLink() {
    setShowSaveLink(false);
    const url = new URL(window.location.href);
    url.searchParams.delete('new');
    window.history.replaceState({}, '', url.pathname + url.search);
  }

  const confirmedOffers = useMemo(
    () => view.offers.filter((o) => o.status === 'confirmed'),
    [view.offers],
  );
  const acceptedOfferCard = useMemo(
    () => view.offers.find((o) => o.status === 'accepted'),
    [view.offers],
  );
  const notSelectedOffers = useMemo(
    () => view.offers.filter((o) => o.status === 'not_selected'),
    [view.offers],
  );

  const fastestOfferId = useMemo(() => {
    if (confirmedOffers.length < 2) return null;
    return [...confirmedOffers].sort((a, b) =>
      a.readyBy.localeCompare(b.readyBy),
    )[0]?.id;
  }, [confirmedOffers]);

  const lowestPriceOfferId = useMemo(() => {
    if (confirmedOffers.length < 2) return null;
    return [...confirmedOffers].sort(
      (a, b) => a.unitPriceInr - b.unitPriceInr,
    )[0]?.id;
  }, [confirmedOffers]);

  function runAccept(offer: BuyerOfferCard) {
    setBanner(null);
    startTransition(async () => {
      const res = await acceptOfferAction({ token, offerId: offer.id });
      setAcceptTarget(null);
      if (!res.ok) {
        setBanner(
          res.code === 'conflict'
            ? 'This just changed. Refreshing.'
            : res.message,
        );
      }
      await pollNow();
    });
  }

  function runOutcome(outcome: 'received' | 'fitted' | 'not_fitted') {
    setBanner(null);
    startTransition(async () => {
      const res = await markOutcomeAction(
        outcome === 'not_fitted'
          ? { token, outcome: 'not_fitted', reason: mismatchReason }
          : { token, outcome },
      );
      if (!res.ok) {
        setBanner(res.message);
        return;
      }
      setFitNoOpen(false);
      setMismatchReason('');
      await pollNow();
    });
  }

  function runCancel() {
    setBanner(null);
    startTransition(async () => {
      const res = await cancelRequestAction(token);
      setCancelOpen(false);
      if (!res.ok) {
        setBanner(res.message);
      }
      await pollNow();
    });
  }

  return (
    <div className="animate-panel space-y-4">
      {pollFailures >= 3 ? (
        <div
          role="status"
          className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-900"
        >
          Reconnecting to updates. Retrying automatically...
        </div>
      ) : null}

      {banner ? (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
        >
          {banner}
        </div>
      ) : null}

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="font-mono text-sm font-bold text-slate-900">
              Request {view.ref}
            </span>
            {view.isSample ? <SampleBadge /> : null}
          </div>
          <div data-testid="request-status">
            <StatusChip status={view.status} audience="buyer" />
          </div>
        </div>

        <h1 className="mt-3 text-lg font-bold text-slate-900">
          {view.part.quantity} ×{' '}
          {view.part.manufacturer ? `${view.part.manufacturer} ` : ''}
          {view.part.partNumber ? (
            <span className="font-mono">{view.part.partNumber}</span>
          ) : (
            view.part.text
          )}
        </h1>
        {view.part.partNumber ? (
          <p className="mt-0.5 text-sm text-slate-600">{view.part.text}</p>
        ) : null}
        <p className="mt-2 text-xs font-medium text-slate-500">
          Needed by {formatIstDateTime(view.part.neededBy)} IST
        </p>
      </section>

      {showSaveLink ? (
        <section
          data-testid="request-save-link"
          className="rounded-2xl border border-blue-200 bg-blue-50 p-4 shadow-xs"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-blue-950">
                {STRINGS.buyer.saveLinkTitle}
              </h2>
              <p className="mt-0.5 text-xs text-blue-900">
                {STRINGS.buyer.saveLinkBody}
              </p>
            </div>
            <button
              type="button"
              aria-label="Dismiss save link notice"
              onClick={dismissSaveLink}
              className="rounded-md p-1 text-blue-800 hover:bg-blue-100"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <CopyButton
              text={shareUrl}
              testId="request-copy-link"
              className="border-blue-300"
            />
            {canShare ? (
              <button
                type="button"
                onClick={() =>
                  void navigator.share({
                    title: `Request ${view.ref}`,
                    url: shareUrl,
                  })
                }
                className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-blue-300 bg-white px-4 text-sm font-semibold text-blue-900 hover:bg-blue-100"
              >
                <Share2 className="h-4 w-4" aria-hidden="true" />
                <span>Share</span>
              </button>
            ) : null}
          </div>
        </section>
      ) : null}

      {view.status === 'SOURCING' && view.timeline.some((t) => t.type === 'OUTCOME_MISMATCH') ? (
        <div
          role="status"
          className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm font-medium text-amber-950"
        >
          {STRINGS.buyer.mismatchBanner}
        </div>
      ) : null}

      {view.status === 'NO_SUPPLY' ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm font-medium text-red-900">
          {STRINGS.buyer.noSupply}
        </div>
      ) : null}

      {view.status === 'CANCELLED' ? (
        <div className="rounded-2xl border border-slate-200 bg-slate-100 p-5 text-sm font-medium text-slate-700">
          {STRINGS.buyer.cancelled}
        </div>
      ) : null}

      {view.status === 'CLOSED_FITTED' ? (
        <div className="flex items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-sm font-semibold text-emerald-900">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
          <span>{STRINGS.buyer.fitDone}</span>
        </div>
      ) : null}

      {acceptedOfferCard && view.acceptedOffer ? (
        <section className="space-y-3 rounded-2xl border-2 border-[#1D4ED8] bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-[#1D4ED8]">
              Accepted Offer
            </span>
            <span className="font-mono text-xs font-semibold text-slate-600">
              {acceptedOfferCard.partNumberConfirmed}
            </span>
          </div>
          <div className="text-base font-bold text-slate-900">
            {view.acceptedOffer.supplierName} · {view.acceptedOffer.supplierArea}
          </div>
          <p className="text-sm text-slate-600">
            Our team will message you the pickup details on WhatsApp.
          </p>
          <div className="flex flex-wrap gap-3 text-xs text-slate-700">
            <span>{formatInr(acceptedOfferCard.unitPriceInr)} each</span>
            <span>· Qty {acceptedOfferCard.quantityAvailable}</span>
            <span>· Ready {formatIstDateTime(acceptedOfferCard.readyBy)}</span>
          </div>

          {view.can.markReceived ? (
            <button
              type="button"
              disabled={isPending}
              data-testid="request-received"
              onClick={() => runOutcome('received')}
              className="mt-2 flex min-h-12 w-full items-center justify-center rounded-xl bg-[#1D4ED8] px-4 text-sm font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-50"
            >
              {STRINGS.buyer.received}
            </button>
          ) : null}

          {view.can.reportOutcome ? (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="text-sm font-bold text-slate-900">
                {STRINGS.buyer.fitQuestion}
              </div>
              {!fitNoOpen ? (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    disabled={isPending}
                    data-testid="request-fitted-yes"
                    onClick={() => runOutcome('fitted')}
                    className="min-h-12 rounded-xl bg-[#15803D] px-4 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                  >
                    {STRINGS.buyer.fitYes}
                  </button>
                  <button
                    type="button"
                    disabled={isPending}
                    data-testid="request-fitted-no"
                    onClick={() => setFitNoOpen(true)}
                    className="min-h-12 rounded-xl border border-red-300 bg-white px-4 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                  >
                    {STRINGS.buyer.fitNo}
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  <label
                    htmlFor="mismatch-reason"
                    className="block text-xs font-semibold text-slate-800"
                  >
                    Tell us briefly what was wrong *
                  </label>
                  <textarea
                    id="mismatch-reason"
                    rows={3}
                    value={mismatchReason}
                    onChange={(e) => setMismatchReason(e.target.value)}
                    data-testid="request-reason"
                    className="w-full rounded-lg border border-slate-300 bg-white p-3 text-base text-slate-900"
                    placeholder="e.g. Shaft bore was 20 mm instead of 25 mm"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={isPending || mismatchReason.trim().length < 5}
                      onClick={() => runOutcome('not_fitted')}
                      className="min-h-11 rounded-lg bg-[#B91C1C] px-4 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      Submit mismatch
                    </button>
                    <button
                      type="button"
                      onClick={() => setFitNoOpen(false)}
                      className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700"
                    >
                      Back
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : null}
        </section>
      ) : null}

      {!acceptedOfferCard ? (
        <section className="space-y-3">
          <h2 className="text-sm font-bold text-slate-800">
            Offers ({confirmedOffers.length})
          </h2>

          {confirmedOffers.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-600 shadow-xs">
              {STRINGS.buyer.waiting}
            </div>
          ) : (
            confirmedOffers.map((offer) => {
              const isPartial = offer.quantityAvailable < view.part.quantity;
              const isFastest = offer.id === fastestOfferId;
              const isLowest = offer.id === lowestPriceOfferId;
              const total = offer.unitPriceInr * Math.min(offer.quantityAvailable, view.part.quantity);

              return (
                <article
                  key={offer.id}
                  data-testid="request-offer-card"
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold text-slate-900">
                        {offer.supplierLabel}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        {isFastest ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-[#1D4ED8]">
                            <Sparkles className="h-3 w-3" aria-hidden="true" />
                            Fastest
                          </span>
                        ) : null}
                        {isLowest ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                            <Tag className="h-3 w-3" aria-hidden="true" />
                            Lowest price
                          </span>
                        ) : null}
                        {isPartial ? (
                          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                            Partial: {offer.quantityAvailable} of {view.part.quantity}
                          </span>
                        ) : null}
                        {offer.exactPartMatch === false ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-800">
                            <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                            Code differs
                          </span>
                        ) : null}
                      </div>
                    </div>
                    <span className="rounded-md bg-slate-100 px-2 py-1 font-mono text-xs font-semibold text-slate-800">
                      {offer.partNumberConfirmed}
                    </span>
                  </div>

                  <div className="mt-3 flex items-start gap-3">
                    {offer.photoUrl ? (
                      <button
                        type="button"
                        onClick={() => setLightboxUrl(offer.photoUrl)}
                        className="shrink-0 overflow-hidden rounded-lg border border-slate-200"
                      >
                        <img
                          src={offer.photoUrl}
                          alt={`Offer photo for ${offer.partNumberConfirmed}`}
                          width={76}
                          height={76}
                          loading="lazy"
                          className="h-19 w-19 object-cover"
                        />
                      </button>
                    ) : null}
                    <div className="min-w-0 flex-1 space-y-1 text-sm">
                      <div className="font-bold text-slate-900">
                        {formatInr(offer.unitPriceInr)} each
                        <span className="ml-1.5 font-normal text-slate-500">
                          · Total {formatInr(total)}
                        </span>
                      </div>
                      <div className="text-xs text-slate-600">
                        {CONDITION_LABEL[offer.condition]} · Ready{' '}
                        {formatIstDateTime(offer.readyBy)}
                      </div>
                      <div className="text-xs text-slate-600">
                        {offer.deliveryMode === 'pickup' ? 'Pickup' : 'Delivery'} ·{' '}
                        {DISTANCE_LABEL[offer.distanceBucket]}
                      </div>
                    </div>
                  </div>

                  {view.can.accept ? (
                    <button
                      type="button"
                      disabled={isPending}
                      data-testid="request-accept"
                      onClick={() => setAcceptTarget(offer)}
                      className="mt-4 flex min-h-12 w-full items-center justify-center rounded-xl bg-[#1D4ED8] px-4 text-sm font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-50"
                    >
                      Accept this offer
                    </button>
                  ) : null}
                </article>
              );
            })
          )}
        </section>
      ) : null}

      {notSelectedOffers.length > 0 ? (
        <details className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-600">
          <summary className="cursor-pointer font-semibold text-slate-800">
            Not selected ({notSelectedOffers.length})
          </summary>
          <ul className="mt-2 space-y-1.5">
            {notSelectedOffers.map((o) => (
              <li key={o.id} className="flex justify-between">
                <span>{o.supplierLabel}</span>
                <span>{formatInr(o.unitPriceInr)}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <h2 className="text-sm font-bold text-slate-800">Progress</h2>
        <ol
          data-testid="request-timeline"
          className="mt-3 space-y-2.5 border-l-2 border-slate-200 pl-3.5"
        >
          {view.timeline.map((item, idx) => (
            <li key={`${item.at}-${idx}`} className="text-xs">
              <span className="font-mono text-slate-500">
                {formatIstTime(item.at)}
              </span>
              <span className="ml-2 font-medium text-slate-800">
                {item.label}
              </span>
            </li>
          ))}
        </ol>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs text-slate-500">
        <span>Updated {formatIstTime(lastUpdatedAt)}</span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="request-refresh"
            onClick={() => void pollNow()}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Refresh</span>
          </button>
          {view.can.cancel ? (
            <button
              type="button"
              data-testid="request-cancel"
              onClick={() => setCancelOpen(true)}
              className="inline-flex min-h-10 items-center rounded-lg border border-red-200 bg-white px-3 font-semibold text-red-700 hover:bg-red-50"
            >
              Cancel request
            </button>
          ) : null}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(acceptTarget)}
        title={STRINGS.buyer.acceptTitle}
        body={
          acceptTarget
            ? `${acceptTarget.partNumberConfirmed} · ${formatInr(acceptTarget.unitPriceInr)} each · Ready ${formatIstDateTime(acceptTarget.readyBy)}. ${STRINGS.buyer.acceptBody}`
            : undefined
        }
        confirmLabel="Confirm & accept"
        confirmTestId="request-accept-confirm"
        pending={isPending}
        onConfirm={() => {
          if (acceptTarget) runAccept(acceptTarget);
        }}
        onCancel={() => setAcceptTarget(null)}
      />

      <ConfirmDialog
        open={cancelOpen}
        title="Cancel this request?"
        body="Suppliers will be notified that the request is closed."
        confirmLabel="Cancel request"
        tone="danger"
        pending={isPending}
        onConfirm={runCancel}
        onCancel={() => setCancelOpen(false)}
      />

      <dialog
        ref={lightboxRef}
        aria-label="Offer photo preview"
        onClose={() => setLightboxUrl(null)}
        className="m-auto max-w-[92vw] rounded-2xl border border-slate-200 bg-white p-3 shadow-2xl"
      >
        {lightboxUrl ? (
          <div className="space-y-3">
            <img
              src={lightboxUrl}
              alt="Enlarged offer part"
              className="max-h-[75vh] w-auto rounded-lg object-contain"
            />
            <button
              type="button"
              onClick={() => setLightboxUrl(null)}
              className="min-h-11 w-full rounded-lg bg-slate-900 px-4 text-sm font-semibold text-white"
            >
              Close
            </button>
          </div>
        ) : null}
      </dialog>
    </div>
  );
}
