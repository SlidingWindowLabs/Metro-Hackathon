import Link from 'next/link';
import { ArrowRight, Camera, CheckCircle2, Clock, ShieldCheck } from 'lucide-react';
import { PublicShell } from '@/components/common/PublicShell';
import { STRINGS } from '@/lib/strings';

export default function HomePage() {
  return (
    <PublicShell>
      <div className="animate-panel space-y-6">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-[#1D4ED8]">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Urgent Breakdown Sourcing</span>
          </div>

          <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-slate-900">
            {STRINGS.home.title}
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
            {STRINGS.home.subtitle}
          </p>

          <Link
            href="/new"
            data-testid="home-request-cta"
            className="mt-6 flex min-h-13 w-full items-center justify-center gap-2 rounded-xl bg-[#1D4ED8] px-5 text-base font-semibold text-white shadow-xs transition-colors hover:bg-[#1E40AF]"
          >
            <span>{STRINGS.home.cta}</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </section>

        <section
          aria-labelledby="how-it-works"
          className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
        >
          <h2
            id="how-it-works"
            className="text-sm font-bold uppercase tracking-wider text-slate-500"
          >
            How it works
          </h2>
          <ol className="mt-4 space-y-4">
            <li className="flex items-start gap-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-900 font-mono text-xs font-bold text-white">
                1
              </span>
              <div>
                <div className="text-sm font-semibold text-slate-900">
                  Describe the part
                </div>
                <p className="text-xs text-slate-600">
                  Enter the exact part number or upload a quick photo of the
                  label.
                </p>
              </div>
            </li>
            <li className="flex items-start gap-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#1D4ED8] font-mono text-xs font-bold text-white">
                2
              </span>
              <div>
                <div className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                  <span>Suppliers confirm stock with a photo</span>
                  <Camera className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                </div>
                <p className="text-xs text-slate-600">
                  Nearby dealers and repair shops reply with price, ready-by
                  time, and an actual item photo.
                </p>
              </div>
            </li>
            <li className="flex items-start gap-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#15803D] font-mono text-xs font-bold text-white">
                3
              </span>
              <div>
                <div className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                  <span>Accept one offer and pick up</span>
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                </div>
                <p className="text-xs text-slate-600">
                  Pick the fastest or lowest-cost option and confirm once
                  fitted.
                </p>
              </div>
            </li>
          </ol>
        </section>

        <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-slate-500" aria-hidden="true" />
            No payments or accounts needed
          </span>
          <Link
            href="/ops/login"
            data-testid="home-operator-link"
            className="font-semibold text-[#1D4ED8] hover:underline"
          >
            {STRINGS.home.operatorLink}
          </Link>
        </div>
      </div>
    </PublicShell>
  );
}
