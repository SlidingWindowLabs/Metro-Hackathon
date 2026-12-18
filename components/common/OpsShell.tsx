'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  BarChart3,
  ChevronRight,
  Home,
  LayoutGrid,
  LogOut,
  Package,
  Search,
  Truck,
  Users,
  Wrench,
} from 'lucide-react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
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
  const router = useRouter();
  const [quickQuery, setQuickQuery] = useState('');

  const navItems = [
    { href: '/ops', label: 'Dashboard', icon: LayoutGrid, active: pathname === '/ops' },
    {
      href: '/ops/dispatch',
      label: 'Dispatch',
      icon: Truck,
      active: pathname.startsWith('/ops/dispatch'),
    },
    {
      href: '/ops/suppliers',
      label: 'Suppliers',
      icon: Users,
      active: pathname.startsWith('/ops/suppliers'),
    },
    {
      href: '/ops/metrics',
      label: 'Metrics',
      icon: BarChart3,
      active: pathname.startsWith('/ops/metrics'),
    },
    {
      href: '/catalog',
      label: 'Part Catalog',
      icon: Package,
      active: pathname.startsWith('/catalog'),
    },
  ];

  const pageTitle =
    pathname === '/ops'
      ? 'Dashboard'
      : pathname.startsWith('/ops/dispatch')
        ? 'Dispatch'
        : pathname.startsWith('/ops/suppliers')
          ? 'Suppliers'
          : pathname.startsWith('/ops/metrics')
            ? 'Metrics'
            : 'Request Workspace';

  const initials = email
    ? email
        .split('@')[0]
        .slice(0, 2)
        .toUpperCase()
    : 'OP';

  const liveDot =
    liveState === 'live'
      ? 'bg-emerald-600'
      : liveState === 'disconnected'
        ? 'bg-amber-500'
        : 'bg-stone-400';

  const liveLabel =
    liveState === 'live'
      ? 'Live'
      : liveState === 'disconnected'
        ? 'Polling'
        : 'Connecting';

  return (
    <div className="min-h-screen flex flex-col bg-canvas text-ink">
      <a
        href="#ops-main"
        className="visually-hidden fixed left-3 top-3 z-50 rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-on-signal shadow-md"
      >
        Skip to content
      </a>

      <div className="flex flex-1 flex-col lg:grid lg:grid-cols-[58px_minmax(0,1fr)]">
        {/* Slim Icon Rail */}
        <aside className="flex items-center justify-between gap-2 border-b border-hairline bg-panel px-3 py-2 lg:flex-col lg:border-r lg:border-b-0 lg:px-0 lg:py-3">
          <div className="flex items-center gap-2 lg:flex-col lg:gap-3">
            <Link
              href="/"
              aria-label="Missing Spare Part Home"
              className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand text-white shadow-xs transition-colors hover:bg-brand-dark"
            >
              <Wrench className="h-4 w-4" aria-hidden="true" />
            </Link>

            <nav
              aria-label="Operations"
              className="flex items-center gap-1 lg:mt-2 lg:flex-col lg:gap-1.5"
            >
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <Tooltip key={item.href}>
                    <TooltipTrigger
                      render={
                        <Link
                          href={item.href}
                          aria-label={item.label}
                          className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${
                            item.active
                              ? 'bg-selected text-brand'
                              : 'text-muted-foreground hover:bg-hover hover:text-ink'
                          }`}
                        />
                      }
                    >
                      <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                    </TooltipTrigger>
                    <TooltipContent side="right">{item.label}</TooltipContent>
                  </Tooltip>
                );
              })}

              <Tooltip>
                <TooltipTrigger
                  render={
                    <Link
                      href="/ops/metrics"
                      aria-label="Metrics"
                      className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${
                        pathname.startsWith('/ops/metrics')
                          ? 'bg-selected text-brand'
                          : 'text-muted-foreground hover:bg-hover hover:text-ink'
                      }`}
                    />
                  }
                >
                  <BarChart3 className="h-[18px] w-[18px]" aria-hidden="true" />
                </TooltipTrigger>
                <TooltipContent side="right">Metrics</TooltipContent>
              </Tooltip>
            </nav>
          </div>

          <form action={signOutAction}>
            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="submit"
                    aria-label="Sign out"
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-hover hover:text-ink"
                  />
                }
              >
                <LogOut className="h-[18px] w-[18px]" aria-hidden="true" />
              </TooltipTrigger>
              <TooltipContent side="right">Sign out</TooltipContent>
            </Tooltip>
          </form>
        </aside>

        {/* Main Column */}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex h-14 items-center justify-between gap-4 border-b border-hairline bg-panel px-4 lg:px-7">
            <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
              <Link
                href="/ops"
                aria-label="Dashboard"
                className="hover:text-ink"
              >
                <Home className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
              <ChevronRight className="h-3.5 w-3.5 text-line" aria-hidden="true" />
              <span className="font-semibold text-ink">{pageTitle}</span>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const q = quickQuery.trim();
                router.push(q ? `/ops?q=${encodeURIComponent(q)}` : '/ops');
              }}
              className="relative hidden w-full max-w-md md:block"
            >
              <Search
                className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                type="search"
                value={quickQuery}
                onChange={(e) => setQuickQuery(e.target.value)}
                placeholder="Search requests, parts or areas..."
                aria-label="Quick search"
                className="h-9 w-full rounded-lg border border-hairline bg-raised pl-9 pr-3 text-xs text-ink placeholder:text-disabled focus:border-brand focus:outline-none"
              />
            </form>

            <div className="flex items-center gap-2.5">
              <span
                data-testid="ops-live"
                className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-raised px-2.5 py-1 text-[11px] font-medium text-muted-foreground"
              >
                <span className={`h-1.5 w-1.5 rounded-full ${liveDot}`} />
                <span>{liveLabel}</span>
              </span>

              <div className="flex items-center gap-2 rounded-full border border-hairline bg-raised py-1 pr-3 pl-1">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-selected font-mono text-[11px] font-bold text-brand">
                  {initials}
                </span>
                <span className="hidden max-w-[140px] truncate text-xs font-medium text-ink sm:inline">
                  {email ?? 'Operator'}
                </span>
              </div>
            </div>
          </header>

          <main
            id="ops-main"
            tabIndex={-1}
            className="mx-auto w-full max-w-[1360px] flex-1 px-4 py-6 outline-none lg:px-8"
          >
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}
