import { Minus, Plus } from '@/components/icons';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';

import { STREET_STAND_CONFIG } from '@/config/businesses';
import { getStreetStandMetrics, gteMoney } from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { colors } from '@/theme';
import { formatMoney } from '@/utils/format';

import { PrimaryExpansionCard } from '../components/PrimaryExpansionCard';
import { businessDetailStyles as styles } from '../components/businessDetailStyles';
import type { SectorDetailViewProps } from './types';

export function StreetStandSectorView({
  business,
  balance,
  activeTab,
  accentColor,
  upgradeCost,
  expectedGrowth,
  canUpgrade,
  showPositiveGrowth,
  onUpgrade,
}: SectorDetailViewProps) {
  const { t, i18n } = useTranslation();
  const hireStreetStandClerk = useGameStore((s) => s.hireStreetStandClerk);
  const fireStreetStandClerk = useGameStore((s) => s.fireStreetStandClerk);
  const unlockStreetStandUpgrade = useGameStore((s) => s.unlockStreetStandUpgrade);

  const stand = business.streetStandState;
  if (!stand) return null;
  const metrics = getStreetStandMetrics(stand);

  if (activeTab === 'overview') {
    const servicePct = Math.round(metrics.serviceQualityRatio * 100);
    const canHireClerk = gteMoney(balance, STREET_STAND_CONFIG.CLERK_HIRE_COST);

    return (
      <>
        <PrimaryExpansionCard
          sectorId={business.sectorId}
          accentColor={accentColor}
          actionTitle={
            t('businesses.detail.openStand', {
              cost: upgradeCost
                ? formatMoney(upgradeCost, i18n.language, { compact: true })
                : '',
            }).split(' • ')[0]!
          }
          upgradeCost={upgradeCost}
          expectedGrowth={expectedGrowth}
          canUpgrade={canUpgrade}
          showPositiveGrowth={showPositiveGrowth}
          onUpgrade={onUpgrade}
        />

        <View style={styles.elevatedCard}>
          <View style={styles.rowBetween}>
            <Text style={[styles.cardTitle, styles.flexTitle]}>
              {t('businesses.detail.clerksTitle')}
            </Text>
            <Text
              style={[
                styles.badgeValue,
                styles.noShrink,
                servicePct < 100 ? styles.dangerText : styles.emeraldText,
              ]}
            >
              {servicePct}%
            </Text>
          </View>
          <Text style={styles.mutedText}>
            {t('businesses.detail.clerkServiceQuality', {
              pct: servicePct,
              have: stand.clerks,
              rec: metrics.recommendedClerks,
            })}
          </Text>
          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressFill,
                { width: `${Math.min(100, servicePct)}%` },
                servicePct < 100 && styles.progressFillWarn,
              ]}
            />
          </View>
          <Text style={styles.mutedText}>{t('businesses.detail.clerkAdvice')}</Text>
          <View style={styles.staffRow}>
            <View style={styles.listItemMeta}>
              <Text style={styles.dangerCaption}>
                -{formatMoney(STREET_STAND_CONFIG.CLERK_HOURLY_WAGE, i18n.language, {
                  compact: true,
                })}
                {t('common.perHour')} / {t('businesses.detail.clerkUnit')}
              </Text>
            </View>
            <Pressable
              onPress={() => fireStreetStandClerk(business.id)}
              disabled={stand.clerks <= 0}
              style={[styles.iconRoundBtn, stand.clerks <= 0 && styles.disabledBtn]}
            >
              <Minus size={16} color={colors.textPrimary} />
            </Pressable>
            <Pressable
              onPress={() => hireStreetStandClerk(business.id)}
              disabled={!canHireClerk}
              style={[styles.smallActionBtn, !canHireClerk && styles.disabledBtn]}
            >
              <Plus size={14} color="#FFFFFF" />
              <Text style={styles.smallActionText}>
                {formatMoney(STREET_STAND_CONFIG.CLERK_HIRE_COST, i18n.language, {
                  compact: true,
                })}
              </Text>
            </Pressable>
          </View>
          <View style={styles.rateDivider} />
          <Text style={styles.subTitle}>
            {t('businesses.detail.reputationLabel', { rep: stand.reputation })}
          </Text>
        </View>
      </>
    );
  }

  return (
    <View style={styles.elevatedCard}>
      <Text style={styles.cardTitle}>{t('businesses.detail.streetStandUpgradesTitle')}</Text>
      {STREET_STAND_CONFIG.UPGRADES.map((item) => {
        const owned = stand.unlockedUpgrades.includes(item.id);
        const canBuy = !owned && gteMoney(balance, item.unlockCost);
        return (
          <View key={item.id} style={styles.projectRow}>
            <View style={styles.listItemMeta}>
              <Text style={styles.listItemTitle}>{t(item.nameKey)}</Text>
            </View>
            {owned ? (
              <View style={styles.unlockedPill}>
                <Text style={styles.unlockedPillText} numberOfLines={1}>
                  {t('businesses.detail.unlockedBadge')}
                </Text>
              </View>
            ) : (
              <Pressable
                onPress={() => unlockStreetStandUpgrade(business.id, item.id)}
                disabled={!canBuy}
                style={[styles.smallActionBtn, !canBuy && styles.disabledBtn]}
              >
                <Text style={styles.smallActionText}>
                  {formatMoney(item.unlockCost, i18n.language, { compact: true })}
                </Text>
              </Pressable>
            )}
          </View>
        );
      })}
    </View>
  );
}
