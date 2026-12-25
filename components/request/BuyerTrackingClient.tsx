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
  TrendingDown,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { CopyButton } from '@/components/common/CopyButton';
import { SampleBadge } from '@/components/common/DemoBanner';
import { StatusChip } from '@/components/common/StatusChip';
import { usePoll } from '@/components/common/use-poll';
import { DowntimeComparisonPanel } from '@/components/request/DowntimeComparisonPanel';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import type { BuyerOfferCard, BuyerRequestView, Result } from '@/lib/contracts';
import {
  DEFAULT_DOWNTIME_ASSUMPTIONS,
  evaluateOffersWithDowntime,
  formatDurationShort,
  type DowntimeAssumptions,
} from '@/lib/downtime-economics';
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
  const [downtimeAssumptions, setDowntimeAssumptions] =
    useState<DowntimeAssumptions>(DEFAULT_DOWNTIME_ASSUMPTIONS);
  const [offerSort, setOfferSort] = useState<'economic' | 'fastest' | 'price'>(
    'economic',
  );
  const [nowMs] = useState(() => Date.now());

  const [isPending, startTransition] = useTransition();
  const isClient = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const shareUrl = isClient ? `${window.location.origin}/r/${token}` : `/r/${token}`;
  const canShare = isClient && typeof navigator.share === 'function';

  useEffect(() => {
    try {
      const key = 'msp_recent_requests';
      const existing = JSON.parse(localStorage.getItem(key) ?? '[]');
      const list = Array.isArray(existing) ? existing : [];
      const next = [
        {
          ref: view.ref,
          partText: view.part.text,
          url: `/r/${token}`,
          savedAt: new Date().toISOString(),
        },
        ...list.filter((x: { ref?: string }) => x?.ref !== view.ref),
      ].slice(0, 8);
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  }, [view.ref, view.part.text, token]);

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

  const downtimeComparison = useMemo(
    () =>
      evaluateOffersWithDowntime(
        confirmedOffers.map((o) => ({
          id: o.id,
          label: o.supplierLabel,
          unitPriceInr: o.unitPriceInr,
          quantityAvailable: o.quantityAvailable,
          requiredQuantity: view.part.quantity,
          readyBy: o.readyBy,
          deliveryMode: o.deliveryMode,
          distanceBucket: o.distanceBucket,
          condition: o.condition,
          exactPartMatch: o.exactPartMatch,
        })),
        downtimeAssumptions,
        nowMs,
      ),
    [confirmedOffers, view.part.quantity, downtimeAssumptions, nowMs],
  );

  const downtimeById = useMemo(
    () => new Map(downtimeComparison.offers.map((e) => [e.id, e])),
    [downtimeComparison.offers],
  );

  const sortedConfirmedOffers = useMemo(() => {
    const list = [...confirmedOffers];
    if (offerSort === 'fastest') {
      return list.sort((a, b) => a.readyBy.localeCompare(b.readyBy));
    }
    if (offerSort === 'price') {
      return list.sort((a, b) => a.unitPriceInr - b.unitPriceInr);
    }
    return list.sort((a, b) => {
      const ea = downtimeById.get(a.id)?.effectiveTotalCostInr ?? Number.MAX_SAFE_INTEGER;
      const eb = downtimeById.get(b.id)?.effectiveTotalCostInr ?? Number.MAX_SAFE_INTEGER;
      return ea - eb;
    });
  }, [confirmedOffers, offerSort, downtimeById]);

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
        <Alert variant="destructive">
          <AlertDescription className="text-on-signal">{banner}</AlertDescription>
        </Alert>
      ) : null}

      <Card className="py-0">
        <CardContent className="p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="font-display text-2xl font-bold tracking-tight text-ink">
              Request {view.ref}
            </h1>
            <div className="flex items-center gap-2">
              {view.isSample ? <SampleBadge /> : null}
              <StatusChip
                status={view.status}
                audience="buyer"
                testId="request-status"
              />
            </div>
          </div>

          <p className="mt-3 text-base font-semibold break-words text-ink">
            {view.part.quantity} ×{' '}
            {view.part.manufacturer ? `${view.part.manufacturer} ` : ''}
            {view.part.partNumber ? (
              <span className="font-mono">{view.part.partNumber}</span>
            ) : (
              view.part.text
            )}
          </p>
          {view.part.partNumber ? (
            <p className="mt-1 text-sm break-words text-muted-foreground">
              {view.part.text}
            </p>
          ) : null}
          <p className="mt-2 text-sm text-muted-foreground">
            Needed by {formatIstDateTime(view.part.neededBy)} IST
          </p>
        </CardContent>
      </Card>

      {showSaveLink ? (
        <Card
          data-testid="request-save-link"
          className="border-line bg-selected py-0"
        >
          <CardContent className="p-5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-display text-xl font-bold text-ink">
                  {STRINGS.buyer.saveLinkTitle}
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {STRINGS.buyer.saveLinkBody}
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                aria-label="Dismiss save link notice"
                onClick={dismissSaveLink}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <CopyButton text={shareUrl} testId="request-copy-link" />
              {canShare ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    void navigator.share({
                      title: `Request ${view.ref}`,
                      url: shareUrl,
                    })
                  }
                >
                  <Share2 className="h-4 w-4" aria-hidden="true" />
                  <span>Share</span>
                </Button>
              ) : null}
            </div>
          </CardContent>
        </Card>
      ) : null}

      {view.status === 'SOURCING' &&
      view.timeline.some((t) => t.type === 'OUTCOME_MISMATCH') ? (
        <Alert>
          <AlertDescription>{STRINGS.buyer.mismatchBanner}</AlertDescription>
        </Alert>
      ) : null}

      {view.status === 'NO_SUPPLY' ? (
        <Alert variant="destructive">
          <AlertDescription className="text-on-signal">
            {STRINGS.buyer.noSupply}
          </AlertDescription>
        </Alert>
      ) : null}

      {view.status === 'CANCELLED' ? (
        <Alert>
          <AlertDescription>{STRINGS.buyer.cancelled}</AlertDescription>
        </Alert>
      ) : null}

      {view.status === 'CLOSED_FITTED' ? (
        <Alert className="border-success bg-success text-on-signal">
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          <AlertDescription className="font-semibold text-on-signal">
            {STRINGS.buyer.fitDone}
          </AlertDescription>
        </Alert>
      ) : null}

      {acceptedOfferCard && view.acceptedOffer ? (
        <Card className="border-2 border-brand py-0">
          <CardContent className="space-y-3 p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-[.17em] text-link">
                Accepted Offer
              </span>
              <span className="font-mono text-xs font-semibold text-muted-foreground">
                {acceptedOfferCard.partNumberConfirmed}
              </span>
            </div>
            <div className="text-base font-bold text-ink">
              {view.acceptedOffer.supplierName} ·{' '}
              {view.acceptedOffer.supplierArea}
            </div>
            <p className="text-sm text-muted-foreground">
              Our team will message you the pickup details on WhatsApp.
            </p>
            <div className="flex flex-wrap gap-3 text-xs text-ink">
              <span className="font-semibold">
                {formatInr(acceptedOfferCard.unitPriceInr)} each
              </span>
              <span>· Qty {acceptedOfferCard.quantityAvailable}</span>
              <span>
                · Ready {formatIstDateTime(acceptedOfferCard.readyBy)}
              </span>
            </div>

            {view.can.markReceived ? (
              <Button
                type="button"
                size="lg"
                disabled={isPending}
                data-testid="request-received"
                onClick={() => runOutcome('received')}
                className="w-full"
              >
                {STRINGS.buyer.received}
              </Button>
            ) : null}

            {view.can.reportOutcome ? (
              <div className="space-y-3 rounded-lg border border-hairline bg-panel p-4">
                <div className="font-display text-lg font-bold text-ink">
                  {STRINGS.buyer.fitQuestion}
                </div>
                {!fitNoOpen ? (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      disabled={isPending}
                      data-testid="request-fitted-yes"
                      onClick={() => runOutcome('fitted')}
                    >
                      {STRINGS.buyer.fitYes}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={isPending}
                      data-testid="request-fitted-no"
                      onClick={() => setFitNoOpen(true)}
                      className="text-danger-text"
                    >
                      {STRINGS.buyer.fitNo}
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <Label htmlFor="mismatch-reason">
                      Tell us briefly what was wrong *
                    </Label>
                    <Textarea
                      id="mismatch-reason"
                      rows={3}
                      value={mismatchReason}
                      onChange={(e) => setMismatchReason(e.target.value)}
                      data-testid="request-reason"
                      placeholder="e.g. Shaft bore was 20 mm instead of 25 mm"
                    />
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="destructive"
                        disabled={isPending || mismatchReason.trim().length < 5}
                        onClick={() => runOutcome('not_fitted')}
                      >
                        Submit mismatch
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setFitNoOpen(false)}
                      >
                        Back
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {!acceptedOfferCard ? (
        <section className="space-y-4">
          {confirmedOffers.length > 0 ? (
            <DowntimeComparisonPanel
              assumptions={downtimeAssumptions}
              onAssumptionsChange={setDowntimeAssumptions}
              comparison={downtimeComparison}
            />
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-xl font-bold text-ink">
              Offers ({confirmedOffers.length})
            </h2>
            {confirmedOffers.length >= 2 ? (
              <div className="flex items-center gap-1.5 text-xs">
                <span className="text-muted-foreground">Sort:</span>
                {(
                  [
                    ['economic', 'Lowest total cost'],
                    ['fastest', 'Fastest ready'],
                    ['price', 'Lowest part price'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setOfferSort(key)}
                    className={`rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors ${
                      offerSort === key
                        ? 'border-brand bg-selected text-brand'
                        : 'border-hairline bg-raised text-muted-foreground hover:text-ink'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          {confirmedOffers.length === 0 ? (
            <Card className="py-0">
              <CardContent className="p-5 text-sm text-muted-foreground">
                {STRINGS.buyer.waiting}
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {sortedConfirmedOffers.map((offer) => {
                const isPartial =
                  offer.quantityAvailable < view.part.quantity;
                const isFastest = offer.id === fastestOfferId;
                const isLowest = offer.id === lowestPriceOfferId;
                const econ = downtimeById.get(offer.id);
                const total =
                  offer.unitPriceInr *
                  Math.min(offer.quantityAvailable, view.part.quantity);

                return (
                  <Card
                    key={offer.id}
                    data-testid="request-offer-card"
                    className={`py-0 ${
                      econ?.isEconomicallyBest && confirmedOffers.length >= 2
                        ? 'border-emerald-300 ring-1 ring-emerald-200'
                        : ''
                    }`}
                  >
                    <CardContent className="flex h-full flex-col justify-between p-4">
                      <div>
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <h3 className="font-semibold text-ink">
                              {offer.supplierLabel}
                            </h3>
                            <div className="mt-1 flex flex-wrap gap-1.5">
                              {econ?.isEconomicallyBest &&
                              confirmedOffers.length >= 2 ? (
                                <Badge className="border-emerald-300 bg-emerald-100 text-emerald-900">
                                  <TrendingDown
                                    className="h-3 w-3"
                                    aria-hidden="true"
                                  />
                                  Economically best
                                </Badge>
                              ) : null}
                              {isFastest ? (
                                <Badge variant="secondary">
                                  <Sparkles
                                    className="h-3 w-3"
                                    aria-hidden="true"
                                  />
                                  Fastest
                                </Badge>
                              ) : null}
                              {isLowest ? (
                                <Badge variant="secondary">
                                  <Tag
                                    className="h-3 w-3"
                                    aria-hidden="true"
                                  />
                                  Lowest price
                                </Badge>
                              ) : null}
                              {isPartial ? (
                                <Badge className="border-amber-300 bg-amber-50 text-amber-800">
                                  Partial: {offer.quantityAvailable} of{' '}
                                  {view.part.quantity}
                                </Badge>
                              ) : null}
                              {offer.exactPartMatch === false ? (
                                <Badge variant="destructive">
                                  <AlertTriangle
                                    className="h-3 w-3"
                                    aria-hidden="true"
                                  />
                                  Code differs
                                </Badge>
                              ) : null}
                            </div>
                          </div>
                          <span className="rounded-md border border-hairline bg-panel px-2 py-0.5 font-mono text-xs font-semibold text-ink">
                            {offer.partNumberConfirmed}
                          </span>
                        </div>

                        <div className="mt-3 flex items-start gap-3">
                          {offer.photoUrl ? (
                            <button
                              type="button"
                              onClick={() => setLightboxUrl(offer.photoUrl)}
                              className="shrink-0 overflow-hidden rounded-lg border border-hairline bg-hover"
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
                            <div className="font-semibold text-ink">
                              {formatInr(offer.unitPriceInr)} each
                              <span className="ml-1.5 font-normal text-muted-foreground">
                                · Total {formatInr(total)}
                              </span>
                            </div>
                            <div className="text-xs text-muted-foreground">
                              {CONDITION_LABEL[offer.condition]} · Ready{' '}
                              {formatIstDateTime(offer.readyBy)}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              {offer.deliveryMode === 'pickup'
                                ? 'Pickup'
                                : 'Delivery'}{' '}
                              · {DISTANCE_LABEL[offer.distanceBucket]}
                            </div>
                            {econ ? (
                              <div className="mt-1.5 rounded-md border border-hairline bg-panel px-2 py-1 text-[11px] text-ink">
                                Est. breakdown cost:{' '}
                                <strong className="font-mono">
                                  {formatInr(econ.effectiveTotalCostInr)}
                                </strong>{' '}
                                <span className="text-muted-foreground">
                                  ({formatDurationShort(econ.totalRestoreMinutes)} to restart)
                                </span>
                              </div>
                            ) : null}
                          </div>
                        </div>
                      </div>

                      {view.can.accept ? (
                        <Button
                          type="button"
                          disabled={isPending}
                          data-testid="request-accept"
                          onClick={() => setAcceptTarget(offer)}
                          className="mt-4 w-full"
                        >
                          Accept this offer
                        </Button>
                      ) : null}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </section>
      ) : null}

      {notSelectedOffers.length > 0 ? (
        <details className="rounded-xl border border-hairline bg-raised p-4 text-xs text-muted-foreground shadow-xs">
          <summary className="cursor-pointer font-semibold text-ink">
            Not selected ({notSelectedOffers.length})
          </summary>
          <ul className="mt-2 space-y-1.5">
            {notSelectedOffers.map((o) => (
              <li key={o.id} className="flex justify-between">
                <span>{o.supplierLabel}</span>
                <span className="font-mono">{formatInr(o.unitPriceInr)}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      <Card className="py-0">
        <CardContent className="p-5">
          <h2 className="font-display text-xl font-bold text-ink">Progress</h2>
          <ol data-testid="request-timeline" className="mt-4 space-y-0">
            {view.timeline.map((item, idx) => (
              <li
                key={`${item.at}-${idx}`}
                className="relative flex gap-3 pb-4 last:pb-0"
              >
                {idx < view.timeline.length - 1 ? (
                  <span className="absolute top-3 bottom-0 left-[5px] w-px bg-line" />
                ) : null}
                <span className="relative z-10 mt-1.5 size-3 shrink-0 rounded-full border-2 border-raised bg-brand ring-1 ring-line" />
                <div className="min-w-0">
                  <p className="break-words text-sm font-medium text-ink">
                    {item.label}
                  </p>
                  <p className="mt-0.5 font-mono text-xs text-muted-foreground">
                    {formatIstTime(item.at)} IST
                  </p>
                </div>
              </li>
            ))}
          </ol>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-xs text-muted-foreground">
            <span>Updated {formatIstTime(lastUpdatedAt)} IST</span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="request-refresh"
                onClick={() => void pollNow()}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Refresh</span>
              </Button>
              {view.can.cancel ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-testid="request-cancel"
                  onClick={() => setCancelOpen(true)}
                  className="text-danger-text"
                >
                  Cancel request
                </Button>
              ) : null}
            </div>
          </div>
        </CardContent>
      </Card>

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
