import { Clock, Coins, PlaySquare } from '@/components/icons';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { resolveAdGracePeriodMs } from '@/config/ads';
import { isAdsUnlockedForPlayer } from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { borderWidths, colors, fontFamilies, radii, shadows, spacing, typography } from '@/theme';
import { formatDuration, formatMoney } from '@/utils/format';

export function OfflineEarningsModal() {
  const { t, i18n } = useTranslation();
  const pendingOfflineModal = useGameStore((s) => s.pendingOfflineModal);
  const adMonetization = useGameStore((s) => s.gameState.adMonetization);
  const adWatchingPlacement = useGameStore((s) => s.adWatchingPlacement);
  const adsUnlocked = isAdsUnlockedForPlayer({ adMonetization }, resolveAdGracePeriodMs());
  const dismissOfflineModal = useGameStore((s) => s.dismissOfflineModal);
  const watchAdForOfflineDouble = useGameStore((s) => s.watchAdForOfflineDouble);

  if (!pendingOfflineModal) {
    return null;
  }

  const isWatchingAd = adWatchingPlacement === 'offline_bonus_2x';

  const durationText = formatDuration(pendingOfflineModal.cappedElapsedMs, i18n.language);
  const formattedEarned = formatMoney(pendingOfflineModal.earned, i18n.language, {
    compact: true,
    showSign: true,
  });

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (adWatchingPlacement === null) {
          dismissOfflineModal();
        }
      }}
    >
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <ScrollView
            bounces={false}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.cardScrollContent}
          >
            <View style={styles.badge}>
              <Clock size={14} color={colors.successAccent} />
              <Text style={styles.badgeText}>{t('offlineModal.badge')}</Text>
            </View>

            <Text style={styles.title}>{t('offlineModal.title')}</Text>
            <Text style={styles.subtitle}>
              {t('offlineModal.subtitle', { duration: durationText })}
            </Text>

            <View style={styles.amountBox}>
              <Coins size={26} color={colors.successAccent} />
              <Text
                style={styles.amountText}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.62}
              >
                {formattedEarned}
              </Text>
            </View>

            {pendingOfflineModal.wasCapped ? (
              <Text style={styles.cappedNote}>{t('offlineModal.cappedNote')}</Text>
            ) : null}

            <View style={styles.actionsCol}>
              {adsUnlocked ? (
                <Pressable
                  onPress={() => {
                    void watchAdForOfflineDouble();
                  }}
                  disabled={adWatchingPlacement !== null}
                  style={({ pressed }) => [styles.adDoubleButton, pressed && styles.claimButtonPressed]}
                >
                  <PlaySquare size={18} color={colors.textOnPrimary} />
                  <Text
                    style={styles.claimButtonText}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.78}
                  >
                    {isWatchingAd ? t('ads.loadingAd') : t('offlineModal.doubleAdCta')}
                  </Text>
                </Pressable>
              ) : null}

              <Pressable
                onPress={dismissOfflineModal}
                disabled={adWatchingPlacement !== null}
                style={({ pressed }) => [styles.claimButton, pressed && styles.claimButtonPressed]}
              >
                <Text
                  style={styles.claimButtonText}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.78}
                >
                  {t('offlineModal.claimCta')}
                </Text>
              </Pressable>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.scrim,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    maxHeight: '88%',
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.borderStrong,
    borderWidth: borderWidths.hairline,
    borderRadius: radii.xl,
    overflow: 'hidden',
    ...shadows.elevated,
  },
  cardScrollContent: {
    padding: spacing.xl,
    gap: spacing.md,
    alignItems: 'center',
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.successSubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.successBorder,
    borderRadius: radii.full,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  badgeText: {
    ...typography.caption,
    color: colors.successAccent,
    fontFamily: fontFamilies.bold,
    letterSpacing: 0.8,
  },
  title: {
    ...typography.h1,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  subtitle: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  amountBox: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: colors.successSubtle,
    borderColor: colors.successBorder,
    borderWidth: borderWidths.hairline,
    borderRadius: radii.lg,
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.md,
    marginVertical: spacing.xs,
  },
  amountText: {
    ...typography.display,
    color: colors.successAccent,
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  cappedNote: {
    ...typography.caption,
    color: colors.textMuted,
    textAlign: 'center',
  },
  actionsCol: {
    width: '100%',
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
  adDoubleButton: {
    width: '100%',
    minHeight: 48,
    flexDirection: 'row',
    gap: spacing.xs,
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    paddingVertical: 14,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  claimButton: {
    width: '100%',
    minHeight: 48,
    backgroundColor: colors.surfaceInteractive,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderStrong,
    borderRadius: radii.md,
    paddingVertical: 14,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  claimButtonPressed: {
    opacity: 0.85,
  },
  claimButtonText: {
    ...typography.h2,
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
    flexShrink: 1,
  },
});
