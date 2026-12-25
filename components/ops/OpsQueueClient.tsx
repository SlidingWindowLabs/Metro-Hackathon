'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import {
  AlertTriangle,
  ChevronRight,
  MapPin,
  Moon,
  Plus,
  Search,
  Sparkles,
  Truck,
} from 'lucide-react';
import { SampleBadge } from '@/components/common/DemoBanner';
import { OpsShell } from '@/components/common/OpsShell';
import { StatusChip } from '@/components/common/StatusChip';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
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
        {/* Greeting & Actions Row */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-[26px]">
              Operations Dashboard
            </h1>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {visibleRows.length} active in view · {waitingCount} sourcing ·{' '}
              {offersReadyCount} offers ready
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Status filter"
              data-testid="ops-filter-status"
              value={initialFilters.statusGroup ?? 'open'}
              onChange={(e) =>
                updateUrl({
                  statusGroup: e.target.value as OpsQueueFilters['statusGroup'],
                })
              }
              className="h-9 rounded-lg border border-line bg-raised px-3 text-xs font-medium text-ink shadow-xs"
            >
              <option value="open">Open requests</option>
              <option value="needs_action">Needs action</option>
              <option value="closed">Closed</option>
              <option value="all">All statuses</option>
            </select>

            <Button
              size="sm"
              nativeButton={false}
              render={<Link href="/new" target="_blank" />}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>New request</span>
            </Button>

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setAddSupplierOpen(true)}
            >
              <span>Add supplier</span>
            </Button>

            <Button
              size="sm"
              variant="ghost"
              nativeButton={false}
              render={<Link href="/ops/dispatch" />}
            >
              <Truck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Dispatch</span>
            </Button>
          </div>
        </div>

        {/* 4-Column Metric Strip */}
        <div className="grid grid-cols-2 divide-y divide-hairline rounded-xl border border-hairline bg-raised shadow-xs lg:grid-cols-4 lg:divide-x lg:divide-y-0">
          <button
            type="button"
            onClick={() => updateUrl({ statusGroup: 'needs_action' })}
            className="p-4 text-left transition-colors hover:bg-hover sm:p-5"
          >
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>Needs Action</span>
              <AlertTriangle
                className={`h-3.5 w-3.5 ${needsActionRows.length > 0 ? 'text-amber-600' : 'text-muted-foreground'}`}
                aria-hidden="true"
              />
            </div>
            <div
              className={`mt-2 font-mono text-2xl font-bold tabular-nums ${
                needsActionRows.length > 0 ? 'text-amber-600' : 'text-ink'
              }`}
            >
              {needsActionRows.length}
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              &gt;5m new or &gt;15m unaccepted
            </div>
          </button>

          <div className="p-4 sm:p-5">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>In View</span>
              <Sparkles className="h-3.5 w-3.5 text-link" aria-hidden="true" />
            </div>
            <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-ink">
              {visibleRows.length}
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              Filtered queue items
            </div>
          </div>

          <div className="p-4 sm:p-5">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>Waiting for Suppliers</span>
              <span className="font-mono text-[11px] text-muted-foreground">
                Sourcing
              </span>
            </div>
            <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-ink">
              {waitingCount}
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              Awaiting stock confirmation
            </div>
          </div>

          <div className="p-4 sm:p-5">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>Offers Ready</span>
              <span className="font-mono text-[11px] text-success-text">
                Ready
              </span>
            </div>
            <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-ink">
              {offersReadyCount}
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              Awaiting buyer acceptance
            </div>
          </div>
        </div>

        {/* Asymmetric 2-Column Body */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.6fr_1fr]">
          {/* Left Column: Active Request Queue */}
          <Card className="flex h-full flex-col py-0">
            <CardContent className="flex flex-1 flex-col justify-between p-5 space-y-4">
              <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-base font-bold text-ink">
                  Request Queue
                </h2>

                <div className="inline-flex rounded-lg border border-hairline bg-panel p-0.5">
                  {(
                    [
                      ['all', 'All'],
                      ['now', 'Now'],
                      ['today', 'Today'],
                      ['this_week', 'Week'],
                    ] as const
                  ).map(([val, lbl]) => {
                    const active = (initialFilters.urgency ?? 'all') === val;
                    return (
                      <button
                        key={val}
                        type="button"
                        onClick={() =>
                          updateUrl({
                            urgency: val as OpsQueueFilters['urgency'],
                          })
                        }
                        className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                          active
                            ? 'bg-raised text-ink shadow-xs'
                            : 'text-muted-foreground hover:text-ink'
                        }`}
                      >
                        {lbl}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    updateUrl({ search });
                  }}
                  className="relative min-w-[200px] flex-1"
                >
                  <Search
                    className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search ref, part or area..."
                    aria-label="Search requests"
                    className="h-8 pl-8 text-xs"
                  />
                </form>

                <div className="flex items-center gap-2">
                  <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-hairline bg-panel px-2.5 text-xs font-medium text-ink">
                    <Checkbox
                      data-testid="ops-include-sample"
                      checked={initialFilters.includeSample !== false}
                      onCheckedChange={(checked) =>
                        updateUrl({ includeSample: Boolean(checked) })
                      }
                    />
                    <span>Sample</span>
                  </label>

                  {areaFilter ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() => setAreaFilter(null)}
                    >
                      {areaFilter} ×
                    </Button>
                  ) : null}
                </div>
              </div>

              {visibleRows.length === 0 ? (
                <div
                  data-testid="ops-empty"
                  className="py-10 text-center text-sm text-muted-foreground"
                >
                  <p className="font-semibold text-ink">{STRINGS.ops.empty}</p>
                  <Link
                    href="/new"
                    target="_blank"
                    className="mt-2 inline-block text-xs font-semibold text-link hover:underline"
                  >
                    Open buyer request form in new tab
                  </Link>
                </div>
              ) : (
                <Table>
                  <caption className="visually-hidden">
                    Active spare-part sourcing queue
                  </caption>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="text-xs font-medium text-muted-foreground">
                        Part
                      </TableHead>
                      <TableHead className="text-xs font-medium text-muted-foreground">
                        Area
                      </TableHead>
                      <TableHead className="text-xs font-medium text-muted-foreground">
                        Urgency
                      </TableHead>
                      <TableHead className="text-xs font-medium text-muted-foreground">
                        Status
                      </TableHead>
                      <TableHead className="text-right text-xs font-medium text-muted-foreground">
                        Age / Offers
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {visibleRows.map((row) => {
                      const ageMin =
                        (nowMs - Date.parse(row.createdAt)) / 60_000;
                      const needsAttention =
                        (row.status === 'NEW' && ageMin > 5) ||
                        (row.status === 'OFFER_RECEIVED' && ageMin > 15);
                      const urg = URGENCY_BADGE[row.urgency];

                      return (
                        <TableRow
                          key={row.id}
                          data-testid="ops-row"
                          className={
                            highlightedId === row.id
                              ? 'bg-selected'
                              : needsAttention
                                ? 'bg-amber-50/50'
                                : 'hover:bg-hover'
                          }
                        >
                          <TableCell>
                            <Link
                              href={`/ops/${row.id}`}
                              data-testid="ops-row-link"
                              className="font-semibold text-ink hover:text-link hover:underline"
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
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                              <span className="font-mono">{row.ref}</span>
                              {row.isEmergency ? (
                                <Badge className="gap-1 border-indigo-300 bg-indigo-600 text-[10px] text-white">
                                  <Moon className="h-2.5 w-2.5" aria-hidden="true" />
                                  <span>
                                    NIGHTSHIFT
                                    {row.emergencyPriority
                                      ? ` · ${row.emergencyPriority.toUpperCase()}`
                                      : ''}
                                  </span>
                                </Badge>
                              ) : null}
                              {row.isSample ? <SampleBadge /> : null}
                              {row.partNumber ? (
                                <span className="max-w-[200px] truncate">
                                  · {row.partText}
                                </span>
                              ) : null}
                            </div>
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                            {row.area}
                          </TableCell>
                          <TableCell>
                            <Badge
                              className={`h-auto border px-2 py-0.5 font-mono text-[10px] font-bold ${urg.cls}`}
                            >
                              {urg.label}
                            </Badge>
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            <StatusChip
                              status={row.status as RequestStatus}
                              audience="operator"
                            />
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-right font-mono text-xs">
                            <div
                              className={
                                needsAttention
                                  ? 'font-bold text-amber-700'
                                  : 'text-ink'
                              }
                            >
                              {formatRelativeAge(row.createdAt, nowMs)}
                            </div>
                            <div className="text-[11px] text-muted-foreground">
                              {row.offersConfirmed}/{row.offersSent} offers
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-3 text-xs text-muted-foreground">
                <span>
                  Showing {visibleRows.length}{' '}
                  {visibleRows.length === 1 ? 'request' : 'requests'} · Checked{' '}
                  {formatIstTime(new Date(nowMs).toISOString())} IST
                </span>
                <div className="flex items-center gap-3">
                  <Link
                    href="/ops/suppliers"
                    className="font-medium text-link hover:underline"
                  >
                    Suppliers
                  </Link>
                  <Link
                    href="/ops/dispatch"
                    className="font-medium text-link hover:underline"
                  >
                    Dispatch
                  </Link>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Right Column: SLA Alerts, Industrial Pockets, Recent Activity */}
          <aside className="space-y-6">
            {needsActionRows.length > 0 ? (
              <Card className="border-amber-200 bg-amber-50/40 py-0">
                <CardContent className="p-5">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-base font-bold text-ink">
                      Needs Attention
                    </h2>
                    <Badge className="border-amber-300 bg-amber-100 font-mono text-xs font-bold text-amber-900">
                      {needsActionRows.length}
                    </Badge>
                  </div>
                  <ul className="mt-3 space-y-2">
                    {needsActionRows.slice(0, 3).map((r) => (
                      <li
                        key={r.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-raised px-3 py-2"
                      >
                        <div className="min-w-0">
                          <Link
                            href={`/ops/${r.id}`}
                            className="block truncate text-xs font-semibold text-ink hover:text-link hover:underline"
                          >
                            {r.partNumber ?? r.partText} × {r.quantity}
                          </Link>
                          <div className="font-mono text-[11px] text-amber-800">
                            {r.ref} · {formatRelativeAge(r.createdAt, nowMs)}
                          </div>
                        </div>
                        <ChevronRight
                          className="h-4 w-4 shrink-0 text-amber-700"
                          aria-hidden="true"
                        />
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            ) : null}

            <Card className="py-0">
              <CardContent className="p-5">
                <h2 className="font-display text-base font-bold text-ink">
                  Industrial Pockets
                </h2>
                <ul className="mt-3 grid grid-cols-2 gap-2">
                  {CLUSTERS.map((c) => {
                    const count = initialRows.filter((r) =>
                      r.area.toLowerCase().includes(c.name.toLowerCase()),
                    ).length;
                    const active = areaFilter === c.name;
                    return (
                      <li key={c.name}>
                        <button
                          type="button"
                          onClick={() => setAreaFilter(active ? null : c.name)}
                          className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors ${
                            active
                              ? 'border-brand bg-selected text-brand'
                              : 'border-hairline bg-panel/60 hover:bg-hover'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <MapPin
                              className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                              aria-hidden="true"
                            />
                            <div className="min-w-0">
                              <div className="truncate text-xs font-semibold text-ink">
                                {c.name.split('-')[0]}
                              </div>
                              <div className="text-[11px] text-muted-foreground">
                                {count} active
                              </div>
                            </div>
                          </div>
                          <ChevronRight
                            className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                            aria-hidden="true"
                          />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </CardContent>
            </Card>

            <Card className="py-0">
              <CardContent className="p-5">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-base font-bold text-ink">
                    Recent Activity
                  </h2>
                  <Link
                    href="/ops/metrics"
                    className="text-xs font-medium text-link hover:underline"
                  >
                    Metrics
                  </Link>
                </div>

                {initialActivity.length === 0 ? (
                  <p className="mt-3 text-xs text-muted-foreground">
                    No recent events.
                  </p>
                ) : (
                  <ul className="mt-3 divide-y divide-hairline">
                    {initialActivity.slice(0, 6).map((ev) => {
                      const dotColor =
                        ev.type === 'OFFER_CONFIRMED' ||
                        ev.type === 'OFFER_ACCEPTED'
                          ? 'bg-emerald-600'
                          : ev.type === 'OUTCOME_MISMATCH'
                            ? 'bg-red-600'
                            : 'bg-amber-500';

                      return (
                        <li
                          key={ev.id}
                          className="flex items-center justify-between gap-3 py-2.5 text-xs"
                        >
                          <div className="min-w-0">
                            <Link
                              href={`/ops/${ev.requestId}`}
                              className="block truncate font-semibold text-ink hover:text-link hover:underline"
                            >
                              {ev.label}
                            </Link>
                            <div className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                              {ev.ref}
                            </div>
                          </div>
                          <span className="inline-flex shrink-0 items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${dotColor}`}
                            />
                            <span>{formatIstTime(ev.at)}</span>
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </CardContent>
            </Card>
          </aside>
        </div>
      </div>

      {/* Add Real Supplier Modal */}
      <dialog
        ref={addDialogRef}
        aria-labelledby="add-sup-title"
        onClose={() => setAddSupplierOpen(false)}
        className="m-auto w-[min(92vw,28rem)] rounded-xl border border-hairline bg-raised p-6 text-ink shadow-md"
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
