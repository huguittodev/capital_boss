import { useRouter } from 'expo-router';
import {
  Anchor,
  Award,
  Brain,
  Building2,
  CalendarCheck,
  CandlestickChart,
  Car,
  CheckCircle2,
  Cloud,
  Coffee,
  Coins,
  CreditCard,
  Crown,
  Eye,
  Flame,
  Gamepad2,
  Gavel,
  Gem,
  Hammer,
  HelpCircle,
  Home,
  Landmark,
  Layers,
  Lock,
  Network,
  Plane,
  Pointer,
  ShieldCheck,
  Shirt,
  Sparkles,
  Star,
  TrendingUp,
  Trophy,
  Zap,
} from '@/components/icons';
import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PageHeader } from '@/components/PageHeader';
import { ScreenContainer } from '@/components/ScreenContainer';
import {
  ACHIEVEMENT_CATEGORY_ORDER,
  ACHIEVEMENT_RARITY_ORDER,
  ACHIEVEMENTS_CATALOG,
  type AchievementIconId,
  type AchievementSpec,
} from '@/config/achievements';
import { BANK_CARDS, findBankCardSpec } from '@/config/cards';
import { getAchievementProgress, getAchievementsCatalogSummary } from '@/engine';
import type { AchievementCategoryId, GameState } from '@/engine/types';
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
import { formatInteger, formatMoney } from '@/utils/format';

type FilterCategory = 'all' | AchievementCategoryId;
type FilterStatus = 'all' | 'unlocked' | 'pending';

const CATEGORY_FILTER_OPTIONS: readonly FilterCategory[] = [
  'all',
  ...ACHIEVEMENT_CATEGORY_ORDER,
];

const STATUS_FILTER_OPTIONS: readonly FilterStatus[] = ['all', 'unlocked', 'pending'];

function renderAchievementIcon(
  icon: AchievementIconId,
  color: string,
  size: number = 17,
) {
  switch (icon) {
    case 'crown':
      return <Crown size={size} color={color} />;
    case 'trending_up':
      return <TrendingUp size={size} color={color} />;
    case 'building':
      return <Building2 size={size} color={color} />;
    case 'layers':
      return <Layers size={size} color={color} />;
    case 'network':
      return <Network size={size} color={color} />;
    case 'sparkles':
      return <Sparkles size={size} color={color} />;
    case 'candlestick':
      return <CandlestickChart size={size} color={color} />;
    case 'coins':
      return <Coins size={size} color={color} />;
    case 'home':
      return <Home size={size} color={color} />;
    case 'coffee':
      return <Coffee size={size} color={color} />;
    case 'gamepad':
      return <Gamepad2 size={size} color={color} />;
    case 'cloud':
      return <Cloud size={size} color={color} />;
    case 'car':
      return <Car size={size} color={color} />;
    case 'trophy':
      return <Trophy size={size} color={color} />;
    case 'gavel':
      return <Gavel size={size} color={color} />;
    case 'plane':
      return <Plane size={size} color={color} />;
    case 'landmark':
      return <Landmark size={size} color={color} />;
    case 'hammer':
      return <Hammer size={size} color={color} />;
    case 'shirt':
      return <Shirt size={size} color={color} />;
    case 'brain':
      return <Brain size={size} color={color} />;
    case 'shield':
      return <ShieldCheck size={size} color={color} />;
    case 'anchor':
      return <Anchor size={size} color={color} />;
    case 'gem':
      return <Gem size={size} color={color} />;
    case 'pointer':
      return <Pointer size={size} color={color} />;
    case 'zap':
      return <Zap size={size} color={color} />;
    case 'calendar':
      return <CalendarCheck size={size} color={color} />;
    case 'flame':
      return <Flame size={size} color={color} />;
    case 'eye':
      return <Eye size={size} color={color} />;
    case 'star':
      return <Star size={size} color={color} />;
    default:
      return <Award size={size} color={color} />;
  }
}

function formatUnlockedDate(timestampMs: number, language: string): string {
  try {
    return new Date(timestampMs).toLocaleDateString(language.startsWith('es') ? 'es-ES' : 'en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

interface AchievementRowProps {
  readonly spec: AchievementSpec;
  readonly gameState: GameState;
  readonly language: string;
  readonly onPressCards: () => void;
}

const AchievementRow = memo(function AchievementRow({
  spec,
  gameState,
  language,
  onPressCards,
}: AchievementRowProps) {
  const { t } = useTranslation();
  const progress = getAchievementProgress(gameState, spec.id);
  const isMaskedSecret = Boolean(spec.isSecret && !progress.unlocked);
  const pct = Math.min(100, Math.round(progress.ratio * 100));
  const rarityTheme = colors.rarity[spec.rarity];
  const rewardCard = spec.rewardCardId ? findBankCardSpec(spec.rewardCardId) : undefined;

  let progressText: string;
  if (isMaskedSecret) {
    progressText = '? / ?';
  } else if (spec.targetMoney) {
    const curStr = formatMoney(progress.currentMoney ?? '0.00', language, { compact: true });
    const tgtStr = formatMoney(spec.targetMoney, language, { compact: true });
    progressText = `${curStr} / ${tgtStr}`;
  } else {
    progressText = `${formatInteger(progress.current, language)} / ${formatInteger(progress.target, language)}`;
  }

  return (
    <View
      style={[
        styles.card,
        progress.unlocked && { borderColor: rarityTheme.border },
      ]}
    >
      <View style={styles.cardHeader}>
        <View
          style={[
            styles.statusBox,
            progress.unlocked
              ? { backgroundColor: rarityTheme.bg, borderColor: rarityTheme.border }
              : styles.statusBoxLocked,
          ]}
        >
          {isMaskedSecret ? (
            <HelpCircle size={17} color={rarityTheme.color} />
          ) : progress.unlocked ? (
            renderAchievementIcon(spec.icon, rarityTheme.color, 17)
          ) : (
            renderAchievementIcon(spec.icon, colors.textMuted, 17)
          )}
        </View>

        <View style={styles.cardMeta}>
          <View style={styles.cardTitleRow}>
            <Text style={styles.cardTitle} numberOfLines={2}>
              {isMaskedSecret ? t('achievements.secretTitle') : t(spec.titleKey)}
            </Text>
            <View
              style={[
                styles.rarityBadge,
                { backgroundColor: rarityTheme.bg, borderColor: rarityTheme.border },
              ]}
            >
              <Text style={[styles.rarityText, { color: rarityTheme.color }]} numberOfLines={1}>
                {t(`achievements.rarities.${spec.rarity}`)}
              </Text>
            </View>
          </View>

          <Text style={styles.cardDesc}>
            {isMaskedSecret ? t('achievements.secretDescription') : t(spec.descriptionKey)}
          </Text>
        </View>
      </View>

      <View style={styles.progressMetaRow}>
        <Text style={styles.progressCount} numberOfLines={1}>
          {progressText}
        </Text>
        <View style={styles.statusRightRow}>
          {progress.unlocked && progress.unlockedAtMs ? (
            <View style={styles.unlockedTagRow}>
              <CheckCircle2 size={12} color={colors.successAccent} />
              <Text style={styles.unlockedDateText} numberOfLines={1}>
                {t('achievements.unlockedOn', {
                  date: formatUnlockedDate(progress.unlockedAtMs, language),
                })}
              </Text>
            </View>
          ) : isMaskedSecret ? (
            <View style={styles.unlockedTagRow}>
              <Lock size={12} color={colors.textMuted} />
            </View>
          ) : (
            <Text style={styles.progressPct}>{pct}%</Text>
          )}
        </View>
      </View>

      <View style={styles.track}>
        <View
          style={[
            styles.fill,
            {
              width: isMaskedSecret ? '0%' : `${pct}%`,
              backgroundColor: progress.unlocked ? rarityTheme.color : colors.primary,
            },
          ]}
        />
      </View>

      {rewardCard && !isMaskedSecret ? (
        <Pressable
          onPress={onPressCards}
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
            numberOfLines={1}
          >
            {t('achievements.cardRewardTag', { card: t(rewardCard.nameKey) })}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
});

export function AchievementsScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const gameState = useGameStore((s) => s.gameState);
  const [categoryFilter, setCategoryFilter] = useState<FilterCategory>('all');
  const [statusFilter, setStatusFilter] = useState<FilterStatus>('all');

  useEffect(() => {
    analyticsService.track({ name: 'achievement_screen_opened' });
  }, []);

  const unlockedSet = useMemo(
    () => new Set((gameState.achievements?.unlocked ?? []).map((u) => u.id)),
    [gameState.achievements?.unlocked],
  );

  const catalogSummary = useMemo(
    () => getAchievementsCatalogSummary(gameState),
    [gameState],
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
      ACHIEVEMENTS_CATALOG.filter((spec) => {
        if (categoryFilter !== 'all' && spec.category !== categoryFilter) {
          return false;
        }
        const unlocked = unlockedSet.has(spec.id);
        if (statusFilter === 'unlocked' && !unlocked) return false;
        if (statusFilter === 'pending' && unlocked) return false;
        return true;
      }),
    [categoryFilter, statusFilter, unlockedSet],
  );

  const handlePressCards = useCallback(() => {
    router.push('/cards');
  }, [router]);

  const listHeader = (
    <View style={styles.headerBlock}>
      <PageHeader title={t('achievements.title')} />

      {/* Summary Hero */}
      <View style={styles.heroCard}>
        <View style={styles.heroTopRow}>
          <View style={styles.heroIconBox}>
            <Award size={20} color={colors.prestige} />
          </View>
          <View style={styles.heroTextWrap}>
            <Text style={styles.heroTitle}>
              {t('achievements.summaryProgress', {
                done: catalogSummary.unlockedCount,
                total: catalogSummary.totalCount,
              })}
            </Text>
            <Text style={styles.heroPercent}>
              {t('achievements.summaryPercent', { pct: catalogSummary.percent })}
            </Text>
          </View>
        </View>

        <View style={styles.track}>
          <View
            style={[
              styles.fill,
              {
                width: `${catalogSummary.percent}%`,
                backgroundColor: colors.prestige,
              },
            ]}
          />
        </View>

        <Text style={styles.heroSubtitle}>
          {t('achievements.summaryCards', {
            done: exclusiveCardsUnlocked,
            total: exclusiveCardsTotal,
          })}
        </Text>

        {/* Compact Rarity Breakdown */}
        <View style={styles.raritySummaryRow}>
          {ACHIEVEMENT_RARITY_ORDER.map((rarity) => {
            const counts = catalogSummary.byRarity[rarity];
            const theme = colors.rarity[rarity];
            return (
              <View
                key={rarity}
                style={[
                  styles.raritySummaryChip,
                  { backgroundColor: theme.bg, borderColor: theme.border },
                ]}
              >
                <Text style={[styles.raritySummaryText, { color: theme.color }]} numberOfLines={1}>
                  {t(`achievements.rarities.${rarity}`)} {counts.unlocked}/{counts.total}
                </Text>
              </View>
            );
          })}
        </View>

        <Text style={styles.syncNote}>{t('achievements.playGamesReadyNote')}</Text>
      </View>

      {/* Category Filter Pills */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterRow}
      >
        {CATEGORY_FILTER_OPTIONS.map((cat) => {
          const active = categoryFilter === cat;
          return (
            <Pressable
              key={cat}
              onPress={() => setCategoryFilter(cat)}
              style={[styles.filterPill, active && styles.filterPillActive]}
            >
              <Text style={[styles.filterText, active && styles.filterTextActive]}>
                {t(`achievements.categories.${cat}`)}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Status Filter Pills */}
      <View style={styles.statusFilterRow}>
        {STATUS_FILTER_OPTIONS.map((st) => {
          const active = statusFilter === st;
          return (
            <Pressable
              key={st}
              onPress={() => setStatusFilter(st)}
              style={[styles.statusPill, active && styles.statusPillActive]}
            >
              <Text
                style={[styles.statusPillText, active && styles.statusPillTextActive]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.78}
              >
                {t(`achievements.statusFilters.${st}`)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );

  return (
    <ScreenContainer scrollable={false} noPadding>
      <FlatList
        data={filteredList}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Text style={styles.emptyText}>{t('achievements.emptyFiltered')}</Text>
          </View>
        }
        renderItem={({ item }) => (
          <AchievementRow
            spec={item}
            gameState={gameState}
            language={i18n.language}
            onPressCards={handlePressCards}
          />
        )}
        initialNumToRender={12}
        maxToRenderPerBatch={12}
        windowSize={7}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: spacing.xxl + insets.bottom },
        ]}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  listContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    gap: spacing.md,
  },
  headerBlock: {
    gap: spacing.md,
    marginBottom: spacing.xs,
  },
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
  heroPercent: {
    ...typography.caption,
    color: colors.prestige,
    fontFamily: fontFamilies.semibold,
    ...financialStyles.tabularValue,
  },
  heroSubtitle: {
    ...typography.caption,
    color: colors.primaryAccent,
    fontFamily: fontFamilies.semibold,
  },
  raritySummaryRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2,
  },
  raritySummaryChip: {
    borderWidth: borderWidths.hairline,
    borderRadius: radii.xs,
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
  raritySummaryText: {
    ...typography.micro,
    fontFamily: fontFamilies.semibold,
    ...financialStyles.tabularValue,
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
  statusFilterRow: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  statusPill: {
    flex: 1,
    minWidth: 0,
    minHeight: 36,
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingVertical: 7,
    paddingHorizontal: spacing.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusPillActive: {
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.primaryBorder,
  },
  statusPillText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontFamily: fontFamilies.medium,
  },
  statusPillTextActive: {
    color: colors.textPrimary,
    fontFamily: fontFamilies.semibold,
  },
  card: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.xl,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  statusBox: {
    width: 36,
    height: 36,
    borderRadius: radii.md,
    borderWidth: borderWidths.hairline,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  statusBoxLocked: {
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.border,
  },
  cardMeta: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  cardTitleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  cardTitle: {
    ...typography.cardTitle,
    color: colors.textPrimary,
    flex: 1,
    minWidth: 0,
  },
  rarityBadge: {
    borderWidth: borderWidths.hairline,
    borderRadius: radii.xs,
    paddingHorizontal: 6,
    paddingVertical: 2,
    flexShrink: 0,
  },
  rarityText: {
    ...typography.micro,
    fontFamily: fontFamilies.bold,
  },
  cardDesc: {
    ...typography.secondary,
    color: colors.textSecondary,
  },
  progressMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  progressCount: {
    ...typography.caption,
    color: colors.textSecondary,
    ...financialStyles.tabularValue,
    flexShrink: 1,
  },
  statusRightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
  },
  unlockedTagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  unlockedDateText: {
    ...typography.micro,
    color: colors.successAccent,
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
    flexShrink: 1,
  },
  cardRewardTextUnlocked: {
    color: colors.prestige,
  },
  emptyBox: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.xl,
    padding: spacing.xl,
    alignItems: 'center',
  },
  emptyText: {
    ...typography.secondary,
    color: colors.textMuted,
    textAlign: 'center',
  },
  pressed: {
    opacity: opacities.pressed,
  },
});
