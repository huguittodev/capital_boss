import { Tv } from 'lucide-react-native';
import { Component, type ReactNode, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getBannerAdUnitId, getNativeBannerModule, whenMobileAdsInitialized } from '@/services/ads';
import { borderWidths, colors, radii, spacing, typography } from '@/theme';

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
 * Waits for MobileAds SDK initialization, guards native rendering behind an
 * ErrorBoundary, and collapses automatically in release builds if unavailable.
 */
export function AdBannerSlot() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [nativeFailed, setNativeFailed] = useState(false);
  const [sdkReady, setSdkReady] = useState(false);
  const nativeBanner = getNativeBannerModule();
  const NativeBannerAd = !nativeFailed ? nativeBanner?.BannerAd : undefined;
  const bannerSize =
    nativeBanner?.BannerAdSize?.ANCHORED_ADAPTIVE_BANNER ??
    nativeBanner?.BannerAdSize?.BANNER ??
    'BANNER';

  useEffect(() => {
    if (!NativeBannerAd) {
      return;
    }
    let mounted = true;
    void whenMobileAdsInitialized()
      .catch(() => undefined)
      .finally(() => {
        if (mounted) {
          setSdkReady(true);
        }
      });
    return () => {
      mounted = false;
    };
  }, [NativeBannerAd]);

  if ((!NativeBannerAd || !sdkReady) && (!__DEV__ || nativeFailed)) {
    return null;
  }

  return (
    <View style={[styles.container, { paddingBottom: Math.max(4, insets.bottom) }]}>
      {NativeBannerAd && sdkReady ? (
        <AdBannerErrorBoundary onError={() => setNativeFailed(true)}>
          <NativeBannerAd
            unitId={getBannerAdUnitId()}
            size={bannerSize}
            onAdFailedToLoad={() => setNativeFailed(true)}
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
