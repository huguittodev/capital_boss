import { useRouter } from 'expo-router';
import {
  CalendarCheck,
  ChevronRight,
  Clock,
  Flame,
} from 'lucide-react-native';
import { memo, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { getDailyContractsSummary, getMsUntilNextUtcReset } from '@/engine';
import { analyticsService } from '@/services/analytics';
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
import { formatMoney } from '@/utils/format';

function formatCountdownHhMm(ms: number): string {
  const totalMin = Math.max(1, Math.floor(ms / 60_000));
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')} h`;
}

export const DailyContractsSummaryCard = memo(function DailyContractsSummaryCard() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const dailyContracts = useGameStore((s) => s.gameState.dailyContracts);

  const [countdownLabel, setCountdownLabel] = useState(() =>
    formatCountdownHhMm(getMsUntilNextUtcReset(Date.now())),
  );

  useEffect(() => {
    const updateTimer = () => {
      setCountdownLabel(formatCountdownHhMm(getMsUntilNextUtcReset(Date.now())));
    };
    updateTimer();
    const id = setInterval(updateTimer, 30_000);
    return () => clearInterval(id);
  }, []);

  const summary = useMemo(
    () => getDailyContractsSummary(dailyContracts),
    [dailyContracts],
  );

  // Hide card completely once all daily contracts and the streak bonus have been claimed
  if (summary.allClaimedAndDone) {
    return null;
  }

  const isClaimable = summary.status === 'claimable';
  const isLoading = summary.status === 'loading';

  const handlePress = () => {
    analyticsService.track({
      name: 'daily_contracts_card_opened',
      params: {
        status: summary.status,
        claimableCount: summary.claimableContractCount + (summary.streakBonusReady ? 1 : 0),
      },
    });
    router.push('/contracts');
  };

  if (isLoading) {
    return (
      <Pressable
        onPress={handlePress}
        style={({ pressed }) => [styles.card, pressed && styles.pressed]}
      >
        <View style={styles.topRow}>
          <View style={styles.titleLeft}>
            <View style={styles.iconBox}>
              <CalendarCheck size={15} color={colors.primaryAccent} />
            </View>
            <Text style={styles.title} numberOfLines={1}>
              {t('contracts.summaryCard.title')}
            </Text>
          </View>
          <ChevronRight size={16} color={colors.textMuted} />
        </View>
        <Text style={styles.loadingText} numberOfLines={1}>
          {t('contracts.summaryCard.loading')}
        </Text>
      </Pressable>
    );
  }

  const pct = Math.min(100, Math.round(summary.progressRatio * 100));
  const fillColor = isClaimable ? colors.successAccent : colors.primary;

  return (
    <Pressable
      onPress={handlePress}
      style={({ pressed }) => [
        styles.card,
        isClaimable && styles.cardClaimable,
        pressed && styles.pressed,
      ]}
    >
      {/* Top Row: Icon + Title + Completion + Streak + Chevron */}
      <View style={styles.topRow}>
        <View style={styles.titleLeft}>
          <View style={[styles.iconBox, isClaimable && styles.iconBoxClaimable]}>
            <CalendarCheck size={15} color={colors.primaryAccent} />
          </View>
          <Text style={styles.title} numberOfLines={1}>
            {t('contracts.summaryCard.title')}
          </Text>
          {isClaimable ? <View style={styles.readyDot} /> : null}
        </View>

        <View style={styles.topRight}>
          <View style={styles.streakPill}>
            <Flame size={11} color={colors.prestige} />
            <Text style={styles.streakText} numberOfLines={1}>
              {t('contracts.summaryCard.streakShort', { days: summary.streakDays })}
            </Text>
          </View>
          <ChevronRight size={15} color={colors.textMuted} />
        </View>
      </View>

      {/* Progress Track */}
      <View style={styles.track}>
        <View
          style={[
            styles.fill,
            {
              width: `${pct}%`,
              backgroundColor: fillColor,
            },
          ]}
        />
      </View>

      {/* Bottom Row: State Status / Reward + Countdown */}
      <View style={styles.bottomRow}>
        {isClaimable ? (
          <Text style={styles.rewardText} numberOfLines={1}>
            {t('contracts.summaryCard.availableReward', {
              amount: formatMoney(summary.availableRewardCash, i18n.language, { compact: true }),
            })}
          </Text>
        ) : (
          <Text style={styles.progressText} numberOfLines={1}>
            {t('contracts.summaryCard.completedOf', {
              done: summary.completedCount,
              total: summary.totalCount,
            })}
          </Text>
        )}

        <View style={styles.countdownRow}>
          <Clock size={11} color={colors.textMuted} />
          <Text style={styles.countdownText} numberOfLines={1}>
            {t('contracts.summaryCard.renewsIn', { time: countdownLabel })}
          </Text>
        </View>
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  card: {
    marginHorizontal: spacing.xl,
    marginTop: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    gap: 6,
  },
  cardClaimable: {
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.primaryBorder,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  titleLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flex: 1,
    minWidth: 0,
  },
  iconBox: {
    width: 24,
    height: 24,
    borderRadius: radii.xs,
    backgroundColor: colors.primarySubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBoxClaimable: {
    backgroundColor: colors.primarySubtle,
    borderColor: colors.primaryAccent,
  },
  title: {
    ...typography.secondary,
    color: colors.textPrimary,
    fontFamily: fontFamilies.semibold,
    flexShrink: 1,
  },
  readyDot: {
    width: 7,
    height: 7,
    borderRadius: radii.full,
    backgroundColor: colors.primaryAccent,
  },
  topRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 0,
  },
  streakPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: colors.surfaceElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.full,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  streakText: {
    ...typography.micro,
    color: colors.prestige,
    ...financialStyles.tabularValue,
  },
  track: {
    height: 5,
    borderRadius: radii.full,
    backgroundColor: colors.surfaceInteractive,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: radii.full,
  },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  rewardText: {
    ...typography.caption,
    ...financialStyles.positiveText,
    fontFamily: fontFamilies.bold,
    flexShrink: 1,
  },
  progressText: {
    ...typography.caption,
    color: colors.textSecondary,
    ...financialStyles.tabularValue,
    flexShrink: 1,
  },
  loadingText: {
    ...typography.caption,
    color: colors.textMuted,
  },
  countdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    flexShrink: 0,
  },
  countdownText: {
    ...typography.micro,
    color: colors.textMuted,
    ...financialStyles.tabularValue,
  },
  pressed: {
    opacity: opacities.pressed,
  },
});
