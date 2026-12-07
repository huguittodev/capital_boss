import { Clock, Coins, PlaySquare } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { useGameStore } from '@/stores/useGameStore';
import { colors, radii, spacing, typography } from '@/theme';
import { formatDuration, formatMoney } from '@/utils/format';

export function OfflineEarningsModal() {
  const { t, i18n } = useTranslation();
  const pendingOfflineModal = useGameStore((s) => s.pendingOfflineModal);
  const adWatchingPlacement = useGameStore((s) => s.adWatchingPlacement);
  const dismissOfflineModal = useGameStore((s) => s.dismissOfflineModal);
  const watchAdForOfflineDouble = useGameStore((s) => s.watchAdForOfflineDouble);

  if (!pendingOfflineModal) {
    return null;
  }

  const isWatchingAd = adWatchingPlacement === 'offline_bonus_2x';

  const durationText = formatDuration(pendingOfflineModal.cappedElapsedMs);
  const formattedEarned = formatMoney(pendingOfflineModal.earned, i18n.language, {
    compact: true,
    showSign: true,
  });

  return (
    <Modal visible transparent animationType="fade" onRequestClose={dismissOfflineModal}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.badge}>
            <Clock size={14} color={colors.emeraldDark} />
            <Text style={styles.badgeText}>{t('offlineModal.badge')}</Text>
          </View>

          <Text style={styles.title}>{t('offlineModal.title')}</Text>
          <Text style={styles.subtitle}>
            {t('offlineModal.subtitle', { duration: durationText })}
          </Text>

          <View style={styles.amountBox}>
            <Coins size={26} color={colors.emeraldDark} />
            <Text style={styles.amountText}>{formattedEarned}</Text>
          </View>

          {pendingOfflineModal.wasCapped ? (
            <Text style={styles.cappedNote}>{t('offlineModal.cappedNote')}</Text>
          ) : null}

          <View style={styles.actionsCol}>
            <Pressable
              onPress={() => {
                void watchAdForOfflineDouble();
              }}
              disabled={adWatchingPlacement !== null}
              style={({ pressed }) => [styles.adDoubleButton, pressed && styles.claimButtonPressed]}
            >
              <PlaySquare size={18} color="#FFFFFF" />
              <Text style={styles.claimButtonText}>
                {isWatchingAd ? t('ads.loadingAd') : t('offlineModal.doubleAdCta')}
              </Text>
            </Pressable>

            <Pressable
              onPress={dismissOfflineModal}
              disabled={adWatchingPlacement !== null}
              style={({ pressed }) => [styles.claimButton, pressed && styles.claimButtonPressed]}
            >
              <Text style={styles.claimButtonText}>{t('offlineModal.claimCta')}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.52)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: colors.background,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.xl,
    padding: spacing.xl,
    gap: spacing.md,
    alignItems: 'center',
    shadowColor: '#0F172A',
    shadowOpacity: 0.16,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
    elevation: 8,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.emeraldSoft,
    borderRadius: radii.full,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  badgeText: {
    ...typography.caption,
    color: colors.emeraldDark,
    fontWeight: '700',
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
    backgroundColor: colors.emeraldSoft,
    borderColor: colors.emerald,
    borderWidth: 1,
    borderRadius: radii.lg,
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.md,
    marginVertical: spacing.xs,
  },
  amountText: {
    ...typography.display,
    color: colors.emeraldDark,
    fontVariant: ['tabular-nums'],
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
    flexDirection: 'row',
    gap: spacing.xs,
    backgroundColor: colors.emerald,
    borderRadius: radii.md,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  claimButton: {
    width: '100%',
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    paddingVertical: 14,
    alignItems: 'center',
  },
  claimButtonPressed: {
    opacity: 0.85,
  },
  claimButtonText: {
    ...typography.h2,
    color: colors.textOnDark,
    fontWeight: '700',
  },
});
