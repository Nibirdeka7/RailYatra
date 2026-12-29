import { create } from 'zustand';

interface UiState {
  assistantDrawerOpen: boolean;
  openAssistantDrawer: () => void;
  closeAssistantDrawer: () => void;
  toggleAssistantDrawer: () => void;
}

export const useUiStore = create<UiState>((set) => ({
  assistantDrawerOpen: false,
  openAssistantDrawer: () => set({ assistantDrawerOpen: true }),
  closeAssistantDrawer: () => set({ assistantDrawerOpen: false }),
  toggleAssistantDrawer: () =>
    set((state) => ({ assistantDrawerOpen: !state.assistantDrawerOpen })),
}));
