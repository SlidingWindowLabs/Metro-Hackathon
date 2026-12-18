import { PublicShell } from '@/components/common/PublicShell';

export default function SupplierConfirmLoading() {
  return (
    <PublicShell showHeader={false}>
      <div className="space-y-4">
        <div className="h-36 w-full animate-pulse rounded-2xl border border-slate-200 bg-white" />
        <div className="h-14 w-full animate-pulse rounded-xl bg-slate-200" />
        <div className="h-14 w-full animate-pulse rounded-xl bg-slate-100" />
      </div>
    </PublicShell>
  );
}
