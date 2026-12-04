import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';

import { EV_AUTOMAKER_CONFIG } from '@/config/businesses';
import { getEvAutomakerMetrics, gteMoney } from '@/engine';
import { getEvModelPhoto } from '@/features/items/itemPhotos';
import { useGameStore } from '@/stores/useGameStore';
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
            <Image
              source={getEvModelPhoto(metrics.activeModel.id)}
              style={styles.evHeroPhoto}
              contentFit="cover"
              cachePolicy="memory-disk"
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
              <Text style={styles.statLabel} numberOfLines={1}>
                {t('businesses.detail.salePriceLabel')}
              </Text>
              <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.72}>
                {formatMoney(metrics.unitSalePrice, i18n.language, { compact: true })}
              </Text>
            </View>
            <View style={styles.statCell}>
              <Text style={styles.statLabel} numberOfLines={1}>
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

  return (
    <>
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
                <Image
                  source={getEvModelPhoto(model.id)}
                  style={styles.fleetThumb}
                  contentFit="cover"
                  cachePolicy="memory-disk"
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
                  <Text
                    style={styles.smallSecondaryText}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.78}
                  >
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
