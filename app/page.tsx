import Link from 'next/link';
import { ArrowRight, Camera, CheckCircle2, Clock } from 'lucide-react';
import { PublicShell } from '@/components/common/PublicShell';
import { GearAssembly } from '@/components/home/GearAssembly';
import { Button } from '@/components/ui/button';
import { STRINGS } from '@/lib/strings';

export default function HomePage() {
  return (
    <PublicShell wide>
      <section className="mx-auto w-full max-w-[1280px] px-5 py-8 sm:py-10 lg:px-8 lg:py-12 space-y-6">
        <div className="grid overflow-hidden rounded-2xl border border-hairline bg-[#0F172A] text-white shadow-md lg:grid-cols-[1.05fr_1fr]">
          <div className="flex flex-col items-start justify-center px-6 py-10 sm:p-12 xl:p-14">
            <h1 className="max-w-[9.5em] font-display text-[clamp(2.4rem,5vw,4.75rem)] leading-[0.98] tracking-[-0.03em]">
              {STRINGS.home.title}
            </h1>
            <p className="mt-5 max-w-[34ch] text-base leading-relaxed text-slate-300 sm:text-lg">
              {STRINGS.home.subtitle}
            </p>
            <Button
              size="lg"
              nativeButton={false}
              className="mt-7 min-h-12 rounded-xl px-6 text-base shadow-sm"
              render={
                <Link href="/new" data-testid="home-request-cta" />
              }
            >
              <span>{STRINGS.home.cta}</span>
              <ArrowRight className="h-[18px] w-[18px]" aria-hidden="true" />
            </Button>
          </div>
          <div className="gear-grid grid items-center border-t border-slate-800 bg-panel p-5 sm:p-8 lg:border-t-0 lg:border-l lg:border-hairline">
            <GearAssembly />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="flex items-start gap-3 rounded-xl border border-hairline bg-raised p-4 shadow-xs">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-selected text-brand">
              <Clock className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-ink">Describe the part</h2>
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                Enter the part number or upload a photo of the label.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3 rounded-xl border border-hairline bg-raised p-4 shadow-xs">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-selected text-brand">
              <Camera className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-ink">Verified stock photos</h2>
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                Nearby dealers reply with price, ready-by time, and an actual item photo.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3 rounded-xl border border-hairline bg-raised p-4 shadow-xs">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-ink">Accept and pick up</h2>
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                Choose the fastest or lowest-cost offer and confirm once fitted.
              </p>
            </div>
          </div>
        </div>
      </section>
    </PublicShell>
  );
}
