import { Tv } from '@/components/icons';
import { Component, type ReactNode, useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AppState, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { resolveAdGracePeriodMs } from '@/config/ads';
import { isAdsUnlockedForPlayer } from '@/engine';
import {
  bootstrapAdsAndConsent,
  getAdsLifecycleSnapshot,
  getBannerAdUnitId,
  getNativeBannerModule,
  subscribeAdsLifecycle,
} from '@/services/ads';
import {
  createInitialBannerLifecycleState,
  logAdDiagnostic,
  reduceBannerLifecycle,
} from '@/services/bannerLifecycle';
import { useGameStore } from '@/stores/useGameStore';
import { borderWidths, colors, radii, spacing, typography } from '@/theme';

/** Standard MMA banner creative height in Android/iOS density-independent pixels (320x50 dp). */
export const COMPACT_BANNER_CREATIVE_HEIGHT = 50;
export const COMPACT_BANNER_PADDING_TOP = 4;
export const COMPACT_BANNER_MIN_PADDING_BOTTOM = 4;

/**
 * Selects the fixed compact 320x50 dp AdMob banner format (`BANNER`).
 * Avoids `ANCHORED_ADAPTIVE_BANNER` because react-native-google-mobile-ads v17+ aliases
 * it to `getLargeAnchoredAdaptiveBannerAdSize` (~100-120 dp on phones).
 */
export function resolveCompactBannerSize(bannerAdSize?: { readonly BANNER?: string }): string {
  return bannerAdSize?.BANNER ?? 'BANNER';
}

export function computeCompactBannerBottomPadding(bottomInset: number): number {
  const safeInset = Number.isFinite(bottomInset) ? Math.max(0, bottomInset) : 0;
  return Math.max(COMPACT_BANNER_MIN_PADDING_BOTTOM, safeInset);
}

export function computeCompactBannerReservedHeight(bottomInset: number): number {
  return (
    COMPACT_BANNER_CREATIVE_HEIGHT +
    COMPACT_BANNER_PADDING_TOP +
    computeCompactBannerBottomPadding(bottomInset)
  );
}

interface BannerErrorBoundaryProps {
  readonly onError: () => void;
  readonly children: ReactNode;
}

interface BannerErrorBoundaryState {
  readonly hasError: boolean;
}

class AdBannerErrorBoundary extends Component<BannerErrorBoundaryProps, BannerErrorBoundaryState> {
  state: BannerErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): BannerErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(): void {
    this.props.onError();
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return null;
    }
    return this.props.children;
  }
}

/**
 * Persistent bottom Obsidian banner host anchored below root navigation.
 * - Fully hidden (reclaiming gameplay space, zero ad requests) during the one-time 15-min grace period.
 * - Once eligible and permitted by UMP consent, mounts one stable native `<BannerAd>` (320x50 dp).
 * - Keeps the native `<BannerAd>` mounted on transient failures so SDK-managed auto-refresh stays alive.
 * - Uses at most one bounded recovery timer (60s -> 120s -> 240s -> 300s, then 15m low-frequency
 *   prolonged outage probe) calling `ref.load()` on the existing native view; cancels immediately on
 *   load, background, rewarded ad, consent loss, or unmount, and guards callbacks against stale instances.
 */
export function AdBannerSlot() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const isHydrated = useGameStore((s) => s.isHydrated);
  const adMonetization = useGameStore((s) => s.gameState.adMonetization);
  const adWatchingPlacement = useGameStore((s) => s.adWatchingPlacement);
  const hasBlockingOverlay = useGameStore(
    (s) =>
      s.pendingOfflineModal !== null ||
      s.feedbackModalOpen ||
      s.gameState.pendingCrisis !== null,
  );

  const [lifecycle, setLifecycle] = useState(getAdsLifecycleSnapshot);
  const [bannerState, dispatchBanner] = useReducer(
    reduceBannerLifecycle,
    undefined,
    createInitialBannerLifecycleState,
  );
  const bannerRef = useRef<{ load?: () => void } | null>(null);
  const recoveryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isMountedRef = useRef(true);
  const activeInstanceKeyRef = useRef<string | null>(null);
  const prevGraceRef = useRef(false);

  const nativeBanner = getNativeBannerModule();
  const NativeBannerAd = nativeBanner?.BannerAd;
  const bannerSize = resolveCompactBannerSize(nativeBanner?.BannerAdSize);
  const bannerUnitId = getBannerAdUnitId();
  const bottomPadding = computeCompactBannerBottomPadding(insets.bottom);

  const graceThresholdMs = resolveAdGracePeriodMs();
  const isGraceComplete =
    isHydrated && isAdsUnlockedForPlayer({ adMonetization }, graceThresholdMs);

  const canRenderNativeBanner =
    isGraceComplete &&
    bannerState.shouldMountNativeBanner &&
    !lifecycle.isMisconfiguredProduction &&
    Boolean(NativeBannerAd);

  const bannerInstanceKey = canRenderNativeBanner
    ? `${bannerUnitId}:${bannerState.loadGeneration}`
    : null;

  // Track component unmount and guarantee pending recovery timer cleanup.
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      activeInstanceKeyRef.current = null;
      if (recoveryTimerRef.current !== null) {
        clearTimeout(recoveryTimerRef.current);
        recoveryTimerRef.current = null;
      }
    };
  }, []);

  // Synchronously bind active native banner instance identity before yielding to native bridge,
  // and dispatch MOUNTED so the reducer tracks in-flight initial load conservatively.
  useLayoutEffect(() => {
    activeInstanceKeyRef.current = bannerInstanceKey;
    if (bannerInstanceKey !== null) {
      dispatchBanner({ type: 'MOUNTED' });
    }
    return () => {
      if (activeInstanceKeyRef.current === bannerInstanceKey) {
        activeInstanceKeyRef.current = null;
      }
    };
  }, [bannerInstanceKey]);

  // Consent bootstrapping always runs safely without prematurely displaying banner ads.
  useEffect(() => {
    const unsubscribe = subscribeAdsLifecycle(setLifecycle);
    void bootstrapAdsAndConsent();
    return unsubscribe;
  }, []);

  // Log grace completion once in dev builds.
  useEffect(() => {
    if (isGraceComplete && !prevGraceRef.current) {
      prevGraceRef.current = true;
      logAdDiagnostic('grace_period_completed');
    }
  }, [isGraceComplete]);

  // Synchronize external eligibility inputs into the pure banner lifecycle reducer.
  useEffect(() => {
    dispatchBanner({
      type: 'ELIGIBILITY_CHANGED',
      isGraceComplete,
      canRequestAds: lifecycle.canRequestAds,
      sdkInitialized: lifecycle.sdkInitialized,
      isMisconfiguredProduction: lifecycle.isMisconfiguredProduction,
      hasNativeBanner: Boolean(NativeBannerAd && bannerUnitId),
    });
  }, [
    NativeBannerAd,
    bannerUnitId,
    isGraceComplete,
    lifecycle.canRequestAds,
    lifecycle.isMisconfiguredProduction,
    lifecycle.sdkInitialized,
  ]);

  // Suspend recovery timers while backgrounded; resume conservatively on foreground.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      const isActive = nextState === 'active';
      dispatchBanner({ type: 'APP_STATE_CHANGED', isAppActive: isActive });
      logAdDiagnostic(isActive ? 'banner_resumed' : 'banner_suspended');
    });
    return () => {
      sub.remove();
    };
  }, []);

  // Suspend recovery timers while a full-screen rewarded ad is presenting.
  useEffect(() => {
    dispatchBanner({
      type: 'REWARDED_AD_CHANGED',
      isRewardedAdActive: adWatchingPlacement !== null,
    });
  }, [adWatchingPlacement]);

  // Track blocking modals/dialogs without destroying the mounted native banner host.
  useEffect(() => {
    dispatchBanner({
      type: 'OVERLAY_CHANGED',
      isBlockedByOverlay: hasBlockingOverlay,
    });
  }, [hasBlockingOverlay]);

  // Manage at most one bounded recovery timer; cancel immediately on state change or unmount.
  useEffect(() => {
    if (recoveryTimerRef.current !== null) {
      clearTimeout(recoveryTimerRef.current);
      recoveryTimerRef.current = null;
    }
    if (!bannerState.shouldScheduleRecovery || bannerState.nextRetryDelayMs === null) {
      return;
    }
    const delayMs = bannerState.nextRetryDelayMs;
    const scheduledInstanceKey = bannerInstanceKey;
    recoveryTimerRef.current = setTimeout(() => {
      recoveryTimerRef.current = null;
      if (
        !isMountedRef.current ||
        scheduledInstanceKey === null ||
        activeInstanceKeyRef.current !== scheduledInstanceKey
      ) {
        return;
      }
      const canCallImperative = typeof bannerRef.current?.load === 'function';
      logAdDiagnostic('banner_recovery_triggered', {
        delayMs,
        consecutiveFailures: bannerState.consecutiveFailures,
        imperative: canCallImperative,
      });
      dispatchBanner({
        type: 'RECOVERY_TIMER_FIRED',
        hasImperativeLoad: canCallImperative,
      });
      if (canCallImperative) {
        try {
          bannerRef.current?.load?.();
        } catch {
          if (isMountedRef.current && activeInstanceKeyRef.current === scheduledInstanceKey) {
            dispatchBanner({ type: 'AD_FAILED', error: { message: 'network_error' } });
          }
        }
      }
    }, delayMs);

    return () => {
      if (recoveryTimerRef.current !== null) {
        clearTimeout(recoveryTimerRef.current);
        recoveryTimerRef.current = null;
      }
    };
  }, [
    bannerInstanceKey,
    bannerState.consecutiveFailures,
    bannerState.nextRetryDelayMs,
    bannerState.shouldScheduleRecovery,
  ]);

  // During the initial 15-minute grace period, reclaim full vertical space and issue zero ad requests.
  if (!isGraceComplete) {
    return null;
  }

  // Never show a broken or empty ad slot placeholder in release builds or when consent/config fails.
  if (
    !canRenderNativeBanner &&
    (!__DEV__ ||
      bannerState.fatalRenderError ||
      bannerState.status === 'permanently_failed' ||
      Boolean(NativeBannerAd))
  ) {
    return null;
  }

  const showDevFallback = !canRenderNativeBanner && __DEV__ && !NativeBannerAd;
  const reserveVisibleFrame = bannerState.hasLoadedOnce || showDevFallback;
  const callbackInstanceKey = bannerInstanceKey;

  return (
    <View
      style={[
        styles.container,
        reserveVisibleFrame && styles.containerVisible,
        reserveVisibleFrame && { paddingBottom: bottomPadding },
      ]}
    >
      {canRenderNativeBanner && NativeBannerAd ? (
        <AdBannerErrorBoundary
          onError={() => {
            if (
              !isMountedRef.current ||
              callbackInstanceKey === null ||
              activeInstanceKeyRef.current !== callbackInstanceKey
            ) {
              return;
            }
            logAdDiagnostic('banner_fatal_render_error');
            dispatchBanner({ type: 'FATAL_RENDER_ERROR' });
          }}
        >
          <View style={reserveVisibleFrame ? styles.nativeBannerFrame : styles.nativeBannerPending}>
            <NativeBannerAd
              key={bannerState.loadGeneration}
              ref={bannerRef}
              unitId={bannerUnitId}
              size={bannerSize}
              onAdLoaded={() => {
                if (
                  !isMountedRef.current ||
                  callbackInstanceKey === null ||
                  activeInstanceKeyRef.current !== callbackInstanceKey
                ) {
                  return;
                }
                logAdDiagnostic('banner_loaded');
                dispatchBanner({ type: 'AD_LOADED' });
              }}
              onAdFailedToLoad={(error?: unknown) => {
                if (
                  !isMountedRef.current ||
                  callbackInstanceKey === null ||
                  activeInstanceKeyRef.current !== callbackInstanceKey
                ) {
                  return;
                }
                logAdDiagnostic('banner_failed', {
                  nextAttempt: bannerState.consecutiveFailures + 1,
                });
                dispatchBanner({ type: 'AD_FAILED', error });
              }}
            />
          </View>
        </AdBannerErrorBoundary>
      ) : (
        <View style={styles.fallbackSlot}>
          <View style={styles.adPill}>
            <Tv size={11} color={colors.textSecondary} />
            <Text style={styles.adPillText}>{t('ads.adLabel')}</Text>
          </View>
          <Text
            style={styles.fallbackText}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.8}
          >
            {t('ads.bannerSlotText')}
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    paddingHorizontal: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  containerVisible: {
    backgroundColor: colors.backgroundDeep,
    borderTopWidth: borderWidths.hairline,
    borderTopColor: colors.border,
    paddingTop: COMPACT_BANNER_PADDING_TOP,
  },
  nativeBannerFrame: {
    width: '100%',
    minHeight: COMPACT_BANNER_CREATIVE_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nativeBannerPending: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fallbackSlot: {
    alignSelf: 'stretch',
    height: COMPACT_BANNER_CREATIVE_HEIGHT,
    marginHorizontal: spacing.md,
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  adPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.surfaceElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderStrong,
    borderRadius: radii.xs,
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
  adPillText: {
    ...typography.micro,
    fontSize: 10,
    color: colors.textSecondary,
  },
  fallbackText: {
    ...typography.caption,
    color: colors.textMuted,
    flex: 1,
  },
});
