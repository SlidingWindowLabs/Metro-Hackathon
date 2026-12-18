'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Activity,
  BarChart3,
  Download,
  ListChecks,
  LogOut,
  Wrench,
} from 'lucide-react';
import { DemoBanner } from '@/components/common/DemoBanner';
import { signOutAction } from '@/server/actions/auth';

export function OpsShell({
  children,
  email,
  liveState = 'connecting',
}: {
  children: React.ReactNode;
  email?: string;
  liveState?: 'live' | 'disconnected' | 'connecting';
}) {
  const pathname = usePathname();

  const navItems = [
    { href: '/ops', label: 'Queue', icon: ListChecks, active: pathname === '/ops' },
    {
      href: '/ops/metrics',
      label: 'Metrics',
      icon: BarChart3,
      active: pathname.startsWith('/ops/metrics'),
    },
  ];

  const liveLabel =
    liveState === 'live'
      ? 'Live connection'
      : liveState === 'disconnected'
        ? 'Reconnecting (15s poll)'
        : 'Connecting...';
  const liveDot =
    liveState === 'live'
      ? 'bg-emerald-400'
      : liveState === 'disconnected'
        ? 'bg-amber-400'
        : 'bg-slate-400';

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F6F8] text-[#0B1220]">
      <a
        href="#ops-main"
        className="visually-hidden fixed left-3 top-3 z-50 rounded-md bg-[#1D4ED8] px-3 py-2 text-sm font-semibold text-white shadow-md"
      >
        Skip to content
      </a>
      <DemoBanner />
      <div className="flex flex-1 flex-col lg:flex-row">
        <aside className="flex w-full shrink-0 flex-col justify-between bg-[#0B1220] text-slate-200 lg:w-60">
          <div className="p-4">
            <Link
              href="/ops"
              className="flex items-center gap-2.5 text-white"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#1D4ED8] text-white">
                <Wrench className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <div className="text-sm font-bold leading-tight">
                  Missing Part Ops
                </div>
                <div className="text-[11px] text-slate-400">
                  Concierge Dispatch
                </div>
              </div>
            </Link>

            <nav aria-label="Operations" className="mt-6 flex gap-2 lg:flex-col">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex min-h-10 items-center gap-2.5 rounded-lg px-3 text-sm font-medium transition-colors ${
                      item.active
                        ? 'bg-[#1D4ED8] text-white'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  window.location.assign('/ops/export?type=requests');
                }}
                className="flex min-h-10 w-full items-center gap-2.5 rounded-lg px-3 text-left text-sm font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
              >
                <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Export CSV</span>
              </button>
            </nav>
          </div>

          <div className="border-t border-slate-800 p-4 text-xs">
            <div
              data-testid="ops-live"
              className="flex items-center gap-2 text-slate-300"
            >
              <span className={`h-2 w-2 rounded-full ${liveDot}`} />
              <Activity className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              <span>{liveLabel}</span>
            </div>
            {email ? (
              <div className="mt-2 truncate font-mono text-[11px] text-slate-400">
                {email}
              </div>
            ) : null}
            <form action={signOutAction} className="mt-3">
              <button
                type="submit"
                className="inline-flex min-h-9 w-full items-center gap-2 rounded-md border border-slate-700 px-3 text-xs font-medium text-slate-200 hover:bg-slate-800"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sign out</span>
              </button>
            </form>
          </div>
        </aside>

        <main
          id="ops-main"
          tabIndex={-1}
          className="flex-1 px-4 py-6 outline-none sm:px-6 lg:px-8"
        >
          <div className="mx-auto max-w-[1280px]">{children}</div>
        </main>
      </div>
    </div>
  );
}
