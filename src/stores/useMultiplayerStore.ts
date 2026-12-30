import { create } from 'zustand';

import { resolveMultiplayerConfig, type ResolvedMultiplayerConfig } from '@/config/multiplayer';
import { createMultiplayerApi, type MultiplayerApi } from '@/services/multiplayer/api/multiplayerApi';
import {
  createNativeGoogleAuthProvider,
  type MultiplayerAuthProvider,
} from '@/services/multiplayer/auth/googleAuthAdapter';
import {
  createInitialSessionState,
  isResponseGenerationCurrent,
  reduceMultiplayerSession,
  type MultiplayerSessionState,
} from '@/services/multiplayer/auth/sessionLifecycle';
import type {
  MultiplayerConnectionStatus,
  MultiplayerError,
  MultiplayerProfile,
  MultiplayerWalletSnapshot,
} from '@/services/multiplayer/contracts/types';
import { getMultiplayerSupabaseClient } from '@/services/multiplayer/supabaseClient';

export interface MultiplayerStoreState {
  readonly session: MultiplayerSessionState;
  readonly profile: MultiplayerProfile | null;
  readonly walletSnapshot: MultiplayerWalletSnapshot | null;
  readonly connectionStatus: MultiplayerConnectionStatus;
  readonly lastSyncedAtMs: number | null;
  readonly isBusy: boolean;
  readonly error: MultiplayerError | null;
  readonly initialize: (overrideConfig?: ResolvedMultiplayerConfig) => Promise<void>;
  readonly signInWithGoogle: (
    provider?: MultiplayerAuthProvider,
    overrideConfig?: ResolvedMultiplayerConfig,
  ) => Promise<void>;
  readonly provisionProfile: (handle: string, displayName: string, lang: 'en' | 'es') => Promise<boolean>;
  readonly refreshAccount: () => Promise<void>;
  readonly signOut: (provider?: MultiplayerAuthProvider) => Promise<void>;
  readonly setConnectionStatus: (status: MultiplayerConnectionStatus) => void;
  readonly resetForTests: () => void;
}

let activeApiOverride: MultiplayerApi | null = null;

export function setMultiplayerApiForTests(api: MultiplayerApi | null): void {
  activeApiOverride = api;
}

function getApi(config: ResolvedMultiplayerConfig): MultiplayerApi | null {
  if (activeApiOverride) return activeApiOverride;
  const client = getMultiplayerSupabaseClient(config);
  return client ? createMultiplayerApi(client) : null;
}

/**
 * Strictly isolated Zustand store for online multiplayer state.
 * - NEVER writes to solo SQLite `saveRepository` or `useGameStore`.
 * - ZERO network calls when `resolveMultiplayerConfig().enabled === false`.
 * - Protects all async updates with monotonic `sessionGeneration` checks.
 */
export const useMultiplayerStore = create<MultiplayerStoreState>((set, get) => ({
  session: createInitialSessionState(),
  profile: null,
  walletSnapshot: null,
  connectionStatus: 'online',
  lastSyncedAtMs: null,
  isBusy: false,
  error: null,

  setConnectionStatus(status) {
    set({ connectionStatus: status });
  },

  async initialize(overrideConfig) {
    const config = overrideConfig ?? resolveMultiplayerConfig();
    if (!config.enabled || !config.isConfigured) {
      set({
        session: reduceMultiplayerSession(get().session, { type: 'CONFIG_UNAVAILABLE' }),
        profile: null,
        walletSnapshot: null,
        error: { code: 'provider_not_configured', retryable: false },
      });
      return;
    }
    const client = getMultiplayerSupabaseClient(config);
    if (!client) {
      set({
        session: reduceMultiplayerSession(get().session, { type: 'CONFIG_UNAVAILABLE' }),
        profile: null,
        walletSnapshot: null,
      });
      return;
    }

    const restoring = reduceMultiplayerSession(get().session, { type: 'RESTORE_STARTED' });
    set({ session: restoring, isBusy: true, error: null });
    const gen = restoring.sessionGeneration;

    try {
      const { data, error } = await client.auth.getSession();
      if (!isResponseGenerationCurrent(get().session, gen)) return;
      if (error || !data.session?.user?.id) {
        set({
          session: reduceMultiplayerSession(get().session, { type: 'RESTORE_EMPTY' }),
          profile: null,
          walletSnapshot: null,
          isBusy: false,
        });
        return;
      }
      const nextSession = reduceMultiplayerSession(get().session, {
        type: 'AUTHENTICATED',
        userId: data.session.user.id,
      });
      set({ session: nextSession, isBusy: false });
      await get().refreshAccount();
    } catch {
      if (!isResponseGenerationCurrent(get().session, gen)) return;
      set({
        session: reduceMultiplayerSession(get().session, {
          type: 'ERROR',
          errorCode: 'backend_unavailable',
        }),
        connectionStatus: 'backend_unavailable',
        isBusy: false,
      });
    }
  },

  async signInWithGoogle(provider, overrideConfig) {
    const config = overrideConfig ?? resolveMultiplayerConfig();
    if (!config.enabled || !config.isConfigured) {
      set({
        session: reduceMultiplayerSession(get().session, { type: 'CONFIG_UNAVAILABLE' }),
        error: { code: 'provider_not_configured', retryable: false },
      });
      return;
    }

    const authProvider = provider ?? createNativeGoogleAuthProvider();
    const next = reduceMultiplayerSession(get().session, { type: 'SIGN_IN_STARTED' });
    set({ session: next, isBusy: true, error: null });
    const gen = next.sessionGeneration;

    const tokenRes = await authProvider.getGoogleIdToken(config.googleWebClientId);
    if (!isResponseGenerationCurrent(get().session, gen)) return;
    if (!tokenRes.ok) {
      set({
        session: reduceMultiplayerSession(get().session, {
          type: 'ERROR',
          errorCode: tokenRes.errorCode,
        }),
        isBusy: false,
        error: { code: tokenRes.errorCode, retryable: tokenRes.errorCode === 'network_unavailable' },
      });
      return;
    }

    const client = getMultiplayerSupabaseClient(config);
    if (!client) {
      set({
        session: reduceMultiplayerSession(get().session, { type: 'CONFIG_UNAVAILABLE' }),
        isBusy: false,
      });
      return;
    }

    const { data, error } = await client.auth.signInWithIdToken({
      provider: 'google',
      token: tokenRes.idToken,
    });
    if (!isResponseGenerationCurrent(get().session, gen)) return;
    if (error || !data.user?.id) {
      set({
        session: reduceMultiplayerSession(get().session, {
          type: 'ERROR',
          errorCode: 'invalid_credentials',
        }),
        isBusy: false,
        error: { code: 'invalid_credentials', retryable: false },
      });
      return;
    }

    // Clear previous account cache on sign-in / switch!
    const authed = reduceMultiplayerSession(get().session, {
      type: 'AUTHENTICATED',
      userId: data.user.id,
    });
    set({
      session: authed,
      profile: null,
      walletSnapshot: null,
      isBusy: false,
      error: null,
    });
    await get().refreshAccount();
  },

  async provisionProfile(handle, displayName, lang) {
    const config = resolveMultiplayerConfig();
    const api = getApi(config);
    const { userId, sessionGeneration } = get().session;
    if (!api || !userId) return false;

    set({ isBusy: true, error: null });
    const res = await api.provisionProfile(handle, displayName, lang);
    if (!isResponseGenerationCurrent(get().session, sessionGeneration, userId)) {
      return false;
    }
    if (!res.ok) {
      if (res.error.code === 'account_restricted') {
        set({
          session: reduceMultiplayerSession(get().session, {
            type: 'RESTRICTED',
            errorCode: 'account_restricted',
          }),
          profile: null,
          walletSnapshot: null,
          isBusy: false,
          error: res.error,
        });
      } else {
        set({ isBusy: false, error: res.error });
      }
      return false;
    }
    set({ profile: res.data, isBusy: false, error: null });
    await get().refreshAccount();
    return true;
  },

  async refreshAccount() {
    const config = resolveMultiplayerConfig();
    const api = getApi(config);
    const { userId, sessionGeneration } = get().session;
    if (!api || !userId) return;

    set({ isBusy: true, error: null });
    const profileRes = await api.getOwnProfile(userId);
    if (!isResponseGenerationCurrent(get().session, sessionGeneration, userId)) return;

    if (!profileRes.ok) {
      set({
        isBusy: false,
        connectionStatus:
          profileRes.error.code === 'network_unavailable' || profileRes.error.code === 'timeout'
            ? 'offline'
            : 'backend_unavailable',
        error: profileRes.error,
      });
      return;
    }

    if (!profileRes.data) {
      set({
        profile: null,
        walletSnapshot: null,
        connectionStatus: 'online',
        isBusy: false,
      });
      return;
    }

    if (profileRes.data.lifecycleStatus !== 'active') {
      set({
        session: reduceMultiplayerSession(get().session, {
          type: 'RESTRICTED',
          errorCode: 'account_restricted',
        }),
        profile: profileRes.data,
        walletSnapshot: null,
        isBusy: false,
        error: { code: 'account_restricted', retryable: false },
      });
      return;
    }

    const walletRes = await api.getOwnWallet();
    if (!isResponseGenerationCurrent(get().session, sessionGeneration, userId)) return;

    if (!walletRes.ok) {
      set({
        profile: profileRes.data,
        connectionStatus:
          walletRes.error.code === 'network_unavailable' || walletRes.error.code === 'timeout'
            ? 'offline'
            : 'backend_unavailable',
        isBusy: false,
        error: walletRes.error,
      });
      return;
    }

    set({
      profile: profileRes.data,
      walletSnapshot: walletRes.data,
      connectionStatus: 'online',
      lastSyncedAtMs: walletRes.data.syncedAtMs,
      isBusy: false,
      error: null,
    });
  },

  async signOut(provider) {
    const authProvider = provider ?? createNativeGoogleAuthProvider();
    set({
      session: reduceMultiplayerSession(get().session, { type: 'SIGN_OUT_STARTED' }),
      profile: null,
      walletSnapshot: null,
      lastSyncedAtMs: null,
      isBusy: true,
      error: null,
    });
    const config = resolveMultiplayerConfig();
    const client = getMultiplayerSupabaseClient(config);
    await Promise.allSettled([
      client?.auth.signOut() ?? Promise.resolve(),
      authProvider.signOutNative(),
    ]);
    set({
      session: reduceMultiplayerSession(get().session, { type: 'SIGNED_OUT' }),
      profile: null,
      walletSnapshot: null,
      lastSyncedAtMs: null,
      isBusy: false,
      error: null,
    });
  },

  resetForTests() {
    activeApiOverride = null;
    set({
      session: createInitialSessionState(),
      profile: null,
      walletSnapshot: null,
      connectionStatus: 'online',
      lastSyncedAtMs: null,
      isBusy: false,
      error: null,
    });
  },
}));
