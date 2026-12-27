import { Brain, CheckCircle2, Clock, Cpu, Lock, ShieldCheck } from '@/components/icons';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AI_LAB_CONFIG, findAiModelSpec } from '@/config/block3dSectors';
import { getAiLabMetrics, gteMoney } from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { colors, fontFamilies, radii, spacing, typography } from '@/theme';
import { formatDecimalNumber, formatMoney } from '@/utils/format';

import { PrimaryExpansionCard } from '../components/PrimaryExpansionCard';
import { businessDetailStyles as styles } from '../components/businessDetailStyles';
import type { SectorDetailViewProps } from './types';

function formatCountdown(remainingMs: number): string {
  const totalSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function AiLabSectorView({
  business,
  balance,
  activeTab,
  nowMs,
  accentColor,
  upgradeCost,
  expectedGrowth,
  canUpgrade,
  showPositiveGrowth,
  onUpgrade,
}: SectorDetailViewProps) {
  const { t, i18n } = useTranslation();

  const setAiComputeMode = useGameStore((s) => s.setAiComputeMode);
  const startAiModelTraining = useGameStore((s) => s.startAiModelTraining);
  const claimAiModelTraining = useGameStore((s) => s.claimAiModelTraining);

  const lab = business.aiLabState;
  if (!lab) return null;

  const metrics = getAiLabMetrics(lab);
  const activeTrainSpec = lab.activeTraining
    ? findAiModelSpec(lab.activeTraining.modelId)
    : null;
  const remainingMs = lab.activeTraining
    ? Math.max(0, lab.activeTraining.completesAtMs - nowMs)
    : 0;
  const trainingReady = Boolean(lab.activeTraining && remainingMs === 0);

  if (activeTab === 'overview') {
    return (
      <>
        <PrimaryExpansionCard
          sectorId={business.sectorId}
          accentColor={accentColor}
          actionTitle={t('businesses.detail.aiUpgradeAction', {
            level: lab.clusterLevel,
            max: AI_LAB_CONFIG.MAX_LEVEL,
          })}
          upgradeCost={upgradeCost}
          expectedGrowth={expectedGrowth}
          canUpgrade={canUpgrade}
          showPositiveGrowth={showPositiveGrowth}
          onUpgrade={onUpgrade}
        />

        <View style={styles.elevatedCard}>
          <View style={styles.rowBetween}>
            <View style={[localStyles.titleRow, styles.flexTitle]}>
              <Brain size={18} color={accentColor} />
              <Text style={[styles.cardTitle, styles.flexTitle]} numberOfLines={2}>
                {t(metrics.activeModelNameKey)}
              </Text>
            </View>
            <View
              style={[
                localStyles.badgePill,
                styles.noShrink,
                { backgroundColor: `${accentColor}1A` },
              ]}
            >
              <Text style={[localStyles.badgePillText, { color: accentColor }]}>
                {formatDecimalNumber(metrics.apiMultiplier, i18n.language, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}x API
              </Text>
            </View>
          </View>

          <View style={styles.statsStrip}>
            <View style={styles.statCell}>
              <Text style={styles.statLabel} numberOfLines={2}>
                {t('businesses.detail.aiModelsCountLabel')}
              </Text>
              <Text style={styles.statValue} numberOfLines={1}>
                {lab.unlockedModels.length}/{AI_LAB_CONFIG.MODELS.length}
              </Text>
            </View>
            <View style={styles.statCell}>
              <Text style={styles.statLabel} numberOfLines={2}>
                {t('businesses.detail.aiResearchBonusLabel')}
              </Text>
              <Text style={[styles.statValue, styles.emeraldText]} numberOfLines={1}>
                +{lab.researchBonusPct}%
              </Text>
            </View>
          </View>
        </View>
      </>
    );
  }

  return (
    <>
      {lab.activeTraining && activeTrainSpec ? (
        <View style={styles.activeProjectCard}>
          <View style={styles.rowBetween}>
            <View style={[localStyles.titleRow, styles.flexTitle]}>
              <Cpu size={18} color={colors.primaryAccent} />
              <Text style={[styles.cardTitle, styles.flexTitle]} numberOfLines={2}>
                {t(activeTrainSpec.nameKey)}
              </Text>
            </View>
            <View style={[localStyles.statusChip, styles.noShrink]}>
              {trainingReady ? (
                <CheckCircle2 size={14} color={colors.emeraldDark} />
              ) : (
                <Clock size={14} color={colors.primaryAccent} />
              )}
              <Text style={localStyles.statusChipText}>
                {trainingReady
                  ? t('businesses.detail.aiReadyTag')
                  : formatCountdown(remainingMs)}
              </Text>
            </View>
          </View>

          {trainingReady ? (
            <Pressable
              onPress={() => claimAiModelTraining(business.id)}
              style={[styles.primaryBtn, { backgroundColor: colors.emerald }]}
            >
              <Text style={styles.primaryBtnText}>
                {t('businesses.detail.aiDeployBtn')}
              </Text>
            </Pressable>
          ) : (
            <Text style={styles.mutedText}>
              {t('businesses.detail.aiTrainingHint')}
            </Text>
          )}
        </View>
      ) : null}

      <View style={styles.elevatedCard}>
        <Text style={styles.cardTitle}>
          {t('businesses.detail.aiComputeModeTitle')}
        </Text>
        <View style={localStyles.equalRow}>
          {AI_LAB_CONFIG.COMPUTE_MODES.map((mode) => {
            const selected = lab.computeMode === mode.id;
            return (
              <Pressable
                key={mode.id}
                onPress={() => setAiComputeMode(business.id, mode.id)}
                style={[
                  localStyles.equalPill,
                  selected && {
                    backgroundColor: mode.accentColor,
                    borderColor: mode.accentColor,
                  },
                ]}
              >
                <Text
                  style={[
                    localStyles.equalPillText,
                    selected && localStyles.equalPillTextActive,
                  ]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.74}
                >
                  {t(mode.shortKey)}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={styles.mutedText}>
          {t('businesses.detail.aiComputeModeHint')}
        </Text>
      </View>

      <View style={styles.elevatedCard}>
        <Text style={styles.cardTitle}>
          {t('businesses.detail.aiFoundationModelsTitle')}
        </Text>
        {AI_LAB_CONFIG.MODELS.map((model) => {
          const unlocked = lab.unlockedModels.includes(model.id);
          const meetsCluster = lab.clusterLevel >= model.minLevel;
          const canTrain =
            !unlocked &&
            meetsCluster &&
            lab.activeTraining === null &&
            gteMoney(balance, model.trainCost);

          return (
            <View key={model.id} style={styles.stackedListItem}>
              <View style={styles.rowBetween}>
                <Text style={[styles.subTitle, styles.flexTitle]} numberOfLines={2}>
                  {t(model.nameKey)}
                </Text>
                {unlocked ? (
                  <View style={[localStyles.activeBadge, styles.noShrink]}>
                    <ShieldCheck size={14} color={colors.emeraldDark} />
                    <Text style={localStyles.activeBadgeText}>
                      {formatDecimalNumber(model.apiMultiplier, i18n.language, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}x
                    </Text>
                  </View>
                ) : !meetsCluster ? (
                  <View style={[localStyles.lockedBadge, styles.noShrink]}>
                    <Lock size={13} color={colors.textMuted} />
                    <Text style={localStyles.lockedBadgeText}>
                      {t('businesses.detail.aiRequiresLv', { level: model.minLevel })}
                    </Text>
                  </View>
                ) : (
                  <Text style={[styles.emeraldCaption, styles.noShrink]}>
                    {formatDecimalNumber(model.apiMultiplier, i18n.language, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}x
                  </Text>
                )}
              </View>

              {!unlocked && meetsCluster ? (
                <Pressable
                  onPress={() => startAiModelTraining(business.id, model.id)}
                  disabled={!canTrain}
                  style={[
                    styles.primaryBtn,
                    canTrain ? { backgroundColor: accentColor } : styles.disabledBtn,
                  ]}
                >
                  <Text style={styles.primaryBtnText}>
                    {t('businesses.detail.aiTrainBtn', {
                      cost: formatMoney(model.trainCost, i18n.language),
                    })}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          );
        })}
      </View>
    </>
  );
}

const localStyles = StyleSheet.create({
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    minWidth: 0,
  },
  badgePill: {
    borderRadius: radii.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
  },
  badgePillText: {
    ...typography.caption,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
  },
  statusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.surfaceInteractive,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
  },
  statusChipText: {
    ...typography.caption,
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
  },
  equalRow: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  equalPill: {
    flex: 1,
    minWidth: 0,
    minHeight: 40,
    paddingVertical: 10,
    paddingHorizontal: spacing.xs,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.borderAccent,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  equalPillText: {
    ...typography.caption,
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
    width: '100%',
    textAlign: 'center',
  },
  equalPillTextActive: {
    color: '#FFFFFF',
  },
  activeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.emeraldSoft,
    borderRadius: radii.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
  },
  activeBadgeText: {
    ...typography.caption,
    color: colors.emeraldDark,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
  },
  lockedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.surfaceInteractive,
    borderRadius: radii.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
  },
  lockedBadgeText: {
    ...typography.caption,
    color: colors.textMuted,
    fontFamily: fontFamilies.semibold,
  },
});
