import Link from 'next/link';
import {
  ArrowRight,
  ScanLine,
  ListChecks,
  PackageCheck,
  Search,
} from 'lucide-react';
import { PublicShell } from '@/components/common/PublicShell';
import { Bearing } from '@/components/home/Bearing';
import { STRINGS } from '@/lib/strings';

const steps = [
  {
    icon: ScanLine,
    title: 'Identify the part',
    detail: 'Enter the part number or upload a clear photo of the label.',
  },
  {
    icon: ListChecks,
    title: 'Compare offers',
    detail:
      'Check stock photos, prices and pickup times from nearby suppliers.',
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
      <div className="bg-linear-to-br from-white to-[#eaf1fc]">
        <div className="mx-auto grid max-w-[1280px] items-center px-5 pt-11 sm:px-8 md:grid-cols-[1.05fr_1fr] md:py-12 lg:py-10">
          <div>
            <h1 className="text-[clamp(2.4rem,5.6vw,4.9rem)] leading-[1.04] tracking-[-0.055em]">
              {STRINGS.home.title}{' '}
              <span className="block text-brand">near you.</span>
            </h1>
            <p className="mt-5 max-w-[43ch] text-pretty text-base leading-relaxed text-muted-foreground lg:text-xl lg:leading-8">
              {STRINGS.home.subtitle}
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-x-7 gap-y-3">
              <Link
                href="/new"
                data-testid="home-request-cta"
                className="inline-flex min-h-13 items-center justify-center gap-4 rounded-md bg-brand px-6 font-semibold text-white shadow-sm transition-colors hover:bg-brand-dark max-sm:w-full"
              >
                {STRINGS.home.cta}
                <ArrowRight size={19} aria-hidden />
              </Link>
              <Link
                href="/requests"
                className="inline-flex min-h-11 items-center justify-center gap-2 font-semibold hover:text-brand max-sm:w-full"
              >
                <Search size={18} aria-hidden /> Track a request
              </Link>
            </div>
          </div>
          <Bearing />
        </div>
      </div>
      <section className="border-t border-hairline">
        <div className="mx-auto max-w-[1280px] px-5 py-9 sm:px-8 lg:py-10">
          <h2 className="text-2xl tracking-tight lg:text-3xl">How it works</h2>
          <ol className="mt-7 grid gap-7 md:grid-cols-3 md:gap-0">
            {steps.map(({ icon: Icon, title, detail }) => (
              <li
                key={title}
                className="flex gap-4 md:px-5 md:first:pl-0 md:last:pr-0 md:not-first:border-l md:border-hairline lg:px-10"
              >
                <Icon
                  className="mt-0.5 size-8 shrink-0 text-brand"
                  strokeWidth={1.6}
                  aria-hidden
                />
                <div>
                  <h3 className="text-lg">{title}</h3>
                  <p className="mt-1.5 max-w-[36ch] leading-relaxed text-muted-foreground">
                    {detail}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </PublicShell>
  );
}
