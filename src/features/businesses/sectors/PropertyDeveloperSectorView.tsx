import { Building, CheckCircle2, Clock, HardHat, Lock } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  PROPERTY_DEVELOPER_CONFIG,
  findPropertyBlueprintSpec,
} from '@/config/block3dSectors';
import {
  getPropertyDeveloperMetrics,
  gteMoney,
} from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { colors, fontFamilies, radii, spacing, typography } from '@/theme';
import { formatMoney } from '@/utils/format';

import { PrimaryExpansionCard } from '../components/PrimaryExpansionCard';
import { businessDetailStyles as styles } from '../components/businessDetailStyles';
import type { SectorDetailViewProps } from './types';

function formatCountdownSeconds(remainingMs: number): string {
  const totalSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function PropertyDeveloperSectorView({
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

  const startPropertyDevelopment = useGameStore((s) => s.startPropertyDevelopment);
  const claimPropertyDevelopment = useGameStore((s) => s.claimPropertyDevelopment);

  const dev = business.propertyDeveloperState;
  if (!dev) return null;

  const metrics = getPropertyDeveloperMetrics(dev);
  const activeSpec = dev.activeProject
    ? findPropertyBlueprintSpec(dev.activeProject.blueprintId)
    : null;
  const remainingMs = dev.activeProject
    ? Math.max(0, dev.activeProject.completesAtMs - nowMs)
    : 0;
  const projectReady = Boolean(dev.activeProject && remainingMs === 0);
  const canHoldMore = dev.heldUnitsCount < PROPERTY_DEVELOPER_CONFIG.MAX_HELD_DEVELOPMENTS;

  if (activeTab === 'overview') {
    return (
      <>
        <PrimaryExpansionCard
          sectorId={business.sectorId}
          accentColor={accentColor}
          actionTitle={t('businesses.detail.developerUpgradeAction', {
            level: dev.developerLevel,
            max: PROPERTY_DEVELOPER_CONFIG.MAX_LEVEL,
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
              <Building size={18} color={accentColor} />
              <Text style={[styles.cardTitle, styles.flexTitle]} numberOfLines={2}>
                {t('businesses.detail.developerPortfolioTitle')}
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
                {dev.heldUnitsCount}/{PROPERTY_DEVELOPER_CONFIG.MAX_HELD_DEVELOPMENTS}
              </Text>
            </View>
          </View>

          <View style={styles.statsStrip}>
            <View style={styles.statCell}>
              <Text style={styles.statLabel} numberOfLines={2}>
                {t('businesses.detail.developerHeldRentLabel')}
              </Text>
              <Text
                style={[styles.statValue, styles.emeraldText]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.72}
              >
                +{formatMoney(metrics.heldHourlyRent, i18n.language)}
              </Text>
            </View>
            <View style={styles.statCell}>
              <Text style={styles.statLabel} numberOfLines={2}>
                {t('businesses.detail.developerCompletedLabel')}
              </Text>
              <Text style={styles.statValue} numberOfLines={1}>
                {dev.completedProjects}
              </Text>
            </View>
          </View>
        </View>
      </>
    );
  }

  return (
    <>
      {dev.activeProject && activeSpec ? (
        <View style={styles.activeProjectCard}>
          <View style={styles.rowBetween}>
            <View style={[localStyles.titleRow, styles.flexTitle]}>
              <HardHat size={18} color={colors.primaryAccent} />
              <Text style={[styles.cardTitle, styles.flexTitle]} numberOfLines={2}>
                {t(activeSpec.nameKey)}
              </Text>
            </View>
            <View style={[localStyles.statusChip, styles.noShrink]}>
              {projectReady ? (
                <CheckCircle2 size={14} color={colors.emeraldDark} />
              ) : (
                <Clock size={14} color={colors.primaryAccent} />
              )}
              <Text style={localStyles.statusChipText}>
                {projectReady
                  ? t('businesses.detail.developerReadyTag')
                  : formatCountdownSeconds(remainingMs)}
              </Text>
            </View>
          </View>

          {projectReady ? (
            <View style={localStyles.decisionCol}>
              <Pressable
                onPress={() => claimPropertyDevelopment(business.id, 'sell')}
                style={[styles.primaryBtn, { backgroundColor: colors.emerald }]}
              >
                <Text style={styles.primaryBtnText}>
                  {t('businesses.detail.developerSellBtn', {
                    amount: formatMoney(activeSpec.instantSellPayout, i18n.language),
                  })}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => claimPropertyDevelopment(business.id, 'hold')}
                disabled={!canHoldMore}
                style={[styles.secondaryBtn, !canHoldMore && styles.disabledBtn]}
              >
                <Text style={styles.secondaryBtnText}>
                  {t('businesses.detail.developerHoldBtn', {
                    rent: formatMoney(activeSpec.holdHourlyRent, i18n.language),
                  })}
                </Text>
              </Pressable>
            </View>
          ) : (
            <Text style={styles.mutedText}>
              {t('businesses.detail.developerBuildingHint')}
            </Text>
          )}
        </View>
      ) : null}

      <View style={styles.elevatedCard}>
        <Text style={styles.cardTitle}>
          {t('businesses.detail.developerBlueprintsTitle')}
        </Text>
        <Text style={styles.mutedText}>
          {t('businesses.detail.developerBlueprintsDesc')}
        </Text>

        {PROPERTY_DEVELOPER_CONFIG.BLUEPRINTS.map((bp) => {
          const unlocked = dev.developerLevel >= bp.minLevel;
          const canStart =
            unlocked && dev.activeProject === null && gteMoney(balance, bp.buildCost);

          return (
            <View key={bp.id} style={styles.stackedListItem}>
              <View style={styles.rowBetween}>
                <Text style={[styles.subTitle, styles.flexTitle]} numberOfLines={2}>
                  {t(bp.nameKey)}
                </Text>
                {!unlocked ? (
                  <View style={[localStyles.lockedBadge, styles.noShrink]}>
                    <Lock size={13} color={colors.textMuted} />
                    <Text style={localStyles.lockedBadgeText}>
                      {t('businesses.detail.developerRequiresLv', { level: bp.minLevel })}
                    </Text>
                  </View>
                ) : (
                  <Text style={[styles.mutedText, styles.noShrink]}>
                    {bp.durationSeconds}s
                  </Text>
                )}
              </View>

              <Text style={styles.emeraldCaption}>
                {t('businesses.detail.developerBlueprintMeta', {
                  sell: formatMoney(bp.instantSellPayout, i18n.language),
                  rent: formatMoney(bp.holdHourlyRent, i18n.language),
                })}
              </Text>

              {unlocked ? (
                <Pressable
                  onPress={() => startPropertyDevelopment(business.id, bp.id)}
                  disabled={!canStart}
                  style={[
                    styles.primaryBtn,
                    canStart ? { backgroundColor: accentColor } : styles.disabledBtn,
                  ]}
                >
                  <Text style={styles.primaryBtnText}>
                    {t('businesses.detail.developerBuildBtn', {
                      cost: formatMoney(bp.buildCost, i18n.language),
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
  decisionCol: {
    gap: spacing.xs,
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
