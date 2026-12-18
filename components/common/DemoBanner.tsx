import { Info } from 'lucide-react';
import { STRINGS } from '@/lib/strings';

export function DemoBanner() {
  if (process.env.NEXT_PUBLIC_DEMO_MODE === 'false') return null;

  return (
    <div
      role="note"
      className="border-b border-sky-200 bg-sky-50 px-4 py-2 text-xs font-medium text-sky-900"
    >
      <div className="mx-auto flex max-w-6xl items-center justify-center gap-2 text-center">
        <Info className="h-3.5 w-3.5 shrink-0 text-sky-700" aria-hidden="true" />
        <span>{STRINGS.common.demoBanner}</span>
      </div>
    </div>
  );
}

export function SampleBadge() {
  return (
    <span className="inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 font-mono text-[11px] font-semibold tracking-wide text-amber-800">
      {STRINGS.common.sample}
    </span>
  );
}
