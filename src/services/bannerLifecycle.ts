export type BannerLifecycleStatus =
  | 'ineligible'
  | 'waiting_for_consent'
  | 'eligible'
  | 'loading'
  | 'loaded'
  | 'temporarily_unavailable'
  | 'recovering'
  | 'suspended'
  | 'permanently_failed';

export type BannerErrorCategory =
  | 'no_fill'
  | 'network_error'
  | 'invalid_request'
  | 'consent_restricted'
  | 'unknown_transient';

/** Conservative bounded recovery backoff aligned with AdMob 60s banner refresh guidance. */
export const BANNER_RECOVERY_BACKOFF_MS: readonly number[] = [
  60_000,
  120_000,
  240_000,
  300_000,
];

/** Maximum consecutive foreground recovery attempts in the initial backoff ramp. */
export const MAX_CONSECUTIVE_FOREGROUND_RECOVERIES = 6;

/**
 * Low-frequency prolonged recovery probe interval (15 minutes, <= 4 probes/hour) used strictly
 * after the initial 6-attempt ramp for transient failures so prolonged foreground outages cannot
 * permanently lock out an otherwise eligible banner when SDK auto-refresh stops after failures.
 */
export const PROLONGED_RECOVERY_INTERVAL_MS = 900_000;

export interface BannerLifecycleState {
  readonly status: BannerLifecycleStatus;
  readonly isGraceComplete: boolean;
  readonly canRequestAds: boolean;
  readonly sdkInitialized: boolean;
  readonly isMisconfiguredProduction: boolean;
  readonly hasNativeBanner: boolean;
  readonly isAppActive: boolean;
  readonly isRewardedAdActive: boolean;
  readonly isBlockedByOverlay: boolean;
  readonly hasLoadedOnce: boolean;
  readonly fatalRenderError: boolean;
  readonly consecutiveFailures: number;
  readonly lastErrorCategory: BannerErrorCategory | null;
  readonly nextRetryDelayMs: number | null;
  readonly shouldMountNativeBanner: boolean;
  readonly shouldScheduleRecovery: boolean;
  readonly loadGeneration: number;
}

export type BannerLifecycleEvent =
  | {
      readonly type: 'ELIGIBILITY_CHANGED';
      readonly isGraceComplete: boolean;
      readonly canRequestAds: boolean;
      readonly sdkInitialized: boolean;
      readonly isMisconfiguredProduction: boolean;
      readonly hasNativeBanner: boolean;
    }
  | { readonly type: 'APP_STATE_CHANGED'; readonly isAppActive: boolean }
  | { readonly type: 'REWARDED_AD_CHANGED'; readonly isRewardedAdActive: boolean }
  | { readonly type: 'OVERLAY_CHANGED'; readonly isBlockedByOverlay: boolean }
  | { readonly type: 'MOUNTED' }
  | { readonly type: 'AD_LOADED' }
  | { readonly type: 'AD_FAILED'; readonly error?: unknown }
  | { readonly type: 'RECOVERY_TIMER_FIRED'; readonly hasImperativeLoad: boolean }
  | { readonly type: 'FATAL_RENDER_ERROR' };

export function createInitialBannerLifecycleState(): BannerLifecycleState {
  return {
    status: 'ineligible',
    isGraceComplete: false,
    canRequestAds: false,
    sdkInitialized: false,
    isMisconfiguredProduction: false,
    hasNativeBanner: false,
    isAppActive: true,
    isRewardedAdActive: false,
    isBlockedByOverlay: false,
    hasLoadedOnce: false,
    fatalRenderError: false,
    consecutiveFailures: 0,
    lastErrorCategory: null,
    nextRetryDelayMs: null,
    shouldMountNativeBanner: false,
    shouldScheduleRecovery: false,
    loadGeneration: 0,
  };
}

export function getRecoveryDelayMs(consecutiveFailures: number): number | null {
  if (consecutiveFailures <= 0) {
    return null;
  }
  if (consecutiveFailures > MAX_CONSECUTIVE_FOREGROUND_RECOVERIES) {
    return PROLONGED_RECOVERY_INTERVAL_MS;
  }
  const idx = Math.min(consecutiveFailures - 1, BANNER_RECOVERY_BACKOFF_MS.length - 1);
  return BANNER_RECOVERY_BACKOFF_MS[idx]!;
}

export function classifyBannerLoadError(error?: unknown): BannerErrorCategory {
  if (!error || typeof error !== 'object') {
    return 'unknown_transient';
  }
  const rec = error as { code?: unknown; message?: unknown };
  const codeText = typeof rec.code === 'string' || typeof rec.code === 'number' ? String(rec.code) : '';
  const msgText = typeof rec.message === 'string' ? rec.message : '';
  const combined = `${codeText} ${msgText}`.toLowerCase();

  if (
    combined.includes('invalid-request') ||
    combined.includes('invalid request') ||
    combined.includes('error_code_invalid_request') ||
    combined.includes('invalid ad unit') ||
    combined.includes('bad request')
  ) {
    return 'invalid_request';
  }
  if (combined.includes('consent') || combined.includes('ump')) {
    return 'consent_restricted';
  }
  if (
    combined.includes('no-fill') ||
    combined.includes('no fill') ||
    combined.includes('error_code_no_fill') ||
    combined.includes('no ad to show') ||
    codeText.trim() === '3'
  ) {
    return 'no_fill';
  }
  if (
    combined.includes('network') ||
    combined.includes('offline') ||
    combined.includes('timeout') ||
    combined.includes('error_code_network_error') ||
    codeText.trim() === '2'
  ) {
    return 'network_error';
  }
  return 'unknown_transient';
}

function finalizeState(draft: Omit<BannerLifecycleState, 'shouldMountNativeBanner' | 'shouldScheduleRecovery'>): BannerLifecycleState {
  const baseEligible =
    draft.isGraceComplete &&
    draft.hasNativeBanner &&
    !draft.isMisconfiguredProduction &&
    !draft.fatalRenderError;

  const canRenderHost =
    baseEligible &&
    draft.canRequestAds &&
    draft.sdkInitialized &&
    draft.status !== 'permanently_failed';

  const shouldScheduleRecovery =
    canRenderHost &&
    draft.isAppActive &&
    !draft.isRewardedAdActive &&
    draft.status === 'temporarily_unavailable' &&
    draft.nextRetryDelayMs !== null;

  return {
    ...draft,
    shouldMountNativeBanner: canRenderHost,
    shouldScheduleRecovery,
  };
}

/**
 * Pure deterministic reducer for the persistent bottom AdMob banner lifecycle.
 * Crucially keeps the native `<BannerAd>` mounted on transient failures so SDK-managed
 * automatic refresh continues uninterrupted, while driving at most one bounded recovery timer.
 */
export function reduceBannerLifecycle(
  state: BannerLifecycleState,
  event: BannerLifecycleEvent,
): BannerLifecycleState {
  switch (event.type) {
    case 'ELIGIBILITY_CHANGED': {
      const next = {
        ...state,
        isGraceComplete: event.isGraceComplete,
        canRequestAds: event.canRequestAds,
        sdkInitialized: event.sdkInitialized,
        isMisconfiguredProduction: event.isMisconfiguredProduction,
        hasNativeBanner: event.hasNativeBanner,
      };
      if (state.fatalRenderError || state.status === 'permanently_failed') {
        return finalizeState({ ...next, nextRetryDelayMs: null });
      }
      if (!event.isGraceComplete || event.isMisconfiguredProduction || !event.hasNativeBanner) {
        return finalizeState({ ...next, status: 'ineligible', nextRetryDelayMs: null });
      }
      if (!event.canRequestAds || !event.sdkInitialized) {
        return finalizeState({ ...next, status: 'waiting_for_consent', nextRetryDelayMs: null });
      }
      if (!state.isAppActive || state.isRewardedAdActive) {
        return finalizeState({ ...next, status: 'suspended', nextRetryDelayMs: null });
      }
      if (state.status === 'ineligible' || state.status === 'waiting_for_consent') {
        return finalizeState({ ...next, status: 'eligible', nextRetryDelayMs: null });
      }
      return finalizeState(next);
    }

    case 'APP_STATE_CHANGED': {
      if (event.isAppActive === state.isAppActive) {
        return state;
      }
      if (!event.isAppActive) {
        const nextStatus =
          state.status === 'permanently_failed' || state.status === 'ineligible'
            ? state.status
            : 'suspended';
        return finalizeState({
          ...state,
          isAppActive: false,
          status: nextStatus,
          nextRetryDelayMs: null,
        });
      }
      // Returning to foreground: allow recovery streak reset with conservative 60s backoff if previously unavailable.
      if (state.status === 'permanently_failed' || state.fatalRenderError) {
        return finalizeState({ ...state, isAppActive: true, nextRetryDelayMs: null });
      }
      if (!state.isGraceComplete || !state.hasNativeBanner || state.isMisconfiguredProduction) {
        return finalizeState({ ...state, isAppActive: true, status: 'ineligible', nextRetryDelayMs: null });
      }
      if (!state.canRequestAds || !state.sdkInitialized) {
        return finalizeState({ ...state, isAppActive: true, status: 'waiting_for_consent', nextRetryDelayMs: null });
      }
      if (state.isRewardedAdActive) {
        return finalizeState({ ...state, isAppActive: true, status: 'suspended', nextRetryDelayMs: null });
      }
      if (state.consecutiveFailures > 0) {
        return finalizeState({
          ...state,
          isAppActive: true,
          status: 'temporarily_unavailable',
          consecutiveFailures: 1,
          nextRetryDelayMs: getRecoveryDelayMs(1),
        });
      }
      return finalizeState({
        ...state,
        isAppActive: true,
        status: state.hasLoadedOnce ? 'loaded' : 'eligible',
        nextRetryDelayMs: null,
      });
    }

    case 'REWARDED_AD_CHANGED': {
      if (event.isRewardedAdActive === state.isRewardedAdActive) {
        return state;
      }
      if (event.isRewardedAdActive) {
        const nextStatus =
          state.status === 'permanently_failed' || state.status === 'ineligible'
            ? state.status
            : 'suspended';
        return finalizeState({
          ...state,
          isRewardedAdActive: true,
          status: nextStatus,
          nextRetryDelayMs: null,
        });
      }
      // Rewarded ad closed: resume banner eligibility without destroying the native view.
      if (state.status === 'permanently_failed' || state.fatalRenderError) {
        return finalizeState({ ...state, isRewardedAdActive: false, nextRetryDelayMs: null });
      }
      if (!state.isAppActive) {
        return finalizeState({ ...state, isRewardedAdActive: false, status: 'suspended', nextRetryDelayMs: null });
      }
      if (!state.isGraceComplete || !state.hasNativeBanner || state.isMisconfiguredProduction) {
        return finalizeState({ ...state, isRewardedAdActive: false, status: 'ineligible', nextRetryDelayMs: null });
      }
      if (!state.canRequestAds || !state.sdkInitialized) {
        return finalizeState({ ...state, isRewardedAdActive: false, status: 'waiting_for_consent', nextRetryDelayMs: null });
      }
      if (state.consecutiveFailures > 0) {
        const nextDelay = getRecoveryDelayMs(Math.min(state.consecutiveFailures, MAX_CONSECUTIVE_FOREGROUND_RECOVERIES));
        return finalizeState({
          ...state,
          isRewardedAdActive: false,
          status: 'temporarily_unavailable',
          nextRetryDelayMs: nextDelay,
        });
      }
      return finalizeState({
        ...state,
        isRewardedAdActive: false,
        status: state.hasLoadedOnce ? 'loaded' : 'eligible',
        nextRetryDelayMs: null,
      });
    }

    case 'OVERLAY_CHANGED': {
      if (event.isBlockedByOverlay === state.isBlockedByOverlay) {
        return state;
      }
      return finalizeState({
        ...state,
        isBlockedByOverlay: event.isBlockedByOverlay,
      });
    }

    case 'MOUNTED': {
      if (
        state.fatalRenderError ||
        state.status === 'permanently_failed' ||
        state.status === 'loaded' ||
        !state.shouldMountNativeBanner
      ) {
        return state;
      }
      return finalizeState({
        ...state,
        status: 'loading',
        nextRetryDelayMs: null,
      });
    }

    case 'AD_LOADED': {
      if (state.fatalRenderError || state.status === 'permanently_failed') {
        return state;
      }
      return finalizeState({
        ...state,
        status: state.isAppActive && !state.isRewardedAdActive ? 'loaded' : 'suspended',
        hasLoadedOnce: true,
        consecutiveFailures: 0,
        lastErrorCategory: null,
        nextRetryDelayMs: null,
      });
    }

    case 'AD_FAILED': {
      if (state.fatalRenderError || state.status === 'permanently_failed') {
        return state;
      }
      const category = classifyBannerLoadError(event.error);
      if (category === 'invalid_request') {
        return finalizeState({
          ...state,
          status: 'permanently_failed',
          lastErrorCategory: category,
          nextRetryDelayMs: null,
        });
      }
      if (category === 'consent_restricted') {
        return finalizeState({
          ...state,
          status: 'waiting_for_consent',
          lastErrorCategory: category,
          nextRetryDelayMs: null,
        });
      }
      const nextFailures = state.consecutiveFailures + 1;
      const delay = getRecoveryDelayMs(nextFailures);
      return finalizeState({
        ...state,
        status: 'temporarily_unavailable',
        consecutiveFailures: nextFailures,
        lastErrorCategory: category,
        nextRetryDelayMs: delay,
      });
    }

    case 'RECOVERY_TIMER_FIRED': {
      if (
        !state.isAppActive ||
        state.isRewardedAdActive ||
        !state.isGraceComplete ||
        !state.canRequestAds ||
        !state.sdkInitialized ||
        state.status !== 'temporarily_unavailable'
      ) {
        return state;
      }
      return finalizeState({
        ...state,
        status: 'recovering',
        nextRetryDelayMs: null,
        loadGeneration: event.hasImperativeLoad ? state.loadGeneration : state.loadGeneration + 1,
      });
    }

    case 'FATAL_RENDER_ERROR': {
      return finalizeState({
        ...state,
        fatalRenderError: true,
        status: 'permanently_failed',
        nextRetryDelayMs: null,
      });
    }
  }
}

/**
 * Privacy-safe development-only diagnostic logger for ad lifecycle events.
 * Strictly no-op in production; never accepts ad unit IDs, tokens, or consent strings.
 */
export function logAdDiagnostic(
  event: string,
  meta?: Readonly<Record<string, string | number | boolean | null>>,
): void {
  const isDev = typeof __DEV__ !== 'undefined' && __DEV__;
  if (!isDev) {
    return;
  }
  if (typeof console !== 'undefined' && typeof console.debug === 'function') {
    console.debug(`[AdLifecycle] ${event}`, meta ?? {});
  }
}
