import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { WorkspaceContext } from '@/types/domain';

interface AppState {
  activeWorkspaceId: string | null;
  activeWorkspaceName: string;
  activeWorkspaceContext: WorkspaceContext;
  displayCurrency: string;
  sidebarCollapsed: boolean;
  isOnline: boolean;
  pendingSyncCount: number;
  isDemoMode: boolean;
  setActiveWorkspace: (id: string, name: string, context: WorkspaceContext, currency: string) => void;
  setDisplayCurrency: (currency: string) => void;
  toggleSidebar: () => void;
  setOnlineStatus: (online: boolean) => void;
  setPendingSyncCount: (count: number) => void;
  setDemoMode: (isDemo: boolean) => void;
  resetWorkspaceState: () => void;
}

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      activeWorkspaceId: null,
      activeWorkspaceName: 'Personal',
      activeWorkspaceContext: 'personal',
      displayCurrency: 'INR',
      sidebarCollapsed: false,
      isOnline: true,
      pendingSyncCount: 0,
      isDemoMode: false,
      setActiveWorkspace: (id, name, context, currency) =>
        set({
          activeWorkspaceId: id,
          activeWorkspaceName: name,
          activeWorkspaceContext: context,
          displayCurrency: currency,
        }),
      setDisplayCurrency: (displayCurrency) => set({ displayCurrency }),
      toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
      setOnlineStatus: (isOnline) => set({ isOnline }),
      setPendingSyncCount: (pendingSyncCount) => set({ pendingSyncCount }),
      setDemoMode: (isDemoMode) => set({ isDemoMode }),
      resetWorkspaceState: () =>
        set({
          activeWorkspaceId: null,
          activeWorkspaceName: 'Personal',
          activeWorkspaceContext: 'personal',
          pendingSyncCount: 0,
          isDemoMode: false,
        }),
    }),
    {
      name: 'smart-expense-tracker-ui',
      partialize: (state) => ({
        activeWorkspaceId: state.activeWorkspaceId,
        activeWorkspaceName: state.activeWorkspaceName,
        activeWorkspaceContext: state.activeWorkspaceContext,
        displayCurrency: state.displayCurrency,
        sidebarCollapsed: state.sidebarCollapsed,
        isDemoMode: state.isDemoMode,
      }),
    }
  )
);
