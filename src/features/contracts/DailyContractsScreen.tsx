import { CheckCircle2, Clock, Flame, Gift, Info } from '@/components/icons';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { PageHeader } from '@/components/PageHeader';
import { ScreenContainer } from '@/components/ScreenContainer';
import { DAILY_CONTRACTS_CONFIG } from '@/config/dailyContracts';
import {
  getDailyContractProgressRatio,
  getMsUntilNextUtcReset,
  getStreakBonusRatio,
  isDailyContractComplete,
} from '@/engine';
import type { DailyContractDifficulty } from '@/engine/types';
import { useGameStore } from '@/stores/useGameStore';
import {
  borderWidths,
  colors,
  financialStyles,
  fontFamilies,
  opacities,
  radii,
  spacing,
  typography,
} from '@/theme';
import { formatInteger, formatMoney } from '@/utils/format';

function formatCountdownHhMm(ms: number): string {
  const totalMin = Math.max(1, Math.floor(ms / 60_000));
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  return `${String(hours).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m`;
}

export function DailyContractsScreen() {
  const { t, i18n } = useTranslation();
  const gameState = useGameStore((s) => s.gameState);
  const claimDailyContract = useGameStore((s) => s.claimDailyContract);
  const claimDailyStreakBonus = useGameStore((s) => s.claimDailyStreakBonus);
  const refreshDailyContracts = useGameStore((s) => s.refreshDailyContracts);

  useEffect(() => {
    refreshDailyContracts();
  }, [refreshDailyContracts]);

  const dc = gameState.dailyContracts;
  const contracts = dc?.contracts ?? [];
  const activeContracts = contracts
    .map((item, originalIdx) => ({ item, originalIdx }))
    .filter(({ item }) => !item.claimed);
  const claimedCount = contracts.filter((c) => c.claimed).length;
  const totalCount = Math.max(DAILY_CONTRACTS_CONFIG.CONTRACTS_PER_DAY, contracts.length);
  const allClaimed = contracts.length > 0 && claimedCount === contracts.length;
  const streakBonusReady = allClaimed && !dc?.allCompletedClaimed;
  const resetCountdown = formatCountdownHhMm(getMsUntilNextUtcReset(gameState.lastTickAtMs));
  const streakBonusRatioStr = dc?.streakBonusRatio ?? getStreakBonusRatio(dc?.streakDays ?? 0);
  const streakBonusPctLabel = `+${Math.round(Number(streakBonusRatioStr) * 1000) / 10}%`;

  const getDifficultyStyle = (diff: DailyContractDifficulty) => {
    switch (diff) {
      case 'easy':
        return {
          pill: styles.diffEasyPill,
          text: styles.diffEasyText,
        };
      case 'hard':
        return {
          pill: styles.diffHardPill,
          text: styles.diffHardText,
        };
      default:
        return {
          pill: styles.diffMedPill,
          text: styles.diffMedText,
        };
    }
  };

  return (
    <ScreenContainer>
      <PageHeader title={t('contracts.title')} />

      {/* Daily Streak & Completion Summary */}
      <View style={styles.streakCard}>
        <View style={styles.streakHeaderRow}>
          <View style={styles.streakLeft}>
            <View style={styles.flameBox}>
              <Flame size={20} color={colors.prestige} />
            </View>
            <View style={styles.streakTextWrap}>
              <Text style={styles.streakTitle}>
                {t('contracts.streakTitle', {
                  days: dc?.streakDays ?? 0,
                  max: DAILY_CONTRACTS_CONFIG.STREAK_CAP_DAYS,
                })}
              </Text>
              <Text style={styles.streakSubtitle}>
                {t('contracts.bestStreak', { days: dc?.bestStreakDays ?? 0 })}
              </Text>
            </View>
          </View>
          <View style={styles.resetPill}>
            <Clock size={12} color={colors.textSecondary} />
            <Text style={styles.resetText}>{resetCountdown}</Text>
          </View>
        </View>

        <View style={styles.progressRow}>
          <Text style={styles.progressLabel}>
            {t('contracts.dayProgress', { done: claimedCount, total: totalCount })}
          </Text>
          <Text style={styles.streakRewardHint} numberOfLines={1}>
            {streakBonusPctLabel} • +
            {formatMoney(dc?.streakBonusCash ?? '250.00', i18n.language, { compact: true })}
          </Text>
        </View>

        <View style={styles.track}>
          <View
            style={[
              styles.fill,
              {
                width: `${Math.round((claimedCount / Math.max(1, totalCount)) * 100)}%`,
                backgroundColor: allClaimed ? colors.success : colors.primary,
              },
            ]}
          />
        </View>

        {dc?.allCompletedClaimed ? (
          <View style={styles.streakDonePill}>
            <CheckCircle2 size={15} color={colors.successAccent} />
            <Text style={styles.streakDoneText}>{t('contracts.streakClaimed')}</Text>
          </View>
        ) : (
          <Pressable
            onPress={() => claimDailyStreakBonus()}
            disabled={!streakBonusReady}
            style={({ pressed }) => [
              styles.streakCta,
              !streakBonusReady && styles.streakCtaDisabled,
              pressed && streakBonusReady && styles.pressed,
            ]}
          >
            <Gift size={16} color={streakBonusReady ? colors.textOnPrimary : colors.textMuted} />
            <Text
              style={[
                styles.streakCtaText,
                !streakBonusReady && styles.streakCtaTextDisabled,
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.78}
            >
              {t('contracts.claimStreakBtn', {
                amount: formatMoney(dc?.streakBonusCash ?? '250.00', i18n.language, { compact: true }),
              })}
            </Text>
          </Pressable>
        )}

        <View style={styles.dynamicNoteRow}>
          <Info size={13} color={colors.textMuted} />
          <Text style={styles.dynamicNoteText}>{t('contracts.dynamicScaleNote')}</Text>
        </View>
      </View>

      {/* Active Contracts List */}
      <View style={styles.list}>
        {activeContracts.length > 0 ? (
          activeContracts.map(({ item, originalIdx }) => {
            const difficulty: DailyContractDifficulty =
              item.difficulty ??
              (originalIdx === 0 ? 'easy' : originalIdx === 2 ? 'hard' : 'medium');
            const diffStyles = getDifficultyStyle(difficulty);
            const isComplete = isDailyContractComplete(item);
            const ratio = getDailyContractProgressRatio(item);
            const pct = Math.min(100, Math.round(ratio * 100));

            const targetStr = item.targetMoney ?? String(item.targetValue);
            const progressStr = item.progressMoney ?? String(item.progressValue);
            const formattedTarget =
              item.metric === 'cash_earned'
                ? formatMoney(targetStr, i18n.language, { compact: true })
                : formatInteger(item.targetValue, i18n.language);
            const formattedProgress =
              item.metric === 'cash_earned'
                ? formatMoney(progressStr, i18n.language, { compact: true })
                : formatInteger(item.progressValue, i18n.language);

            return (
              <View
                key={item.id}
                style={[styles.contractCard, isComplete && styles.contractCardReady]}
              >
                <View style={styles.contractHeader}>
                  <View style={styles.contractTitleWrap}>
                    <View style={styles.titleTopRow}>
                      <View style={[styles.diffPill, diffStyles.pill]}>
                        <Text style={[styles.diffText, diffStyles.text]}>
                          {t(`contracts.difficulty.${difficulty}`)}
                        </Text>
                      </View>
                      <Text style={styles.contractTitle} numberOfLines={2}>
                        {t(item.titleKey)}
                      </Text>
                    </View>
                    <Text style={styles.contractDesc}>
                      {t(item.descriptionKey, { target: formattedTarget, count: item.targetValue })}
                    </Text>
                  </View>
                  <Text
                    style={styles.rewardTag}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.78}
                  >
                    +{formatMoney(item.rewardCash, i18n.language, { compact: true })}
                  </Text>
                </View>

                <View style={styles.contractProgressRow}>
                  <Text style={styles.contractProgressText}>
                    {formattedProgress} / {formattedTarget}
                  </Text>
                  <Text style={styles.contractPctText}>{pct}%</Text>
                </View>

                <View style={styles.track}>
                  <View
                    style={[
                      styles.fill,
                      {
                        width: `${pct}%`,
                        backgroundColor: isComplete ? colors.success : colors.primary,
                      },
                    ]}
                  />
                </View>

                {isComplete ? (
                  <Pressable
                    onPress={() => claimDailyContract(item.id)}
                    style={({ pressed }) => [styles.claimBtn, pressed && styles.pressed]}
                  >
                    <Text style={styles.claimBtnText}>{t('contracts.claimBtn')}</Text>
                  </Pressable>
                ) : null}
              </View>
            );
          })
        ) : (
          <View style={styles.allDoneCard}>
            <CheckCircle2 size={22} color={colors.successAccent} />
            <Text style={styles.allDoneText}>
              {!dc?.allCompletedClaimed
                ? t('contracts.allDoneClaimStreak')
                : t('contracts.allDoneNextReset', { time: resetCountdown })}
            </Text>
          </View>
        )}
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  streakCard: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.prestigeBorder,
    borderRadius: radii.xl,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  streakHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  streakLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    flex: 1,
    minWidth: 0,
  },
  flameBox: {
    width: 40,
    height: 40,
    borderRadius: radii.md,
    backgroundColor: colors.prestigeSubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.prestigeBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  streakTextWrap: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  streakTitle: {
    ...typography.h3,
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
  },
  streakSubtitle: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  resetPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.surfaceElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
  },
  resetText: {
    ...typography.micro,
    color: colors.textSecondary,
    ...financialStyles.tabularValue,
  },
  progressRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
  progressLabel: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  streakRewardHint: {
    ...typography.caption,
    ...financialStyles.positiveText,
    fontFamily: fontFamilies.bold,
  },
  track: {
    height: 7,
    borderRadius: radii.full,
    backgroundColor: colors.surfaceInteractive,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: radii.full,
  },
  streakDonePill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    marginTop: spacing.xs,
    backgroundColor: colors.successSubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.successBorder,
    borderRadius: radii.md,
    paddingVertical: 10,
  },
  streakDoneText: {
    ...typography.caption,
    color: colors.successAccent,
    fontFamily: fontFamilies.bold,
  },
  streakCta: {
    marginTop: spacing.xs,
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    backgroundColor: colors.primary,
    borderWidth: borderWidths.hairline,
    borderColor: colors.primaryBorder,
    borderRadius: radii.md,
    paddingVertical: 11,
    paddingHorizontal: spacing.md,
  },
  streakCtaDisabled: {
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.border,
  },
  streakCtaText: {
    ...typography.bodyMedium,
    color: colors.textOnPrimary,
    fontFamily: fontFamilies.bold,
    ...financialStyles.tabularValue,
  },
  streakCtaTextDisabled: {
    color: colors.textMuted,
  },
  list: {
    gap: spacing.md,
  },
  contractCard: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.xl,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  contractCardReady: {
    borderColor: colors.primaryBorder,
  },
  contractHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  contractTitleWrap: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  titleTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  diffPill: {
    borderWidth: borderWidths.hairline,
    borderRadius: radii.xs,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  diffEasyPill: {
    backgroundColor: colors.successSubtle,
    borderColor: colors.successBorder,
  },
  diffMedPill: {
    backgroundColor: colors.prestigeSubtle,
    borderColor: colors.prestigeBorder,
  },
  diffHardPill: {
    backgroundColor: colors.primarySubtle,
    borderColor: colors.primaryBorder,
  },
  diffText: {
    ...typography.micro,
    fontFamily: fontFamilies.bold,
    textTransform: 'uppercase',
  },
  diffEasyText: {
    color: colors.successAccent,
  },
  diffMedText: {
    color: colors.prestige,
  },
  diffHardText: {
    color: colors.primaryAccent,
  },
  contractTitle: {
    ...typography.cardTitle,
    color: colors.textPrimary,
    flexShrink: 1,
  },
  contractDesc: {
    ...typography.secondary,
    color: colors.textSecondary,
  },
  rewardTag: {
    ...typography.bodyMedium,
    ...financialStyles.positiveText,
    fontFamily: fontFamilies.bold,
    flexShrink: 0,
    maxWidth: 112,
    textAlign: 'right',
  },
  dynamicNoteRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    paddingTop: 4,
  },
  dynamicNoteText: {
    ...typography.caption,
    color: colors.textMuted,
    flex: 1,
    minWidth: 0,
  },
  contractProgressRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  contractProgressText: {
    ...typography.caption,
    color: colors.textSecondary,
    ...financialStyles.tabularValue,
  },
  contractPctText: {
    ...typography.caption,
    color: colors.primaryAccent,
    fontFamily: fontFamilies.semibold,
    ...financialStyles.tabularValue,
  },
  claimBtn: {
    marginTop: spacing.xs,
    minHeight: 46,
    justifyContent: 'center',
    backgroundColor: colors.primary,
    borderWidth: borderWidths.hairline,
    borderColor: colors.primaryBorder,
    borderRadius: radii.md,
    paddingVertical: 11,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
  },
  claimBtnText: {
    ...typography.bodyMedium,
    color: colors.textOnPrimary,
    fontFamily: fontFamilies.bold,
  },
  allDoneCard: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.successBorder,
    borderRadius: radii.xl,
    padding: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  allDoneText: {
    ...typography.secondary,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  pressed: {
    opacity: opacities.pressed,
  },
});
