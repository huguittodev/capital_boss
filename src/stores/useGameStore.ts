import { create } from 'zustand';

import { SAVE_SCHEMA_VERSION } from '@/engine';

interface GameStoreShellState {
  readonly engineSchemaVersion: number;
  readonly isHydrated: boolean;
  setHydrated: (hydrated: boolean) => void;
}

export const useGameStore = create<GameStoreShellState>((set) => ({
  engineSchemaVersion: SAVE_SCHEMA_VERSION,
  isHydrated: false,
  setHydrated: (hydrated) => set({ isHydrated: hydrated }),
}));
