import Link from 'next/link';
import { ArrowRight, ScanLine, Camera, PackageCheck } from 'lucide-react';
import { PublicShell } from '@/components/common/PublicShell';
import { GearAssembly } from '@/components/home/GearAssembly';
import { STRINGS } from '@/lib/strings';

const steps = [
  {
    icon: ScanLine,
    title: 'Identify the part',
    detail: 'Enter the part number or upload a clear photo of the label.',
  },
  {
    icon: Camera,
    title: 'Compare offers',
    detail: 'Compare photos, prices and pickup times from local suppliers.',
  },
  {
    icon: PackageCheck,
    title: 'Pick up your part',
    detail: 'Accept an offer, collect the part and confirm it fits.',
  },
];

export default function HomePage() {
  return (
    <PublicShell wide>
      <div className="mx-auto max-w-[1280px] space-y-5 px-4 py-6 sm:px-8 sm:py-10 lg:py-12">
        <section className="grid overflow-hidden rounded-xl border border-line bg-ink shadow-sm md:grid-cols-[1.05fr_1fr]">
          <div className="flex flex-col items-start justify-center px-6 py-9 text-white sm:p-10 md:p-7 lg:p-11 xl:p-14">
            <h1 className="max-w-[9em] text-balance text-[clamp(2.3rem,5vw,4.5rem)] leading-[1.02] tracking-[-0.045em]">
              {STRINGS.home.title}
            </h1>
            <p className="mt-5 max-w-[38ch] text-pretty text-base leading-relaxed text-neutral-200 lg:text-lg">
              {STRINGS.home.subtitle}
            </p>
            <Link
              href="/new"
              data-testid="home-request-cta"
              className="mt-7 inline-flex min-h-12 items-center justify-center gap-4 rounded-md bg-teal-300 px-6 font-semibold text-ink transition-colors hover:bg-teal-200 focus-visible:outline-white"
            >
              {STRINGS.home.cta}
              <ArrowRight size={19} aria-hidden />
            </Link>
          </div>
          <GearAssembly />
        </section>
        <ol
          aria-label="How it works"
          className="grid gap-3 md:grid-cols-3 lg:gap-5"
        >
          {steps.map(({ icon: Icon, title, detail }) => (
            <li
              key={title}
              className="flex gap-3 rounded-xl border border-hairline bg-raised p-4 lg:gap-4 lg:p-5"
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-md bg-selected text-brand">
                <Icon size={21} strokeWidth={1.8} aria-hidden />
              </span>
              <div>
                <h2 className="text-base tracking-tight lg:text-lg">{title}</h2>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground lg:text-[15px]">
                  {detail}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </PublicShell>
  );
}
