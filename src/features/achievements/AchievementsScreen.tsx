import { useRouter } from 'expo-router';
import { Award, CheckCircle2, CreditCard, Lock } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { PageHeader } from '@/components/PageHeader';
import { ScreenContainer } from '@/components/ScreenContainer';
import { ACHIEVEMENTS_CATALOG } from '@/config/achievements';
import { BANK_CARDS, findBankCardSpec } from '@/config/cards';
import { getAchievementProgress } from '@/engine';
import type { AchievementCategoryId } from '@/engine/types';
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

type FilterCategory = 'all' | AchievementCategoryId;

const FILTER_OPTIONS: readonly FilterCategory[] = [
  'all',
  'empire',
  'businesses',
  'markets',
  'luxury',
  'mastery',
];

export function AchievementsScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const gameState = useGameStore((s) => s.gameState);
  const [filter, setFilter] = useState<FilterCategory>('all');

  const unlockedSet = useMemo(
    () => new Set((gameState.achievements?.unlocked ?? []).map((u) => u.id)),
    [gameState.achievements?.unlocked],
  );

  const exclusiveCardsTotal = useMemo(
    () => BANK_CARDS.filter((c) => c.unlockType === 'achievement').length,
    [],
  );

  const exclusiveCardsUnlocked = useMemo(
    () =>
      BANK_CARDS.filter(
        (c) =>
          c.unlockType === 'achievement' &&
          Boolean(c.requiredAchievementId) &&
          unlockedSet.has(c.requiredAchievementId!),
      ).length,
    [unlockedSet],
  );

  const filteredList = useMemo(
    () =>
      ACHIEVEMENTS_CATALOG.filter((spec) =>
        filter === 'all' ? true : spec.category === filter,
      ),
    [filter],
  );

  const unlockedCount = unlockedSet.size;
  const totalCount = ACHIEVEMENTS_CATALOG.length;

  return (
    <ScreenContainer>
      <PageHeader title={t('achievements.title')} />

      {/* Summary Hero */}
      <View style={styles.heroCard}>
        <View style={styles.heroTopRow}>
          <View style={styles.heroIconBox}>
            <Award size={20} color={colors.prestige} />
          </View>
          <View style={styles.heroTextWrap}>
            <Text style={styles.heroTitle}>
              {t('achievements.summaryProgress', { done: unlockedCount, total: totalCount })}
            </Text>
            <Text style={styles.heroSubtitle}>
              {t('achievements.summaryCards', {
                done: exclusiveCardsUnlocked,
                total: exclusiveCardsTotal,
              })}
            </Text>
          </View>
        </View>
        <View style={styles.track}>
          <View
            style={[
              styles.fill,
              {
                width: `${Math.round((unlockedCount / Math.max(1, totalCount)) * 100)}%`,
                backgroundColor: colors.prestige,
              },
            ]}
          />
        </View>
        <Text style={styles.syncNote}>{t('achievements.playGamesReadyNote')}</Text>
      </View>

      {/* Category Pills */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterRow}
      >
        {FILTER_OPTIONS.map((cat) => {
          const active = filter === cat;
          return (
            <Pressable
              key={cat}
              onPress={() => setFilter(cat)}
              style={[styles.filterPill, active && styles.filterPillActive]}
            >
              <Text style={[styles.filterText, active && styles.filterTextActive]}>
                {t(`achievements.categories.${cat}`)}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Achievements List */}
      <View style={styles.list}>
        {filteredList.map((spec) => {
          const progress = getAchievementProgress(gameState, spec.id);
          const pct = Math.min(
            100,
            Math.round((progress.current / Math.max(1, progress.target)) * 100),
          );
          const rewardCard = spec.rewardCardId ? findBankCardSpec(spec.rewardCardId) : undefined;

          return (
            <View
              key={spec.id}
              style={[styles.card, progress.unlocked && styles.cardUnlocked]}
            >
              <View style={styles.cardHeader}>
                <View
                  style={[
                    styles.statusBox,
                    progress.unlocked ? styles.statusBoxUnlocked : styles.statusBoxLocked,
                  ]}
                >
                  {progress.unlocked ? (
                    <CheckCircle2 size={18} color={colors.successAccent} />
                  ) : (
                    <Lock size={16} color={colors.textMuted} />
                  )}
                </View>

                <View style={styles.cardMeta}>
                  <Text style={styles.cardTitle}>{t(spec.titleKey)}</Text>
                  <Text style={styles.cardDesc}>{t(spec.descriptionKey)}</Text>
                </View>
              </View>

              <View style={styles.progressMetaRow}>
                <Text style={styles.progressCount}>
                  {progress.current.toLocaleString(i18n.language)} /{' '}
                  {progress.target.toLocaleString(i18n.language)}
                </Text>
                <Text style={styles.progressPct}>{pct}%</Text>
              </View>

              <View style={styles.track}>
                <View
                  style={[
                    styles.fill,
                    {
                      width: `${pct}%`,
                      backgroundColor: progress.unlocked ? colors.success : colors.primary,
                    },
                  ]}
                />
              </View>

              {rewardCard ? (
                <Pressable
                  onPress={() => router.push('/cards')}
                  style={({ pressed }) => [
                    styles.cardRewardRow,
                    progress.unlocked && styles.cardRewardRowUnlocked,
                    pressed && styles.pressed,
                  ]}
                >
                  <CreditCard
                    size={14}
                    color={progress.unlocked ? colors.prestige : colors.primaryAccent}
                  />
                  <Text
                    style={[
                      styles.cardRewardText,
                      progress.unlocked && styles.cardRewardTextUnlocked,
                    ]}
                  >
                    {t('achievements.cardRewardTag', { card: t(rewardCard.nameKey) })}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          );
        })}
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  heroCard: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.prestigeBorder,
    borderRadius: radii.xl,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  heroIconBox: {
    width: 40,
    height: 40,
    borderRadius: radii.md,
    backgroundColor: colors.prestigeSubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.prestigeBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTextWrap: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  heroTitle: {
    ...typography.h3,
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
    ...financialStyles.tabularValue,
  },
  heroSubtitle: {
    ...typography.caption,
    color: colors.primaryAccent,
    fontFamily: fontFamilies.semibold,
  },
  syncNote: {
    ...typography.caption,
    color: colors.textMuted,
  },
  filterRow: {
    flexDirection: 'row',
    gap: spacing.xs,
    paddingVertical: 2,
  },
  filterPill: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.full,
    paddingHorizontal: spacing.md,
    paddingVertical: 7,
  },
  filterPillActive: {
    backgroundColor: colors.primarySubtle,
    borderColor: colors.primaryBorder,
  },
  filterText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontFamily: fontFamilies.semibold,
  },
  filterTextActive: {
    color: colors.primaryAccent,
  },
  list: {
    gap: spacing.md,
  },
  card: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.xl,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  cardUnlocked: {
    borderColor: colors.successBorder,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  statusBox: {
    width: 34,
    height: 34,
    borderRadius: radii.md,
    borderWidth: borderWidths.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusBoxUnlocked: {
    backgroundColor: colors.successSubtle,
    borderColor: colors.successBorder,
  },
  statusBoxLocked: {
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.border,
  },
  cardMeta: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  cardTitle: {
    ...typography.cardTitle,
    color: colors.textPrimary,
  },
  cardDesc: {
    ...typography.secondary,
    color: colors.textSecondary,
  },
  progressMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  progressCount: {
    ...typography.caption,
    color: colors.textSecondary,
    ...financialStyles.tabularValue,
  },
  progressPct: {
    ...typography.caption,
    color: colors.primaryAccent,
    fontFamily: fontFamilies.semibold,
    ...financialStyles.tabularValue,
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
  cardRewardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.primarySubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.primaryBorder,
    borderRadius: radii.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: 7,
  },
  cardRewardRowUnlocked: {
    backgroundColor: colors.prestigeSubtle,
    borderColor: colors.prestigeBorder,
  },
  cardRewardText: {
    ...typography.caption,
    color: colors.primaryAccent,
    fontFamily: fontFamilies.semibold,
  },
  cardRewardTextUnlocked: {
    color: colors.prestige,
  },
  pressed: {
    opacity: opacities.pressed,
  },
});
