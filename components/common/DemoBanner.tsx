import { Badge } from '@/components/ui/badge';
import { STRINGS } from '@/lib/strings';

export function DemoBanner() {
  return null;
}

export function SampleBadge() {
  return (
    <Badge
      variant="secondary"
      className="border-amber-300 bg-amber-50 px-2 py-0.5 font-mono text-[11px] font-semibold tracking-wide text-amber-800"
    >
      {STRINGS.common.sample}
    </Badge>
  );
}
