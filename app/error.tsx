'use client';

import { PublicShell } from '@/components/common/PublicShell';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <PublicShell>
      <div className="rounded-xl border border-red-200 bg-white p-6 shadow-xs">
        <h1 className="text-xl font-bold text-slate-900">
          Something went wrong
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          {error.digest
            ? `Reference: ${error.digest}. Please try again.`
            : 'Please try again in a moment.'}
        </p>
        <button
          type="button"
          onClick={() => reset()}
          className="mt-5 inline-flex min-h-12 items-center justify-center rounded-lg bg-[#1D4ED8] px-5 text-sm font-semibold text-white hover:bg-[#1E40AF]"
        >
          Try again
        </button>
      </div>
    </PublicShell>
  );
}
