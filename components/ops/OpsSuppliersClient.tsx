'use client';

import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition } from 'react';
import { CheckCircle2, Clock, Moon, Plus, Search, ShieldCheck, Users } from 'lucide-react';
import { SampleBadge } from '@/components/common/DemoBanner';
import { OpsShell } from '@/components/common/OpsShell';
import { SupplierPerformanceCard } from '@/components/ops/SupplierPerformanceCard';
import { NightShiftSettingsCard } from '@/components/supplier/NightShiftSettingsCard';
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
import {
  CATEGORIES,
  type OpsSupplierDirectoryRow,
  type SupplierEmergencySettingsWithStatus,
  type SupplierPerformanceSummary,
} from '@/lib/contracts';
import {
  getSupplierEmergencySettingsAction,
  updateSupplierEmergencySettingsAction,
} from '@/server/actions/nightshift';
import {
  createSupplierAction,
  verifySupplierAction,
} from '@/server/actions/suppliers';

export function OpsSuppliersClient({
  email,
  initialSuppliers,
  performanceById = {},
}: {
  email?: string;
  initialSuppliers: OpsSupplierDirectoryRow[];
  performanceById?: Record<string, SupplierPerformanceSummary>;
}) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [verifiedFilter, setVerifiedFilter] = useState<
    'all' | 'verified' | 'pending'
  >('all');
  const [perfTarget, setPerfTarget] = useState<OpsSupplierDirectoryRow | null>(
    null,
  );
  const [nightShiftTarget, setNightShiftTarget] =
    useState<OpsSupplierDirectoryRow | null>(null);
  const [nightShiftSettings, setNightShiftSettings] =
    useState<SupplierEmergencySettingsWithStatus | null>(null);
  const [nightShiftLoading, setNightShiftLoading] = useState(false);
  const [nightShiftError, setNightShiftError] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState('');
  const [type, setType] = useState<'dealer' | 'repair_shop' | 'factory'>(
    'dealer',
  );
  const [area, setArea] = useState('Bhosari MIDC');
  const [phone, setPhone] = useState('');
  const [category, setCategory] = useState<string>(CATEGORIES[0]);
  const [brands, setBrands] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return initialSuppliers.filter((s) => {
      if (verifiedFilter === 'verified' && !s.verifiedAt) return false;
      if (verifiedFilter === 'pending' && s.verifiedAt) return false;
      if (!q) return true;
      return `${s.name} ${s.area} ${s.type} ${s.categories.join(' ')} ${s.brands.join(' ')}`
        .toLowerCase()
        .includes(q);
    });
  }, [initialSuppliers, query, verifiedFilter]);

  const verifiedCount = initialSuppliers.filter((s) => s.verifiedAt).length;
  const pendingCount = initialSuppliers.length - verifiedCount;
  const avgRespValues = initialSuppliers
    .map((s) => s.avgResponseMin)
    .filter((n): n is number => typeof n === 'number');
  const avgResp = avgRespValues.length
    ? Math.round(
        avgRespValues.reduce((a, b) => a + b, 0) / avgRespValues.length,
      )
    : undefined;

  function handleVerify(id: string, verified: boolean) {
    startTransition(async () => {
      const res = await verifySupplierAction(id, verified);
      if (res.ok) router.refresh();
    });
  }

  async function openNightShiftSettings(s: OpsSupplierDirectoryRow) {
    setNightShiftTarget(s);
    setNightShiftSettings(null);
    setNightShiftError(null);
    setNightShiftLoading(true);
    try {
      const res = await getSupplierEmergencySettingsAction(s.id);
      if (res.ok) {
        setNightShiftSettings(res.data);
      } else {
        setNightShiftError(res.message || 'Could not load NightShift settings.');
      }
    } catch (err) {
      setNightShiftError(
        err instanceof Error ? err.message : 'Failed to load NightShift settings.',
      );
    } finally {
      setNightShiftLoading(false);
    }
  }

  function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await createSupplierAction({
        name,
        type,
        area,
        phone,
        categories: [category as (typeof CATEGORIES)[number]],
        brands: brands
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        isSample: false,
      });
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setAddOpen(false);
      setName('');
      setPhone('');
      setBrands('');
      router.refresh();
    });
  }

  return (
    <OpsShell email={email} liveState="live">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-[26px]">
              Supplier Directory
            </h1>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {initialSuppliers.length} registered · {verifiedCount} verified ·{' '}
              {pendingCount} pending review
            </p>
          </div>
          <Button type="button" size="sm" onClick={() => setAddOpen(true)}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Add supplier</span>
          </Button>
        </div>

        <div className="grid grid-cols-2 divide-y divide-hairline rounded-xl border border-hairline bg-raised shadow-xs lg:grid-cols-4 lg:divide-x lg:divide-y-0">
          <div className="p-4 sm:p-5">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>Total Suppliers</span>
              <Users className="h-3.5 w-3.5 text-link" aria-hidden="true" />
            </div>
            <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-ink">
              {initialSuppliers.length}
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              Pune MIDC network
            </div>
          </div>

          <div className="p-4 sm:p-5">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>Verified</span>
              <ShieldCheck
                className="h-3.5 w-3.5 text-success-text"
                aria-hidden="true"
              />
            </div>
            <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-ink">
              {verifiedCount}
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              Ready for shortlisting
            </div>
          </div>

          <div className="p-4 sm:p-5">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>Pending Review</span>
              <Clock className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
            </div>
            <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-ink">
              {pendingCount}
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              Awaiting verification
            </div>
          </div>

          <div className="p-4 sm:p-5">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>Avg Response</span>
              <CheckCircle2
                className="h-3.5 w-3.5 text-link"
                aria-hidden="true"
              />
            </div>
            <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-ink">
              {avgResp !== undefined ? `${avgResp}m` : '—'}
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              Across responding shops
            </div>
          </div>
        </div>

        <Card className="py-0">
          <CardContent className="p-4 space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative min-w-[220px] flex-1">
                <Search
                  className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search name, MIDC area, category, or brand"
                  className="pl-9"
                />
              </div>

              <select
                aria-label="Verification filter"
                value={verifiedFilter}
                onChange={(e) =>
                  setVerifiedFilter(
                    e.target.value as 'all' | 'verified' | 'pending',
                  )
                }
                className="h-10 rounded-lg border border-line bg-raised px-3 text-xs font-semibold text-ink shadow-xs"
              >
                <option value="all">All suppliers</option>
                <option value="verified">Verified only</option>
                <option value="pending">Pending review</option>
              </select>
            </div>

            {filtered.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                No suppliers match these filters.
              </p>
            ) : (
              <Table>
                <caption className="visually-hidden">
                  Supplier network directory
                </caption>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Supplier
                    </TableHead>
                    <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Area
                    </TableHead>
                    <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Categories &amp; brands
                    </TableHead>
                    <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Performance
                    </TableHead>
                    <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Status
                    </TableHead>
                    <TableHead className="text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Action
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((s) => (
                    <TableRow key={s.id} className="hover:bg-hover">
                      <TableCell>
                        <div className="font-semibold text-ink">{s.name}</div>
                        <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                          <span>{s.type.replace('_', ' ')}</span>
                          {s.phoneDigits ? (
                            <span className="font-mono">· {s.phoneDigits}</span>
                          ) : null}
                          {s.isSample ? <SampleBadge /> : null}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs font-medium text-ink">
                        {s.area}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1">
                          {s.categories.map((c) => (
                            <Badge key={c} variant="secondary">
                              {c}
                            </Badge>
                          ))}
                          {s.brands.map((b) => (
                            <Badge key={b} variant="outline">
                              {b}
                            </Badge>
                          ))}
                        </div>
                      </TableCell>
                      <TableCell className="font-mono text-xs text-ink">
                        <div>
                          {s.offersConfirmed} / {s.offersSent} confirmed
                        </div>
                        <div className="text-muted-foreground">
                          {s.avgResponseMin !== undefined
                            ? `${Math.round(s.avgResponseMin)}m avg`
                            : 'No replies yet'}
                        </div>
                      </TableCell>
                      <TableCell>
                        {s.verifiedAt ? (
                          <Badge className="border-emerald-200 bg-emerald-50 text-emerald-800">
                            Verified
                          </Badge>
                        ) : (
                          <Badge className="border-amber-200 bg-amber-50 text-amber-800">
                            Pending
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => openNightShiftSettings(s)}
                          >
                            <Moon className="h-3.5 w-3.5 text-indigo-600" aria-hidden="true" />
                            <span>NightShift</span>
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setPerfTarget(s)}
                          >
                            Stats
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={isPending}
                            onClick={() => handleVerify(s.id, !s.verifiedAt)}
                          >
                            {s.verifiedAt ? 'Unverify' : 'Verify'}
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>

      <Dialog
        open={Boolean(perfTarget)}
        onOpenChange={(open) => {
          if (!open) setPerfTarget(null);
        }}
      >
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              Performance intelligence · {perfTarget?.name}
            </DialogTitle>
          </DialogHeader>
          {perfTarget ? (
            <SupplierPerformanceCard
              performance={
                performanceById[perfTarget.id] ?? {
                  supplierId: perfTarget.id,
                  totalRequestsReceived: perfTarget.offersSent,
                  totalResponded: perfTarget.offersConfirmed,
                  acceptedCount: 0,
                  fulfilledCount: 0,
                  cancelledOrMismatchCount: 0,
                  physicalChecksTotal: 0,
                  physicalChecksMatched: 0,
                  insufficientHistory: true,
                }
              }
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(nightShiftTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setNightShiftTarget(null);
            setNightShiftSettings(null);
            setNightShiftError(null);
          }
        }}
      >
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              NightShift 24/7 Settings · {nightShiftTarget?.name}
            </DialogTitle>
          </DialogHeader>
          {nightShiftLoading ? (
            <div className="py-8 text-center text-sm text-muted-foreground">
              Loading NightShift schedule…
            </div>
          ) : nightShiftError ? (
            <Alert variant="destructive">
              <AlertDescription>{nightShiftError}</AlertDescription>
            </Alert>
          ) : nightShiftSettings ? (
            <NightShiftSettingsCard
              initialSettings={nightShiftSettings}
              supplierName={nightShiftTarget?.name}
              onSave={updateSupplierEmergencySettingsAction}
              onSaved={(updated) => {
                setNightShiftSettings(updated);
                router.refresh();
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add supplier</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleAdd} className="space-y-3">
            {error ? (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}
            <div className="space-y-1">
              <Label htmlFor="dir-sup-name">Shop name *</Label>
              <Input
                id="dir-sup-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="dir-sup-type">Type</Label>
                <select
                  id="dir-sup-type"
                  value={type}
                  onChange={(e) =>
                    setType(
                      e.target.value as 'dealer' | 'repair_shop' | 'factory',
                    )
                  }
                  className="h-10 w-full rounded-lg border border-line bg-raised px-3 text-sm"
                >
                  <option value="dealer">Dealer</option>
                  <option value="repair_shop">Repair shop</option>
                  <option value="factory">Factory surplus</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="dir-sup-area">Area *</Label>
                <Input
                  id="dir-sup-area"
                  required
                  value={area}
                  onChange={(e) => setArea(e.target.value)}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="dir-sup-phone">Mobile *</Label>
                <Input
                  id="dir-sup-phone"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="dir-sup-cat">Category *</Label>
                <select
                  id="dir-sup-cat"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="h-10 w-full rounded-lg border border-line bg-raised px-3 text-sm"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="dir-sup-brands">Brands (comma separated)</Label>
              <Input
                id="dir-sup-brands"
                value={brands}
                onChange={(e) => setBrands(e.target.value)}
                placeholder="SKF, FAG, Festo"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setAddOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isPending}>
                Save supplier
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </OpsShell>
  );
}
