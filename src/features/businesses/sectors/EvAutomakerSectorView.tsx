import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { StableImage } from '@/components/StableImage';

import { EV_AUTOMAKER_CONFIG } from '@/config/businesses';
import { getEvAutomakerMetrics, gteMoney } from '@/engine';
import { getEvModelPhoto } from '@/features/items/itemPhotos';
import { useGameStore } from '@/stores/useGameStore';
import { colors, fontFamilies, radii, spacing, typography } from '@/theme';
import { formatMoney } from '@/utils/format';

import { PrimaryExpansionCard } from '../components/PrimaryExpansionCard';
import { businessDetailStyles as styles } from '../components/businessDetailStyles';
import type { SectorDetailViewProps } from './types';

export function EvAutomakerSectorView({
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
  const upgradeEvBatteryRd = useGameStore((s) => s.upgradeEvBatteryRd);
  const unlockEvModel = useGameStore((s) => s.unlockEvModel);
  const selectEvModel = useGameStore((s) => s.selectEvModel);
  const setEvPricingMode = useGameStore((s) => s.setEvPricingMode);
  const upgradeEvChargerNetwork = useGameStore((s) => s.upgradeEvChargerNetwork);

  const ev = business.evState;
  if (!ev) return null;

  const metrics = getEvAutomakerMetrics(ev);

  if (activeTab === 'overview') {
    return (
      <>
        <PrimaryExpansionCard
          sectorId={business.sectorId}
          accentColor={accentColor}
          actionTitle={t('businesses.detail.addAssemblyLine', { cost: '' }).split(' • ')[0]!}
          upgradeCost={upgradeCost}
          expectedGrowth={expectedGrowth}
          canUpgrade={canUpgrade}
          showPositiveGrowth={showPositiveGrowth}
          onUpgrade={onUpgrade}
        />

        <View style={styles.elevatedCard}>
          <Text style={styles.cardTitle}>{t('businesses.detail.activeLineTitle')}</Text>
          <View style={styles.evShowcaseRow}>
            <StableImage
              source={getEvModelPhoto(metrics.activeModel.id)}
              style={styles.evHeroPhoto}
            />
            <View style={styles.listItemMeta}>
              <Text style={styles.listItemTitle}>{t(metrics.activeModel.nameKey)}</Text>
              <Text style={styles.mutedText}>
                {t('businesses.detail.unitsPerHour', { units: metrics.unitsPerHour })}
              </Text>
              <Text style={styles.emeraldCaption}>
                {t('businesses.detail.marginPerCar', {
                  amount: formatMoney(metrics.unitProfit, i18n.language, { compact: true }),
                })}
              </Text>
            </View>
          </View>

          <View style={styles.statsStrip}>
            <View style={styles.statCell}>
              <Text style={styles.statLabel} numberOfLines={2}>
                {t('businesses.detail.salePriceLabel')}
              </Text>
              <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.72}>
                {formatMoney(metrics.unitSalePrice, i18n.language, { compact: true })}
              </Text>
            </View>
            <View style={styles.statCell}>
              <Text style={styles.statLabel} numberOfLines={2}>
                {t('businesses.detail.mfgCostLabel')}
              </Text>
              <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.72}>
                {formatMoney(metrics.unitMfgCost, i18n.language, { compact: true })}
              </Text>
            </View>
          </View>
        </View>
      </>
    );
  }

  const canUpgradeRd = metrics.nextRdCost !== null && gteMoney(balance, metrics.nextRdCost);
  const canUpgradeCharger =
    metrics.nextChargerCost !== null && gteMoney(balance, metrics.nextChargerCost);

  return (
    <>
      <View style={styles.elevatedCard}>
        <Text style={styles.cardTitle}>{t('businesses.detail.evPricingTitle')}</Text>
        <View style={localStyles.equalRow}>
          {EV_AUTOMAKER_CONFIG.PRICING_MODES.map((mode) => {
            const selected = metrics.pricingMode === mode.id;
            return (
              <Pressable
                key={mode.id}
                onPress={() => setEvPricingMode(business.id, mode.id)}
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
        <Text style={styles.mutedText}>{t('businesses.detail.evPricingDesc')}</Text>
      </View>

      <View style={styles.elevatedCard}>
        <View style={styles.rowBetween}>
          <Text style={[styles.cardTitle, styles.flexTitle]}>
            {t('businesses.detail.evChargerTitle', {
              level: metrics.chargerNetworkLevel,
              max: EV_AUTOMAKER_CONFIG.MAX_CHARGER_LEVEL,
            })}
          </Text>
          <Text style={[styles.emeraldCaption, styles.noShrink]}>
            +{metrics.chargerNetworkLevel * 12}%
          </Text>
        </View>
        <Text style={styles.mutedText}>{t('businesses.detail.evChargerDesc')}</Text>
        <Pressable
          onPress={() => upgradeEvChargerNetwork(business.id)}
          disabled={!canUpgradeCharger}
          style={[
            styles.primaryBtn,
            canUpgradeCharger ? { backgroundColor: accentColor } : styles.disabledBtn,
          ]}
        >
          <Text style={styles.primaryBtnText}>
            {metrics.nextChargerCost === null
              ? t('common.maxLevel')
              : t('businesses.detail.evChargerBtn', {
                  cost: formatMoney(metrics.nextChargerCost, i18n.language, { compact: true }),
                })}
          </Text>
        </Pressable>
      </View>

      <View style={styles.elevatedCard}>
        <Text style={styles.cardTitle}>
          {t('businesses.detail.batteryRdTitle', {
            level: ev.batteryRdLevel,
            max: EV_AUTOMAKER_CONFIG.MAX_BATTERY_RD,
          })}
        </Text>
        <Text style={styles.mutedText}>{t('businesses.detail.batteryRdDesc')}</Text>
        <Pressable
          onPress={() => upgradeEvBatteryRd(business.id)}
          disabled={metrics.nextRdCost === null || !canUpgradeRd}
          style={[
            styles.secondaryBtn,
            (!canUpgradeRd || metrics.nextRdCost === null) && styles.disabledBtn,
          ]}
        >
          <Text
            style={styles.secondaryBtnText}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.78}
          >
            {metrics.nextRdCost === null
              ? t('common.maxLevel')
              : t('businesses.detail.upgradeRdBtn', {
                  cost: formatMoney(metrics.nextRdCost, i18n.language, { compact: true }),
                })}
          </Text>
        </Pressable>
      </View>

      <View style={styles.elevatedCard}>
        <Text style={styles.cardTitle}>{t('businesses.detail.modelLineupTitle')}</Text>
        {EV_AUTOMAKER_CONFIG.MODELS.map((model) => {
          const unlocked = ev.unlockedModels.includes(model.id);
          const isProducing = ev.activeModelId === model.id;
          const meetsRd = ev.batteryRdLevel >= model.minRdLevel;
          const canUnlock = !unlocked && meetsRd && gteMoney(balance, model.unlockCost);

          return (
            <View key={model.id} style={styles.stackedListItem}>
              <View style={styles.stackedTopRow}>
                <StableImage
                  source={getEvModelPhoto(model.id)}
                  style={styles.fleetThumb}
                />
                <View style={styles.listItemMeta}>
                  <Text style={styles.listItemTitle}>{t(model.nameKey)}</Text>
                  <Text style={styles.mutedText}>{t(model.descriptionKey)}</Text>
                  {!unlocked && !meetsRd ? (
                    <Text style={styles.dangerCaption}>
                      {t('businesses.detail.requiresRd', { level: model.minRdLevel })}
                    </Text>
                  ) : null}
                </View>
              </View>

              {isProducing ? (
                <View style={[styles.unlockedPill, styles.selfStart]}>
                  <Text style={styles.unlockedPillText} numberOfLines={1}>
                    {t('businesses.detail.producingBadge')}
                  </Text>
                </View>
              ) : unlocked ? (
                <Pressable
                  onPress={() => selectEvModel(business.id, model.id)}
                  style={styles.secondaryBtnCompact}
                >
                  <Text style={styles.smallSecondaryText}>
                    {t('businesses.detail.selectModel')}
                  </Text>
                </Pressable>
              ) : (
                <Pressable
                  onPress={() => unlockEvModel(business.id, model.id)}
                  disabled={!canUnlock}
                  style={[styles.primaryBtnCompact, !canUnlock && styles.disabledBtn]}
                >
                  <Text
                    style={styles.primaryBtnCompactText}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.78}
                  >
                    {t('businesses.detail.unlockModel', {
                      cost: formatMoney(model.unlockCost, i18n.language, { compact: true }),
                    })}
                  </Text>
                </Pressable>
              )}
            </View>
          );
        })}
      </View>
    </>
  );
}

const localStyles = StyleSheet.create({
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
});
