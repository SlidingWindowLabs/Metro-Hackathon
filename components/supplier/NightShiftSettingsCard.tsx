'use client';

import { useState, useTransition } from 'react';
import {
  CheckCircle2,
  Clock,
  Loader2,
  Moon,
  Plus,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  CATEGORIES,
  type Result,
  type SupplierEmergencySettings,
  type SupplierEmergencySettingsWithStatus,
} from '@/lib/contracts';
import {
  NIGHTSHIFT_DAY_LABELS,
  NIGHTSHIFT_DAYS,
  evaluateNightShiftAvailability,
  type AvailabilityWindow,
  type EmergencyFeeType,
  type NightShiftDay,
} from '@/lib/nightshift-schedule';

type NightShiftSettingsCardProps = {
  initialSettings: SupplierEmergencySettingsWithStatus;
  supplierName?: string;
  onSave: (
    settings: SupplierEmergencySettings,
  ) => Promise<Result<SupplierEmergencySettingsWithStatus>>;
  onSaved?: (updated: SupplierEmergencySettingsWithStatus) => void;
};

export function NightShiftSettingsCard({
  initialSettings,
  supplierName,
  onSave,
  onSaved,
}: NightShiftSettingsCardProps) {
  const [enabled, setEnabled] = useState(initialSettings.enabled);
  const [availableDays, setAvailableDays] = useState<NightShiftDay[]>(
    initialSettings.availableDays as NightShiftDay[],
  );
  const [windows, setWindows] = useState<AvailabilityWindow[]>(
    initialSettings.availabilityWindows.length > 0
      ? initialSettings.availabilityWindows
      : [{ start: '20:00', end: '06:00' }],
  );
  const [weekendAvailable, setWeekendAvailable] = useState(
    initialSettings.weekendAvailable,
  );
  const [holidayAvailable, setHolidayAvailable] = useState(
    initialSettings.holidayAvailable,
  );
  const [emergencyRadiusKm, setEmergencyRadiusKm] = useState(
    String(initialSettings.emergencyRadiusKm),
  );
  const [expectedResponseMinutes, setExpectedResponseMinutes] = useState(
    String(initialSettings.expectedResponseMinutes),
  );
  const [supportedCategories, setSupportedCategories] = useState<string[]>(
    initialSettings.supportedCategories,
  );
  const [emergencyFeeType, setEmergencyFeeType] = useState<EmergencyFeeType>(
    initialSettings.emergencyFeeType,
  );
  const [fixedFeeInr, setFixedFeeInr] = useState(
    String(initialSettings.emergencyFixedFeeInr),
  );
  const [percentSurcharge, setPercentSurcharge] = useState(
    String(initialSettings.emergencyPercentSurcharge),
  );
  const [pickupAvailable, setPickupAvailable] = useState(
    initialSettings.pickupAvailable,
  );
  const [deliveryAvailable, setDeliveryAvailable] = useState(
    initialSettings.deliveryAvailable,
  );

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const liveEval = evaluateNightShiftAvailability({
    enabled,
    availableDays,
    availabilityWindows: windows,
    weekendAvailable,
    holidayAvailable,
  });

  function toggleDay(day: NightShiftDay) {
    setAvailableDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day],
    );
  }

  function toggleCategory(cat: string, checked: boolean) {
    setSupportedCategories((prev) =>
      checked ? [...prev, cat] : prev.filter((c) => c !== cat),
    );
  }

  function updateWindow(idx: number, key: 'start' | 'end', val: string) {
    setWindows((prev) =>
      prev.map((w, i) => (i === idx ? { ...w, [key]: val } : w)),
    );
  }

  function addWindow() {
    if (windows.length >= 6) return;
    setWindows((prev) => [...prev, { start: '00:00', end: '06:00' }]);
  }

  function removeWindow(idx: number) {
    setWindows((prev) => prev.filter((_, i) => i !== idx));
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSavedNotice(null);

    startTransition(async () => {
      const res = await onSave({
        supplierId: initialSettings.supplierId,
        enabled,
        availableDays,
        availabilityWindows: windows,
        weekendAvailable,
        holidayAvailable,
        emergencyRadiusKm: Number(emergencyRadiusKm) || 10,
        expectedResponseMinutes: Number(expectedResponseMinutes) || 20,
        supportedCategories:
          supportedCategories as SupplierEmergencySettings['supportedCategories'],
        emergencyFeeType,
        emergencyFixedFeeInr: Number(fixedFeeInr) || 0,
        emergencyPercentSurcharge: Number(percentSurcharge) || 0,
        pickupAvailable,
        deliveryAvailable,
      });

      if (!res.ok) {
        setErrorMsg(res.message);
        return;
      }

      setSavedNotice(
        res.data.isAvailableNow
          ? `Saved — NightShift active now (${res.data.activeWindowLabel ?? 'scheduled'}).`
          : `Saved — ${res.data.availabilityReason}.`,
      );
      onSaved?.(res.data);
    });
  }

  return (
    <Card
      data-testid="nightshift-settings-card"
      className="py-0 border-indigo-200/80 bg-raised shadow-xs"
    >
      <CardContent className="p-4 sm:p-5">
        <form onSubmit={handleSave} className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700">
                <Moon className="h-4.5 w-4.5" aria-hidden="true" />
              </span>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-display text-base font-bold text-ink">
                    Emergency Availability / NightShift Settings
                  </h3>
                  {supplierName && (
                    <Badge variant="outline" className="text-[11px]">
                      {supplierName}
                    </Badge>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Opt in to receive after-hours, weekend, and holiday breakdown
                  enquiries ({liveEval.localTimeLabel}).
                </p>
              </div>
            </div>

            <Badge
              variant="secondary"
              className={
                liveEval.isAvailableNow
                  ? 'border border-emerald-200 bg-emerald-50 text-emerald-800'
                  : enabled
                    ? 'border border-amber-200 bg-amber-50 text-amber-800'
                    : 'border border-slate-200 bg-slate-100 text-slate-600'
              }
            >
              {liveEval.isAvailableNow
                ? `Available now · ${liveEval.activeWindowLabel ?? 'Active'}`
                : enabled
                  ? `Opted in · ${liveEval.reason}`
                  : 'NightShift disabled'}
            </Badge>
          </div>

          <div className="flex items-start gap-2 rounded-lg border border-amber-200/70 bg-amber-50/70 px-3 py-2 text-xs text-amber-900">
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              Opting into NightShift signals willingness to answer emergency
              requests after hours. It does <strong>not</strong> guarantee stock
              for any specific part.
            </span>
          </div>

          {/* Enable Toggle */}
          <label className="flex items-center justify-between gap-3 rounded-lg border border-hairline bg-panel px-3.5 py-2.5 cursor-pointer">
            <div>
              <p className="text-sm font-semibold text-ink">
                Enable 24/7 NightShift emergency availability
              </p>
              <p className="text-xs text-muted-foreground">
                Receive urgent enquiries during your configured after-hours
                schedule.
              </p>
            </div>
            <Checkbox
              checked={enabled}
              onCheckedChange={(v) => setEnabled(Boolean(v))}
            />
          </label>

          {/* Days of Week */}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-ink">
              Available days (IST)
            </Label>
            <div className="flex flex-wrap gap-1.5">
              {NIGHTSHIFT_DAYS.map((day) => {
                const active = availableDays.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => toggleDay(day)}
                    className={`min-h-8 rounded-md border px-2.5 text-xs font-semibold transition-colors ${
                      active
                        ? 'border-indigo-500 bg-indigo-50 text-indigo-800'
                        : 'border-hairline bg-panel text-muted-foreground hover:text-ink'
                    }`}
                  >
                    {NIGHTSHIFT_DAY_LABELS[day]}
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap gap-4 pt-1">
              <label className="flex items-center gap-2 text-xs text-ink cursor-pointer">
                <Checkbox
                  checked={weekendAvailable}
                  onCheckedChange={(v) => setWeekendAvailable(Boolean(v))}
                />
                <span>Weekend availability (Sat–Sun)</span>
              </label>
              <label className="flex items-center gap-2 text-xs text-ink cursor-pointer">
                <Checkbox
                  checked={holidayAvailable}
                  onCheckedChange={(v) => setHolidayAvailable(Boolean(v))}
                />
                <span>Public holiday availability</span>
              </label>
            </div>
          </div>

          {/* Time Windows */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                <Clock className="h-3.5 w-3.5 text-indigo-600" aria-hidden="true" />
                <span>Available time slots (IST · overnight supported, e.g. 20:00–06:00)</span>
              </Label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={addWindow}
                disabled={windows.length >= 6}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add slot</span>
              </Button>
            </div>
            <div className="space-y-2">
              {windows.map((w, idx) => (
                <div
                  key={idx}
                  className="flex flex-wrap items-center gap-2 rounded-lg border border-hairline bg-panel p-2"
                >
                  <Input
                    type="time"
                    value={w.start}
                    onChange={(e) => updateWindow(idx, 'start', e.target.value)}
                    aria-label={`Slot ${idx + 1} start time`}
                    className="w-32 bg-raised font-mono text-xs"
                  />
                  <span className="text-xs text-muted-foreground">to</span>
                  <Input
                    type="time"
                    value={w.end}
                    onChange={(e) => updateWindow(idx, 'end', e.target.value)}
                    aria-label={`Slot ${idx + 1} end time`}
                    className="w-32 bg-raised font-mono text-xs"
                  />
                  <span className="text-[11px] text-muted-foreground">
                    {w.start > w.end
                      ? 'Overnight (crosses midnight)'
                      : w.start === w.end
                        ? '24 hours'
                        : 'Same day'}
                  </span>
                  {windows.length > 1 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => removeWindow(idx)}
                      aria-label="Remove slot"
                      className="ml-auto text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Radius & Response Commitment */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="ns-radius" className="text-xs font-semibold text-ink">
                Emergency service radius (km)
              </Label>
              <Input
                id="ns-radius"
                type="number"
                min={1}
                max={200}
                value={emergencyRadiusKm}
                onChange={(e) => setEmergencyRadiusKm(e.target.value)}
                className="mt-1 bg-panel font-mono"
              />
            </div>
            <div>
              <Label htmlFor="ns-resp-min" className="text-xs font-semibold text-ink">
                Max response time commitment (minutes)
              </Label>
              <Input
                id="ns-resp-min"
                type="number"
                min={1}
                max={240}
                value={expectedResponseMinutes}
                onChange={(e) => setExpectedResponseMinutes(e.target.value)}
                className="mt-1 bg-panel font-mono"
              />
            </div>
          </div>

          {/* Supported Categories */}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-ink">
              Product categories supported during emergency hours
            </Label>
            <div className="grid gap-1.5 sm:grid-cols-2">
              {CATEGORIES.map((cat) => (
                <label
                  key={cat}
                  className="flex items-center gap-2 rounded-md border border-hairline bg-panel px-2.5 py-1.5 text-xs text-ink cursor-pointer"
                >
                  <Checkbox
                    checked={supportedCategories.includes(cat)}
                    onCheckedChange={(v) => toggleCategory(cat, Boolean(v))}
                  />
                  <span>{cat}</span>
                </label>
              ))}
            </div>
          </div>

          {/* Commercial Terms */}
          <div className="space-y-2 rounded-lg border border-hairline bg-panel p-3">
            <Label className="text-xs font-semibold text-ink">
              Emergency commercial terms (optional)
            </Label>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <Label htmlFor="ns-fee-type" className="text-[11px] text-muted-foreground">
                  Surcharge type
                </Label>
                <select
                  id="ns-fee-type"
                  value={emergencyFeeType}
                  onChange={(e) =>
                    setEmergencyFeeType(e.target.value as EmergencyFeeType)
                  }
                  className="mt-1 h-9 w-full rounded-md border border-input bg-raised px-2.5 text-xs text-ink"
                >
                  <option value="none">No surcharge</option>
                  <option value="fixed">Fixed fee (₹)</option>
                  <option value="percent">Percentage (%)</option>
                  <option value="both">Fixed + Percentage</option>
                </select>
              </div>
              {(emergencyFeeType === 'fixed' || emergencyFeeType === 'both') && (
                <div>
                  <Label htmlFor="ns-fixed-fee" className="text-[11px] text-muted-foreground">
                    Fixed emergency fee (₹)
                  </Label>
                  <Input
                    id="ns-fixed-fee"
                    type="number"
                    min={0}
                    max={50000}
                    value={fixedFeeInr}
                    onChange={(e) => setFixedFeeInr(e.target.value)}
                    className="mt-1 bg-raised font-mono text-xs"
                  />
                </div>
              )}
              {(emergencyFeeType === 'percent' || emergencyFeeType === 'both') && (
                <div>
                  <Label htmlFor="ns-pct-fee" className="text-[11px] text-muted-foreground">
                    Additional surcharge (%)
                  </Label>
                  <Input
                    id="ns-pct-fee"
                    type="number"
                    min={0}
                    max={200}
                    step="0.5"
                    value={percentSurcharge}
                    onChange={(e) => setPercentSurcharge(e.target.value)}
                    className="mt-1 bg-raised font-mono text-xs"
                  />
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-4 pt-1">
              <label className="flex items-center gap-2 text-xs text-ink cursor-pointer">
                <Checkbox
                  checked={pickupAvailable}
                  onCheckedChange={(v) => setPickupAvailable(Boolean(v))}
                />
                <span>Emergency counter pickup available</span>
              </label>
              <label className="flex items-center gap-2 text-xs text-ink cursor-pointer">
                <Checkbox
                  checked={deliveryAvailable}
                  onCheckedChange={(v) => setDeliveryAvailable(Boolean(v))}
                />
                <span>Emergency dispatch/delivery available</span>
              </label>
            </div>
          </div>

          {errorMsg && (
            <Alert variant="destructive">
              <AlertDescription>{errorMsg}</AlertDescription>
            </Alert>
          )}
          {savedNotice && (
            <Alert className="border-emerald-200 bg-emerald-50 text-emerald-900">
              <CheckCircle2 className="h-4 w-4 text-emerald-700" />
              <AlertDescription>{savedNotice}</AlertDescription>
            </Alert>
          )}

          <div className="flex justify-end">
            <Button type="submit" disabled={isPending}>
              {isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>Save NightShift settings</span>
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
