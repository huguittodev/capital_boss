import { Tv } from '@/components/icons';
import { Component, type ReactNode, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AppState, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  bootstrapAdsAndConsent,
  getAdsLifecycleSnapshot,
  getBannerAdUnitId,
  getNativeBannerModule,
  subscribeAdsLifecycle,
} from '@/services/ads';
import { borderWidths, colors, radii, spacing, typography } from '@/theme';

const MAX_BANNER_RETRIES = 3;
const BANNER_RETRY_COOLDOWN_MS = 60_000;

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
 * Persistent bottom Obsidian banner slot anchored below navigation.
 * Waits for UMP consent + MobileAds SDK initialization, enforces valid unit IDs,
 * guards native rendering behind an ErrorBoundary, retries conservatively on foreground
 * resume after a cooldown, and collapses cleanly without empty placeholders in release builds.
 */
export function AdBannerSlot() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [lifecycle, setLifecycle] = useState(getAdsLifecycleSnapshot);
  const [fatalRenderError, setFatalRenderError] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [lastFailureAtMs, setLastFailureAtMs] = useState(0);
  const [bannerAttemptKey, setBannerAttemptKey] = useState(0);

  const nativeBanner = getNativeBannerModule();
  const NativeBannerAd = nativeBanner?.BannerAd;
  const bannerSize = resolveCompactBannerSize(nativeBanner?.BannerAdSize);
  const bannerUnitId = getBannerAdUnitId();
  const bottomPadding = computeCompactBannerBottomPadding(insets.bottom);

  useEffect(() => {
    const unsubscribe = subscribeAdsLifecycle(setLifecycle);
    void bootstrapAdsAndConsent();
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!loadFailed || fatalRenderError || retryCount >= MAX_BANNER_RETRIES) {
      return;
    }
    const sub = AppState.addEventListener('change', (nextState) => {
      if (
        nextState === 'active' &&
        lifecycle.canRequestAds &&
        lifecycle.sdkInitialized &&
        Date.now() - lastFailureAtMs >= BANNER_RETRY_COOLDOWN_MS
      ) {
        setLoadFailed(false);
        setRetryCount((count) => count + 1);
        setBannerAttemptKey((attempt) => attempt + 1);
      }
    });
    return () => {
      sub.remove();
    };
  }, [fatalRenderError, lastFailureAtMs, lifecycle.canRequestAds, lifecycle.sdkInitialized, loadFailed, retryCount]);

  const canRenderNativeBanner = Boolean(
    NativeBannerAd &&
      bannerUnitId &&
      lifecycle.sdkInitialized &&
      lifecycle.canRequestAds &&
      !lifecycle.isMisconfiguredProduction &&
      !fatalRenderError &&
      !loadFailed,
  );

  // Never show a broken or empty ad slot placeholder in release builds or when consent/load fails.
  if (!canRenderNativeBanner && (!__DEV__ || fatalRenderError || loadFailed || Boolean(NativeBannerAd))) {
    return null;
  }

  return (
    <View style={[styles.container, { paddingBottom: bottomPadding }]}>
      {canRenderNativeBanner && NativeBannerAd ? (
        <AdBannerErrorBoundary
          onError={() => {
            setFatalRenderError(true);
            setLoadFailed(true);
          }}
        >
          <View style={styles.nativeBannerFrame}>
            <NativeBannerAd
              key={bannerAttemptKey}
              unitId={bannerUnitId}
              size={bannerSize}
              onAdLoaded={() => {
                setLoadFailed(false);
              }}
              onAdFailedToLoad={() => {
                setLoadFailed(true);
                setLastFailureAtMs(Date.now());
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
    backgroundColor: colors.backgroundDeep,
    borderTopWidth: borderWidths.hairline,
    borderTopColor: colors.border,
    paddingTop: COMPACT_BANNER_PADDING_TOP,
    paddingHorizontal: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nativeBannerFrame: {
    width: '100%',
    minHeight: COMPACT_BANNER_CREATIVE_HEIGHT,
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
