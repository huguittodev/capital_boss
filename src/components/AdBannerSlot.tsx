import { Tv } from 'lucide-react-native';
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
  const bannerSize =
    nativeBanner?.BannerAdSize?.ANCHORED_ADAPTIVE_BANNER ??
    nativeBanner?.BannerAdSize?.BANNER ??
    'BANNER';
  const bannerUnitId = getBannerAdUnitId();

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
    <View style={[styles.container, { paddingBottom: Math.max(4, insets.bottom) }]}>
      {canRenderNativeBanner && NativeBannerAd ? (
        <AdBannerErrorBoundary
          onError={() => {
            setFatalRenderError(true);
            setLoadFailed(true);
          }}
        >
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
        </AdBannerErrorBoundary>
      ) : (
        <View style={styles.fallbackSlot}>
          <View style={styles.adPill}>
            <Tv size={11} color={colors.textSecondary} />
            <Text style={styles.adPillText}>{t('ads.adLabel')}</Text>
          </View>
          <Text style={styles.fallbackText} numberOfLines={1}>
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
    borderTopColor: colors.borderSubtle,
    paddingTop: 6,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fallbackSlot: {
    width: '100%',
    height: 36,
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
