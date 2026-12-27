import { Award, CheckCircle2, Clock, Lock, Rocket, Sparkles } from '@/components/icons';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  MERGER_BLUEPRINTS,
  MERGER_OPERATIONS_CATALOG,
  type MergedBusinessSectorId,
} from '@/config/businesses';
import { MAX_MERGER_PERMANENT_BONUS_PCT, gteMoney } from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { colors, fontFamilies, radii, spacing, typography } from '@/theme';
import { formatDuration, formatMoney } from '@/utils/format';

import { PrimaryExpansionCard } from '../components/PrimaryExpansionCard';
import { businessDetailStyles as styles } from '../components/businessDetailStyles';
import type { SectorDetailViewProps } from './types';

export function HoldingSectorView({
  business,
  balance,
  nowMs,
  accentColor,
  upgradeCost,
  expectedGrowth,
  canUpgrade,
  showPositiveGrowth,
  onUpgrade,
}: SectorDetailViewProps) {
  const { t, i18n } = useTranslation();
  const startMergerOperation = useGameStore((s) => s.startMergerOperation);
  const claimMergerOperation = useGameStore((s) => s.claimMergerOperation);

  const blueprint = MERGER_BLUEPRINTS.find((m) => m.id === business.mergerId);
  const stage = business.mergerStage ?? 1;
  const maxStage = blueprint?.stageMultipliers.length ?? 4;
  const multiplier = blueprint?.stageMultipliers[stage - 1] ?? '1.00';

  const opsState = business.mergerOps;
  const activeOp = opsState?.activeOperation ?? null;
  const lastOutcome = opsState?.lastOutcome ?? null;
  const permanentBonusPct = opsState?.permanentOutputBonusPct ?? 0;
  const completedOpsCount = opsState?.completedOpsCount ?? 0;
  const prestigePoints = opsState?.prestigePoints ?? 0;

  const catalog =
    MERGER_OPERATIONS_CATALOG[business.sectorId as MergedBusinessSectorId] ?? [];

  const remainingMs = activeOp ? Math.max(0, activeOp.endsAtMs - nowMs) : 0;
  const readyToClaim = activeOp !== null && remainingMs === 0;

  return (
    <>
      <PrimaryExpansionCard
        sectorId={business.sectorId}
        accentColor={accentColor}
        actionTitle={t('businesses.detail.advanceStage', { cost: '' }).split(' • ')[0]!}
        upgradeCost={upgradeCost}
        expectedGrowth={expectedGrowth}
        canUpgrade={canUpgrade}
        showPositiveGrowth={showPositiveGrowth}
        onUpgrade={onUpgrade}
      />

      {/* Executive KPIs + Conglomerate Stages */}
      <View style={styles.elevatedCard}>
        <Text style={styles.cardTitle}>{t('businesses.detail.conglomerateTitle')}</Text>
        <Text style={styles.mutedText}>
          {t('businesses.detail.conglomerateStage', { stage, max: maxStage, multiplier })}
        </Text>
        <View style={styles.stageBarsRow}>
          {Array.from({ length: maxStage }).map((_, idx) => (
            <View
              key={`stage-${idx + 1}`}
              style={[styles.stageBarSegment, idx < stage && styles.stageBarSegmentFilled]}
            />
          ))}
        </View>

        <View style={styles.statsStrip}>
          <View style={styles.statCell}>
            <Text style={styles.statLabel} numberOfLines={2}>
              {t('businesses.detail.mergerOps.prestigeLabel')}
            </Text>
            <Text style={styles.statValue} numberOfLines={1}>
              {prestigePoints}
            </Text>
          </View>
          <View style={styles.statCell}>
            <Text style={styles.statLabel} numberOfLines={2}>
              {t('businesses.detail.mergerOps.bonusLabel')}
            </Text>
            <Text style={[styles.statValue, styles.emeraldText]} numberOfLines={1}>
              +{permanentBonusPct}%/{MAX_MERGER_PERMANENT_BONUS_PCT}%
            </Text>
          </View>
          <View style={styles.statCell}>
            <Text style={styles.statLabel} numberOfLines={2}>
              {t('businesses.detail.mergerOps.completedLabel')}
            </Text>
            <Text style={styles.statValue} numberOfLines={1}>
              {completedOpsCount}
            </Text>
          </View>
        </View>
      </View>

      {/* Active Unique Operation */}
      {activeOp ? (
        <View style={styles.activeProjectCard}>
          <View style={styles.rowBetween}>
            <Text style={[styles.cardTitle, styles.flexTitle]}>{t('businesses.detail.mergerOps.activeTitle')}</Text>
            <Clock size={18} color={colors.primaryAccent} />
          </View>
          <Text style={styles.subTitle}>{t(activeOp.titleKey)}</Text>
          {readyToClaim ? (
            <Pressable
              onPress={() => claimMergerOperation(business.id)}
              style={styles.claimBtn}
            >
              <CheckCircle2 size={18} color="#FFFFFF" />
              <Text style={styles.claimBtnText}>
                {t('businesses.detail.mergerOps.claimBtn')}
              </Text>
            </Pressable>
          ) : (
            <Text style={styles.countdownText}>
              {t('businesses.detail.timeRemaining', { duration: formatDuration(remainingMs, i18n.language) })}
            </Text>
          )}
        </View>
      ) : null}

      {/* Last Completed Operation Grade & Payout */}
      {lastOutcome ? (
        <View style={styles.synergyBannerCard}>
          <Award size={18} color={colors.emeraldDark} />
          <Text style={styles.synergyText}>
            {t('businesses.detail.mergerOps.lastOutcomeBanner', {
              grade: lastOutcome.qualityGrade,
              title: t(lastOutcome.titleKey),
              payout: formatMoney(lastOutcome.payout, i18n.language, { compact: true }),
              bonus: lastOutcome.bonusPctGained,
            })}
          </Text>
        </View>
      ) : null}

      {/* Unique Operations Catalog */}
      <View style={styles.elevatedCard}>
        <View style={styles.headerTitleRow}>
          <Sparkles size={18} color={accentColor} />
          <Text style={[styles.cardTitle, styles.flexTitle]}>{t('businesses.detail.mergerOps.sectionTitle')}</Text>
        </View>
        <Text style={styles.mutedText}>{t('businesses.detail.mergerOps.sectionSubtitle')}</Text>

        {catalog.map((spec) => {
          const unlocked = stage >= spec.minStage;
          const affordable = gteMoney(balance, spec.cost);
          const canLaunch = unlocked && affordable && activeOp === null;

          return (
            <View key={spec.id} style={localStyles.opCard}>
              <View style={styles.rowBetween}>
                <Text style={[styles.subTitle, styles.flexTitle]}>{t(spec.titleKey)}</Text>
                <View style={unlocked ? styles.reqChipOk : styles.reqChipMiss}>
                  <Text style={unlocked ? styles.reqChipOkText : styles.reqChipMissText}>
                    {t('businesses.mergers.stageTag', { stage: spec.minStage })}
                  </Text>
                </View>
              </View>

              <Text style={styles.mutedText}>{t(spec.descriptionKey)}</Text>

              <View style={localStyles.opMetricsRow}>
                <Text style={localStyles.opMetricPill}>
                  {t('businesses.detail.mergerOps.rewardMeta', {
                    reward: formatMoney(spec.baseReward, i18n.language, { compact: true }),
                  })}
                </Text>
                <Text style={localStyles.opBonusPill}>
                  {t('businesses.detail.mergerOps.permBonusMeta', {
                    pct: spec.permanentBonusPct,
                  })}
                </Text>
                <Text style={localStyles.opMetricPill}>
                  {formatDuration(spec.durationSeconds * 1000, i18n.language)}
                </Text>
              </View>

              <Pressable
                disabled={!canLaunch}
                onPress={() => startMergerOperation(business.id, spec.id)}
                style={[
                  localStyles.launchBtn,
                  { backgroundColor: canLaunch ? colors.primary : colors.surfaceInteractive },
                ]}
              >
                {unlocked ? (
                  <Rocket size={14} color="#FFFFFF" />
                ) : (
                  <Lock size={14} color="#FFFFFF" />
                )}
                <Text style={localStyles.launchBtnText}>
                  {unlocked
                    ? t('businesses.detail.mergerOps.launchBtn', {
                        cost: formatMoney(spec.cost, i18n.language, { compact: true }),
                      })
                    : t('businesses.detail.mergerOps.lockedStageBtn', {
                        stage: spec.minStage,
                      })}
                </Text>
              </Pressable>
            </View>
          );
        })}
      </View>
    </>
  );
}

const localStyles = StyleSheet.create({
  opCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: spacing.md,
    gap: spacing.xs,
    borderWidth: 1,
    borderColor: colors.border,
  },
  opMetricsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginTop: 2,
  },
  opMetricPill: {
    ...typography.caption,
    color: colors.textSecondary,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radii.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    fontFamily: fontFamilies.semibold,
  },
  opBonusPill: {
    ...typography.caption,
    color: colors.emeraldDark,
    backgroundColor: colors.emeraldSoft,
    borderRadius: radii.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    fontFamily: fontFamilies.bold,
  },
  launchBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: radii.md,
    paddingVertical: 10,
    paddingHorizontal: spacing.md,
    marginTop: 4,
  },
  launchBtnText: {
    ...typography.caption,
    color: '#FFFFFF',
    fontFamily: fontFamilies.bold,
  },
});
