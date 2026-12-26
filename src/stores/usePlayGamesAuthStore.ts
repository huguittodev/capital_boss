import { create } from 'zustand';

import {
  playGamesService,
  type PlayGamesErrorCode,
  type PlayGamesService,
} from '@/services/playGames';

export type PlayGamesAuthStatus =
  | 'idle'
  | 'checking'
  | 'signing_in'
  | 'signed_in'
  | 'signed_out'
  | 'unavailable'
  | 'error';

export interface PlayGamesAuthState {
  readonly status: PlayGamesAuthStatus;
  readonly available: boolean;
  readonly signedIn: boolean;
  readonly playerId: string | null;
  readonly displayName: string | null;
  readonly lastKnownPlayerId: string | null;
  readonly accountSwitched: boolean;
  readonly previousPlayerId: string | null;
  readonly lastErrorCode: PlayGamesErrorCode | null;
  readonly lastCheckedAtMs: number | null;
  checkSignInStatus: (service?: PlayGamesService) => Promise<void>;
  signIn: (service?: PlayGamesService) => Promise<void>;
  dismissAccountSwitchNotice: () => void;
  clearError: () => void;
  resetSession: () => void;
}

const INITIAL_AUTH_FIELDS = {
  status: 'idle' as PlayGamesAuthStatus,
  available: false,
  signedIn: false,
  playerId: null as string | null,
  displayName: null as string | null,
  lastKnownPlayerId: null as string | null,
  accountSwitched: false,
  previousPlayerId: null as string | null,
  lastErrorCode: null as PlayGamesErrorCode | null,
  lastCheckedAtMs: null as number | null,
};

let inFlightCheck: Promise<void> | null = null;
let inFlightSignIn: Promise<void> | null = null;
let sessionGeneration = 0;
let opGeneration = 0;

export function getPlayGamesAuthSessionGeneration(): number {
  return sessionGeneration;
}

/**
 * Non-persisted session store for Google Play Games Services v2 authentication (Phase 1.3).
 * Keeps save schema (v14) and offline gameplay completely untouched.
 */
export const usePlayGamesAuthStore = create<PlayGamesAuthState>((set, get) => ({
  ...INITIAL_AUTH_FIELDS,

  checkSignInStatus: async (service: PlayGamesService = playGamesService) => {
    if (inFlightSignIn) {
      return inFlightSignIn;
    }
    if (inFlightCheck) {
      return inFlightCheck;
    }

    const mySession = sessionGeneration;
    const myOp = ++opGeneration;
    const isStale = () => mySession !== sessionGeneration || myOp !== opGeneration;

    const run = async () => {
      const prevStatus = get().status;
      if (prevStatus === 'idle') {
        set({ status: 'checking', lastErrorCode: null });
      }

      try {
        const capabilities = await service.getCapabilities();
        if (isStale()) return;
        if (!capabilities.available) {
          set({
            status: 'unavailable',
            available: false,
            signedIn: false,
            playerId: null,
            displayName: null,
            lastErrorCode: capabilities.reason ?? 'not_configured',
            lastCheckedAtMs: Date.now(),
          });
          return;
        }

        const result = await service.getSignInStatusDetailed();
        if (isStale()) return;
        const nowMs = Date.now();
        if (!result.ok) {
          if (result.code === 'not_signed_in') {
            set({
              status: 'signed_out',
              available: true,
              signedIn: false,
              playerId: null,
              displayName: null,
              lastErrorCode: null,
              lastCheckedAtMs: nowMs,
            });
            return;
          }

          if (result.code === 'not_configured' || result.code === 'unsupported_platform' || result.code === 'native_module_missing') {
            set({
              status: 'unavailable',
              available: false,
              signedIn: false,
              playerId: null,
              displayName: null,
              lastErrorCode: result.code,
              lastCheckedAtMs: nowMs,
            });
            return;
          }

          set({
            status: 'error',
            available: true,
            signedIn: false,
            playerId: null,
            displayName: null,
            lastErrorCode: result.code,
            lastCheckedAtMs: nowMs,
          });
          return;
        }

        if (!result.data.signedIn) {
          set({
            status: 'signed_out',
            available: true,
            signedIn: false,
            playerId: null,
            displayName: null,
            lastErrorCode: null,
            lastCheckedAtMs: nowMs,
          });
          return;
        }

        const prev = get();
        const nextPlayerId = result.data.playerId;
        const switched =
          prev.lastKnownPlayerId !== null &&
          nextPlayerId !== null &&
          prev.lastKnownPlayerId !== nextPlayerId;

        set({
          status: 'signed_in',
          available: true,
          signedIn: true,
          playerId: nextPlayerId,
          displayName: result.data.displayName,
          lastKnownPlayerId: nextPlayerId ?? prev.lastKnownPlayerId,
          accountSwitched: switched ? true : prev.accountSwitched,
          previousPlayerId: switched ? prev.lastKnownPlayerId : prev.previousPlayerId,
          lastErrorCode: null,
          lastCheckedAtMs: nowMs,
        });
      } catch {
        if (isStale()) return;
        set({
          status: 'error',
          available: false,
          signedIn: false,
          playerId: null,
          displayName: null,
          lastErrorCode: 'unknown_error',
          lastCheckedAtMs: Date.now(),
        });
      }
    };

    const promise = run().finally(() => {
      if (inFlightCheck === promise) {
        inFlightCheck = null;
      }
    });
    inFlightCheck = promise;
    return promise;
  },

  signIn: async (service: PlayGamesService = playGamesService) => {
    if (inFlightSignIn) {
      return inFlightSignIn;
    }

    const mySession = sessionGeneration;
    const myOp = ++opGeneration;
    const isStale = () => mySession !== sessionGeneration || myOp !== opGeneration;

    const run = async () => {
      try {
        const capabilities = await service.getCapabilities();
        if (isStale()) return;
        if (!capabilities.available) {
          set({
            status: 'unavailable',
            available: false,
            signedIn: false,
            playerId: null,
            displayName: null,
            lastErrorCode: capabilities.reason ?? 'not_configured',
            lastCheckedAtMs: Date.now(),
          });
          return;
        }

        set({ status: 'signing_in', available: true, lastErrorCode: null });

        const result = await service.signInDetailed();
        if (isStale()) return;
        const nowMs = Date.now();
        if (!result.ok) {
          if (result.code === 'cancelled' || result.code === 'not_signed_in') {
            set({
              status: 'signed_out',
              available: true,
              signedIn: false,
              playerId: null,
              displayName: null,
              lastErrorCode: result.code === 'cancelled' ? 'cancelled' : null,
              lastCheckedAtMs: nowMs,
            });
            return;
          }

          if (result.code === 'not_configured' || result.code === 'unsupported_platform' || result.code === 'native_module_missing') {
            set({
              status: 'unavailable',
              available: false,
              signedIn: false,
              playerId: null,
              displayName: null,
              lastErrorCode: result.code,
              lastCheckedAtMs: nowMs,
            });
            return;
          }

          set({
            status: 'error',
            available: true,
            signedIn: false,
            playerId: null,
            displayName: null,
            lastErrorCode: result.code,
            lastCheckedAtMs: nowMs,
          });
          return;
        }

        if (!result.data.signedIn) {
          set({
            status: 'signed_out',
            available: true,
            signedIn: false,
            playerId: null,
            displayName: null,
            lastErrorCode: 'cancelled',
            lastCheckedAtMs: nowMs,
          });
          return;
        }

        const prev = get();
        const nextPlayerId = result.data.playerId;
        const switched =
          prev.lastKnownPlayerId !== null &&
          nextPlayerId !== null &&
          prev.lastKnownPlayerId !== nextPlayerId;

        set({
          status: 'signed_in',
          available: true,
          signedIn: true,
          playerId: nextPlayerId,
          displayName: result.data.displayName,
          lastKnownPlayerId: nextPlayerId ?? prev.lastKnownPlayerId,
          accountSwitched: switched ? true : prev.accountSwitched,
          previousPlayerId: switched ? prev.lastKnownPlayerId : prev.previousPlayerId,
          lastErrorCode: null,
          lastCheckedAtMs: nowMs,
        });
      } catch {
        if (isStale()) return;
        set({
          status: 'error',
          available: true,
          signedIn: false,
          playerId: null,
          displayName: null,
          lastErrorCode: 'unknown_error',
          lastCheckedAtMs: Date.now(),
        });
      }
    };

    const promise = run().finally(() => {
      if (inFlightSignIn === promise) {
        inFlightSignIn = null;
      }
    });
    inFlightSignIn = promise;
    return promise;
  },

  dismissAccountSwitchNotice: () => set({ accountSwitched: false, previousPlayerId: null }),
  clearError: () => set({ lastErrorCode: null }),
  resetSession: () => {
    sessionGeneration += 1;
    opGeneration += 1;
    inFlightCheck = null;
    inFlightSignIn = null;
    set({ ...INITIAL_AUTH_FIELDS });
  },
}));
