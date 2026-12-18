const IST_ZONE = 'Asia/Kolkata';

const IST_DATE_TIME_FMT = new Intl.DateTimeFormat('en-IN', {
  timeZone: IST_ZONE,
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

const IST_TIME_FMT = new Intl.DateTimeFormat('en-IN', {
  timeZone: IST_ZONE,
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

const INR_FMT = new Intl.NumberFormat('en-IN', {
  maximumFractionDigits: 2,
});

export function formatIstDateTime(iso: string | Date): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return String(iso);
  return IST_DATE_TIME_FMT.format(d);
}

export function formatIstTime(iso: string | Date): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return String(iso);
  return IST_TIME_FMT.format(d);
}

export function formatInr(amount: number): string {
  return `Rs ${INR_FMT.format(amount)}`;
}

export function formatRelativeAge(iso: string, nowMs = Date.now()): string {
  const diffMin = Math.max(0, Math.floor((nowMs - Date.parse(iso)) / 60_000));
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin} min`;
  const hours = Math.floor(diffMin / 60);
  if (hours < 24) return `${hours} hr`;
  const days = Math.floor(hours / 24);
  return `${days} d`;
}

export function toIstLocalInput(isoOrMs: string | number): string {
  const ms = typeof isoOrMs === 'number' ? isoOrMs : Date.parse(isoOrMs);
  if (Number.isNaN(ms)) return '';
  const d = new Date(ms + 330 * 60_000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}
