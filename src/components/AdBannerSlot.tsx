import { Tv } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getBannerAdUnitId, getNativeBannerModule } from '@/services/ads';
import { borderWidths, colors, radii, spacing, typography } from '@/theme';

/**
 * Persistent bottom Obsidian banner slot anchored below navigation.
 * Uses Google AdMob native BannerAd in Dev/Release builds and a subtle
 * dark AdMob test indicator in Expo Go.
 */
export function AdBannerSlot() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [nativeFailed, setNativeFailed] = useState(false);
  const nativeBanner = getNativeBannerModule();
  const NativeBannerAd = !nativeFailed ? nativeBanner?.BannerAd : undefined;
  const bannerSize =
    nativeBanner?.BannerAdSize?.ANCHORED_ADAPTIVE_BANNER ??
    nativeBanner?.BannerAdSize?.BANNER ??
    'BANNER';

  if (!NativeBannerAd && (!__DEV__ || nativeFailed)) {
    return null;
  }

  return (
    <View style={[styles.container, { paddingBottom: Math.max(4, insets.bottom) }]}>
      {NativeBannerAd ? (
        <NativeBannerAd
          unitId={getBannerAdUnitId()}
          size={bannerSize}
          onAdFailedToLoad={() => setNativeFailed(true)}
        />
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
