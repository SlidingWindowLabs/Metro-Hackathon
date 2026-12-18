import { PublicShell } from '@/components/common/PublicShell';

export default function NewRequestLoading() {
  return (
    <PublicShell>
      <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6">
        <div className="h-7 w-48 animate-pulse rounded bg-slate-200" />
        <div className="h-12 w-full animate-pulse rounded-lg bg-slate-100" />
        <div className="h-12 w-full animate-pulse rounded-lg bg-slate-100" />
        <div className="h-24 w-full animate-pulse rounded-lg bg-slate-100" />
        <div className="h-12 w-full animate-pulse rounded-xl bg-slate-200" />
      </div>
    </PublicShell>
  );
}
