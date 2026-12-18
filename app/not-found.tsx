import Link from 'next/link';
import { PublicShell } from '@/components/common/PublicShell';

export default function NotFound() {
  return (
    <PublicShell>
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <h1 className="text-xl font-bold text-slate-900">Page not found</h1>
        <p className="mt-2 text-sm text-slate-600">
          The page you wanted does not exist or the link is incomplete.
        </p>
        <Link
          href="/"
          className="mt-5 inline-flex min-h-12 items-center justify-center rounded-lg bg-[#1D4ED8] px-5 text-sm font-semibold text-white hover:bg-[#1E40AF]"
        >
          Go to home
        </Link>
      </div>
    </PublicShell>
  );
}
