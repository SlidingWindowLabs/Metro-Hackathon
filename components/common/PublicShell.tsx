import Link from 'next/link';
import { Wrench } from 'lucide-react';
import { DemoBanner } from '@/components/common/DemoBanner';
import { STRINGS } from '@/lib/strings';

export function PublicShell({
  children,
  showHeader = true,
  maxWidth = 'max-w-[480px]',
}: {
  children: React.ReactNode;
  showHeader?: boolean;
  maxWidth?: string;
}) {
  return (
    <div className="min-h-screen flex flex-col bg-[#F5F6F8] text-[#0B1220]">
      <a
        href="#main-content"
        className="visually-hidden fixed left-3 top-3 z-50 rounded-md bg-[#1D4ED8] px-3 py-2 text-sm font-semibold text-white shadow-md"
      >
        Skip to content
      </a>
      <DemoBanner />
      {showHeader ? (
        <header className="border-b border-slate-200/80 bg-white">
          <div
            className={`mx-auto flex ${maxWidth} items-center justify-between px-4 py-3`}
          >
            <Link
              href="/"
              className="inline-flex items-center gap-2 text-sm font-bold tracking-tight text-slate-900"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-md bg-[#1D4ED8] text-white">
                <Wrench className="h-4 w-4" aria-hidden="true" />
              </span>
              <span>{STRINGS.common.brand}</span>
            </Link>
            <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-slate-500">
              Pimpri · Bhosari · Chakan
            </span>
          </div>
        </header>
      ) : null}
      <main
        id="main-content"
        tabIndex={-1}
        className={`mx-auto w-full flex-1 ${maxWidth} px-4 py-6 outline-none`}
      >
        {children}
      </main>
      <footer className="border-t border-slate-200/80 bg-white/70 py-4 text-center text-xs text-slate-500">
        <div className={`mx-auto ${maxWidth} px-4`}>
          {STRINGS.home.disclaimer}
        </div>
      </footer>
    </div>
  );
}
