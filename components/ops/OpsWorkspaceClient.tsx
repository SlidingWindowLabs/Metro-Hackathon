'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ExternalLink,
  MessageCircle,
  Plus,
  RefreshCw,
  TrendingDown,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { CopyButton } from '@/components/common/CopyButton';
import { SampleBadge } from '@/components/common/DemoBanner';

import { OfferStatusChip, StatusChip } from '@/components/common/StatusChip';
import { OpsShell } from '@/components/common/OpsShell';
import { NightShiftPanel } from '@/components/ops/NightShiftPanel';
import { RelayBrainPanel } from '@/components/ops/RelayBrainPanel';
import { PhotoPicker } from '@/components/photo/PhotoPicker';
import type {
  CreatedOfferLink,
  DeliveryMode,
  DistanceBucket,
  NightShiftView,
  OpsOfferRow,
  OpsRequestDetail,
  RelayBrainView,
  RequestStatus,
} from '@/lib/contracts';
import {
  DEFAULT_DOWNTIME_ASSUMPTIONS,
  evaluateOffersWithDowntime,
} from '@/lib/downtime-economics';
import { formatInr, formatIstDateTime, formatIstTime, toIstLocalInput } from '@/lib/format';
import { STRINGS } from '@/lib/strings';
import { createClient } from '@/lib/supabase/client';
import {
  buildOfferReadyMessage,
  buildPickupDetailsMessage,
  waLink,
} from '@/lib/whatsapp';
import {
  createOffersAction,
  enterManualOfferAction,
  logEventAction,
  reissueLinkAction,
  revokeLinkAction,
  setOfferStatusAction,
  setRequestSampleAction,
  setRequestStatusAction,
  updateOfferMetaAction,
} from '@/server/actions/operator';

export function OpsWorkspaceClient({
  email,
  detail,
  initialRelayBrain = null,
  initialNightShift = null,
}: {
  email?: string;
  detail: OpsRequestDetail;
  initialRelayBrain?: RelayBrainView | null;
  initialNightShift?: NightShiftView | null;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [liveState, setLiveState] = useState<'live' | 'disconnected' | 'connecting'>('connecting');
  const [toast, setToast] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [supSearch, setSupSearch] = useState('');
  const [selectedSups, setSelectedSups] = useState<string[]>([]);
  const [createdLinks, setCreatedLinks] = useState<CreatedOfferLink[]>([]);
  const [editedWaText, setEditedWaText] = useState<Record<string, string>>({});
  const [sentLinks, setSentLinks] = useState<Record<string, boolean>>({});

  const [reissuedBuyerUrl, setReissuedBuyerUrl] = useState<string | null>(null);
  const [reissueBuyerConfirm, setReissueBuyerConfirm] = useState(false);
  const [revokeBuyerConfirm, setRevokeBuyerConfirm] = useState(false);
  const [pendingStatus, setPendingStatus] = useState<RequestStatus | null>(null);

  const [noteText, setNoteText] = useState('');
  const [timelineFilter, setTimelineFilter] = useState<'all' | 'notes'>('all');

  const [manualOfferTarget, setManualOfferTarget] = useState<OpsOfferRow | null>(null);
  const manualDialogRef = useRef<HTMLDialogElement>(null);
  const [mSource, setMSource] = useState<'phone' | 'whatsapp' | 'in_person'>('phone');
  const [mCondition, setMCondition] = useState<'new_sealed' | 'new_open'>('new_sealed');
  const [mPartNo, setMPartNo] = useState(detail.part.partNumber ?? '');
  const [mQty, setMQty] = useState(String(detail.part.quantity));
  const [mPrice, setMPrice] = useState('');
  const [mMode, setMMode] = useState<DeliveryMode>('pickup');
  const [mDistance, setMDistance] = useState<DistanceBucket>('under_5km');
  const [mReadyBy, setMReadyBy] = useState(() =>
    toIstLocalInput(Date.now() + 2 * 60 * 60_000),
  );
  const [mPhoto, setMPhoto] = useState<{ path?: string; busy: boolean }>({
    busy: false,
  });

  const isClosed =
    detail.status === 'CLOSED_FITTED' ||
    detail.status === 'CLOSED_MISMATCH' ||
    detail.status === 'CANCELLED' ||
    detail.status === 'NO_SUPPLY';

  useEffect(() => {
    const el = manualDialogRef.current;
    if (!el) return;
    if (manualOfferTarget && !el.open) el.showModal();
    if (!manualOfferTarget && el.open) el.close();
  }, [manualOfferTarget]);

  useEffect(() => {
    const supabase = createClient();
    let timer: ReturnType<typeof setTimeout> | null = null;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let active = true;

    async function connect() {
      try {
        await supabase.realtime.setAuth();
        if (!active) return;
        channel = supabase
          .channel('ops:queue', { config: { private: true } })
          .on('broadcast', { event: 'change' }, (msg) => {
            const p = (msg?.payload ?? {}) as { id?: string; request_id?: string };
            if (p.request_id === detail.id || p.id === detail.id) {
              if (timer) clearTimeout(timer);
              timer = setTimeout(() => {
                setToast('Request updated');
                router.refresh();
                setTimeout(() => setToast(null), 3500);
              }, 400);
            }
          })
          .subscribe((s) => {
            if (!active) return;
            if (s === 'SUBSCRIBED') setLiveState('live');
            else if (s === 'CLOSED' || s === 'CHANNEL_ERROR') setLiveState('disconnected');
          });
      } catch {
        if (active) setLiveState('disconnected');
      }
    }

    void connect();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [detail.id, router]);

  const existingOfferSupplierIds = useMemo(
    () => new Set(detail.offers.map((o) => o.supplierId)),
    [detail.offers],
  );

  const [nowMs] = useState(() => Date.now());
  const opsDowntimeComparison = useMemo(() => {
    const confirmed = detail.offers.filter(
      (o) =>
        (o.status === 'confirmed' || o.status === 'accepted') &&
        o.unitPriceInr !== undefined &&
        o.readyBy !== undefined &&
        o.deliveryMode !== undefined &&
        o.condition !== undefined &&
        o.quantityAvailable !== undefined,
    );
    return evaluateOffersWithDowntime(
      confirmed.map((o) => ({
        id: o.id,
        label: o.supplierName,
        unitPriceInr: o.unitPriceInr!,
        emergencySurchargeInr: o.emergencySurchargeInr ?? 0,
        quantityAvailable: o.quantityAvailable!,
        requiredQuantity: detail.part.quantity,
        readyBy: o.readyBy!,
        deliveryMode: o.deliveryMode!,
        distanceBucket: o.distanceBucket,
        condition: o.condition!,
        exactPartMatch: o.exactPartMatch,
      })),
      {
        ...DEFAULT_DOWNTIME_ASSUMPTIONS,
        downtimeCostPerHourInr:
          detail.part.estimatedDowntimeCostInr ??
          DEFAULT_DOWNTIME_ASSUMPTIONS.downtimeCostPerHourInr,
      },
      nowMs,
    );
  }, [detail.offers, detail.part.estimatedDowntimeCostInr, detail.part.quantity, nowMs]);

  const filteredSuppliers = useMemo(() => {
    const q = supSearch.trim().toLowerCase();
    return detail.suppliers.filter((s) => {
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.area.toLowerCase().includes(q) ||
        s.categories.some((c) => c.toLowerCase().includes(q)) ||
        s.brands.some((b) => b.toLowerCase().includes(q))
      );
    });
  }, [detail.suppliers, supSearch]);

  function toggleSupplier(id: string) {
    setSelectedSups((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 5) {
        setErrorMsg('You can send to 5 suppliers at a time.');
        return prev;
      }
      setErrorMsg(null);
      return [...prev, id];
    });
  }

  function suggestTop5() {
    const rank = (m?: string) => (m === 'both' ? 3 : m === 'category' || m === 'brand' ? 2 : 1);
    const eligible = detail.suppliers
      .filter((s) => !existingOfferSupplierIds.has(s.id))
      .sort((a, b) => {
        const diff = rank(b.matchHint) - rank(a.matchHint);
        if (diff !== 0) return diff;
        return (a.avgResponseMin ?? 9999) - (b.avgResponseMin ?? 9999);
      })
      .slice(0, 5)
      .map((s) => s.id);
    setSelectedSups(eligible);
  }

  function handleInitiateNightShiftOutreach(supplierIds: string[]) {
    if (supplierIds.length === 0) return;
    setErrorMsg(null);
    startTransition(async () => {
      const res = await createOffersAction({
        requestId: detail.id,
        supplierIds: supplierIds.slice(0, 5),
      });
      if (!res.ok) {
        setErrorMsg(res.message);
        return;
      }
      setCreatedLinks(res.data);
      setSelectedSups([]);
      setToast(
        `NightShift emergency outreach created for ${res.data.length} supplier${res.data.length === 1 ? '' : 's'}.`,
      );
      setTimeout(() => setToast(null), 4000);
      router.refresh();
    });
  }

  function handleCreateLinks() {
    if (selectedSups.length === 0) return;
    setErrorMsg(null);
    startTransition(async () => {
      const res = await createOffersAction({
        requestId: detail.id,
        supplierIds: selectedSups,
      });
      if (!res.ok) {
        setErrorMsg(res.message);
        return;
      }
      setCreatedLinks(res.data);
      setSelectedSups([]);
      router.refresh();
    });
  }

  function handleAddNote(e: React.FormEvent) {
    e.preventDefault();
    if (!noteText.trim()) return;
    startTransition(async () => {
      const res = await logEventAction({
        requestId: detail.id,
        type: 'MANUAL_NOTE',
        text: noteText.trim(),
      });
      if (!res.ok) {
        setErrorMsg(res.message);
        return;
      }
      setNoteText('');
      router.refresh();
    });
  }

  function handleStatusApply(to: RequestStatus) {
    if (to === 'CANCELLED' || to === 'NO_SUPPLY') {
      setPendingStatus(to);
      return;
    }
    startTransition(async () => {
      const res = await setRequestStatusAction({
        requestId: detail.id,
        toStatus: to,
      });
      if (!res.ok) setErrorMsg(res.message);
      else router.refresh();
    });
  }

  function handlePhysicalCheck(matches: boolean) {
    const acc = detail.offers.find((o) => o.status === 'accepted');
    if (!acc) return;
    startTransition(async () => {
      const res = await logEventAction({
        requestId: detail.id,
        offerId: acc.id,
        type: 'PHYSICAL_CHECK',
        matches,
      });
      if (!res.ok) setErrorMsg(res.message);
      else router.refresh();
    });
  }

  function handleManualSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!manualOfferTarget || mPhoto.busy || !mPhoto.path) return;
    startTransition(async () => {
      const res = await enterManualOfferAction({
        offerId: manualOfferTarget.id,
        source: mSource,
        distanceBucket: mDistance,
        condition: mCondition,
        partNumberConfirmed: mPartNo,
        quantityAvailable: Number(mQty),
        unitPriceInr: Number(mPrice),
        deliveryMode: mMode,
        readyByLocal: mReadyBy,
        photoPath: mPhoto.path!,
      });
      if (!res.ok) {
        setErrorMsg(res.message);
        return;
      }
      setManualOfferTarget(null);
      router.refresh();
    });
  }

  const confirmedOffer = detail.offers.find(
    (o) => o.status === 'confirmed' || o.status === 'accepted',
  );
  const visibleTimeline =
    timelineFilter === 'notes'
      ? detail.timeline.filter((t) => t.type === 'MANUAL_NOTE')
      : detail.timeline;

  return (
    <OpsShell email={email} liveState={liveState}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href="/ops"
              className="inline-flex min-h-9 items-center gap-1 border border-hairline bg-raised px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Queue</span>
            </Link>
            <h1 className="font-mono text-xl font-extrabold text-slate-900">
              {detail.ref}
            </h1>
            <div data-testid="detail-status">
              <StatusChip status={detail.status} audience="operator" />
            </div>
            {detail.isSample ? <SampleBadge /> : null}
          </div>

          <label className="inline-flex min-h-9 cursor-pointer items-center gap-2 border border-hairline bg-raised px-3 text-xs font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={detail.isSample}
              disabled={isPending}
              onChange={(e) =>
                startTransition(async () => {
                  await setRequestSampleAction({
                    requestId: detail.id,
                    isSample: e.target.checked,
                  });
                  router.refresh();
                })
              }
              className="h-4 w-4 accent-brand"
            />
            <span>Mark as simulated</span>
          </label>
        </div>

        {toast ? (
          <div
            role="status"
            className="border border-hairline bg-selected px-4 py-2.5 text-xs font-semibold text-blue-900"
          >
            {toast}
          </div>
        ) : null}

        {errorMsg ? (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
          >
            {errorMsg}
          </div>
        ) : null}

        {isClosed ? (
          <div className="rounded-lg border border-slate-300 bg-slate-100 px-4 py-2.5 text-xs font-semibold text-slate-700">
            This request is closed. Workspace is read-only except notes.
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left Column: Request & Buyer */}
          <section className="space-y-4 lg:col-span-3">
            <div className="rounded-xl border border-hairline bg-raised p-4 shadow-xs">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Request
              </h2>
              <div className="mt-2 text-base font-bold text-slate-900">
                {detail.part.quantity} × {detail.part.manufacturer ?? ''}{' '}
                <span className="font-mono">{detail.part.partNumber ?? ''}</span>
              </div>
              <p className="mt-1 text-sm text-slate-600">{detail.part.text}</p>
              <p className="mt-2 text-xs font-medium text-slate-500">
                Needed by {formatIstDateTime(detail.part.neededBy)}
              </p>

              {detail.part.photoUrl ? (
                <img
                  src={detail.part.photoUrl}
                  alt={detail.part.text}
                  width={240}
                  height={160}
                  className="mt-3 max-h-44 w-full border border-hairline object-cover"
                />
              ) : null}

              <hr className="my-4 border-slate-100" />

              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Buyer
              </h3>
              <div className="mt-1.5 text-sm font-bold text-slate-900">
                {detail.buyer.plantName}
              </div>
              <div className="text-xs text-slate-600">
                {detail.buyer.contactName} · {detail.buyer.area}
              </div>
              {detail.baselineMinutes !== undefined ? (
                <div className="mt-1 text-xs text-slate-500">
                  Usual time: {detail.baselineMinutes} min
                </div>
              ) : null}
              {detail.mismatchCount > 0 ? (
                <div className="mt-2 inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-800">
                  <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                  <span>Mismatches: {detail.mismatchCount}</span>
                </div>
              ) : null}

              <a
                href={waLink(
                  detail.buyer.phoneDigits,
                  `Update on request ${detail.ref} (${detail.part.text})`,
                )}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="detail-message-buyer"
                className="mt-3 flex min-h-10 w-full items-center justify-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
              >
                <MessageCircle className="h-4 w-4" aria-hidden="true" />
                <span>Message buyer</span>
              </a>
            </div>

            <div className="rounded-xl border border-hairline bg-raised p-4 shadow-xs space-y-2.5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Buyer link
              </h2>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  data-testid="detail-reissue-buyer"
                  onClick={() => setReissueBuyerConfirm(true)}
                  className="min-h-9 rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Reissue link
                </button>
                <button
                  type="button"
                  onClick={() => setRevokeBuyerConfirm(true)}
                  className="min-h-9 rounded-lg border border-red-200 px-3 text-xs font-semibold text-red-700 hover:bg-red-50"
                >
                  Revoke
                </button>
              </div>
              {reissuedBuyerUrl ? (
                <div className="space-y-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs">
                  <div className="font-semibold text-blue-950">
                    New buyer link (shown once):
                  </div>
                  <div className="break-all font-mono text-[11px] text-blue-900">
                    {reissuedBuyerUrl}
                  </div>
                  <CopyButton text={reissuedBuyerUrl} className="w-full" />
                </div>
              ) : null}
            </div>
          </section>

          {/* Center Column: Sourcing & Offers */}
          <section className="space-y-4 lg:col-span-6">
            <NightShiftPanel
              requestId={detail.id}
              isEmergency={Boolean(detail.part.isEmergency)}
              emergencyPriority={detail.part.emergencyPriority}
              initialView={initialNightShift}
              selectedSupplierIds={selectedSups}
              onToggleSupplier={toggleSupplier}
              onInitiateOutreach={handleInitiateNightShiftOutreach}
              onContinueNormalSourcing={() => {
                setToast(
                  'Showing all registered suppliers in the standard shortlist below.',
                );
                setTimeout(() => setToast(null), 3500);
              }}
              disabled={isClosed || isPending}
            />

            <RelayBrainPanel
              requestId={detail.id}
              initialView={initialRelayBrain}
              isClosed={isClosed}
              onUseSelectedSuppliers={(ids) => {
                setSelectedSups(ids.filter((id) => !existingOfferSupplierIds.has(id)));
                setToast(
                  `${ids.length} recommended supplier${ids.length === 1 ? '' : 's'} loaded into shortlist below.`,
                );
                setTimeout(() => setToast(null), 3500);
              }}
            />

            {!isClosed ? (
              <div className="rounded-xl border border-hairline bg-raised p-4 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-slate-900">
                    Suppliers (pick up to 5)
                  </h2>
                  <button
                    type="button"
                    onClick={suggestTop5}
                    className="text-xs font-semibold text-link hover:underline"
                  >
                    Suggest top 5
                  </button>
                </div>

                <input
                  type="search"
                  value={supSearch}
                  onChange={(e) => setSupSearch(e.target.value)}
                  data-testid="detail-supplier-search"
                  placeholder="Search supplier, area, category or brand"
                  className="mt-2.5 min-h-10 w-full border border-hairline bg-panel px-3 text-sm"
                />

                <ul className="mt-3 max-h-56 divide-y divide-slate-100 overflow-y-auto border border-hairline">
                  {filteredSuppliers.map((s) => {
                    const alreadySent = existingOfferSupplierIds.has(s.id);
                    const checked = selectedSups.includes(s.id);
                    return (
                      <li key={s.id}>
                        <label
                          className={`flex cursor-pointer items-center justify-between gap-3 px-3 py-2.5 text-sm ${
                            alreadySent ? 'bg-slate-50 opacity-55' : 'hover:bg-blue-50/40'
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <input
                              type="checkbox"
                              disabled={alreadySent}
                              checked={checked}
                              data-testid="detail-supplier-option"
                              onChange={() => toggleSupplier(s.id)}
                              className="h-4 w-4 accent-brand"
                            />
                            <div>
                              <div className="font-semibold text-slate-900">
                                {s.name}{' '}
                                {s.isSample ? <SampleBadge /> : null}
                              </div>
                              <div className="text-xs text-slate-500">
                                {s.area} · {s.type.replace('_', ' ')}
                                {s.avgResponseMin !== undefined
                                  ? ` · ~${Math.round(s.avgResponseMin)}m avg`
                                  : ''}
                              </div>
                            </div>
                          </div>
                          {s.matchHint ? (
                            <span className="rounded-full bg-blue-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-link">
                              {s.matchHint}
                            </span>
                          ) : null}
                        </label>
                      </li>
                    );
                  })}
                </ul>

                <button
                  type="button"
                  disabled={isPending || selectedSups.length === 0}
                  data-testid="detail-create-links"
                  onClick={handleCreateLinks}
                  className="mt-3 flex min-h-11 w-full items-center justify-center rounded-lg bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
                >
                  Create links ({selectedSups.length})
                </button>
              </div>
            ) : null}

            {createdLinks.length > 0 ? (
              <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
                <p className="text-xs font-semibold text-amber-950">
                  {STRINGS.ops.linksOnce}
                </p>
                {createdLinks.map((lnk) => {
                  const defaultMsg = decodeURIComponent(
                    lnk.waUrl.split('?text=')[1] ?? '',
                  );
                  const msgText = editedWaText[lnk.offerId] ?? defaultMsg;
                  const digits = lnk.waUrl.match(/wa\.me\/(\d+)/)?.[1] ?? '';
                  const finalWa = waLink(digits, msgText);

                  return (
                    <div
                      key={lnk.offerId}
                      data-testid="detail-link-card"
                      className="space-y-2 rounded-lg border border-hairline bg-raised p-3"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-bold text-slate-900">
                          {lnk.supplierName}
                        </span>
                        <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                          <input
                            type="checkbox"
                            checked={Boolean(sentLinks[lnk.offerId])}
                            onChange={(e) =>
                              setSentLinks((p) => ({
                                ...p,
                                [lnk.offerId]: e.target.checked,
                              }))
                            }
                          />
                          <span>Mark sent</span>
                        </label>
                      </div>
                      <textarea
                        rows={2}
                        value={msgText}
                        onChange={(e) =>
                          setEditedWaText((p) => ({
                            ...p,
                            [lnk.offerId]: e.target.value,
                          }))
                        }
                        className="w-full rounded-lg border border-slate-200 p-2 text-xs text-slate-800"
                      />
                      <div className="flex flex-wrap gap-2">
                        <a
                          href={finalWa}
                          target="_blank"
                          rel="noopener noreferrer"
                          data-testid="detail-open-whatsapp"
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#15803D] px-3 text-xs font-semibold text-white hover:bg-emerald-800"
                        >
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Open WhatsApp</span>
                        </a>
                        <CopyButton
                          text={lnk.supplierUrl}
                          testId="detail-copy-link"
                          className="min-h-9 px-3 text-xs"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : null}

            {/* Offers Table */}
            <div className="rounded-xl border border-hairline bg-raised p-4 shadow-xs">
              <h2 className="text-sm font-bold text-slate-900">
                Offers ({detail.offers.length})
              </h2>
              {opsDowntimeComparison.offers.length >= 2 &&
              opsDowntimeComparison.bestEconomicOffer ? (
                <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-950">
                  <TrendingDown
                    className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"
                    aria-hidden="true"
                  />
                  <div>
                    <div className="font-semibold">
                      Downtime Intelligence (at ₹15,000/hr):{' '}
                      {opsDowntimeComparison.headline}
                    </div>
                    <div className="mt-0.5 text-[11px] text-emerald-900">
                      {opsDowntimeComparison.bestEconomicOffer.explanation}
                    </div>
                  </div>
                </div>
              ) : null}
              {detail.offers.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500">
                  No suppliers contacted yet.
                </p>
              ) : (
                <div className="mt-3 space-y-3">
                  {detail.offers.map((o) => (
                    <div
                      key={o.id}
                      data-testid="detail-offer-row"
                      className="border border-hairline p-3 text-sm"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-bold text-slate-900">
                            {o.supplierName}
                          </span>
                          <span className="ml-2 font-mono text-xs text-slate-500">
                            Sent {formatIstTime(o.requestedAt)}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          {o.exactPartMatch === false ? (
                            <span className="rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-800">
                              Code differs
                            </span>
                          ) : null}
                          <OfferStatusChip status={o.status} />
                        </div>
                      </div>

                      {o.unitPriceInr !== undefined ? (
                        <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-700">
                          {o.photoUrl ? (
                            <img
                              src={o.photoUrl}
                              alt={`Offer from ${o.supplierName}`}
                              width={48}
                              height={48}
                              className="h-12 w-12 rounded-md border border-slate-200 object-cover"
                            />
                          ) : null}
                          <div>
                            <div className="font-semibold">
                              {formatInr(o.unitPriceInr)} × {o.quantityAvailable} ·{' '}
                              <span className="font-mono">
                                {o.partNumberConfirmed}
                              </span>
                            </div>
                            <div className="text-slate-500">
                              Ready {o.readyBy ? formatIstDateTime(o.readyBy) : ''} ·{' '}
                              {o.deliveryMode}
                            </div>
                          </div>
                        </div>
                      ) : null}

                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <select
                          aria-label={`Distance for ${o.supplierName}`}
                          data-testid="detail-distance"
                          value={o.distanceBucket}
                          onChange={(e) =>
                            startTransition(async () => {
                              await updateOfferMetaAction({
                                offerId: o.id,
                                distanceBucket: e.target.value as DistanceBucket,
                              });
                              router.refresh();
                            })
                          }
                          className="min-h-8 rounded-md border border-slate-300 bg-white px-2 text-xs font-medium"
                        >
                          <option value="unknown">Distance: Unknown</option>
                          <option value="under_5km">Under 5 km</option>
                          <option value="5_15km">5–15 km</option>
                          <option value="over_15km">Over 15 km</option>
                        </select>

                        {!isClosed &&
                        (o.status === 'requested' ||
                          o.status === 'confirmed' ||
                          o.status === 'declined' ||
                          o.status === 'no_reply') ? (
                          <>
                            <button
                              type="button"
                              data-testid="detail-manual-offer"
                              onClick={() => setManualOfferTarget(o)}
                              className="min-h-8 rounded-md border border-slate-300 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              Enter manual offer
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                startTransition(async () => {
                                  const res = await reissueLinkAction({
                                    kind: 'offer',
                                    id: o.id,
                                  });
                                  if (res.ok) {
                                    setToast(`Reissued link for ${o.supplierName}: ${res.data.url}`);
                                  }
                                  router.refresh();
                                })
                              }
                              className="inline-flex min-h-8 items-center gap-1 rounded-md border border-slate-300 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              <RefreshCw className="h-3 w-3" aria-hidden="true" />
                              <span>Reissue</span>
                            </button>
                          </>
                        ) : null}

                        {!isClosed && o.status === 'requested' ? (
                          <button
                            type="button"
                            onClick={() =>
                              startTransition(async () => {
                                await setOfferStatusAction({
                                  offerId: o.id,
                                  toStatus: 'no_reply',
                                });
                                router.refresh();
                              })
                            }
                            className="min-h-8 rounded-md border border-amber-200 px-2.5 text-xs font-semibold text-amber-800 hover:bg-amber-50"
                          >
                            No reply
                          </button>
                        ) : null}

                        {!isClosed &&
                        (o.status === 'requested' || o.status === 'confirmed') ? (
                          <button
                            type="button"
                            onClick={() =>
                              startTransition(async () => {
                                await setOfferStatusAction({
                                  offerId: o.id,
                                  toStatus: 'withdrawn',
                                });
                                router.refresh();
                              })
                            }
                            className="min-h-8 rounded-md border border-red-200 px-2.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                          >
                            Withdraw
                          </button>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Right Column: Timeline, Status & Checks */}
          <section className="space-y-4 lg:col-span-3">
            <div className="rounded-xl border border-hairline bg-raised p-4 shadow-xs space-y-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Status & Actions
              </h2>
              <select
                aria-label="Set request status"
                data-testid="detail-status-select"
                value=""
                disabled={isPending || detail.allowedNext.length === 0}
                onChange={(e) => {
                  if (e.target.value) {
                    handleStatusApply(e.target.value as RequestStatus);
                  }
                }}
                className="min-h-10 w-full border border-hairline bg-raised px-3 text-xs font-semibold text-slate-800"
              >
                <option value="">Set status...</option>
                {detail.allowedNext.map((st) => (
                  <option key={st} value={st}>
                    Move to {st}
                  </option>
                ))}
              </select>

              {(detail.status === 'READY' || detail.status === 'RECEIVED') ? (
                <div className="space-y-2 rounded-lg border border-hairline bg-panel p-3">
                  <div className="text-xs font-bold text-slate-800">
                    Physical check on pickup
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      data-testid="detail-check-match"
                      onClick={() => handlePhysicalCheck(true)}
                      className="min-h-9 rounded-lg bg-[#15803D] px-2 text-xs font-semibold text-white"
                    >
                      <Check className="mr-1 inline h-3.5 w-3.5" aria-hidden="true" />
                      Matches
                    </button>
                    <button
                      type="button"
                      data-testid="detail-check-nomatch"
                      onClick={() => handlePhysicalCheck(false)}
                      className="min-h-9 rounded-lg border border-red-300 bg-white px-2 text-xs font-semibold text-red-700"
                    >
                      Does not
                    </button>
                  </div>
                </div>
              ) : null}

              {confirmedOffer ? (
                <div className="space-y-2 border-t border-slate-100 pt-3">
                  <div className="text-xs font-bold text-slate-700">
                    Buyer templates
                  </div>
                  <a
                    href={waLink(
                      detail.buyer.phoneDigits,
                      buildOfferReadyMessage({
                        partLabel: detail.part.text,
                        priceInr: confirmedOffer.unitPriceInr ?? 0,
                        readyBy: confirmedOffer.readyBy
                          ? formatIstDateTime(confirmedOffer.readyBy)
                          : 'today',
                        buyerUrl: reissuedBuyerUrl ?? undefined,
                      }),
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block rounded-lg border border-slate-300 px-3 py-2 text-center text-xs font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    Send Offer Ready WhatsApp
                  </a>
                  {detail.status === 'ACCEPTED' || detail.status === 'READY' ? (
                    <a
                      href={waLink(
                        detail.buyer.phoneDigits,
                        buildPickupDetailsMessage({
                          supplierName: confirmedOffer.supplierName,
                          supplierArea: confirmedOffer.supplierArea ?? 'Pune MIDC',
                          readyBy: confirmedOffer.readyBy
                            ? formatIstDateTime(confirmedOffer.readyBy)
                            : 'today',
                        }),
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block rounded-lg border border-slate-300 px-3 py-2 text-center text-xs font-semibold text-slate-800 hover:bg-slate-50"
                    >
                      Send Pickup Details WhatsApp
                    </a>
                  ) : null}
                </div>
              ) : null}
            </div>

            <div className="rounded-xl border border-hairline bg-raised p-4 shadow-xs">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Timeline
                </h2>
                <div className="flex gap-1 text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setTimelineFilter('all')}
                    className={`rounded px-2 py-0.5 ${
                      timelineFilter === 'all'
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600'
                    }`}
                  >
                    All
                  </button>
                  <button
                    type="button"
                    onClick={() => setTimelineFilter('notes')}
                    className={`rounded px-2 py-0.5 ${
                      timelineFilter === 'notes'
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600'
                    }`}
                  >
                    Notes
                  </button>
                </div>
              </div>

              <form onSubmit={handleAddNote} className="mt-3 flex gap-1.5">
                <input
                  type="text"
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                  placeholder="Add note..."
                  className="min-h-9 flex-1 rounded-lg border border-slate-300 px-2.5 text-xs"
                />
                <button
                  type="submit"
                  disabled={isPending || !noteText.trim()}
                  className="inline-flex min-h-9 items-center rounded-lg bg-slate-900 px-2.5 text-xs font-semibold text-white disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </form>

              <ol
                data-testid="detail-timeline"
                className="mt-3 space-y-2.5 border-l-2 border-slate-200 pl-3"
              >
                {visibleTimeline.map((t, i) => (
                  <li key={`${t.at}-${i}`} className="text-xs">
                    <div className="font-mono text-[10px] text-slate-400">
                      {formatIstTime(t.at)} · {t.actor}
                    </div>
                    <div className="text-slate-800">{t.label}</div>
                  </li>
                ))}
              </ol>
            </div>
          </section>
        </div>
      </div>

      {/* Confirm dialogs */}
      <ConfirmDialog
        open={reissueBuyerConfirm}
        title="Reissue buyer link?"
        body="The old buyer tracking link will stop working immediately."
        confirmLabel="Reissue link"
        pending={isPending}
        onConfirm={() =>
          startTransition(async () => {
            const res = await reissueLinkAction({
              kind: 'request',
              id: detail.id,
            });
            setReissueBuyerConfirm(false);
            if (res.ok) setReissuedBuyerUrl(res.data.url);
            else setErrorMsg(res.message);
          })
        }
        onCancel={() => setReissueBuyerConfirm(false)}
      />

      <ConfirmDialog
        open={revokeBuyerConfirm}
        title="Revoke buyer link?"
        body="The buyer tracking link will stop working immediately."
        confirmLabel="Revoke link"
        tone="danger"
        pending={isPending}
        onConfirm={() =>
          startTransition(async () => {
            await revokeLinkAction({ kind: 'request', id: detail.id });
            setRevokeBuyerConfirm(false);
            router.refresh();
          })
        }
        onCancel={() => setRevokeBuyerConfirm(false)}
      />

      <ConfirmDialog
        open={Boolean(pendingStatus)}
        title={`Set status to ${pendingStatus ?? ''}?`}
        body="This will update the request state and notify the buyer view."
        confirmLabel="Confirm"
        tone="danger"
        pending={isPending}
        onConfirm={() => {
          const target = pendingStatus;
          setPendingStatus(null);
          if (!target) return;
          startTransition(async () => {
            const res = await setRequestStatusAction({
              requestId: detail.id,
              toStatus: target,
            });
            if (!res.ok) setErrorMsg(res.message);
            else router.refresh();
          });
        }}
        onCancel={() => setPendingStatus(null)}
      />

      {/* Manual Offer Dialog */}
      <dialog
        ref={manualDialogRef}
        aria-labelledby="manual-offer-title"
        onClose={() => setManualOfferTarget(null)}
        className="m-auto w-[min(94vw,30rem)] border border-hairline bg-raised p-6 text-slate-900 shadow-2xl"
      >
        <h1 id="manual-offer-title" className="text-lg font-bold">
          Manual offer · {manualOfferTarget?.supplierName}
        </h1>
        <form onSubmit={handleManualSubmit} className="mt-4 space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="m-source" className="block text-xs font-semibold">
                Source
              </label>
              <select
                id="m-source"
                value={mSource}
                onChange={(e) =>
                  setMSource(e.target.value as 'phone' | 'whatsapp' | 'in_person')
                }
                className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-2.5 text-sm"
              >
                <option value="phone">Phone</option>
                <option value="whatsapp">WhatsApp</option>
                <option value="in_person">In person</option>
              </select>
            </div>
            <div>
              <label htmlFor="m-dist" className="block text-xs font-semibold">
                Distance
              </label>
              <select
                id="m-dist"
                value={mDistance}
                onChange={(e) => setMDistance(e.target.value as DistanceBucket)}
                className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-2.5 text-sm"
              >
                <option value="under_5km">Under 5 km</option>
                <option value="5_15km">5–15 km</option>
                <option value="over_15km">Over 15 km</option>
                <option value="unknown">Unknown</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="m-cond" className="block text-xs font-semibold">
                Condition
              </label>
              <select
                id="m-cond"
                value={mCondition}
                onChange={(e) =>
                  setMCondition(e.target.value as 'new_sealed' | 'new_open')
                }
                className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-2.5 text-sm"
              >
                <option value="new_sealed">New, sealed</option>
                <option value="new_open">New, opened</option>
              </select>
            </div>
            <div>
              <label htmlFor="m-pn" className="block text-xs font-semibold">
                Part number *
              </label>
              <input
                id="m-pn"
                required
                value={mPartNo}
                onChange={(e) => setMPartNo(e.target.value)}
                className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="m-qty" className="block text-xs font-semibold">
                Quantity *
              </label>
              <input
                id="m-qty"
                type="number"
                min={1}
                required
                value={mQty}
                onChange={(e) => setMQty(e.target.value)}
                className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="m-price" className="block text-xs font-semibold">
                Unit price (Rs) *
              </label>
              <input
                id="m-price"
                type="number"
                step="0.01"
                min={1}
                required
                value={mPrice}
                onChange={(e) => setMPrice(e.target.value)}
                className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="m-mode" className="block text-xs font-semibold">
                Handover
              </label>
              <select
                id="m-mode"
                value={mMode}
                onChange={(e) => setMMode(e.target.value as DeliveryMode)}
                className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-2.5 text-sm"
              >
                <option value="pickup">Pickup</option>
                <option value="delivery">Delivery</option>
              </select>
            </div>
            <div>
              <label htmlFor="m-ready" className="block text-xs font-semibold">
                Ready by (IST) *
              </label>
              <input
                id="m-ready"
                type="datetime-local"
                required
                value={mReadyBy}
                onChange={(e) => setMReadyBy(e.target.value)}
                className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-2 text-sm"
              />
            </div>
          </div>

          {manualOfferTarget ? (
            <PhotoPicker
              kind="ops"
              offerId={manualOfferTarget.id}
              label="Item photo *"
              onStateChange={(st) => setMPhoto({ path: st.path, busy: st.busy })}
            />
          ) : null}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setManualOfferTarget(null)}
              className="min-h-10 rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPending || mPhoto.busy || !mPhoto.path}
              className="min-h-10 rounded-lg bg-brand px-4 text-sm font-semibold text-white disabled:opacity-50"
            >
              Save offer
            </button>
          </div>
        </form>
      </dialog>
    </OpsShell>
  );
}
