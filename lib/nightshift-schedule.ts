export const NIGHTSHIFT_DAYS = [
  'mon',
  'tue',
  'wed',
  'thu',
  'fri',
  'sat',
  'sun',
] as const;

export type NightShiftDay = (typeof NIGHTSHIFT_DAYS)[number];

export const NIGHTSHIFT_DAY_LABELS: Record<NightShiftDay, string> = {
  mon: 'Mon',
  tue: 'Tue',
  wed: 'Wed',
  thu: 'Thu',
  fri: 'Fri',
  sat: 'Sat',
  sun: 'Sun',
};

export type AvailabilityWindow = {
  start: string; // HH:mm (24h, Asia/Kolkata)
  end: string;   // HH:mm (24h, Asia/Kolkata)
};

export type EmergencyFeeType = 'none' | 'fixed' | 'percent' | 'both';

export type NightShiftScheduleConfig = {
  enabled: boolean;
  availableDays: NightShiftDay[];
  availabilityWindows: AvailabilityWindow[];
  weekendAvailable: boolean;
  holidayAvailable: boolean;
};

export type NightShiftAvailabilityEvaluation = {
  isAvailableNow: boolean;
  reason: string;
  localDay: NightShiftDay;
  localTimeLabel: string;
  isWeekend: boolean;
  isHoliday: boolean;
  activeWindowLabel?: string;
};

/**
 * Default public holidays (MM-DD in Asia/Kolkata) for Maharashtra / India industrial belts.
 * Supports optional override list in evaluation for deterministic testing.
 */
export const DEFAULT_PUBLIC_HOLIDAYS_MMDD: ReadonlySet<string> = new Set([
  '01-26', // Republic Day
  '05-01', // Maharashtra Day / Labour Day
  '08-15', // Independence Day
  '10-02', // Gandhi Jayanti
  '12-25', // Christmas
]);

const IST_OFFSET_MS = 330 * 60_000;
const DAY_INDEX_TO_CODE: readonly NightShiftDay[] = [
  'sun',
  'mon',
  'tue',
  'wed',
  'thu',
  'fri',
  'sat',
];

const TIME_HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function parseTimeToMinutes(hhmm: string): number | null {
  const match = TIME_HHMM_RE.exec(hhmm.trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function formatWindowLabel(w: AvailabilityWindow): string {
  return `${w.start}–${w.end} IST`;
}

function getIstParts(nowMs: number): {
  day: NightShiftDay;
  prevDay: NightShiftDay;
  minutesOfDay: number;
  mmdd: string;
  localTimeLabel: string;
} {
  const ist = new Date(nowMs + IST_OFFSET_MS);
  const dow = ist.getUTCDay();
  const day = DAY_INDEX_TO_CODE[dow];
  const prevDay = DAY_INDEX_TO_CODE[(dow + 6) % 7];
  const hours = ist.getUTCHours();
  const mins = ist.getUTCMinutes();
  const pad = (n: number) => String(n).padStart(2, '0');
  const mm = pad(ist.getUTCMonth() + 1);
  const dd = pad(ist.getUTCDate());

  return {
    day,
    prevDay,
    minutesOfDay: hours * 60 + mins,
    mmdd: `${mm}-${dd}`,
    localTimeLabel: `${pad(hours)}:${pad(mins)} IST`,
  };
}

function isWeekendDay(day: NightShiftDay): boolean {
  return day === 'sat' || day === 'sun';
}

/**
 * Evaluates whether a supplier's NightShift schedule is active at `nowMs` in `Asia/Kolkata` (IST).
 * Handles:
 * - Same-day windows (e.g. 08:00 - 18:00)
 * - Midnight-crossing windows (e.g. 20:00 - 06:00): active on `day` >= 20:00 OR on `nextDay` < 06:00
 *   when `day` was an eligible scheduled day.
 * - Full 24h window when start === end (e.g. 00:00 - 00:00).
 * - Weekend and public holiday flags.
 */
export function evaluateNightShiftAvailability(
  schedule: NightShiftScheduleConfig,
  nowMs: number = Date.now(),
  holidaysMmDd: ReadonlySet<string> = DEFAULT_PUBLIC_HOLIDAYS_MMDD,
): NightShiftAvailabilityEvaluation {
  const ist = getIstParts(nowMs);
  const weekend = isWeekendDay(ist.day);
  const holiday = holidaysMmDd.has(ist.mmdd);

  if (!schedule.enabled) {
    return {
      isAvailableNow: false,
      reason: 'Emergency availability is disabled',
      localDay: ist.day,
      localTimeLabel: ist.localTimeLabel,
      isWeekend: weekend,
      isHoliday: holiday,
    };
  }

  if (holiday && !schedule.holidayAvailable) {
    return {
      isAvailableNow: false,
      reason: 'Supplier is not opted into public holiday coverage',
      localDay: ist.day,
      localTimeLabel: ist.localTimeLabel,
      isWeekend: weekend,
      isHoliday: holiday,
    };
  }

  const daySet = new Set(schedule.availableDays);
  const windows = schedule.availabilityWindows;

  if (windows.length === 0) {
    return {
      isAvailableNow: false,
      reason: 'No availability time windows configured',
      localDay: ist.day,
      localTimeLabel: ist.localTimeLabel,
      isWeekend: weekend,
      isHoliday: holiday,
    };
  }

  const isDayAllowed = (d: NightShiftDay): boolean => {
    if (isWeekendDay(d) && !schedule.weekendAvailable) return false;
    return daySet.has(d);
  };

  for (const w of windows) {
    const startMin = parseTimeToMinutes(w.start);
    const endMin = parseTimeToMinutes(w.end);
    if (startMin === null || endMin === null) continue;

    // 24-hour window (e.g. 00:00 to 00:00)
    if (startMin === endMin) {
      if (isDayAllowed(ist.day)) {
        return {
          isAvailableNow: true,
          reason: `Available 24h (${NIGHTSHIFT_DAY_LABELS[ist.day]})`,
          localDay: ist.day,
          localTimeLabel: ist.localTimeLabel,
          isWeekend: weekend,
          isHoliday: holiday,
          activeWindowLabel: '24h',
        };
      }
      continue;
    }

    // Same-day window (start < end, e.g. 09:00 - 21:00)
    if (startMin < endMin) {
      if (
        isDayAllowed(ist.day) &&
        ist.minutesOfDay >= startMin &&
        ist.minutesOfDay < endMin
      ) {
        return {
          isAvailableNow: true,
          reason: `Inside scheduled window (${formatWindowLabel(w)})`,
          localDay: ist.day,
          localTimeLabel: ist.localTimeLabel,
          isWeekend: weekend,
          isHoliday: holiday,
          activeWindowLabel: formatWindowLabel(w),
        };
      }
      continue;
    }

    // Overnight / midnight-crossing window (start > end, e.g. 20:00 - 06:00)
    // Evening portion belongs to `ist.day`; early-morning portion belongs to `ist.prevDay`'s shift.
    if (isDayAllowed(ist.day) && ist.minutesOfDay >= startMin) {
      return {
        isAvailableNow: true,
        reason: `Inside overnight window (${formatWindowLabel(w)})`,
        localDay: ist.day,
        localTimeLabel: ist.localTimeLabel,
        isWeekend: weekend,
        isHoliday: holiday,
        activeWindowLabel: formatWindowLabel(w),
      };
    }

    if (isDayAllowed(ist.prevDay) && ist.minutesOfDay < endMin) {
      return {
        isAvailableNow: true,
        reason: `Inside overnight shift from ${NIGHTSHIFT_DAY_LABELS[ist.prevDay]} (${formatWindowLabel(w)})`,
        localDay: ist.day,
        localTimeLabel: ist.localTimeLabel,
        isWeekend: weekend,
        isHoliday: holiday,
        activeWindowLabel: formatWindowLabel(w),
      };
    }
  }

  return {
    isAvailableNow: false,
    reason: 'Outside configured NightShift hours or days',
    localDay: ist.day,
    localTimeLabel: ist.localTimeLabel,
    isWeekend: weekend,
    isHoliday: holiday,
  };
}

export function calculateEmergencySurchargeInr(
  baseTotalInr: number,
  feeType: EmergencyFeeType,
  fixedFeeInr: number,
  percentSurcharge: number,
): number {
  const safeBase = Math.max(0, baseTotalInr);
  const safeFixed = Math.max(0, fixedFeeInr);
  const safePct = Math.max(0, percentSurcharge);

  if (feeType === 'none') return 0;
  if (feeType === 'fixed') return Math.round(safeFixed);
  if (feeType === 'percent') return Math.round((safeBase * safePct) / 100);
  return Math.round(safeFixed + (safeBase * safePct) / 100);
}
