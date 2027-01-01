import { Clock, Lock, Shirt, Sparkles } from '@/components/icons';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { FASHION_HOUSE_CONFIG } from '@/config/block3dSectors';
import { getFashionHouseMetrics, gteMoney, subMoney } from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { colors, fontFamilies, radii, spacing, typography } from '@/theme';
import { formatDuration, formatMoney } from '@/utils/format';

import { PrimaryExpansionCard } from '../components/PrimaryExpansionCard';
import { businessDetailStyles as styles } from '../components/businessDetailStyles';
import type { SectorDetailViewProps } from './types';

function formatCountdown(remainingMs: number): string {
  const totalSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function FashionHouseSectorView({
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

  const setFashionPositioning = useGameStore((s) => s.setFashionPositioning);
  const launchFashionCollection = useGameStore((s) => s.launchFashionCollection);

  const fashion = business.fashionState;
  if (!fashion) return null;

  const metrics = getFashionHouseMetrics(fashion, nowMs);
  const hypeRemainingMs = metrics.isHypeActive
    ? Math.max(0, fashion.activeDropEndsAtMs - nowMs)
    : 0;
  const cooldownRemainingMs = metrics.dropCooldownRemainingMs;
  const isDropLocked = metrics.isDropCooldownActive;

  if (activeTab === 'overview') {
    return (
      <>
        <PrimaryExpansionCard
          sectorId={business.sectorId}
          accentColor={accentColor}
          actionTitle={t('businesses.detail.fashionUpgradeAction', {
            level: fashion.boutiquesLevel,
            max: FASHION_HOUSE_CONFIG.MAX_LEVEL,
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
              <Shirt size={18} color={accentColor} />
              <Text style={[styles.cardTitle, styles.flexTitle]} numberOfLines={2}>
                {t('businesses.detail.fashionHouseStatsTitle')}
              </Text>
            </View>
            {metrics.isHypeActive ? (
              <View style={[localStyles.hypeBadge, styles.noShrink]}>
                <Sparkles size={13} color={colors.emeraldDark} />
                <Text style={localStyles.hypeBadgeText}>
                  +{metrics.hypeBonusPct}% ({formatCountdown(hypeRemainingMs)})
                </Text>
              </View>
            ) : null}
          </View>

          <View style={styles.statsStrip}>
            <View style={styles.statCell}>
              <Text style={styles.statLabel} numberOfLines={2}>
                {t('businesses.detail.fashionPrestigeLabel')}
              </Text>
              <Text style={styles.statValue} numberOfLines={1}>
                {fashion.prestige}/100
              </Text>
            </View>
            <View style={styles.statCell}>
              <Text style={styles.statLabel} numberOfLines={2}>
                {t('businesses.detail.fashionCollectionsLabel')}
              </Text>
              <Text style={styles.statValue} numberOfLines={1}>
                {fashion.collectionsLaunched}
              </Text>
            </View>
          </View>
        </View>
      </>
    );
  }

  return (
    <>
      <View style={styles.elevatedCard}>
        <Text style={styles.cardTitle}>
          {t('businesses.detail.fashionPositioningTitle')}
        </Text>
        <View style={localStyles.equalRow}>
          {FASHION_HOUSE_CONFIG.POSITIONINGS.map((pos) => {
            const selected = fashion.positioning === pos.id;
            return (
              <Pressable
                key={pos.id}
                onPress={() => setFashionPositioning(business.id, pos.id)}
                style={[
                  localStyles.equalPill,
                  selected && {
                    backgroundColor: pos.accentColor,
                    borderColor: pos.accentColor,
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
                  {t(pos.shortKey)}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={styles.mutedText}>
          {t('businesses.detail.fashionPositioningHint')}
        </Text>
      </View>

      <View style={styles.elevatedCard}>
        <Text style={styles.cardTitle}>
          {t('businesses.detail.fashionDropsTitle')}
        </Text>
        <Text style={styles.mutedText}>
          {t('businesses.detail.fashionDropsDesc')}
        </Text>

        {isDropLocked ? (
          <View style={localStyles.cooldownBanner}>
            <Clock size={14} color={colors.warning} />
            <Text style={[localStyles.cooldownBannerText, styles.flexTitle]} numberOfLines={2}>
              {metrics.isHypeActive
                ? t('businesses.detail.fashionDropActiveAndCooldown', {
                    hype: formatCountdown(hypeRemainingMs),
                    cooldown: formatCountdown(cooldownRemainingMs),
                  })
                : t('businesses.detail.fashionDropCooldownBanner', {
                    cooldown: formatCountdown(cooldownRemainingMs),
                  })}
            </Text>
          </View>
        ) : null}

        {FASHION_HOUSE_CONFIG.DROPS.map((drop) => {
          const unlocked = fashion.boutiquesLevel >= drop.minLevel;
          const canLaunch = unlocked && !isDropLocked && gteMoney(balance, drop.launchCost);
          const hypePct = Math.round(drop.hypeBonusRatio * 100);
          const netProfit = subMoney(drop.instantPayout, drop.launchCost);

          return (
            <View key={drop.id} style={styles.stackedListItem}>
              <View style={styles.rowBetween}>
                <Text style={[styles.subTitle, styles.flexTitle]} numberOfLines={2}>
                  {t(drop.nameKey)}
                </Text>
                {!unlocked ? (
                  <View style={[localStyles.lockedBadge, styles.noShrink]}>
                    <Lock size={13} color={colors.textMuted} />
                    <Text style={localStyles.lockedBadgeText}>
                      {t('businesses.detail.fashionRequiresLv', { level: drop.minLevel })}
                    </Text>
                  </View>
                ) : (
                  <Text style={[styles.emeraldCaption, styles.noShrink]}>
                    +{hypePct}%
                  </Text>
                )}
              </View>

              <Text style={styles.emeraldCaption}>
                {t('businesses.detail.fashionDropMeta', {
                  payout: formatMoney(drop.instantPayout, i18n.language),
                  profit: formatMoney(netProfit, i18n.language),
                  hype: hypePct,
                  hypeDuration: formatDuration(drop.durationSeconds * 1000, i18n.language),
                  cooldown: formatDuration(drop.cooldownSeconds * 1000, i18n.language),
                })}
              </Text>

              {unlocked ? (
                <Pressable
                  onPress={() => launchFashionCollection(business.id, drop.id)}
                  disabled={!canLaunch}
                  style={[
                    styles.primaryBtn,
                    canLaunch ? { backgroundColor: accentColor } : styles.disabledBtn,
                  ]}
                >
                  <Text
                    style={styles.primaryBtnText}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.74}
                  >
                    {isDropLocked
                      ? t('businesses.detail.fashionCooldownBtn', {
                          cooldown: formatCountdown(cooldownRemainingMs),
                        })
                      : t('businesses.detail.fashionLaunchBtn', {
                          cost: formatMoney(drop.launchCost, i18n.language),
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
  hypeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.emeraldSoft,
    borderRadius: radii.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
  },
  hypeBadgeText: {
    ...typography.caption,
    color: colors.emeraldDark,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
  },
  cooldownBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.warning,
    borderRadius: radii.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  cooldownBannerText: {
    ...typography.caption,
    color: colors.warning,
    fontFamily: fontFamilies.semibold,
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
