import { create } from 'zustand';

export type ThemePreference = 'light' | 'dark' | 'system';

interface UiStoreState {
  theme: ThemePreference;
  sidebarCollapsed: boolean;
  mobileMenuOpen: boolean;
  setTheme: (theme: ThemePreference) => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  toggleSidebar: () => void;
  setMobileMenuOpen: (open: boolean) => void;
}

export const useUiStore = create<UiStoreState>((set) => ({
  theme: 'system',
  sidebarCollapsed: false,
  mobileMenuOpen: false,
  setTheme: (theme) => set({ theme }),
  setSidebarCollapsed: (sidebarCollapsed) => set({ sidebarCollapsed }),
  toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
  setMobileMenuOpen: (mobileMenuOpen) => set({ mobileMenuOpen })
}));
