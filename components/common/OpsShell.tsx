'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  BarChart3,
  Brain,
  ChevronRight,
  Home,
  LayoutGrid,
  LogOut,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Truck,
  Users,
  Warehouse,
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
  const [expanded, setExpanded] = useState(false);

  const navItems = [
    { href: '/ops', label: 'Dashboard', icon: LayoutGrid, active: pathname === '/ops' },
    {
      href: '/ops/relaybrain',
      label: 'RelayBrain',
      icon: Brain,
      active: pathname.startsWith('/ops/relaybrain'),
    },
    {
      href: '/ops/reserve',
      label: 'RelayReserve',
      icon: Warehouse,
      active: pathname.startsWith('/ops/reserve'),
    },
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
      : pathname.startsWith('/ops/relaybrain')
        ? 'RelayBrain Intelligence'
        : pathname.startsWith('/ops/reserve')
          ? 'RelayReserve'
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

      <div
        className={`flex flex-1 flex-col transition-[grid-template-columns] duration-200 lg:grid ${
          expanded
            ? 'lg:grid-cols-[224px_minmax(0,1fr)]'
            : 'lg:grid-cols-[58px_minmax(0,1fr)]'
        }`}
      >
        {/* Expandable Icon Rail (collapsed by default) */}
        <aside
          className={`flex items-center justify-between gap-2 border-b border-hairline bg-panel px-3 py-2 lg:flex-col lg:items-stretch lg:border-r lg:border-b-0 lg:py-3 ${
            expanded ? 'lg:px-3' : 'lg:px-0'
          }`}
        >
          <div
            className={`flex items-center gap-2 lg:flex-col lg:gap-3 ${
              expanded ? 'lg:items-stretch' : 'lg:items-center'
            }`}
          >
            <Link
              href="/"
              aria-label="Missing Spare Part Home"
              className={`flex h-9 items-center rounded-lg transition-colors ${
                expanded
                  ? 'gap-2.5 px-1 text-ink hover:bg-hover'
                  : 'w-9 justify-center bg-brand text-white shadow-xs hover:bg-brand-dark'
              }`}
            >
              <span
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand text-white ${
                  expanded ? 'h-8 w-8 shadow-xs' : ''
                }`}
              >
                <Wrench className="h-4 w-4" aria-hidden="true" />
              </span>
              {expanded ? (
                <span className="hidden truncate font-display text-sm font-bold tracking-tight text-ink lg:inline">
                  Missing Part Ops
                </span>
              ) : null}
            </Link>

            <nav
              aria-label="Operations"
              className={`flex items-center gap-1 lg:mt-2 lg:flex-col lg:gap-1.5 ${
                expanded ? 'lg:items-stretch' : 'lg:items-center'
              }`}
            >
              {navItems.map((item) => {
                const Icon = item.icon;
                const linkCls = `flex h-9 items-center rounded-lg text-sm font-medium transition-colors ${
                  expanded ? 'lg:w-full lg:gap-2.5 lg:px-2.5' : 'w-9 justify-center'
                } ${
                  item.active
                    ? 'bg-selected text-brand'
                    : 'text-muted-foreground hover:bg-hover hover:text-ink'
                }`;

                if (expanded) {
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-label={item.label}
                      className={linkCls}
                    >
                      <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                      <span className="hidden truncate lg:inline">{item.label}</span>
                    </Link>
                  );
                }

                return (
                  <Tooltip key={item.href}>
                    <TooltipTrigger
                      render={
                        <Link
                          href={item.href}
                          aria-label={item.label}
                          className={linkCls}
                        />
                      }
                    >
                      <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                    </TooltipTrigger>
                    <TooltipContent side="right">{item.label}</TooltipContent>
                  </Tooltip>
                );
              })}
            </nav>
          </div>

          <div
            className={`flex items-center gap-1 lg:flex-col lg:gap-1.5 lg:border-t lg:border-hairline lg:pt-2.5 ${
              expanded ? 'lg:items-stretch' : 'lg:items-center'
            }`}
          >
            <form action={signOutAction} className={expanded ? 'lg:w-full' : ''}>
              {expanded ? (
                <button
                  type="submit"
                  aria-label="Sign out"
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-sm font-medium text-muted-foreground transition-colors hover:bg-hover hover:text-ink lg:w-full lg:justify-start lg:gap-2.5 lg:px-2.5"
                >
                  <LogOut className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                  <span className="hidden truncate lg:inline">Sign out</span>
                </button>
              ) : (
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
              )}
            </form>

            <div className="hidden lg:block">
              {expanded ? (
                <button
                  type="button"
                  onClick={() => setExpanded(false)}
                  aria-label="Collapse sidebar"
                  aria-expanded={true}
                  data-testid="ops-sidebar-toggle"
                  className="flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-hover hover:text-ink"
                >
                  <PanelLeftClose className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                  <span className="truncate">Collapse</span>
                </button>
              ) : (
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <button
                        type="button"
                        onClick={() => setExpanded(true)}
                        aria-label="Expand sidebar"
                        aria-expanded={false}
                        data-testid="ops-sidebar-toggle"
                        className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-hover hover:text-ink"
                      />
                    }
                  >
                    <PanelLeftOpen className="h-[18px] w-[18px]" aria-hidden="true" />
                  </TooltipTrigger>
                  <TooltipContent side="right">Expand sidebar</TooltipContent>
                </Tooltip>
              )}
            </div>
          </div>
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
