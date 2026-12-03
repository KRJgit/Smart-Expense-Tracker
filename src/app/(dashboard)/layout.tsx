'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { LogOut, Plus, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { AppShell } from '@/components/layout/app-shell';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useWorkspaceBootstrap } from '@/hooks/use-workspace-data';
import { clearOfflineUserData } from '@/lib/offline/db';
import { processSyncQueue } from '@/lib/offline/sync-engine';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { setDemoCookie } from '@/lib/utilities/cookies';
import { useAppStore } from '@/stores/app-store';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { workspaces } = useWorkspaceBootstrap();
  const {
    activeWorkspaceId,
    setActiveWorkspace,
    isDemoMode,
    setDemoMode,
    pendingSyncCount,
    setPendingSyncCount,
    resetWorkspaceState,
  } = useAppStore();

  async function handleSignOut() {
    await clearOfflineUserData();
    setDemoCookie(false);
    setDemoMode(false);
    resetWorkspaceState();
    const supabase = createSupabaseBrowserClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    toast.success('Signed out and cleared local cached records.');
    router.push('/login');
    router.refresh();
  }

  async function handleManualSync() {
    if (!activeWorkspaceId) return;
    const summary = await processSyncQueue(activeWorkspaceId);
    setPendingSyncCount(summary.failed + summary.conflicts);
    if (summary.processed === 0) {
      toast.info('All local operations are already synchronized.');
    } else {
      toast.success(
        `Synced ${summary.synced} operation(s)${summary.conflicts ? `, ${summary.conflicts} conflict(s)` : ''}`
      );
    }
  }

  const workspaceSwitcher = (
    <Select
      value={activeWorkspaceId ?? ''}
      onValueChange={(id) => {
        const ws = workspaces.find((w) => w.id === id);
        if (ws) setActiveWorkspace(ws.id, ws.name, ws.context, ws.baseCurrency);
      }}
    >
      <SelectTrigger className="h-9 w-[210px] rounded-xl text-xs font-medium">
        <SelectValue placeholder="Select workspace" />
      </SelectTrigger>
      <SelectContent>
        {workspaces.map((ws) => (
          <SelectItem key={ws.id} value={ws.id}>
            {ws.name} ({ws.context})
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  const topActions = (
    <div className="flex items-center gap-2">
      {pendingSyncCount > 0 && (
        <Button variant="outline" size="sm" onClick={handleManualSync}>
          <RefreshCw className="h-3.5 w-3.5" />
          Sync ({pendingSyncCount})
        </Button>
      )}
      <Button size="sm" asChild>
        <Link href="/transactions?new=1">
          <Plus className="h-4 w-4" />
          <span className="hidden sm:inline">Add Transaction</span>
        </Link>
      </Button>
    </div>
  );

  const userMenu = (
    <Button
      variant="ghost"
      size="icon"
      onClick={handleSignOut}
      title={isDemoMode ? 'Exit Demo Sandbox' : 'Sign out'}
      aria-label={isDemoMode ? 'Exit Demo Sandbox' : 'Sign out'}
    >
      <LogOut className="h-4 w-4" />
    </Button>
  );

  return (
    <AppShell workspaceSwitcher={workspaceSwitcher} topActions={topActions} userMenu={userMenu}>
      {children}
    </AppShell>
  );
}
