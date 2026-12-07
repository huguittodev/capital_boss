import { Tv } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getBannerAdUnitId, getNativeBannerModule } from '@/services/ads';
import { colors, radii, spacing, typography } from '@/theme';

/**
 * Persistent bottom monetization banner anchored below app navigation,
 * matching Business Empire's always-visible banner slot. Uses Google AdMob
 * native BannerAd in Dev/Release builds and a clean AdMob test-slot in Expo Go.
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
            <Tv size={12} color={colors.textPrimary} />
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
    backgroundColor: '#F8FAFC',
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 6,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fallbackSlot: {
    width: '100%',
    height: 44,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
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
    backgroundColor: '#E2E8F0',
    borderRadius: radii.sm,
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
  adPillText: {
    ...typography.caption,
    fontSize: 10,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  fallbackText: {
    ...typography.caption,
    color: colors.textSecondary,
    flex: 1,
  },
});
