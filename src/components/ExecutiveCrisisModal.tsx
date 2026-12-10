import { AlertTriangle, Wallet, X } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { EXECUTIVE_CRISIS_TEMPLATES } from '@/config/livingEconomy';
import { ZERO_MONEY, gtMoney, gteMoney } from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { borderWidths, colors, fontFamilies, radii, shadows, spacing, typography } from '@/theme';
import { formatMoney } from '@/utils/format';

interface ExecutiveCrisisModalProps {
  readonly visible: boolean;
  readonly onClose: () => void;
}

export function ExecutiveCrisisModal({ visible, onClose }: ExecutiveCrisisModalProps) {
  const { t, i18n } = useTranslation();
  const pendingCrisis = useGameStore((s) => s.gameState.pendingCrisis);
  const balance = useGameStore((s) => s.gameState.profile.balance);
  const resolveExecutiveCrisis = useGameStore((s) => s.resolveExecutiveCrisis);

  if (!pendingCrisis) {
    return null;
  }

  const template = EXECUTIVE_CRISIS_TEMPLATES.find((tpl) => tpl.id === pendingCrisis.templateId);
  if (!template) {
    return null;
  }

  const canAffordA = gteMoney(balance, pendingCrisis.optionACost);
  const canAffordB = gteMoney(balance, pendingCrisis.optionBCost);
  const hasCostA = gtMoney(pendingCrisis.optionACost, ZERO_MONEY);
  const hasCostB = gtMoney(pendingCrisis.optionBCost, ZERO_MONEY);

  const handleChoose = (option: 'option_a' | 'option_b') => {
    const ok = resolveExecutiveCrisis(option);
    if (ok) {
      onClose();
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <ScrollView
            bounces={false}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.cardScrollContent}
          >
            <View style={styles.topRow}>
              <View style={styles.badge}>
                <AlertTriangle size={14} color={colors.prestige} />
                <Text style={styles.badgeText} numberOfLines={1}>
                  {t('crisis.badge')}
                </Text>
              </View>
              <Pressable onPress={onClose} hitSlop={10} style={styles.closeBtn}>
                <X size={20} color={colors.textSecondary} />
              </Pressable>
            </View>

            <Text style={styles.modalTitle}>{t('crisis.modalTitle')}</Text>

            <View style={styles.dilemmaBox}>
              <Text style={styles.dilemmaTitle}>{t(pendingCrisis.titleKey)}</Text>
              <Text style={styles.dilemmaSummary}>{t(pendingCrisis.summaryKey)}</Text>
            </View>

            <Pressable
              onPress={() => handleChoose('option_a')}
              disabled={!canAffordA}
              style={({ pressed }) => [
                styles.optionCard,
                styles.optionPrimary,
                !canAffordA && styles.optionDisabled,
                pressed && canAffordA && styles.pressed,
              ]}
            >
              <View style={styles.optionHeader}>
                <Text style={styles.optionTitlePrimary}>{t(template.optionA.labelKey)}</Text>
                <Text style={styles.optionCostPrimary} numberOfLines={1}>
                  {hasCostA
                    ? formatMoney(pendingCrisis.optionACost, i18n.language, { compact: true })
                    : t('crisis.freeAction')}
                </Text>
              </View>
              <Text style={styles.optionEffectPrimary}>{t(template.optionA.effectKey)}</Text>
              {!canAffordA ? (
                <Text style={styles.insufficientHint}>{t('crisis.insufficientFunds')}</Text>
              ) : null}
            </Pressable>

            <Pressable
              onPress={() => handleChoose('option_b')}
              disabled={!canAffordB}
              style={({ pressed }) => [
                styles.optionCard,
                styles.optionSecondary,
                !canAffordB && styles.optionDisabled,
                pressed && canAffordB && styles.pressed,
              ]}
            >
              <View style={styles.optionHeader}>
                <Text style={styles.optionTitleSecondary}>{t(template.optionB.labelKey)}</Text>
                <Text style={styles.optionCostSecondary} numberOfLines={1}>
                  {hasCostB
                    ? formatMoney(pendingCrisis.optionBCost, i18n.language, { compact: true })
                    : t('crisis.freeAction')}
                </Text>
              </View>
              <Text style={styles.optionEffectSecondary}>{t(template.optionB.effectKey)}</Text>
            </Pressable>

            <View style={styles.balanceRow}>
              <View style={styles.balanceLeft}>
                <Wallet size={15} color={colors.successAccent} />
                <Text style={styles.balanceLabel} numberOfLines={1}>
                  {t('crisis.balanceLabel')}:
                </Text>
              </View>
              <Text
                style={styles.balanceValue}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.65}
              >
                {formatMoney(balance, i18n.language, { compact: false })}
              </Text>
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
    padding: spacing.lg,
  },
  card: {
    backgroundColor: colors.surfaceElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderStrong,
    borderRadius: radii.xl,
    maxHeight: '88%',
    overflow: 'hidden',
    ...shadows.elevated,
  },
  cardScrollContent: {
    padding: spacing.xl,
    gap: spacing.md,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 1,
    minWidth: 0,
    gap: 6,
    backgroundColor: colors.prestigeSubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.prestigeBorder,
    borderRadius: radii.full,
    paddingHorizontal: spacing.md,
    paddingVertical: 5,
  },
  badgeText: {
    ...typography.caption,
    color: colors.prestige,
    fontFamily: fontFamilies.bold,
    flexShrink: 1,
    includeFontPadding: false,
    textAlignVertical: 'center',
  },
  closeBtn: {
    padding: 4,
  },
  modalTitle: {
    ...typography.h1,
    color: colors.textPrimary,
  },
  dilemmaBox: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.lg,
    padding: spacing.md,
    gap: 4,
  },
  dilemmaTitle: {
    ...typography.h2,
    color: colors.textPrimary,
  },
  dilemmaSummary: {
    ...typography.body,
    color: colors.textSecondary,
  },
  optionCard: {
    minHeight: 48,
    borderRadius: radii.lg,
    padding: spacing.md,
    gap: 6,
  },
  optionPrimary: {
    backgroundColor: colors.primary,
    borderWidth: borderWidths.hairline,
    borderColor: colors.primaryGlow,
  },
  optionSecondary: {
    backgroundColor: colors.surfaceInteractive,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderStrong,
  },
  optionDisabled: {
    opacity: 0.52,
  },
  optionHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  optionTitlePrimary: {
    ...typography.body,
    color: colors.textOnPrimary,
    fontFamily: fontFamilies.bold,
    flex: 1,
    minWidth: 0,
  },
  optionCostPrimary: {
    ...typography.caption,
    color: '#F3E8FF',
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
    flexShrink: 0,
  },
  optionEffectPrimary: {
    ...typography.caption,
    color: '#EDE9FE',
  },
  optionTitleSecondary: {
    ...typography.body,
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
    flex: 1,
    minWidth: 0,
  },
  optionCostSecondary: {
    ...typography.caption,
    color: colors.successAccent,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
    flexShrink: 0,
  },
  optionEffectSecondary: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  insufficientHint: {
    ...typography.caption,
    color: colors.dangerAccent,
    fontFamily: fontFamilies.bold,
  },
  balanceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingTop: spacing.xs,
    borderTopWidth: borderWidths.hairline,
    borderTopColor: colors.border,
  },
  balanceLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    gap: 6,
  },
  balanceLabel: {
    ...typography.caption,
    color: colors.textSecondary,
    fontFamily: fontFamilies.semibold,
  },
  balanceValue: {
    ...typography.body,
    color: colors.successAccent,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  pressed: {
    opacity: 0.85,
  },
});
