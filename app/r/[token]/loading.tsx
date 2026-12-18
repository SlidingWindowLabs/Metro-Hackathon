import { PublicShell } from '@/components/common/PublicShell';

export default function BuyerTrackingLoading() {
  return (
    <PublicShell showHeader={false}>
      <div className="space-y-4">
        <div className="h-28 w-full animate-pulse rounded-2xl border border-slate-200 bg-white" />
        <div className="h-44 w-full animate-pulse rounded-2xl border border-slate-200 bg-white" />
        <div className="h-36 w-full animate-pulse rounded-2xl border border-slate-200 bg-white" />
      </div>
    </PublicShell>
  );
}
