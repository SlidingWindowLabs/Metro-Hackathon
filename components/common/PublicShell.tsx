'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import {
  ArrowRight,
  ChevronRight,
  FilePlus2,
  Home,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Store,
  Wrench,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { STRINGS } from '@/lib/strings';

export function PublicShell({
  children,
  showHeader = true,
  sidebar = false,
  wide = false,
  desktop = false,
  maxWidth,
  compact = false,
}: {
  children: React.ReactNode;
  showHeader?: boolean;
  sidebar?: boolean;
  wide?: boolean;
  desktop?: boolean;
  maxWidth?: string;
  compact?: boolean;
}) {
  const pathname = usePathname();
  const [expanded, setExpanded] = useState(false);

  const navItems = [
    { href: '/', label: 'Home', icon: Home, active: pathname === '/' },
    {
      href: '/new',
      label: 'Request Part',
      icon: FilePlus2,
      active: pathname.startsWith('/new'),
    },
    {
      href: '/catalog',
      label: 'Part Catalog',
      icon: Package,
      active: pathname.startsWith('/catalog'),
    },
    {
      href: '/requests',
      label: 'Track Request',
      icon: Search,
      active: pathname.startsWith('/requests'),
    },
    {
      href: '/suppliers/register',
      label: 'For Suppliers',
      icon: Store,
      active: pathname.startsWith('/suppliers'),
    },
  ];

  const pageTitle =
    pathname.startsWith('/new')
      ? 'Request Part'
      : pathname.startsWith('/catalog')
        ? 'Part Catalog'
        : pathname.startsWith('/requests')
          ? 'Track Request'
          : pathname.startsWith('/suppliers')
            ? 'For Suppliers'
            : 'Missing Spare Part';

  const containerCls = wide
    ? 'flex-1'
    : `mx-auto w-full flex-1 ${
        maxWidth ?? (desktop ? 'max-w-[1220px]' : 'max-w-[540px]')
      } px-5 ${compact ? 'py-4 sm:py-5' : 'py-6 sm:py-8 space-y-5'}`;

  return (
    <div className="min-h-screen flex flex-col bg-canvas text-ink">
      <a
        href="#main-content"
        className="visually-hidden fixed left-3 top-3 z-50 rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-on-signal shadow-md"
      >
        Skip to content
      </a>

      <div
        className={`flex flex-1 flex-col ${
          sidebar
            ? `transition-[grid-template-columns] duration-200 lg:grid ${
                expanded
                  ? 'lg:grid-cols-[224px_minmax(0,1fr)]'
                  : 'lg:grid-cols-[58px_minmax(0,1fr)]'
              }`
            : ''
        }`}
      >
        {sidebar ? (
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
                aria-label={STRINGS.common.brand}
                className={`flex h-9 items-center rounded-lg transition-colors ${
                  expanded
                    ? 'gap-2.5 px-1 text-ink hover:bg-hover'
                    : 'w-9 justify-center bg-brand text-white shadow-xs hover:bg-brand-dark'
                }`}
              >
                <span
                  className={`flex shrink-0 items-center justify-center rounded-lg bg-brand text-white ${
                    expanded ? 'h-8 w-8 shadow-xs' : 'h-9 w-9'
                  }`}
                >
                  <Wrench className="h-4 w-4" aria-hidden="true" />
                </span>
                {expanded ? (
                  <span className="hidden truncate font-display text-sm font-bold tracking-tight text-ink lg:inline">
                    {STRINGS.common.brand}
                  </span>
                ) : null}
              </Link>

              <nav
                aria-label="Primary"
                className={`flex items-center gap-1 lg:mt-2 lg:flex-col lg:gap-1.5 ${
                  expanded ? 'lg:items-stretch' : 'lg:items-center'
                }`}
              >
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const linkCls = `flex h-9 items-center rounded-lg text-sm font-medium transition-colors ${
                    expanded
                      ? 'lg:w-full lg:gap-2.5 lg:px-2.5'
                      : 'w-9 justify-center'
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
                        <Icon
                          className="h-[18px] w-[18px] shrink-0"
                          aria-hidden="true"
                        />
                        <span className="hidden truncate lg:inline">
                          {item.label}
                        </span>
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
                        <Icon
                          className="h-[18px] w-[18px]"
                          aria-hidden="true"
                        />
                      </TooltipTrigger>
                      <TooltipContent side="right">
                        {item.label}
                      </TooltipContent>
                    </Tooltip>
                  );
                })}
              </nav>
            </div>

            <div className="hidden lg:block lg:border-t lg:border-hairline lg:pt-2.5">
              {expanded ? (
                <button
                  type="button"
                  onClick={() => setExpanded(false)}
                  aria-label="Collapse sidebar"
                  aria-expanded={true}
                  data-testid="public-sidebar-toggle"
                  className="flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-hover hover:text-ink"
                >
                  <PanelLeftClose
                    className="h-[18px] w-[18px] shrink-0"
                    aria-hidden="true"
                  />
                  <span className="truncate">Collapse</span>
                </button>
              ) : (
                <div className="flex justify-center">
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <button
                          type="button"
                          onClick={() => setExpanded(true)}
                          aria-label="Expand sidebar"
                          aria-expanded={false}
                          data-testid="public-sidebar-toggle"
                          className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-hover hover:text-ink"
                        />
                      }
                    >
                      <PanelLeftOpen
                        className="h-[18px] w-[18px]"
                        aria-hidden="true"
                      />
                    </TooltipTrigger>
                    <TooltipContent side="right">Expand sidebar</TooltipContent>
                  </Tooltip>
                </div>
              )}
            </div>
          </aside>
        ) : null}

        <div className="flex min-w-0 flex-1 flex-col">
          {showHeader ? (
            sidebar ? (
              <header className="flex h-14 items-center justify-between gap-4 border-b border-hairline bg-panel px-4 lg:px-7">
                <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                  <Link href="/" aria-label="Home" className="hover:text-ink">
                    <Home className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                  <ChevronRight
                    className="h-3.5 w-3.5 text-line"
                    aria-hidden="true"
                  />
                  <span className="font-semibold text-ink">{pageTitle}</span>
                </div>

                <Button
                  variant="outline"
                  size="sm"
                  nativeButton={false}
                  render={
                    <Link href="/ops/login" data-testid="home-operator-link" />
                  }
                >
                  <span>{STRINGS.home.operatorLink}</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </header>
            ) : (
              <header className="border-b border-hairline bg-raised">
                <div className="mx-auto flex min-h-14 max-w-[1280px] flex-wrap items-center justify-between gap-2 px-5 lg:px-8">
                  <Link
                    href="/"
                    className="inline-flex min-h-10 items-center gap-2.5 font-display text-base font-bold tracking-tight text-ink sm:text-lg"
                  >
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand text-white">
                      <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                    <span>{STRINGS.common.brand}</span>
                  </Link>

                  <div className="flex items-center gap-3">
                    {wide ? (
                      <>
                        <Link
                          href="/catalog"
                          className="hidden text-sm font-medium text-muted-foreground hover:text-ink sm:inline"
                        >
                          Part Catalog
                        </Link>
                        <Link
                          href="/requests"
                          className="hidden text-sm font-medium text-muted-foreground hover:text-ink sm:inline"
                        >
                          Track Request
                        </Link>
                        <Link
                          href="/suppliers/register"
                          className="hidden text-sm font-medium text-muted-foreground hover:text-ink sm:inline"
                        >
                          For Suppliers
                        </Link>
                        <Button
                          variant="outline"
                          size="sm"
                          nativeButton={false}
                          render={
                            <Link
                              href="/ops/login"
                              data-testid="home-operator-link"
                            />
                          }
                        >
                          <span>{STRINGS.home.operatorLink}</span>
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      </>
                    ) : null}
                  </div>
                </div>
              </header>
            )
          ) : null}

          <main
            id="main-content"
            tabIndex={-1}
            className={`${containerCls} outline-none`}
          >
            {children}
          </main>
          <footer className="border-t border-hairline bg-panel px-5 py-3 text-center text-[11px] text-muted-foreground">
            Demo platform — sample data is marked SAMPLE. No sale is made through
            this app; warranty and returns follow the supplier&apos;s terms.
          </footer>
        </div>
      </div>
    </div>
  );
}
