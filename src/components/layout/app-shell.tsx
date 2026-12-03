'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTheme } from 'next-themes';
import {
  ArrowLeftRight,
  BarChart3,
  Bell,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  HandCoins,
  LayoutDashboard,
  Menu,
  Moon,
  PieChart,
  Plug,
  Receipt,
  RefreshCw,
  Settings,
  Sparkles,
  Sun,
  Target,
  TrendingUp,
  Upload,
  Users,
  Wallet,
  WifiOff,
  X,
} from 'lucide-react';
import { DASHBOARD_NAV_SECTIONS, MOBILE_PRIMARY_NAV } from '@/config/navigation';
import { useAppStore } from '@/stores/app-store';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  LayoutDashboard,
  BarChart3,
  Sparkles,
  ArrowLeftRight,
  Wallet,
  Receipt,
  Upload,
  PieChart,
  Target,
  CalendarClock,
  HandCoins,
  TrendingUp,
  Users,
  FileSpreadsheet,
  Plug,
  Bell,
  Settings,
};

interface AppShellProps {
  children: React.ReactNode;
  workspaceSwitcher?: React.ReactNode;
  topActions?: React.ReactNode;
  userMenu?: React.ReactNode;
}

export function AppShell({ children, workspaceSwitcher, topActions, userMenu }: AppShellProps) {
  const pathname = usePathname();
  const { resolvedTheme, setTheme } = useTheme();
  const mounted = React.useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);

  const {
    activeWorkspaceContext,
    sidebarCollapsed,
    toggleSidebar,
    isOnline,
    pendingSyncCount,
    isDemoMode,
  } = useAppStore();

  const visibleSections = React.useMemo(
    () =>
      DASHBOARD_NAV_SECTIONS.map((section) => ({
        ...section,
        items: section.items.filter(
          (item) => !item.contexts || item.contexts.includes(activeWorkspaceContext)
        ),
      })),
    [activeWorkspaceContext]
  );

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          'hidden border-r border-border bg-surface transition-all duration-200 lg:flex lg:flex-col',
          sidebarCollapsed ? 'w-[74px]' : 'w-64'
        )}
      >
        <div className="flex h-16 items-center justify-between border-b border-border px-4">
          <Link href="/dashboard" className="flex items-center gap-2.5 overflow-hidden">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <Wallet className="h-4 w-4" />
            </div>
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold tracking-tight">Smart Expense</p>
                <p className="truncate text-[11px] text-muted-foreground">Financial Control</p>
              </div>
            )}
          </Link>
          <Button
            variant="ghost"
            size="icon"
            onClick={toggleSidebar}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="h-8 w-8"
          >
            {sidebarCollapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <ChevronLeft className="h-4 w-4" />
            )}
          </Button>
        </div>

        <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4" aria-label="Primary Navigation">
          {visibleSections.map((section) => (
            <div key={section.label} className="space-y-1">
              {!sidebarCollapsed && (
                <p className="px-3 pb-1 text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
                  {section.label}
                </p>
              )}
              {section.items.map((item) => {
                const Icon = ICON_MAP[item.icon] ?? LayoutDashboard;
                const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    title={sidebarCollapsed ? item.title : undefined}
                    className={cn(
                      'flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors',
                      active
                        ? 'bg-primary text-primary-foreground shadow-xs'
                        : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                      sidebarCollapsed && 'justify-center px-2'
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    {!sidebarCollapsed && <span className="truncate">{item.title}</span>}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="border-t border-border p-3">
          {!sidebarCollapsed && (
            <div className="rounded-xl bg-muted/70 px-3 py-2.5 text-xs text-muted-foreground">
              <div className="flex items-center justify-between">
                <span>Sync Status</span>
                <span className={cn('font-medium', isOnline ? 'text-positive' : 'text-warning')}>
                  {isOnline ? 'Online' : 'Offline'}
                </span>
              </div>
              {pendingSyncCount > 0 && (
                <p className="mt-1 text-[11px]">{pendingSyncCount} queued operation(s)</p>
              )}
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="fixed inset-y-0 left-0 flex w-72 flex-col border-r border-border bg-surface p-4 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <span className="text-sm font-semibold">Smart Expense Tracker</span>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
            <nav className="flex-1 space-y-4 overflow-y-auto">
              {visibleSections.map((section) => (
                <div key={section.label} className="space-y-1">
                  <p className="px-2 text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
                    {section.label}
                  </p>
                  {section.items.map((item) => {
                    const Icon = ICON_MAP[item.icon] ?? LayoutDashboard;
                    const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setMobileMenuOpen(false)}
                        className={cn(
                          'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium',
                          active
                            ? 'bg-primary text-primary-foreground'
                            : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                        )}
                      >
                        <Icon className="h-4 w-4" />
                        <span>{item.title}</span>
                      </Link>
                    );
                  })}
                </div>
              ))}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-border bg-surface/90 px-4 backdrop-blur-md sm:px-6">
          <div className="flex items-center gap-2.5">
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </Button>
            {workspaceSwitcher}
            {isDemoMode && (
              <Badge variant="warning" className="hidden sm:inline-flex">
                Demo Sandbox
              </Badge>
            )}
            {!isOnline && (
              <Badge variant="warning">
                <WifiOff className="h-3 w-3" />
                Offline
              </Badge>
            )}
            {pendingSyncCount > 0 && (
              <Badge variant="info">
                <RefreshCw className="h-3 w-3" />
                {pendingSyncCount} pending
              </Badge>
            )}
          </div>

          <div className="flex items-center gap-2">
            {topActions}
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
              aria-label="Toggle color theme"
            >
              {mounted && resolvedTheme === 'dark' ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </Button>
            {userMenu}
          </div>
        </header>

        {/* Main Content */}
        <main className="flex-1 px-4 py-6 pb-24 sm:px-6 lg:pb-8">{children}</main>

        {/* Mobile Bottom Navigation */}
        <nav
          aria-label="Mobile Navigation"
          className="fixed inset-x-0 bottom-0 z-30 flex h-16 items-center justify-around border-t border-border bg-surface/95 px-2 backdrop-blur-md lg:hidden"
        >
          {MOBILE_PRIMARY_NAV.map((item) => {
            const Icon = ICON_MAP[item.icon] ?? LayoutDashboard;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'flex flex-col items-center justify-center gap-0.5 rounded-xl px-3 py-1.5 text-[11px] font-medium transition-colors',
                  active ? 'text-foreground' : 'text-muted-foreground'
                )}
              >
                <Icon className={cn('h-5 w-5', active && 'text-primary')} />
                <span>{item.title}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
