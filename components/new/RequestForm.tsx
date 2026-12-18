'use client';

import { useEffect, useId, useRef, useState, useTransition } from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { PhotoPicker } from '@/components/photo/PhotoPicker';
import {
  CATEGORIES,
  CreateRequestSchema,
  hasBlockedKeyword,
  type CatalogPartHit,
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

export function RequestForm() {
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [isPending, startTransition] = useTransition();

  const [partNumber, setPartNumber] = useState('');
  const [manufacturer, setManufacturer] = useState('');
  const [partText, setPartText] = useState('');
  const [category, setCategory] = useState<string>(CATEGORIES[0]);
  const [photoState, setPhotoState] = useState<{
    path?: string;
    busy: boolean;
    error?: string;
  }>({ busy: false });
  const [quantity, setQuantity] = useState('1');
  const [neededByLocal, setNeededByLocal] = useState(() => getPresetIst('2h'));
  const [urgency, setUrgency] = useState<Urgency>('now');
  const [baselineMinutes, setBaselineMinutes] = useState('');
  const [plantName, setPlantName] = useState('');
  const [contactName, setContactName] = useState('');
  const [phone, setPhone] = useState('');
  const [area, setArea] = useState('');
  const [machineRef, setMachineRef] = useState('');
  const [consent, setConsent] = useState(false);

  const [suggestions, setSuggestions] = useState<CatalogPartHit[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [bannerError, setBannerError] = useState<{
    code: string;
    message: string;
  } | null>(null);

  const formRef = useRef<HTMLFormElement>(null);
  const listboxId = useId();
  const blockedLive = hasBlockedKeyword(partText, partNumber, manufacturer, machineRef);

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

  const inputCls =
    'min-h-12 w-full rounded-lg border border-slate-300 bg-white px-3.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-[#1D4ED8] focus:outline-none';

  return (
    <form
      ref={formRef}
      onSubmit={handleSubmit}
      noValidate
      className="animate-panel space-y-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6"
    >
      <div>
        <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
          {STRINGS.newRequest.title}
        </h1>
        <p className="mt-1 text-xs text-slate-600">
          Takes about 60 seconds. Fields marked * are required.
        </p>
      </div>

      {Object.keys(fieldErrors).length > 0 ? (
        <div
          role="alert"
          data-testid="new-error-summary"
          className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-900"
        >
          <p className="font-semibold">Please check the highlighted fields:</p>
          <ul className="mt-1 list-disc pl-5 text-xs">
            {Object.entries(fieldErrors).map(([k, v]) => (
              <li key={k}>{v}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {blockedLive || bannerError?.code === 'blocked_category' ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
          <span>{STRINGS.newRequest.blocked}</span>
        </div>
      ) : bannerError ? (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900"
        >
          {bannerError.message}
        </div>
      ) : null}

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

      <fieldset className="space-y-4">
        <legend className="text-xs font-bold uppercase tracking-wider text-slate-500">
          1. Part details
        </legend>

        <div className="relative">
          <label
            htmlFor="partNumber"
            className="block text-sm font-semibold text-slate-900"
          >
            Part number
          </label>
          <input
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
            aria-describedby="partNumber-hint partNumber-err"
            aria-invalid={Boolean(fieldErrors.partNumber)}
            data-testid="new-part-number"
            placeholder="e.g. 6205-2RS"
            onChange={(e) => {
              const val = e.target.value;
              setPartNumber(val);
              if (val.trim().length < 2) {
                setSuggestions([]);
              }
              setShowSuggestions(true);
            }}
            onBlur={() => setTimeout(() => setShowSuggestions(false), 180)}
            className={`${inputCls} mt-1.5 font-mono`}
          />
          <p id="partNumber-hint" className="mt-1 text-xs text-slate-500">
            {STRINGS.newRequest.partNumberHint}
          </p>
          {fieldErrors.partNumber ? (
            <p id="partNumber-err" className="mt-1 text-xs font-medium text-red-700">
              {fieldErrors.partNumber}
            </p>
          ) : null}

          {showSuggestions && suggestions.length > 0 ? (
            <ul
              id={listboxId}
              role="listbox"
              className="absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-xl border border-slate-200 bg-white shadow-lg"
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
                      if ((CATEGORIES as readonly string[]).includes(hit.category)) {
                        setCategory(hit.category);
                      }
                      setShowSuggestions(false);
                    }}
                    className="flex w-full flex-col px-3.5 py-2.5 text-left hover:bg-blue-50"
                  >
                    <span className="font-mono text-sm font-bold text-slate-900">
                      {hit.manufacturer} {hit.partNumber}
                    </span>
                    <span className="text-xs text-slate-600">
                      {hit.description}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        <div>
          <label
            htmlFor="manufacturer"
            className="block text-sm font-semibold text-slate-900"
          >
            Brand (optional)
          </label>
          <input
            id="manufacturer"
            name="manufacturer"
            type="text"
            value={manufacturer}
            onChange={(e) => setManufacturer(e.target.value)}
            data-testid="new-brand"
            placeholder="e.g. SKF, Festo, Schneider"
            className={`${inputCls} mt-1.5`}
          />
        </div>

        <div>
          <label
            htmlFor="partText"
            className="block text-sm font-semibold text-slate-900"
          >
            What is it? *
          </label>
          <input
            id="partText"
            name="partText"
            type="text"
            required
            value={partText}
            onChange={(e) => setPartText(e.target.value)}
            aria-describedby={fieldErrors.partText ? 'partText-err' : undefined}
            aria-invalid={Boolean(fieldErrors.partText)}
            data-testid="new-description"
            placeholder="e.g. Deep groove ball bearing, motor side"
            className={`${inputCls} mt-1.5`}
          />
          {fieldErrors.partText ? (
            <p id="partText-err" className="mt-1 text-xs font-medium text-red-700">
              {fieldErrors.partText}
            </p>
          ) : null}
        </div>

        <div>
          <label
            htmlFor="category"
            className="block text-sm font-semibold text-slate-900"
          >
            Category *
          </label>
          <select
            id="category"
            name="category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            data-testid="new-category"
            className={`${inputCls} mt-1.5`}
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <PhotoPicker
          kind="request"
          idempotencyKey={idempotencyKey}
          label="Photo of the part or its label"
          hint={STRINGS.newRequest.photoHint}
          testId="new-photo-input"
          removeTestId="new-photo-remove"
          onStateChange={setPhotoState}
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="quantity"
              className="block text-sm font-semibold text-slate-900"
            >
              Quantity *
            </label>
            <input
              id="quantity"
              name="quantity"
              type="text"
              inputMode="numeric"
              required
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              aria-invalid={Boolean(fieldErrors.quantity)}
              data-testid="new-quantity"
              className={`${inputCls} mt-1.5`}
            />
            {fieldErrors.quantity ? (
              <p className="mt-1 text-xs font-medium text-red-700">
                {fieldErrors.quantity}
              </p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="neededByLocal"
              className="block text-sm font-semibold text-slate-900"
            >
              Needed by (IST) *
            </label>
            <input
              id="neededByLocal"
              name="neededByLocal"
              type="datetime-local"
              required
              value={neededByLocal}
              onChange={(e) => setNeededByLocal(e.target.value)}
              aria-invalid={Boolean(fieldErrors.neededByLocal)}
              data-testid="new-needed-by"
              className={`${inputCls} mt-1.5`}
            />
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {(
                [
                  ['2h', 'In 2 hours'],
                  ['6pm', 'Today 6 pm'],
                  ['tomorrow10am', 'Tomorrow 10 am'],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setNeededByLocal(getPresetIst(k))}
                  className="rounded-full border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  {lbl}
                </button>
              ))}
            </div>
            {fieldErrors.neededByLocal ? (
              <p className="mt-1 text-xs font-medium text-red-700">
                {fieldErrors.neededByLocal}
              </p>
            ) : null}
          </div>
        </div>

        <fieldset>
          <legend className="text-sm font-semibold text-slate-900">
            How urgent? *
          </legend>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {(
              [
                ['now', 'Now', 'new-urgency-now'],
                ['today', 'Today', 'new-urgency-today'],
                ['this_week', 'This week', 'new-urgency-week'],
              ] as const
            ).map(([val, lbl, tid]) => (
              <label
                key={val}
                className={`flex min-h-12 cursor-pointer items-center justify-center rounded-lg border text-sm font-semibold ${
                  urgency === val
                    ? 'border-[#1D4ED8] bg-blue-50 text-[#1D4ED8]'
                    : 'border-slate-300 bg-white text-slate-700'
                }`}
              >
                <input
                  type="radio"
                  name="urgency"
                  value={val}
                  checked={urgency === val}
                  onChange={() => setUrgency(val)}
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
            htmlFor="baselineMinutes"
            className="block text-sm font-semibold text-slate-900"
          >
            How long does finding this part usually take? (minutes, optional)
          </label>
          <input
            id="baselineMinutes"
            name="baselineMinutes"
            type="text"
            inputMode="numeric"
            value={baselineMinutes}
            onChange={(e) => setBaselineMinutes(e.target.value)}
            data-testid="new-baseline"
            placeholder="e.g. 240"
            className={`${inputCls} mt-1.5`}
          />
        </div>
      </fieldset>

      <hr className="border-slate-200" />

      <fieldset className="space-y-4">
        <legend className="text-xs font-bold uppercase tracking-wider text-slate-500">
          2. About you
        </legend>

        <div>
          <label
            htmlFor="plantName"
            className="block text-sm font-semibold text-slate-900"
          >
            Plant or company *
          </label>
          <input
            id="plantName"
            name="plantName"
            type="text"
            required
            autoComplete="organization"
            value={plantName}
            onChange={(e) => setPlantName(e.target.value)}
            aria-invalid={Boolean(fieldErrors.plantName)}
            data-testid="new-plant"
            className={`${inputCls} mt-1.5`}
          />
          {fieldErrors.plantName ? (
            <p className="mt-1 text-xs font-medium text-red-700">
              {fieldErrors.plantName}
            </p>
          ) : null}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="contactName"
              className="block text-sm font-semibold text-slate-900"
            >
              Your name *
            </label>
            <input
              id="contactName"
              name="contactName"
              type="text"
              required
              autoComplete="name"
              value={contactName}
              onChange={(e) => setContactName(e.target.value)}
              aria-invalid={Boolean(fieldErrors.contactName)}
              data-testid="new-name"
              className={`${inputCls} mt-1.5`}
            />
            {fieldErrors.contactName ? (
              <p className="mt-1 text-xs font-medium text-red-700">
                {fieldErrors.contactName}
              </p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="phone"
              className="block text-sm font-semibold text-slate-900"
            >
              Mobile *
            </label>
            <input
              id="phone"
              name="phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel-national"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              aria-invalid={Boolean(fieldErrors.phone)}
              data-testid="new-phone"
              placeholder="10-digit mobile"
              className={`${inputCls} mt-1.5`}
            />
            {fieldErrors.phone ? (
              <p className="mt-1 text-xs font-medium text-red-700">
                {fieldErrors.phone}
              </p>
            ) : null}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="area"
              className="block text-sm font-semibold text-slate-900"
            >
              Area *
            </label>
            <input
              id="area"
              name="area"
              type="text"
              required
              value={area}
              onChange={(e) => setArea(e.target.value)}
              aria-invalid={Boolean(fieldErrors.area)}
              data-testid="new-area"
              placeholder="e.g. Bhosari MIDC"
              className={`${inputCls} mt-1.5`}
            />
            {fieldErrors.area ? (
              <p className="mt-1 text-xs font-medium text-red-700">
                {fieldErrors.area}
              </p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="machineRef"
              className="block text-sm font-semibold text-slate-900"
            >
              Machine or line (optional)
            </label>
            <input
              id="machineRef"
              name="machineRef"
              type="text"
              value={machineRef}
              onChange={(e) => setMachineRef(e.target.value)}
              placeholder="e.g. CNC Line 2"
              className={`${inputCls} mt-1.5`}
            />
          </div>
        </div>

        <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
          <input
            id="consent"
            name="consent"
            type="checkbox"
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
            data-testid="new-consent"
            className="mt-1 h-5 w-5 shrink-0 accent-[#1D4ED8]"
          />
          <label htmlFor="consent" className="text-xs leading-relaxed text-slate-700">
            {STRINGS.newRequest.consent}
          </label>
        </div>
        {fieldErrors.consent ? (
          <p className="text-xs font-medium text-red-700">
            {fieldErrors.consent}
          </p>
        ) : null}
      </fieldset>

      <button
        type="submit"
        disabled={isPending || photoState.busy || blockedLive}
        data-testid="new-submit"
        className="flex min-h-13 w-full items-center justify-center gap-2 rounded-xl bg-[#1D4ED8] px-5 text-base font-semibold text-white shadow-xs transition-colors hover:bg-[#1E40AF] disabled:cursor-not-allowed disabled:opacity-50"
      >
        {isPending ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            <span>{STRINGS.newRequest.submitting}</span>
          </>
        ) : (
          <span>{STRINGS.newRequest.submit}</span>
        )}
      </button>
    </form>
  );
}
