import { create } from 'zustand';

export type ToastTone = 'info' | 'success' | 'warn' | 'error';

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  tone: ToastTone;
}

interface ToastState {
  items: ToastItem[];
  push: (item: Omit<ToastItem, 'id'>) => void;
  dismiss: (id: string) => void;
}

export const useToastStore = create<ToastState>((set) => ({
  items: [],
  push: (item) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    set((state) => ({ items: [...state.items.slice(-3), { ...item, id }] }));
    setTimeout(() => {
      set((state) => ({ items: state.items.filter((t) => t.id !== id) }));
    }, 3600);
  },
  dismiss: (id) => set((state) => ({ items: state.items.filter((t) => t.id !== id) })),
}));

export const toast = {
  info: (title: string, description?: string) =>
    useToastStore.getState().push({ title, ...(description ? { description } : {}), tone: 'info' }),
  success: (title: string, description?: string) =>
    useToastStore.getState().push({ title, ...(description ? { description } : {}), tone: 'success' }),
  warn: (title: string, description?: string) =>
    useToastStore.getState().push({ title, ...(description ? { description } : {}), tone: 'warn' }),
  error: (title: string, description?: string) =>
    useToastStore.getState().push({ title, ...(description ? { description } : {}), tone: 'error' }),
};
