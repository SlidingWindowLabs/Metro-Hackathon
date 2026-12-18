'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  MapPin,
  Plus,
  Search,
  Sparkles,
} from 'lucide-react';
import { SampleBadge } from '@/components/common/DemoBanner';
import { OpsShell } from '@/components/common/OpsShell';
import { StatusChip } from '@/components/common/StatusChip';
import {
  CATEGORIES,
  type OpsQueueFilters,
  type OpsQueueRow,
  type RequestStatus,
  type Urgency,
} from '@/lib/contracts';
import { formatIstTime, formatRelativeAge } from '@/lib/format';
import { STRINGS } from '@/lib/strings';
import { createClient } from '@/lib/supabase/client';
import { createSupplierAction } from '@/server/actions/suppliers';
import type { OpsActivityItem } from '@/server/views/ops';

const URGENCY_BADGE: Record<Urgency, { label: string; cls: string }> = {
  now: { label: 'NOW', cls: 'border-red-200 bg-red-50 text-red-800' },
  today: { label: 'TODAY', cls: 'border-amber-200 bg-amber-50 text-amber-800' },
  this_week: {
    label: 'WEEK',
    cls: 'border-slate-200 bg-slate-100 text-slate-700',
  },
};

const CLUSTERS = [
  { name: 'Talawade', x: 75, y: 65 },
  { name: 'Chakan', x: 295, y: 46 },
  { name: 'Moshi', x: 185, y: 52 },
  { name: 'Bhosari', x: 225, y: 112 },
  { name: 'Pimpri-Chinchwad', x: 128, y: 124 },
  { name: 'Hinjewadi', x: 64, y: 148 },
];

export function OpsQueueClient({
  email,
  initialRows,
  initialActivity,
  initialFilters,
}: {
  email?: string;
  initialRows: OpsQueueRow[];
  initialActivity: OpsActivityItem[];
  initialFilters: OpsQueueFilters;
}) {
  const router = useRouter();
  const [liveState, setLiveState] = useState<
    'live' | 'disconnected' | 'connecting'
  >('connecting');
  const [search, setSearch] = useState(initialFilters.search ?? '');
  const [areaFilter, setAreaFilter] = useState<string | null>(null);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [addSupplierOpen, setAddSupplierOpen] = useState(false);
  const addDialogRef = useRef<HTMLDialogElement>(null);
  const [supName, setSupName] = useState('');
  const [supArea, setSupArea] = useState('Bhosari MIDC');
  const [supPhone, setSupPhone] = useState('');
  const [supType, setSupType] = useState<'dealer' | 'repair_shop' | 'factory'>(
    'dealer',
  );
  const [supCategory, setSupCategory] = useState<string>(CATEGORIES[0]);
  const [supBrands, setSupBrands] = useState('');
  const [supError, setSupError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const prevIdsRef = useRef<Set<string>>(new Set(initialRows.map((r) => r.id)));

  useEffect(() => {
    for (const row of initialRows) {
      if (!prevIdsRef.current.has(row.id)) {
        setHighlightedId(row.id);
        setAnnouncement(`New request: ${row.partText}`);
        setTimeout(() => setHighlightedId(null), 5000);
        break;
      }
    }
    prevIdsRef.current = new Set(initialRows.map((r) => r.id));
  }, [initialRows]);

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
          .on('broadcast', { event: 'change' }, () => {
            if (timer) clearTimeout(timer);
            timer = setTimeout(() => router.refresh(), 500);
          })
          .subscribe((status) => {
            if (!active) return;
            if (status === 'SUBSCRIBED') setLiveState('live');
            else if (
              status === 'CLOSED' ||
              status === 'CHANNEL_ERROR' ||
              status === 'TIMED_OUT'
            ) {
              setLiveState('disconnected');
            }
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
  }, [router]);

  useEffect(() => {
    if (liveState !== 'disconnected') return;
    const id = setInterval(() => {
      if (!document.hidden) router.refresh();
    }, 15000);
    return () => clearInterval(id);
  }, [liveState, router]);

  useEffect(() => {
    const el = addDialogRef.current;
    if (!el) return;
    if (addSupplierOpen && !el.open) el.showModal();
    if (!addSupplierOpen && el.open) el.close();
  }, [addSupplierOpen]);

  function updateUrl(next: Partial<OpsQueueFilters>) {
    const merged = { ...initialFilters, ...next };
    const sp = new URLSearchParams();
    if (merged.statusGroup && merged.statusGroup !== 'open') {
      sp.set('status', merged.statusGroup);
    }
    if (merged.urgency && merged.urgency !== 'all') {
      sp.set('urgency', merged.urgency);
    }
    if (merged.includeSample === false) {
      sp.set('sample', 'false');
    }
    if (merged.search?.trim()) {
      sp.set('q', merged.search.trim());
    }
    const qs = sp.toString();
    router.push(qs ? `/ops?${qs}` : '/ops');
  }

  const [nowMs] = useState(() => Date.now());
  const needsActionRows = useMemo(
    () =>
      initialRows.filter((r) => {
        const ageMin = (nowMs - Date.parse(r.createdAt)) / 60_000;
        return (
          (r.status === 'NEW' && ageMin > 5) ||
          (r.status === 'OFFER_RECEIVED' && ageMin > 15)
        );
      }),
    [initialRows, nowMs],
  );

  const visibleRows = useMemo(() => {
    if (!areaFilter) return initialRows;
    const af = areaFilter.toLowerCase();
    return initialRows.filter((r) => r.area.toLowerCase().includes(af));
  }, [initialRows, areaFilter]);

  const waitingCount = initialRows.filter((r) => r.status === 'SOURCING').length;
  const offersReadyCount = initialRows.filter(
    (r) => r.status === 'OFFER_RECEIVED',
  ).length;

  function handleAddSupplier(e: React.FormEvent) {
    e.preventDefault();
    setSupError(null);
    startTransition(async () => {
      const res = await createSupplierAction({
        name: supName,
        type: supType,
        area: supArea,
        phone: supPhone,
        categories: [supCategory as (typeof CATEGORIES)[number]],
        brands: supBrands
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        isSample: false,
      });
      if (!res.ok) {
        setSupError(res.message);
        return;
      }
      setAddSupplierOpen(false);
      setSupName('');
      setSupPhone('');
      setSupBrands('');
      router.refresh();
    });
  }

  return (
    <OpsShell email={email} liveState={liveState}>
      <div className="sr-only" aria-live="polite">
        {announcement}
      </div>

      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Operations / Queue
            </p>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
              Command Centre
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setAddSupplierOpen(true)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
            >
              <Plus className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
              <span>Add supplier</span>
            </button>
            <Link
              href="/new"
              target="_blank"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-3.5 text-sm font-semibold text-white hover:bg-[#1E40AF]"
            >
              <span>New buyer request</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>

        {/* KPI strip */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <button
            type="button"
            onClick={() => updateUrl({ statusGroup: 'needs_action' })}
            className="rounded-2xl bg-[#1D4ED8] p-4 text-left text-white shadow-xs transition-transform hover:-translate-y-0.5"
          >
            <div className="flex items-center justify-between text-xs font-semibold text-blue-100">
              <span>Needs Action</span>
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="mt-2 font-mono text-3xl font-extrabold">
              {String(needsActionRows.length).padStart(2, '0')}
            </div>
            <div className="mt-1 text-[11px] text-blue-100">
              &gt;5m new or &gt;15m unaccepted
            </div>
          </button>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>In View</span>
              <Sparkles className="h-4 w-4 text-slate-400" aria-hidden="true" />
            </div>
            <div className="mt-2 font-mono text-3xl font-extrabold text-slate-900">
              {String(visibleRows.length).padStart(2, '0')}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Filtered requests
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Waiting for Suppliers</span>
              <Clock className="h-4 w-4 text-slate-400" aria-hidden="true" />
            </div>
            <div className="mt-2 font-mono text-3xl font-extrabold text-slate-900">
              {String(waitingCount).padStart(2, '0')}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Actively sourcing
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Offers Ready</span>
              <Sparkles className="h-4 w-4 text-emerald-600" aria-hidden="true" />
            </div>
            <div className="mt-2 font-mono text-3xl font-extrabold text-slate-900">
              {String(offersReadyCount).padStart(2, '0')}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Awaiting buyer accept
            </div>
          </div>
        </div>

        {/* Main split: Queue Table + Needs Attention */}
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs xl:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <search className="flex flex-1 flex-wrap items-center gap-2">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    updateUrl({ search });
                  }}
                  className="relative min-w-[200px] flex-1"
                >
                  <Search
                    className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search ref, part or area"
                    aria-label="Search requests"
                    className="min-h-10 w-full rounded-lg border border-slate-300 bg-slate-50 pl-9 pr-3 text-sm text-slate-900"
                  />
                </form>

                <select
                  aria-label="Status filter"
                  data-testid="ops-filter-status"
                  value={initialFilters.statusGroup ?? 'open'}
                  onChange={(e) =>
                    updateUrl({
                      statusGroup: e.target.value as OpsQueueFilters['statusGroup'],
                    })
                  }
                  className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800"
                >
                  <option value="open">Open</option>
                  <option value="needs_action">Needs action</option>
                  <option value="closed">Closed</option>
                  <option value="all">All</option>
                </select>

                <select
                  aria-label="Urgency filter"
                  data-testid="ops-filter-urgency"
                  value={initialFilters.urgency ?? 'all'}
                  onChange={(e) =>
                    updateUrl({
                      urgency: e.target.value as OpsQueueFilters['urgency'],
                    })
                  }
                  className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800"
                >
                  <option value="all">All urgency</option>
                  <option value="now">Now</option>
                  <option value="today">Today</option>
                  <option value="this_week">This week</option>
                </select>

                <label className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800">
                  <input
                    type="checkbox"
                    data-testid="ops-include-sample"
                    checked={initialFilters.includeSample !== false}
                    onChange={(e) =>
                      updateUrl({ includeSample: e.target.checked })
                    }
                    className="h-4 w-4 accent-[#1D4ED8]"
                  />
                  <span>Include sample</span>
                </label>

                {areaFilter ? (
                  <button
                    type="button"
                    onClick={() => setAreaFilter(null)}
                    className="rounded-lg bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-[#1D4ED8]"
                  >
                    Area: {areaFilter} ×
                  </button>
                ) : null}
              </search>
            </div>

            {visibleRows.length === 0 ? (
              <div
                data-testid="ops-empty"
                className="py-12 text-center text-sm text-slate-600"
              >
                <p className="font-semibold text-slate-800">
                  {STRINGS.ops.empty}
                </p>
                <Link
                  href="/new"
                  target="_blank"
                  className="mt-2 inline-block text-xs font-semibold text-[#1D4ED8] hover:underline"
                >
                  Open buyer request form in new tab
                </Link>
              </div>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <caption className="visually-hidden">
                    Active spare-part sourcing queue
                  </caption>
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-500">
                      <th scope="col" className="py-2.5 pr-3">
                        Age
                      </th>
                      <th scope="col" className="py-2.5 pr-3">
                        Urgency
                      </th>
                      <th scope="col" className="py-2.5 pr-3">
                        Part
                      </th>
                      <th scope="col" className="py-2.5 pr-3">
                        Area
                      </th>
                      <th scope="col" className="py-2.5 pr-3">
                        Status
                      </th>
                      <th scope="col" className="py-2.5 text-right">
                        Offers
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleRows.map((row) => {
                      const ageMin = (nowMs - Date.parse(row.createdAt)) / 60_000;
                      const needsAttention =
                        (row.status === 'NEW' && ageMin > 5) ||
                        (row.status === 'OFFER_RECEIVED' && ageMin > 15);
                      const urg = URGENCY_BADGE[row.urgency];

                      return (
                        <tr
                          key={row.id}
                          data-testid="ops-row"
                          className={`transition-colors hover:bg-slate-50 ${
                            highlightedId === row.id ? 'bg-blue-50/70' : ''
                          }`}
                        >
                          <td
                            className={`whitespace-nowrap py-3 pr-3 font-mono text-xs ${
                              needsAttention
                                ? 'font-bold text-amber-700'
                                : 'text-slate-600'
                            }`}
                            title={row.createdAt}
                          >
                            {needsAttention ? '▲ ' : ''}
                            {formatRelativeAge(row.createdAt, nowMs)}
                          </td>
                          <td className="py-3 pr-3">
                            <span
                              className={`inline-flex rounded-full border px-2 py-0.5 font-mono text-[11px] font-bold ${urg.cls}`}
                            >
                              {urg.label}
                            </span>
                          </td>
                          <td className="py-3 pr-3">
                            <Link
                              href={`/ops/${row.id}`}
                              data-testid="ops-row-link"
                              className="font-semibold text-[#1D4ED8] hover:underline"
                            >
                              {row.partNumber ? (
                                <span className="font-mono">
                                  {row.partNumber}
                                </span>
                              ) : (
                                row.partText
                              )}{' '}
                              × {row.quantity}
                            </Link>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                              <span className="font-mono">{row.ref}</span>
                              {row.isSample ? <SampleBadge /> : null}
                              {row.partNumber ? (
                                <span className="truncate max-w-[220px]">
                                  · {row.partText}
                                </span>
                              ) : null}
                            </div>
                          </td>
                          <td className="whitespace-nowrap py-3 pr-3 text-xs text-slate-700">
                            {row.area}
                          </td>
                          <td className="whitespace-nowrap py-3 pr-3">
                            <StatusChip
                              status={row.status as RequestStatus}
                              audience="operator"
                            />
                          </td>
                          <td className="whitespace-nowrap py-3 text-right font-mono text-xs font-semibold text-slate-800">
                            {row.offersConfirmed} / {row.offersSent}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Right Rail: Needs Attention */}
          <aside className="space-y-4">
            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900">
                  Needs Attention
                </h2>
                <span className="rounded-full bg-amber-100 px-2 py-0.5 font-mono text-xs font-bold text-amber-800">
                  {needsActionRows.length}
                </span>
              </div>
              {needsActionRows.length === 0 ? (
                <p className="mt-3 text-xs text-slate-500">
                  All active requests are within response thresholds.
                </p>
              ) : (
                <ul className="mt-3 space-y-2.5">
                  {needsActionRows.slice(0, 4).map((r) => (
                    <li
                      key={r.id}
                      className="rounded-xl border border-amber-200 bg-amber-50/70 p-3"
                    >
                      <div className="flex items-center justify-between font-mono text-[11px] font-bold text-amber-900">
                        <span>
                          {r.status} · {formatRelativeAge(r.createdAt, nowMs)}
                        </span>
                        <span>{r.ref}</span>
                      </div>
                      <div className="mt-1 text-sm font-bold text-slate-900">
                        {r.partNumber ?? r.partText} × {r.quantity}
                      </div>
                      <Link
                        href={`/ops/${r.id}`}
                        className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-[#1D4ED8] hover:underline"
                      >
                        <span>Open workspace</span>
                        <ArrowRight className="h-3 w-3" aria-hidden="true" />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Lightweight SVG Cluster Belt Map */}
            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900">
                  Pune MIDC Belt
                </h2>
                <MapPin className="h-4 w-4 text-slate-400" aria-hidden="true" />
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                Click a pocket to filter active requests
              </p>
              <svg
                viewBox="0 0 360 185"
                role="img"
                aria-label="Schematic map of Pune industrial belt pockets"
                className="mt-3 w-full rounded-xl border border-slate-200 bg-slate-50"
              >
                <path
                  d="M 40 155 Q 150 115 320 42"
                  fill="none"
                  stroke="#CBD5E1"
                  strokeWidth="2.5"
                  strokeDasharray="4 4"
                />
                <path
                  d="M 75 65 Q 160 90 225 112"
                  fill="none"
                  stroke="#CBD5E1"
                  strokeWidth="2"
                />
                {CLUSTERS.map((c) => {
                  const count = initialRows.filter((r) =>
                    r.area.toLowerCase().includes(c.name.toLowerCase()),
                  ).length;
                  const active = areaFilter === c.name;
                  return (
                    <g
                      key={c.name}
                      onClick={() =>
                        setAreaFilter(active ? null : c.name)
                      }
                      className="cursor-pointer"
                    >
                      <rect
                        x={c.x - 42}
                        y={c.y - 13}
                        width={84}
                        height={24}
                        rx={12}
                        fill={active || count > 0 ? '#1D4ED8' : '#FFFFFF'}
                        stroke={active || count > 0 ? '#1E40AF' : '#94A3B8'}
                      />
                      <text
                        x={c.x}
                        y={c.y + 3}
                        textAnchor="middle"
                        fontSize="9.5"
                        fontWeight="700"
                        fill={active || count > 0 ? '#FFFFFF' : '#0B1220'}
                      >
                        {c.name.split('-')[0]} · {count}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </section>

            {/* Recent Activity */}
            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <h2 className="text-sm font-bold text-slate-900">
                Recent Activity
              </h2>
              {initialActivity.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500">No recent events.</p>
              ) : (
                <ul className="mt-3 space-y-2.5">
                  {initialActivity.map((ev) => (
                    <li
                      key={ev.id}
                      className="flex items-start justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-medium text-slate-800">
                          {ev.label}
                        </div>
                        <Link
                          href={`/ops/${ev.requestId}`}
                          className="font-mono text-[11px] text-[#1D4ED8] hover:underline"
                        >
                          {ev.ref}
                        </Link>
                      </div>
                      <span className="shrink-0 font-mono text-[11px] text-slate-500">
                        {formatIstTime(ev.at)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </aside>
        </div>
      </div>

      {/* Add Real Supplier Modal */}
      <dialog
        ref={addDialogRef}
        aria-labelledby="add-sup-title"
        onClose={() => setAddSupplierOpen(false)}
        className="m-auto w-[min(92vw,28rem)] rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl"
      >
        <h1 id="add-sup-title" className="text-lg font-bold">
          Add supplier
        </h1>
        <form onSubmit={handleAddSupplier} className="mt-4 space-y-3">
          {supError ? (
            <p className="rounded-lg bg-red-50 p-2.5 text-xs text-red-800">
              {supError}
            </p>
          ) : null}
          <div>
            <label htmlFor="sup-name" className="block text-xs font-semibold">
              Business name *
            </label>
            <input
              id="sup-name"
              required
              value={supName}
              onChange={(e) => setSupName(e.target.value)}
              className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="sup-type" className="block text-xs font-semibold">
                Type *
              </label>
              <select
                id="sup-type"
                value={supType}
                onChange={(e) =>
                  setSupType(
                    e.target.value as 'dealer' | 'repair_shop' | 'factory',
                  )
                }
                className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-2.5 text-sm"
              >
                <option value="dealer">Dealer</option>
                <option value="repair_shop">Repair shop</option>
                <option value="factory">Factory</option>
              </select>
            </div>
            <div>
              <label htmlFor="sup-area" className="block text-xs font-semibold">
                Area *
              </label>
              <input
                id="sup-area"
                required
                value={supArea}
                onChange={(e) => setSupArea(e.target.value)}
                className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
          </div>
          <div>
            <label htmlFor="sup-phone" className="block text-xs font-semibold">
              WhatsApp mobile *
            </label>
            <input
              id="sup-phone"
              required
              value={supPhone}
              onChange={(e) => setSupPhone(e.target.value)}
              placeholder="10-digit mobile"
              className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
            />
          </div>
          <div>
            <label htmlFor="sup-cat" className="block text-xs font-semibold">
              Primary category *
            </label>
            <select
              id="sup-cat"
              value={supCategory}
              onChange={(e) => setSupCategory(e.target.value)}
              className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-2.5 text-sm"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="sup-brands" className="block text-xs font-semibold">
              Brands (comma separated)
            </label>
            <input
              id="sup-brands"
              value={supBrands}
              onChange={(e) => setSupBrands(e.target.value)}
              placeholder="SKF, FAG, Festo"
              className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
            />
          </div>
          <div className="mt-4 flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAddSupplierOpen(false)}
              className="min-h-10 rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="min-h-10 rounded-lg bg-[#1D4ED8] px-4 text-sm font-semibold text-white"
            >
              {isPending ? 'Saving...' : 'Save supplier'}
            </button>
          </div>
        </form>
      </dialog>
    </OpsShell>
  );
}
