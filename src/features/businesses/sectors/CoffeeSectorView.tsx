import { Minus, Plus } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';

import { COFFEE_CHAIN_CONFIG } from '@/config/businesses';
import { getCoffeeChainMetrics, gteMoney } from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { colors } from '@/theme';
import { formatMoney } from '@/utils/format';

import { PrimaryExpansionCard } from '../components/PrimaryExpansionCard';
import { businessDetailStyles as styles } from '../components/businessDetailStyles';
import type { SectorDetailViewProps } from './types';

export function CoffeeSectorView({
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
  const hireCoffeeBarista = useGameStore((s) => s.hireCoffeeBarista);
  const fireCoffeeBarista = useGameStore((s) => s.fireCoffeeBarista);
  const unlockCoffeeMenuItem = useGameStore((s) => s.unlockCoffeeMenuItem);

  const coffee = business.coffeeState;
  if (!coffee) return null;

  if (activeTab === 'overview') {
    const metrics = getCoffeeChainMetrics(coffee);
    const servicePct = Math.round(metrics.serviceQualityRatio * 100);
    const canHireBarista = gteMoney(balance, COFFEE_CHAIN_CONFIG.BARISTA_HIRE_COST);

    return (
      <>
        <PrimaryExpansionCard
          sectorId={business.sectorId}
          accentColor={accentColor}
          actionTitle={
            t('businesses.detail.openBranch', {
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
              {t('businesses.detail.baristasTitle')}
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
            {t('businesses.detail.serviceQuality', {
              pct: servicePct,
              have: coffee.baristas,
              rec: metrics.recommendedBaristas,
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
          <Text style={styles.mutedText}>{t('businesses.detail.baristaAdvice')}</Text>
          <View style={styles.staffRow}>
            <View style={styles.listItemMeta}>
              <Text style={styles.dangerCaption}>
                -{formatMoney(COFFEE_CHAIN_CONFIG.BARISTA_HOURLY_WAGE, i18n.language, {
                  compact: true,
                })}
                {t('common.perHour')} / barista
              </Text>
            </View>
            <Pressable
              onPress={() => fireCoffeeBarista(business.id)}
              disabled={coffee.baristas <= 0}
              style={[styles.iconRoundBtn, coffee.baristas <= 0 && styles.disabledBtn]}
            >
              <Minus size={16} color={colors.textPrimary} />
            </Pressable>
            <Pressable
              onPress={() => hireCoffeeBarista(business.id)}
              disabled={!canHireBarista}
              style={[styles.smallActionBtn, !canHireBarista && styles.disabledBtn]}
            >
              <Plus size={14} color="#FFFFFF" />
              <Text
                style={styles.smallActionText}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.78}
              >
                {formatMoney(COFFEE_CHAIN_CONFIG.BARISTA_HIRE_COST, i18n.language, {
                  compact: true,
                })}
              </Text>
            </Pressable>
          </View>
          <View style={styles.rateDivider} />
          <Text style={styles.subTitle}>
            {t('businesses.detail.reputationLabel', { rep: coffee.reputation })}
          </Text>
        </View>
      </>
    );
  }

  return (
    <View style={styles.elevatedCard}>
      <Text style={styles.cardTitle}>{t('businesses.detail.menuTitle')}</Text>
      {COFFEE_CHAIN_CONFIG.MENU_ITEMS.map((item) => {
        const owned = coffee.unlockedMenuItems.includes(item.id);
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
                onPress={() => unlockCoffeeMenuItem(business.id, item.id)}
                disabled={!canBuy}
                style={[styles.smallActionBtn, !canBuy && styles.disabledBtn]}
              >
                <Text
                  style={styles.smallActionText}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.78}
                >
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
