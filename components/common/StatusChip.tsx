import {
  AlertTriangle,
  CheckCircle2,
  CircleDot,
  Clock,
  PackageCheck,
  Search,
  Sparkles,
  Truck,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import type { OfferStatus, RequestStatus } from '@/lib/contracts';

const REQUEST_STYLE: Record<
  RequestStatus,
  { buyer: string; operator: string; cls: string; icon: typeof Clock }
> = {
  NEW: {
    buyer: 'Request received',
    operator: 'New',
    cls: 'border-slate-300 bg-slate-100 text-slate-800',
    icon: Clock,
  },
  SOURCING: {
    buyer: 'Finding your part',
    operator: 'Sourcing',
    cls: 'border-blue-200 bg-blue-50 text-blue-800',
    icon: Search,
  },
  OFFER_RECEIVED: {
    buyer: 'Offer ready',
    operator: 'Offer ready',
    cls: 'border-amber-300 bg-amber-50 text-amber-900',
    icon: Sparkles,
  },
  ACCEPTED: {
    buyer: 'Offer accepted',
    operator: 'Accepted',
    cls: 'border-indigo-200 bg-indigo-50 text-indigo-800',
    icon: CheckCircle2,
  },
  READY: {
    buyer: 'On its way or ready',
    operator: 'Ready',
    cls: 'border-teal-200 bg-teal-50 text-teal-800',
    icon: Truck,
  },
  RECEIVED: {
    buyer: 'Received',
    operator: 'Received',
    cls: 'border-teal-200 bg-teal-50 text-teal-800',
    icon: PackageCheck,
  },
  CLOSED_FITTED: {
    buyer: 'Done, part fitted',
    operator: 'Fitted',
    cls: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    icon: CheckCircle2,
  },
  CLOSED_MISMATCH: {
    buyer: 'Closed, part did not fit',
    operator: 'Mismatch',
    cls: 'border-red-200 bg-red-50 text-red-800',
    icon: AlertTriangle,
  },
  NO_SUPPLY: {
    buyer: 'No stock found',
    operator: 'No supply',
    cls: 'border-red-200 bg-red-50 text-red-800',
    icon: XCircle,
  },
  CANCELLED: {
    buyer: 'Cancelled',
    operator: 'Cancelled',
    cls: 'border-slate-300 bg-slate-100 text-slate-600',
    icon: XCircle,
  },
};

export function StatusChip({
  status,
  audience = 'buyer',
  testId,
}: {
  status: RequestStatus;
  audience?: 'buyer' | 'operator';
  testId?: string;
}) {
  const cfg = REQUEST_STYLE[status] ?? REQUEST_STYLE.NEW;
  const Icon = cfg.icon ?? CircleDot;
  return (
    <Badge
      data-testid={testId}
      className={`h-auto border px-2.5 py-0.5 text-xs font-semibold ${cfg.cls}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{audience === 'operator' ? cfg.operator : cfg.buyer}</span>
    </Badge>
  );
}

const OFFER_STYLE: Record<OfferStatus, { label: string; cls: string }> = {
  requested: { label: 'Waiting', cls: 'border-slate-300 bg-slate-100 text-slate-700' },
  confirmed: { label: 'Confirmed', cls: 'border-emerald-200 bg-emerald-50 text-emerald-800' },
  declined: { label: 'Declined', cls: 'border-red-200 bg-red-50 text-red-800' },
  no_reply: { label: 'No reply', cls: 'border-amber-200 bg-amber-50 text-amber-800' },
  accepted: { label: 'Accepted', cls: 'border-indigo-200 bg-indigo-50 text-indigo-800' },
  not_selected: { label: 'Not selected', cls: 'border-slate-200 bg-slate-50 text-slate-500' },
  withdrawn: { label: 'Withdrawn', cls: 'border-slate-200 bg-slate-50 text-slate-500' },
};

export function OfferStatusChip({ status }: { status: OfferStatus }) {
  const cfg = OFFER_STYLE[status] ?? OFFER_STYLE.requested;
  return (
    <Badge className={`h-auto border px-2 py-0.5 text-xs font-semibold ${cfg.cls}`}>
      {cfg.label}
    </Badge>
  );
}
