import { create } from 'zustand';

import type { PlayGamesErrorCode } from '@/services/playGames';

export type PlayGamesSyncUiState =
  | 'idle'
  | 'syncing'
  | 'synced'
  | 'pending'
  | 'paused_unbound'
  | 'paused_mismatch'
  | 'error_transient'
  | 'error_permanent'
  | 'unavailable';

export type PlayGamesSyncTriggerReason =
  | 'unlock'
  | 'progress'
  | 'bind'
  | 'auth'
  | 'resume'
  | 'manual';

export interface PlayGamesSyncRuntimeState {
  readonly syncState: PlayGamesSyncUiState;
  readonly pendingCount: number;
  readonly lastErrorCode: PlayGamesErrorCode | null;
  readonly nextRetryAtMs: number | null;
  readonly bindingInProgress: boolean;
  readonly openingUi: boolean;
  readonly userDeclinedBindThisSession: boolean;
  setSnapshot: (partial: Partial<Omit<PlayGamesSyncRuntimeState, 'setSnapshot' | 'reset'>>) => void;
  reset: () => void;
}

const INITIAL_SYNC_RUNTIME = {
  syncState: 'idle' as PlayGamesSyncUiState,
  pendingCount: 0,
  lastErrorCode: null as PlayGamesErrorCode | null,
  nextRetryAtMs: null as number | null,
  bindingInProgress: false,
  openingUi: false,
  userDeclinedBindThisSession: false,
};

/**
 * Non-persisted runtime/UI state for Google Play Games achievement sync (Phase 1.4).
 * Durable ownership and per-achievement sync records live in GameState.playGamesSync (v15).
 */
export const usePlayGamesSyncStore = create<PlayGamesSyncRuntimeState>((set) => ({
  ...INITIAL_SYNC_RUNTIME,
  setSnapshot: (partial) => set(partial),
  reset: () => set({ ...INITIAL_SYNC_RUNTIME }),
}));

type SyncTriggerFn = (reason: PlayGamesSyncTriggerReason) => void;
let registeredTrigger: SyncTriggerFn | null = null;

/**
 * Lightweight registration hook avoiding circular imports between useGameStore
 * and PlayGamesSyncCoordinator.
 */
export function registerPlayGamesSyncTrigger(fn: SyncTriggerFn | null): void {
  registeredTrigger = fn;
}

export function emitPlayGamesSyncTrigger(reason: PlayGamesSyncTriggerReason): void {
  if (registeredTrigger) {
    registeredTrigger(reason);
  }
}
