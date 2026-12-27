import {
  Activity,
  AlertTriangle,
  Gamepad2,
  Newspaper,
  TrendingDown,
  TrendingUp,
} from '@/components/icons';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ExecutiveCrisisModal } from '@/components/ExecutiveCrisisModal';
import { PageHeader } from '@/components/PageHeader';
import { ScreenContainer } from '@/components/ScreenContainer';
import { useGameStore } from '@/stores/useGameStore';
import { borderWidths, colors, fontFamilies, radii, spacing, typography } from '@/theme';
import { formatDuration, formatPercent } from '@/utils/format';

function formatMultiplierPct(mult: number): string {
  const delta = Math.round((mult - 1) * 100);
  if (delta >= 0) return `+${delta}%`;
  return `${delta}%`;
}

export function NewspaperScreen() {
  const { t, i18n } = useTranslation();

  const economy = useGameStore((s) => s.gameState.economy);
  const newsFeed = useGameStore((s) => s.gameState.newsFeed);
  const pendingCrisis = useGameStore((s) => s.gameState.pendingCrisis);

  const [crisisModalVisible, setCrisisModalVisible] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const hasActiveEvents = economy.activeEvents.length > 0;

  useEffect(() => {
    if (!hasActiveEvents) {
      return;
    }
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [hasActiveEvents]);

  return (
    <ScreenContainer>
      <PageHeader title={t('newspaper.title')} />

      {/* Pending Executive Crisis Alert */}
      {pendingCrisis ? (
        <Pressable
          onPress={() => setCrisisModalVisible(true)}
          style={({ pressed }) => [styles.crisisBanner, pressed && styles.pressed]}
        >
          <View style={styles.crisisBannerLeft}>
            <AlertTriangle size={20} color={colors.prestige} />
            <View style={styles.flex1}>
              <Text style={styles.crisisBannerTitle}>{t('newspaper.crisisBannerTitle')}</Text>
              <Text style={styles.crisisBannerSub} numberOfLines={1}>
                {t(pendingCrisis.titleKey)}
              </Text>
            </View>
          </View>
          <Text style={styles.crisisBannerCta}>{t('newspaper.crisisBannerAction')}</Text>
        </Pressable>
      ) : null}

      {/* Macroeconomic Climate Card */}
      <View style={styles.macroCard}>
        <View style={styles.cardHeader}>
          <Activity size={18} color={colors.primaryAccent} />
          <Text style={styles.cardTitle}>{t('newspaper.macroTitle')}</Text>
        </View>

        <View style={styles.cycleRow}>
          <View>
            <Text style={styles.cycleName}>
              {t(`economy.cycles.${economy.cyclePhase}.name`)}
            </Text>
            <Text style={styles.cycleImpact}>
              {t(`economy.cycles.${economy.cyclePhase}.impact`)}
            </Text>
          </View>
        </View>

        <Text style={styles.mutedText}>
          {t(`economy.cycles.${economy.cyclePhase}.summary`)}
        </Text>

        <View style={styles.macroStatsRow}>
          <View style={styles.macroStatBox}>
            <Text style={styles.macroStatLabel}>{t('newspaper.inflationLabel')}</Text>
            <Text
              style={styles.macroStatValue}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.78}
            >
              {formatPercent(economy.inflationRateAnnual * 100, i18n.language, { decimals: 1 })}
            </Text>
          </View>
          <View style={styles.macroStatBox}>
            <Text style={styles.macroStatLabel}>{t('newspaper.laborLabel')}</Text>
            <Text
              style={styles.macroStatValue}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.78}
            >
              {formatPercent(economy.laborCostIndex * 100, i18n.language, { decimals: 0 })}
            </Text>
          </View>
        </View>
      </View>

      {/* Gaming Market Trend Spotlight */}
      {(() => {
        const trendGenre = economy.trendingGameGenre ?? 'rpg';
        return (
          <View style={styles.macroCard}>
            <View style={styles.cardHeader}>
              <Gamepad2 size={18} color={colors.successAccent} />
              <Text style={styles.cardTitle}>{t('newspaper.gamingTrendTitle')}</Text>
              <View style={[styles.effectPill, styles.effectPositive]}>
                <Text style={[styles.effectPillText, styles.emeraldText]}>
                  {t('newspaper.gamingTrendBonus')}
                </Text>
              </View>
            </View>
            <Text style={styles.cycleName}>
              {t(`businesses.detail.gameGenres.${trendGenre}`)}
            </Text>
            <Text style={styles.mutedText}>{t('newspaper.gamingTrendHint')}</Text>
          </View>
        );
      })()}

      {/* Active Market Shocks */}
      <View style={styles.sectionBlock}>
        <Text style={styles.sectionTitle}>{t('newspaper.activeEventsTitle')}</Text>
        {economy.activeEvents.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.mutedText}>{t('newspaper.noActiveEvents')}</Text>
          </View>
        ) : (
          economy.activeEvents.map((ev) => {
            const remainingMs = Math.max(0, ev.endsAtMs - nowMs);
            const positiveRev = ev.revenueMultiplier >= 1;
            return (
              <View key={ev.id} style={styles.eventCard}>
                <View style={styles.eventTop}>
                  {positiveRev ? (
                    <TrendingUp size={18} color={colors.successAccent} />
                  ) : (
                    <TrendingDown size={18} color={colors.dangerAccent} />
                  )}
                  <Text style={styles.eventTitle}>{t(ev.titleKey)}</Text>
                </View>
                <Text style={styles.mutedText}>{t(ev.summaryKey)}</Text>
                <View style={styles.badgeRow}>
                  {ev.affectedSectors.map((sec) => (
                    <View key={`${ev.id}-${sec}`} style={styles.sectorPill}>
                      <Text style={styles.sectorPillText}>
                        {t(`businesses.sectors.${sec}.name`, { defaultValue: sec })}
                      </Text>
                    </View>
                  ))}
                  {ev.revenueMultiplier !== 1 ? (
                    <View
                      style={[
                        styles.effectPill,
                        positiveRev ? styles.effectPositive : styles.effectNegative,
                      ]}
                    >
                      <Text
                        style={[
                          styles.effectPillText,
                          positiveRev ? styles.emeraldText : styles.dangerText,
                        ]}
                      >
                        {t('newspaper.revEffect', {
                          pct: formatMultiplierPct(ev.revenueMultiplier),
                        })}
                      </Text>
                    </View>
                  ) : null}
                  {ev.expenseMultiplier !== 1 ? (
                    <View
                      style={[
                        styles.effectPill,
                        ev.expenseMultiplier < 1 ? styles.effectPositive : styles.effectNegative,
                      ]}
                    >
                      <Text
                        style={[
                          styles.effectPillText,
                          ev.expenseMultiplier < 1 ? styles.emeraldText : styles.dangerText,
                        ]}
                      >
                        {t('newspaper.expEffect', {
                          pct: formatMultiplierPct(ev.expenseMultiplier),
                        })}
                      </Text>
                    </View>
                  ) : null}
                </View>
                <Text style={styles.countdownText}>
                  {t('newspaper.endsIn', { duration: formatDuration(remainingMs, i18n.language) })}
                </Text>
              </View>
            );
          })
        )}
      </View>

      {/* Chronological Financial Newspaper Wire */}
      <View style={styles.sectionBlock}>
        <View style={styles.cardHeader}>
          <Newspaper size={18} color={colors.textPrimary} />
          <Text style={styles.sectionTitle}>{t('newspaper.headlinesTitle')}</Text>
        </View>
        {newsFeed.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.mutedText}>{t('newspaper.noHeadlines')}</Text>
          </View>
        ) : (
          newsFeed.map((item) => (
            <View key={item.id} style={styles.newsCard}>
              <View style={styles.newsHeader}>
                <View
                  style={[
                    styles.toneDot,
                    item.impactTone === 'positive'
                      ? styles.dotPositive
                      : item.impactTone === 'negative'
                        ? styles.dotNegative
                        : styles.dotNeutral,
                  ]}
                />
                <Text style={styles.newsTitle}>{t(item.titleKey)}</Text>
              </View>
              <Text style={styles.mutedText}>{t(item.summaryKey)}</Text>
            </View>
          ))
        )}
      </View>

      <ExecutiveCrisisModal
        visible={crisisModalVisible}
        onClose={() => setCrisisModalVisible(false)}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  crisisBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    backgroundColor: colors.prestigeSubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.prestigeBorder,
    borderRadius: radii.xl,
    padding: spacing.md,
  },
  crisisBannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flex: 1,
    minWidth: 0,
  },
  crisisBannerTitle: {
    ...typography.body,
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
  },
  crisisBannerSub: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  crisisBannerCta: {
    ...typography.caption,
    color: colors.prestige,
    fontFamily: fontFamilies.bold,
    flexShrink: 0,
  },
  flex1: {
    flex: 1,
    minWidth: 0,
  },
  macroCard: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.xl,
    padding: spacing.lg,
    gap: spacing.md,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  cardTitle: {
    ...typography.h2,
    color: colors.textPrimary,
    flex: 1,
    minWidth: 0,
  },
  cycleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cycleName: {
    ...typography.h1,
    color: colors.primaryAccent,
  },
  cycleImpact: {
    ...typography.caption,
    color: colors.successAccent,
    fontFamily: fontFamilies.bold,
  },
  macroStatsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  macroStatBox: {
    flex: 1,
    minWidth: 0,
    backgroundColor: colors.surfaceElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderSubtle,
    borderRadius: radii.md,
    padding: spacing.md,
    gap: 2,
  },
  macroStatLabel: {
    ...typography.caption,
    color: colors.textMuted,
  },
  macroStatValue: {
    ...typography.h2,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  sectionBlock: {
    gap: spacing.sm,
  },
  sectionTitle: {
    ...typography.h2,
    color: colors.textPrimary,
    flexShrink: 1,
    minWidth: 0,
  },
  emptyCard: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.lg,
    padding: spacing.md,
  },
  eventCard: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.xl,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  eventTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  eventTitle: {
    ...typography.body,
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
    flex: 1,
    minWidth: 0,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  sectorPill: {
    backgroundColor: colors.surfaceElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
  },
  sectorPillText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontFamily: fontFamilies.semibold,
  },
  effectPill: {
    borderRadius: radii.full,
    borderWidth: borderWidths.hairline,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
  },
  effectPositive: {
    backgroundColor: colors.successSubtle,
    borderColor: colors.successBorder,
  },
  effectNegative: {
    backgroundColor: colors.dangerSubtle,
    borderColor: colors.dangerBorder,
  },
  effectPillText: {
    ...typography.caption,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
  },
  emeraldText: {
    color: colors.successAccent,
  },
  dangerText: {
    color: colors.dangerAccent,
  },
  countdownText: {
    ...typography.caption,
    color: colors.primaryAccent,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
  },
  newsCard: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.lg,
    padding: spacing.md,
    gap: 4,
  },
  newsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  toneDot: {
    width: 8,
    height: 8,
    borderRadius: radii.full,
  },
  dotPositive: {
    backgroundColor: colors.successAccent,
  },
  dotNegative: {
    backgroundColor: colors.dangerAccent,
  },
  dotNeutral: {
    backgroundColor: colors.primaryAccent,
  },
  newsTitle: {
    ...typography.body,
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
    flex: 1,
    minWidth: 0,
  },
  mutedText: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  pressed: {
    opacity: 0.85,
  },
});
