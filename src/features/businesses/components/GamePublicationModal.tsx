import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AccessibilityInfo,
  Animated,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { CheckCircle2, Sparkles, TrendingUp, X } from '@/components/icons';
import type { GameCommercialTier, PublishedGame } from '@/engine';
import { colors, fontFamilies, radii, spacing, typography } from '@/theme';
import { formatDecimalNumber, formatInteger, formatMoney } from '@/utils/format';

export interface GamePublicationModalData {
  readonly game: PublishedGame;
  readonly payout: string;
  readonly fansGained: number;
  readonly franchiseCreated: boolean;
  readonly isNewBestScore: boolean;
}

interface GamePublicationModalProps {
  readonly visible: boolean;
  readonly data: GamePublicationModalData | null;
  readonly locale: string;
  readonly onClose: () => void;
  readonly onViewLive: () => void;
  readonly onStartNext: () => void;
}

const CRITIC_STEP_MS = 650;
const FINAL_STEP_DELAY_MS = 550;

function getCommercialTierColor(tier: GameCommercialTier): string {
  switch (tier) {
    case 'blockbuster':
    case 'major_hit':
      return colors.successAccent;
    case 'successful':
      return colors.primaryAccent;
    case 'modest':
      return colors.warning;
    case 'disappointment':
      return colors.dangerAccent;
  }
}

export function GamePublicationModal(props: GamePublicationModalProps) {
  if (!props.visible || !props.data) {
    return null;
  }
  return (
    <GamePublicationModalContent
      key={props.data.game.id}
      data={props.data}
      locale={props.locale}
      onClose={props.onClose}
      onViewLive={props.onViewLive}
      onStartNext={props.onStartNext}
    />
  );
}

interface ContentProps {
  readonly data: GamePublicationModalData;
  readonly locale: string;
  readonly onClose: () => void;
  readonly onViewLive: () => void;
  readonly onStartNext: () => void;
}

function GamePublicationModalContent({
  data,
  locale,
  onClose,
  onViewLive,
  onStartNext,
}: ContentProps) {
  const { t } = useTranslation();
  const [revealedCount, setRevealedCount] = useState(0);
  const [showFinal, setShowFinal] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [fadeAnim] = useState(() => new Animated.Value(0));
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  const clearTimers = () => {
    for (const timer of timersRef.current) {
      clearTimeout(timer);
    }
    timersRef.current = [];
  };

  useEffect(() => {
    let mounted = true;
    const totalCritics = data.game.reviews.length;

    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (!mounted) return;
        const reduced = Boolean(enabled);
        setReduceMotion(reduced);
        if (reduced) {
          clearTimers();
          setRevealedCount(totalCritics);
          setShowFinal(true);
          fadeAnim.setValue(1);
        }
      })
      .catch(() => {
        // Keep standard reveal timing
      });

    Animated.timing(fadeAnim, {
      toValue: 1,
      duration: 240,
      useNativeDriver: true,
    }).start();

    for (let i = 1; i <= totalCritics; i += 1) {
      timersRef.current.push(
        setTimeout(() => {
          setRevealedCount(i);
        }, i * CRITIC_STEP_MS),
      );
    }
    timersRef.current.push(
      setTimeout(() => {
        setShowFinal(true);
      }, totalCritics * CRITIC_STEP_MS + FINAL_STEP_DELAY_MS),
    );

    return () => {
      mounted = false;
      clearTimers();
    };
  }, [data, fadeAnim]);

  const handleSkip = () => {
    clearTimers();
    setRevealedCount(data.game.reviews.length);
    setShowFinal(true);
    fadeAnim.setValue(1);
  };

  const commercialTier: GameCommercialTier = data.game.commercialTier ?? 'successful';
  const tierColor = getCommercialTierColor(commercialTier);
  const isStrong = commercialTier === 'blockbuster' || commercialTier === 'major_hit';

  const reasonTags = useMemo(() => data.game.reviewReasons ?? [], [data]);

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={showFinal ? onClose : handleSkip}
    >
      <View style={styles.backdrop}>
        <Animated.View style={[styles.sheet, { opacity: reduceMotion ? 1 : fadeAnim }]}>
          <View style={styles.topBar}>
            <Text style={styles.topBadge} numberOfLines={1}>
              {showFinal
                ? t('businesses.detail.publicationCompleteLabel')
                : t('businesses.detail.publicationRevealingLabel')}
            </Text>
            {!showFinal ? (
              <Pressable
                onPress={handleSkip}
                style={styles.skipBtn}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={t('businesses.detail.skipRevealBtn')}
              >
                <Text style={styles.skipText}>{t('businesses.detail.skipRevealBtn')}</Text>
              </Pressable>
            ) : (
              <Pressable
                onPress={onClose}
                style={styles.closeIconBtn}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={t('businesses.detail.dismissNoticeBtn')}
              >
                <X size={20} color={colors.textSecondary} />
              </Pressable>
            )}
          </View>

          <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
            <View style={styles.headerBlock}>
              <Text style={styles.gameTitle} numberOfLines={2}>
                {data.game.title}
              </Text>
              <Text style={styles.gameMeta}>
                {t(`businesses.detail.gameGenres.${data.game.genre}`)}
                {data.game.themeId && data.game.themeId !== 'classic'
                  ? ` • ${t(`businesses.detail.gameThemes.${data.game.themeId}.name`)}`
                  : ''}{' '}
                • {t(`businesses.detail.gameScopes.${data.game.scope}`)} •{' '}
                {t(`businesses.detail.gameFocuses.${data.game.focus}`)}
              </Text>
            </View>

            <View style={styles.criticsRow}>
              {data.game.reviews.map((rev, idx) => {
                const isVisible = idx < revealedCount;
                const scoreColor =
                  rev.score >= 8.0
                    ? colors.successAccent
                    : rev.score >= 6.5
                      ? colors.primaryAccent
                      : colors.warning;
                return (
                  <View
                    key={rev.id}
                    style={[styles.criticCard, isVisible && { borderColor: scoreColor }]}
                    accessibilityLabel={
                      isVisible
                        ? `${t(`businesses.detail.reviewOutlets.${rev.outletKey}`)}: ${rev.score}`
                        : t('businesses.detail.criticPendingLabel')
                    }
                  >
                    <Text style={styles.criticOutlet} numberOfLines={2}>
                      {t(`businesses.detail.reviewOutlets.${rev.outletKey}`)}
                    </Text>
                    <Text
                      style={[
                        styles.criticScore,
                        { color: isVisible ? scoreColor : colors.textMuted },
                      ]}
                    >
                      {isVisible
                        ? formatDecimalNumber(rev.score, locale, {
                            minimumFractionDigits: 1,
                            maximumFractionDigits: 1,
                          })
                        : '—'}
                    </Text>
                    {rev.facetKey ? (
                      <Text style={styles.criticFacet} numberOfLines={1}>
                        {t(`businesses.detail.criticFacets.${rev.facetKey}`)}
                      </Text>
                    ) : null}
                  </View>
                );
              })}
            </View>

            {showFinal ? (
              <>
                <View style={[styles.finalScoreCard, { borderColor: tierColor }]}>
                  <View style={styles.tierRow}>
                    {isStrong ? (
                      <Sparkles size={16} color={tierColor} />
                    ) : (
                      <CheckCircle2 size={16} color={tierColor} />
                    )}
                    <Text style={[styles.tierLabel, { color: tierColor }]}>
                      {t(`businesses.detail.commercialTiers.${commercialTier}`)}
                    </Text>
                  </View>
                  <Text style={styles.finalScoreValue}>
                    {formatDecimalNumber(data.game.score, locale, {
                      minimumFractionDigits: 1,
                      maximumFractionDigits: 1,
                    })}{' '}
                    / 10
                  </Text>
                  {data.isNewBestScore ? (
                    <Text style={styles.milestoneText}>
                      {t('businesses.detail.newBestScoreTag')}
                    </Text>
                  ) : null}
                  {data.franchiseCreated && data.game.franchiseName ? (
                    <Text style={styles.milestoneText}>
                      {t('businesses.detail.launchFranchiseCreated', {
                        name: data.game.franchiseName,
                      })}
                    </Text>
                  ) : null}
                </View>

                {reasonTags.length > 0 ? (
                  <View style={styles.sectionBlock}>
                    <Text style={styles.sectionTitle}>
                      {t('businesses.detail.reviewReasonsTitle')}
                    </Text>
                    <View style={styles.tagsWrap}>
                      {reasonTags.map((code) => (
                        <View key={code} style={styles.reasonPill}>
                          <Text style={styles.reasonPillText}>
                            {t(`businesses.detail.reviewReasons.${code}`)}
                          </Text>
                        </View>
                      ))}
                    </View>
                  </View>
                ) : null}

                <View style={styles.statsCard}>
                  <View style={styles.statRow}>
                    <Text style={styles.statLabel}>
                      {t('businesses.detail.launchPayoutLabel')}
                    </Text>
                    <Text style={styles.statValuePositive}>
                      +{formatMoney(data.payout, locale, { compact: false })}
                    </Text>
                  </View>
                  <View style={styles.statRow}>
                    <Text style={styles.statLabel}>
                      {t('businesses.detail.estPeakRoyaltyLabel')}
                    </Text>
                    <View style={styles.peakRow}>
                      <TrendingUp size={13} color={colors.successAccent} />
                      <Text style={styles.statValue}>
                        {formatMoney(data.game.peakHourlyRoyalty, locale, { compact: true })}
                        {t('common.perHour')}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.statRow}>
                    <Text style={styles.statLabel}>
                      {t('businesses.detail.launchFansLabel')}
                    </Text>
                    <Text style={styles.statValueAccent}>
                      +{formatInteger(data.fansGained, locale)}
                    </Text>
                  </View>
                  {data.game.budgetPaid ? (
                    <View style={styles.statRow}>
                      <Text style={styles.statLabel}>
                        {t('businesses.detail.devBudgetSpentLabel')}
                      </Text>
                      <Text style={styles.statValueMuted}>
                        {formatMoney(data.game.budgetPaid, locale, { compact: true })}
                      </Text>
                    </View>
                  ) : null}
                </View>

                <Text style={styles.noteText}>
                  {t(`businesses.detail.commercialNotes.${commercialTier}`)}
                </Text>

                <View style={styles.actionsCol}>
                  <Pressable
                    onPress={onViewLive}
                    style={styles.primaryAction}
                    accessibilityRole="button"
                  >
                    <Text style={styles.primaryActionText}>
                      {t('businesses.detail.viewLiveSalesBtn')}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={onStartNext}
                    style={styles.secondaryAction}
                    accessibilityRole="button"
                  >
                    <Text style={styles.secondaryActionText}>
                      {t('businesses.detail.startNextProjectBtn')}
                    </Text>
                  </Pressable>
                </View>
              </>
            ) : (
              <View style={styles.waitingBox}>
                <Text style={styles.waitingText}>
                  {t('businesses.detail.awaitingFinalVerdict')}
                </Text>
              </View>
            )}
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 8, 12, 0.86)',
    justifyContent: 'center',
    padding: spacing.md,
  },
  sheet: {
    maxHeight: '88%',
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    overflow: 'hidden',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    gap: spacing.sm,
  },
  topBadge: {
    ...typography.caption,
    color: colors.primaryAccent,
    fontFamily: fontFamilies.bold,
    textTransform: 'uppercase',
    flex: 1,
  },
  skipBtn: {
    minHeight: 36,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    justifyContent: 'center',
  },
  skipText: {
    ...typography.caption,
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
  },
  closeIconBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  headerBlock: {
    alignItems: 'center',
    gap: 4,
  },
  gameTitle: {
    ...typography.h1,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  gameMeta: {
    ...typography.caption,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  criticsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  criticCard: {
    flex: 1,
    minWidth: 0,
    backgroundColor: colors.surfaceElevated,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: spacing.sm,
    paddingHorizontal: 6,
    alignItems: 'center',
    gap: 4,
  },
  criticOutlet: {
    ...typography.caption,
    fontSize: 10,
    color: colors.textSecondary,
    textAlign: 'center',
    fontFamily: fontFamilies.bold,
  },
  criticScore: {
    ...typography.h1,
    fontSize: 22,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
  },
  criticFacet: {
    ...typography.caption,
    fontSize: 10,
    color: colors.textMuted,
    textAlign: 'center',
  },
  finalScoreCard: {
    backgroundColor: colors.surfaceElevated,
    borderRadius: radii.lg,
    borderWidth: 1.5,
    padding: spacing.md,
    alignItems: 'center',
    gap: 6,
  },
  tierRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  tierLabel: {
    ...typography.caption,
    fontFamily: fontFamilies.bold,
    textTransform: 'uppercase',
  },
  finalScoreValue: {
    ...typography.display,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  milestoneText: {
    ...typography.caption,
    color: colors.successAccent,
    fontFamily: fontFamilies.bold,
    textAlign: 'center',
  },
  sectionBlock: {
    gap: spacing.xs,
  },
  sectionTitle: {
    ...typography.caption,
    color: colors.textSecondary,
    fontFamily: fontFamilies.bold,
    textTransform: 'uppercase',
  },
  tagsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  reasonPill: {
    backgroundColor: colors.primarySubtle,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    borderRadius: radii.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: 5,
  },
  reasonPillText: {
    ...typography.caption,
    color: colors.textPrimary,
  },
  statsCard: {
    backgroundColor: colors.surfaceElevated,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.sm,
  },
  statRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  statLabel: {
    ...typography.caption,
    color: colors.textSecondary,
    flexShrink: 1,
  },
  statValue: {
    ...typography.body,
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
  },
  statValuePositive: {
    ...typography.body,
    color: colors.successAccent,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
  },
  statValueAccent: {
    ...typography.body,
    color: colors.primaryAccent,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
  },
  statValueMuted: {
    ...typography.caption,
    color: colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  peakRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  noteText: {
    ...typography.caption,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  waitingBox: {
    paddingVertical: spacing.lg,
    alignItems: 'center',
  },
  waitingText: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  actionsCol: {
    gap: spacing.sm,
  },
  primaryAction: {
    minHeight: 48,
    borderRadius: radii.lg,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  primaryActionText: {
    ...typography.body,
    color: '#FFFFFF',
    fontFamily: fontFamilies.bold,
  },
  secondaryAction: {
    minHeight: 44,
    borderRadius: radii.lg,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  secondaryActionText: {
    ...typography.body,
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
  },
});
