'use client';

import Link from 'next/link';
import { useEffect, useId, useRef, useState, useTransition } from 'react';
import { AlertTriangle, ArrowLeft, Loader2, Moon, Zap } from 'lucide-react';
import { PhotoPicker } from '@/components/photo/PhotoPicker';
import { VoiceProcurementBar } from '@/components/voice/VoiceProcurementBar';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  CATEGORIES,
  CreateRequestSchema,
  hasBlockedKeyword,
  type CatalogPartHit,
  type EmergencyPriority,
  type Urgency,
} from '@/lib/contracts';
import { toIstLocalInput } from '@/lib/format';
import { STRINGS } from '@/lib/strings';
import {
  createRequestAction,
  searchCatalogAction,
} from '@/server/actions/requests';

function getPresetIst(kind: '2h' | '6pm' | 'tomorrow10am'): string {
  const now = Date.now();
  if (kind === '2h') {
    return toIstLocalInput(now + 2 * 60 * 60 * 1000);
  }
  const istNow = new Date(now + 330 * 60_000);
  const pad = (n: number) => String(n).padStart(2, '0');
  const y = istNow.getUTCFullYear();
  const m = pad(istNow.getUTCMonth() + 1);
  const d = pad(istNow.getUTCDate());

  if (kind === '6pm') {
    const candidate = `${y}-${m}-${d}T18:00`;
    const candidateMs = Date.parse(`${candidate}:00+05:30`);
    if (candidateMs > now + 20 * 60_000) return candidate;
  }

  const tomorrow = new Date(istNow.getTime() + 24 * 60 * 60_000);
  const ty = tomorrow.getUTCFullYear();
  const tm = pad(tomorrow.getUTCMonth() + 1);
  const td = pad(tomorrow.getUTCDate());
  return `${ty}-${tm}-${td}T10:00`;
}

export function RequestForm({
  initialPrefill,
}: {
  initialPrefill?: {
    partNumber?: string;
    manufacturer?: string;
    partText?: string;
    category?: string;
  };
}) {
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [isPending, startTransition] = useTransition();

  const [partNumber, setPartNumber] = useState(
    initialPrefill?.partNumber ?? '',
  );
  const [manufacturer, setManufacturer] = useState(
    initialPrefill?.manufacturer ?? '',
  );
  const [partText, setPartText] = useState(initialPrefill?.partText ?? '');
  const [category, setCategory] = useState<string>(
    initialPrefill?.category &&
      (CATEGORIES as readonly string[]).includes(initialPrefill.category)
      ? initialPrefill.category
      : CATEGORIES[0],
  );
  const [photoState, setPhotoState] = useState<{
    path?: string;
    busy: boolean;
    error?: string;
  }>({ busy: false });
  const [quantity, setQuantity] = useState('1');
  const [neededByLocal, setNeededByLocal] = useState(() => getPresetIst('2h'));
  const [urgency, setUrgency] = useState<Urgency>('now');
  const [isEmergency, setIsEmergency] = useState(false);
  const [emergencyPriority, setEmergencyPriority] =
    useState<EmergencyPriority>('critical');
  const [estimatedDowntimeCostInr, setEstimatedDowntimeCostInr] =
    useState('');
  const [baselineMinutes, setBaselineMinutes] = useState('');
  const [plantName, setPlantName] = useState('');
  const [contactName, setContactName] = useState('');
  const [phone, setPhone] = useState('');
  const [area, setArea] = useState('');
  const [machineRef, setMachineRef] = useState('');
  const [consent, setConsent] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);

  const [suggestions, setSuggestions] = useState<CatalogPartHit[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [bannerError, setBannerError] = useState<{
    code: string;
    message: string;
  } | null>(null);

  const formRef = useRef<HTMLFormElement>(null);
  const listboxId = useId();
  const blockedLive = hasBlockedKeyword(
    partText,
    partNumber,
    manufacturer,
    machineRef,
  );

  useEffect(() => {
    const q = partNumber.trim();
    if (q.length < 2) {
      return;
    }
    const timer = setTimeout(async () => {
      const res = await searchCatalogAction(q);
      if (res.ok) {
        setSuggestions(res.data);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [partNumber]);

  function focusFirstError(errors: Record<string, string>) {
    const firstKey = Object.keys(errors)[0];
    if (!firstKey || !formRef.current) return;
    const el = formRef.current.querySelector<HTMLElement>(
      `[name="${firstKey}"]`,
    );
    el?.focus();
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBannerError(null);

    if (photoState.busy) return;

    const fd = new FormData(e.currentTarget);
    const rawPayload = {
      idempotencyKey,
      website: String(fd.get('website') ?? ''),
      partNumber,
      manufacturer,
      partText,
      category,
      photoPath: photoState.path ?? '',
      quantity,
      neededByLocal,
      urgency,
      isEmergency,
      ...(isEmergency
        ? {
            emergencyPriority,
            estimatedDowntimeCostInr,
          }
        : {}),
      baselineMinutes,
      plantName,
      contactName,
      phone,
      area,
      machineRef,
      consent: consent as true,
    };

    if (blockedLive) {
      setBannerError({
        code: 'blocked_category',
        message: STRINGS.newRequest.blocked,
      });
      return;
    }

    const parsed = CreateRequestSchema.safeParse(rawPayload);
    if (!parsed.success) {
      const errs: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path.map(String).join('.') || '_form';
        if (!errs[key]) errs[key] = issue.message;
      }
      setFieldErrors(errs);
      focusFirstError(errs);
      return;
    }

    setFieldErrors({});
    startTransition(async () => {
      const res = await createRequestAction(
        rawPayload as unknown as Parameters<typeof createRequestAction>[0],
      );
      if (res && !res.ok) {
        if (res.fieldErrors) {
          setFieldErrors(res.fieldErrors);
          focusFirstError(res.fieldErrors);
        }
        setBannerError({
          code: res.code,
          message: res.ref
            ? `${res.message} (Ref: ${res.ref})`
            : res.message,
        });
      }
    });
  }

  const urgencyOptions: { value: Urgency; label: string; testId: string }[] = [
    { value: 'now', label: 'Now (1–2h)', testId: 'new-urgency-now' },
    { value: 'today', label: 'Today', testId: 'new-urgency-today' },
    { value: 'this_week', label: 'This week', testId: 'new-urgency-week' },
  ];

  return (
    <div className="animate-panel space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="inline-flex min-h-9 items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-ink"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Home</span>
          </Link>
          <span className="text-line">/</span>
          <h1 className="font-display text-xl font-bold tracking-tight text-ink sm:text-2xl">
            {STRINGS.newRequest.title}
          </h1>
        </div>
        <p className="text-xs text-muted-foreground">
          Takes ~60s · Part number or photo required · * required
        </p>
      </div>

      <VoiceProcurementBar
        mode="buyer"
        onParsed={(parsed) => {
          if (parsed.partNumber) setPartNumber(parsed.partNumber);
          if (parsed.manufacturer) setManufacturer(parsed.manufacturer);
          if (parsed.category) setCategory(parsed.category);
          if (parsed.partText) setPartText(parsed.partText);
          if (parsed.quantity) setQuantity(String(parsed.quantity));
          if (parsed.urgency) setUrgency(parsed.urgency);
          if (parsed.neededByLocal) setNeededByLocal(parsed.neededByLocal);
          if (parsed.machineRef) setMachineRef(parsed.machineRef);
          if (parsed.area) setArea(parsed.area);
          setFieldErrors({});
        }}
      />

      <Card className="py-0">
        <CardContent className="p-4 sm:p-5">
          <form
            ref={formRef}
            onSubmit={handleSubmit}
            noValidate
            className="space-y-3"
          >
            {/* Honeypot */}
            <div className="visually-hidden" aria-hidden="true">
              <label htmlFor="website">Website</label>
              <input
                id="website"
                name="website"
                type="text"
                tabIndex={-1}
                autoComplete="off"
              />
            </div>

            {Object.keys(fieldErrors).length > 0 ? (
              <Alert variant="destructive" data-testid="new-error-summary">
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                <AlertDescription className="text-xs text-on-signal">
                  <span className="font-semibold">
                    Please check the highlighted fields:{' '}
                  </span>
                  {Object.values(fieldErrors).join(' · ')}
                </AlertDescription>
              </Alert>
            ) : null}

            {blockedLive || bannerError?.code === 'blocked_category' ? (
              <Alert
                variant="default"
                className="border-amber-300 bg-amber-50 text-amber-950"
              >
                <AlertTriangle className="h-4 w-4 text-amber-700" aria-hidden="true" />
                <AlertDescription className="text-xs font-medium text-amber-950">
                  {STRINGS.newRequest.blocked}
                </AlertDescription>
              </Alert>
            ) : bannerError ? (
              <Alert variant="destructive">
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                <AlertDescription className="text-xs">
                  {bannerError.message}
                </AlertDescription>
              </Alert>
            ) : null}

            <div className="rounded-xl border border-hairline bg-panel p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Request mode
                </span>
                <div className="inline-flex rounded-lg border border-line bg-raised p-0.5">
                  <button
                    type="button"
                    onClick={() => setIsEmergency(false)}
                    data-testid="mode-normal"
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                      !isEmergency
                        ? 'bg-selected text-brand'
                        : 'text-muted-foreground hover:text-ink'
                    }`}
                  >
                    Normal request
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsEmergency(true);
                      setUrgency('now');
                    }}
                    data-testid="mode-emergency"
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                      isEmergency
                        ? 'bg-indigo-600 text-white'
                        : 'text-muted-foreground hover:text-ink'
                    }`}
                  >
                    <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Emergency (NightShift 24/7)</span>
                  </button>
                </div>
              </div>

              {isEmergency ? (
                <div className="grid gap-3 rounded-lg border border-indigo-200 bg-indigo-50/70 p-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label className="flex items-center gap-1.5 text-xs font-semibold text-indigo-950">
                      <Zap className="h-3.5 w-3.5 text-indigo-700" aria-hidden="true" />
                      <span>Emergency priority *</span>
                    </Label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { value: 'critical', label: 'Critical' },
                          { value: 'high', label: 'High' },
                          { value: 'moderate', label: 'Moderate' },
                        ] as const
                      ).map((p) => (
                        <button
                          key={p.value}
                          type="button"
                          onClick={() => setEmergencyPriority(p.value)}
                          data-testid={`emergency-priority-${p.value}`}
                          className={`min-h-8 rounded-md border px-2 text-xs font-semibold transition-colors ${
                            emergencyPriority === p.value
                              ? 'border-indigo-700 bg-indigo-700 text-white'
                              : 'border-indigo-200 bg-white text-indigo-900 hover:bg-indigo-100'
                          }`}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label
                      htmlFor="estimatedDowntimeCostInr"
                      className="text-xs font-semibold text-indigo-950"
                    >
                      Estimated downtime cost (₹ / hour, optional)
                    </Label>
                    <Input
                      id="estimatedDowntimeCostInr"
                      name="estimatedDowntimeCostInr"
                      type="number"
                      min={0}
                      step={500}
                      value={estimatedDowntimeCostInr}
                      onChange={(e) =>
                        setEstimatedDowntimeCostInr(e.target.value)
                      }
                      placeholder="e.g. 15000"
                      className="h-8 bg-white font-mono text-xs"
                    />
                  </div>
                </div>
              ) : null}
            </div>

            <div className="grid gap-5 lg:grid-cols-[1.18fr_0.82fr]">
              {/* Left Column: Part & Deadline */}
              <fieldset className="space-y-3">
                <legend className="text-sm font-bold text-ink">
                  Part and deadline
                </legend>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="relative space-y-1">
                    <Label htmlFor="partNumber">Part number</Label>
                    <Input
                      id="partNumber"
                      name="partNumber"
                      type="text"
                      value={partNumber}
                      autoCapitalize="characters"
                      autoCorrect="off"
                      spellCheck={false}
                      role="combobox"
                      aria-expanded={showSuggestions && suggestions.length > 0}
                      aria-controls={listboxId}
                      aria-invalid={Boolean(fieldErrors.partNumber)}
                      data-testid="new-part-number"
                      placeholder="e.g. 6205-2RS"
                      onChange={(e) => {
                        const val = e.target.value;
                        setPartNumber(val);
                        if (val.trim().length < 2) setSuggestions([]);
                        setShowSuggestions(true);
                      }}
                      onBlur={() =>
                        setTimeout(() => setShowSuggestions(false), 180)
                      }
                      className="h-9 font-mono"
                    />
                    {fieldErrors.partNumber ? (
                      <p className="text-xs font-medium text-danger-text">
                        {fieldErrors.partNumber}
                      </p>
                    ) : null}

                    {showSuggestions && suggestions.length > 0 ? (
                      <ul
                        id={listboxId}
                        role="listbox"
                        className="absolute z-20 mt-1 max-h-48 w-full overflow-auto rounded-lg border border-line bg-raised shadow-md"
                      >
                        {suggestions.map((hit) => (
                          <li key={hit.id} role="option" aria-selected={false}>
                            <button
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => {
                                setPartNumber(hit.partNumber);
                                setManufacturer(hit.manufacturer);
                                setPartText(hit.description);
                                if (
                                  (CATEGORIES as readonly string[]).includes(
                                    hit.category,
                                  )
                                ) {
                                  setCategory(hit.category);
                                }
                                setShowSuggestions(false);
                              }}
                              className="flex w-full flex-col px-3 py-2 text-left hover:bg-selected"
                            >
                              <span className="font-mono text-xs font-bold text-ink">
                                {hit.manufacturer} {hit.partNumber}
                              </span>
                              <span className="text-xs text-muted-foreground">
                                {hit.description}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="manufacturer">Brand (optional)</Label>
                    <Input
                      id="manufacturer"
                      name="manufacturer"
                      type="text"
                      value={manufacturer}
                      onChange={(e) => setManufacturer(e.target.value)}
                      data-testid="new-brand"
                      placeholder="e.g. SKF, Festo, Schneider"
                      className="h-9"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-[1.35fr_1fr]">
                  <div className="space-y-1">
                    <Label htmlFor="partText">What is it? *</Label>
                    <Input
                      id="partText"
                      name="partText"
                      type="text"
                      required
                      value={partText}
                      onChange={(e) => setPartText(e.target.value)}
                      aria-invalid={Boolean(fieldErrors.partText)}
                      data-testid="new-description"
                      placeholder="e.g. Deep groove ball bearing, motor side"
                      className="h-9"
                    />
                    {fieldErrors.partText ? (
                      <p className="text-xs font-medium text-danger-text">
                        {fieldErrors.partText}
                      </p>
                    ) : null}
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="category">Category *</Label>
                    <input type="hidden" name="category" value={category} />
                    <Select
                      value={category}
                      onValueChange={(v) => {
                        if (v) setCategory(v);
                      }}
                    >
                      <SelectTrigger
                        id="category"
                        data-testid="new-category"
                        className="h-9 w-full"
                      >
                        <SelectValue placeholder="Choose a category" />
                      </SelectTrigger>
                      <SelectContent>
                        {CATEGORIES.map((c) => (
                          <SelectItem key={c} value={c}>
                            {c}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-[0.55fr_1.45fr]">
                  <div className="space-y-1">
                    <Label htmlFor="quantity">Quantity *</Label>
                    <Input
                      id="quantity"
                      name="quantity"
                      type="text"
                      inputMode="numeric"
                      required
                      value={quantity}
                      onChange={(e) => setQuantity(e.target.value)}
                      aria-invalid={Boolean(fieldErrors.quantity)}
                      data-testid="new-quantity"
                      className="h-9"
                    />
                    {fieldErrors.quantity ? (
                      <p className="text-xs font-medium text-danger-text">
                        {fieldErrors.quantity}
                      </p>
                    ) : null}
                  </div>

                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <Label htmlFor="neededByLocal">Needed by (IST) *</Label>
                      <div className="flex gap-2 text-[11px] font-semibold">
                        <button
                          type="button"
                          onClick={() => setNeededByLocal(getPresetIst('2h'))}
                          className="text-link hover:underline"
                        >
                          +2h
                        </button>
                        <button
                          type="button"
                          onClick={() => setNeededByLocal(getPresetIst('6pm'))}
                          className="text-link hover:underline"
                        >
                          6pm
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setNeededByLocal(getPresetIst('tomorrow10am'))
                          }
                          className="text-link hover:underline"
                        >
                          Tom 10am
                        </button>
                      </div>
                    </div>
                    <Input
                      id="neededByLocal"
                      name="neededByLocal"
                      type="datetime-local"
                      required
                      value={neededByLocal}
                      onChange={(e) => setNeededByLocal(e.target.value)}
                      aria-invalid={Boolean(fieldErrors.neededByLocal)}
                      data-testid="new-needed-by"
                      className="h-9 font-mono text-xs"
                    />
                    {fieldErrors.neededByLocal ? (
                      <p className="text-xs font-medium text-danger-text">
                        {fieldErrors.neededByLocal}
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-[1.35fr_0.65fr]">
                  <fieldset className="space-y-1">
                    <legend className="text-sm font-semibold text-ink">
                      How urgent? *
                    </legend>
                    <div className="grid grid-cols-3 gap-1.5">
                      {urgencyOptions.map((opt) => (
                        <label
                          key={opt.value}
                          className={`flex min-h-9 cursor-pointer items-center justify-center rounded-lg border px-2 text-xs font-semibold transition-colors ${
                            urgency === opt.value
                              ? 'border-brand bg-selected text-brand'
                              : 'border-line bg-raised text-muted-foreground hover:bg-hover'
                          }`}
                        >
                          <input
                            type="radio"
                            name="urgency"
                            value={opt.value}
                            checked={urgency === opt.value}
                            onChange={() => setUrgency(opt.value)}
                            data-testid={opt.testId}
                            className="sr-only"
                          />
                          <span>{opt.label}</span>
                        </label>
                      ))}
                    </div>
                  </fieldset>

                  <div className="space-y-1">
                    <Label htmlFor="baselineMinutes">Usual time (min)</Label>
                    <Input
                      id="baselineMinutes"
                      name="baselineMinutes"
                      type="text"
                      inputMode="numeric"
                      value={baselineMinutes}
                      onChange={(e) => setBaselineMinutes(e.target.value)}
                      data-testid="new-baseline"
                      placeholder="e.g. 120"
                      className="h-9"
                    />
                  </div>
                </div>

                <PhotoPicker
                  kind="request"
                  idempotencyKey={idempotencyKey}
                  label="Photo of the part or its label"
                  compact
                  testId="new-photo-input"
                  removeTestId="new-photo-remove"
                  onStateChange={setPhotoState}
                />
              </fieldset>

              {/* Right Column: About you & Submit */}
              <fieldset className="flex flex-col justify-between space-y-3 border-t border-hairline pt-4 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-5">
                <div className="space-y-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <legend className="text-sm font-bold text-ink">
                      About you
                    </legend>
                    <span className="text-[11px] text-muted-foreground">
                      Use fictional demo details
                    </span>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <Label htmlFor="plantName">Plant or company *</Label>
                      <Input
                        id="plantName"
                        name="plantName"
                        type="text"
                        required
                        value={plantName}
                        onChange={(e) => setPlantName(e.target.value)}
                        aria-invalid={Boolean(fieldErrors.plantName)}
                        data-testid="new-plant"
                        placeholder="e.g. Precision Auto"
                        className="h-9"
                      />
                      {fieldErrors.plantName ? (
                        <p className="text-xs font-medium text-danger-text">
                          {fieldErrors.plantName}
                        </p>
                      ) : null}
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor="contactName">Your name *</Label>
                      <Input
                        id="contactName"
                        name="contactName"
                        type="text"
                        required
                        value={contactName}
                        onChange={(e) => setContactName(e.target.value)}
                        aria-invalid={Boolean(fieldErrors.contactName)}
                        data-testid="new-name"
                        placeholder="e.g. Amit Kulkarni"
                        className="h-9"
                      />
                      {fieldErrors.contactName ? (
                        <p className="text-xs font-medium text-danger-text">
                          {fieldErrors.contactName}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <Label htmlFor="phone">Mobile *</Label>
                      <Input
                        id="phone"
                        name="phone"
                        type="tel"
                        autoComplete="tel-national"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        aria-invalid={Boolean(fieldErrors.phone)}
                        data-testid="new-phone"
                        placeholder="10-digit mobile"
                        className="h-9"
                      />
                      {fieldErrors.phone ? (
                        <p className="text-xs font-medium text-danger-text">
                          {fieldErrors.phone}
                        </p>
                      ) : null}
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor="area">Area *</Label>
                      <Input
                        id="area"
                        name="area"
                        type="text"
                        required
                        value={area}
                        onChange={(e) => setArea(e.target.value)}
                        aria-invalid={Boolean(fieldErrors.area)}
                        data-testid="new-area"
                        placeholder="e.g. Bhosari MIDC"
                        className="h-9"
                      />
                      {fieldErrors.area ? (
                        <p className="text-xs font-medium text-danger-text">
                          {fieldErrors.area}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="machineRef">
                      Machine or line reference (optional)
                    </Label>
                    <Input
                      id="machineRef"
                      name="machineRef"
                      type="text"
                      value={machineRef}
                      onChange={(e) => setMachineRef(e.target.value)}
                      data-testid="new-machine"
                      placeholder="e.g. CNC Line 2, Spindle motor"
                      className="h-9"
                    />
                  </div>
                </div>

                <div className="space-y-3 border-t border-line pt-3">
                  <div className="space-y-1">
                    <label className="flex items-start gap-2.5 text-xs leading-relaxed text-ink">
                      <Checkbox
                        name="consent"
                        checked={consent}
                        onCheckedChange={(v) => setConsent(Boolean(v))}
                        aria-invalid={Boolean(fieldErrors.consent)}
                        data-testid="new-consent"
                        className="mt-0.5"
                      />
                      <span>{STRINGS.newRequest.consent}</span>
                    </label>
                    {fieldErrors.consent ? (
                      <p className="text-xs font-medium text-danger-text">
                        {fieldErrors.consent}
                      </p>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => setPrivacyOpen(true)}
                      className="text-xs font-semibold text-link hover:underline"
                    >
                      Privacy summary
                    </button>
                  </div>

                  <Button
                    type="submit"
                    size="lg"
                    data-testid="new-submit"
                    disabled={isPending || photoState.busy || blockedLive}
                    className="w-full min-h-11"
                  >
                    {isPending ? (
                      <>
                        <Loader2
                          className="h-4 w-4 animate-spin"
                          aria-hidden="true"
                        />
                        <span>{STRINGS.newRequest.submitting}</span>
                      </>
                    ) : (
                      <span>{STRINGS.newRequest.submit}</span>
                    )}
                  </Button>
                </div>
              </fieldset>
            </div>
          </form>
        </CardContent>
      </Card>

      <Dialog open={privacyOpen} onOpenChange={setPrivacyOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Privacy summary</DialogTitle>
            <DialogDescription>
              This demo saves request details and compressed photos to coordinate
              urgent spare-part sourcing. Suppliers only see the part details
              and your area, never your personal contact number.
            </DialogDescription>
          </DialogHeader>
        </DialogContent>
      </Dialog>
    </div>
  );
}
