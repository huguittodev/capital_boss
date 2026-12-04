import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';

import { SAAS_STARTUP_CONFIG } from '@/config/businesses';
import { getSaasMetrics, gteMoney, type SaasPlanTier } from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { formatMoney } from '@/utils/format';

import { PrimaryExpansionCard } from '../components/PrimaryExpansionCard';
import { businessDetailStyles as styles } from '../components/businessDetailStyles';
import type { SectorDetailViewProps } from './types';

const SAAS_TIERS: readonly SaasPlanTier[] = ['starter', 'pro', 'enterprise'];

export function SaasSectorView({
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
  const shipSaasFeature = useGameStore((s) => s.shipSaasFeature);
  const runSaasGrowthCampaign = useGameStore((s) => s.runSaasGrowthCampaign);
  const hireSaasEngineer = useGameStore((s) => s.hireSaasEngineer);
  const setSaasPlanTier = useGameStore((s) => s.setSaasPlanTier);

  const saas = business.saasState;
  if (!saas) return null;

  const metrics = getSaasMetrics(saas);

  if (activeTab === 'overview') {
    const loadPct = Math.round(metrics.serverLoadRatio * 100);

    return (
      <>
        <PrimaryExpansionCard
          sectorId={business.sectorId}
          accentColor={accentColor}
          actionTitle={t('businesses.detail.addServerRack', { cost: '' }).split(' • ')[0]!}
          upgradeCost={upgradeCost}
          expectedGrowth={expectedGrowth}
          canUpgrade={canUpgrade}
          showPositiveGrowth={showPositiveGrowth}
          onUpgrade={onUpgrade}
        />

        <View style={styles.elevatedCard}>
          <Text style={styles.cardTitle}>{t('businesses.detail.saasMetricsTitle')}</Text>
          <View style={styles.bankGrid}>
            <View style={styles.bankKpiCell}>
              <Text style={styles.statLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                {t('businesses.detail.subscribersLabel')}
              </Text>
              <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                {saas.subscribers.toLocaleString(i18n.language)}
              </Text>
            </View>
            <View style={styles.bankKpiCell}>
              <Text style={styles.statLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                {t('businesses.detail.qualityLabel')}
              </Text>
              <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                {saas.productQuality}%
              </Text>
            </View>
          </View>

          <View style={styles.rowBetween}>
            <Text style={[styles.subTitle, styles.flexTitle]}>
              {t('businesses.detail.serverLoadLabel', {
                used: saas.subscribers.toLocaleString(i18n.language),
                cap: metrics.capacity.toLocaleString(i18n.language),
              })}
            </Text>
            <Text
              style={[
                styles.badgeValue,
                styles.noShrink,
                metrics.isOverloaded ? styles.dangerText : styles.emeraldText,
              ]}
            >
              {loadPct}%
            </Text>
          </View>
          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressFill,
                { width: `${Math.min(100, loadPct)}%` },
                metrics.isOverloaded && styles.progressFillWarn,
              ]}
            />
          </View>
          {metrics.isOverloaded ? (
            <Text style={styles.dangerCaption}>{t('businesses.detail.overloadWarning')}</Text>
          ) : null}

          <View style={styles.rateDivider} />
          <Text style={styles.subTitle}>{t('businesses.detail.planTierTitle')}</Text>
          <Text style={styles.mutedText}>{t('businesses.detail.planQualityHint')}</Text>
          <View style={styles.chipWrap}>
            {SAAS_TIERS.map((tier) => (
              <Pressable
                key={tier}
                onPress={() => setSaasPlanTier(business.id, tier)}
                style={[styles.chipBtn, saas.planTier === tier && styles.chipBtnActive]}
              >
                <Text style={[styles.chipText, saas.planTier === tier && styles.chipTextActive]}>
                  {t(`businesses.detail.saasPlans.${tier}`)}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      </>
    );
  }

  const canShipFeature =
    metrics.nextFeatureCost !== null && gteMoney(balance, metrics.nextFeatureCost);
  const canRunGrowth = gteMoney(balance, metrics.nextGrowthCost);
  const canHireEng =
    saas.engineers < SAAS_STARTUP_CONFIG.MAX_ENGINEERS &&
    gteMoney(balance, SAAS_STARTUP_CONFIG.ENGINEER_HIRE_COST);

  return (
    <View style={styles.elevatedCard}>
      <Pressable
        onPress={() => shipSaasFeature(business.id)}
        disabled={metrics.nextFeatureCost === null || !canShipFeature}
        style={[
          styles.primaryBtn,
          (!canShipFeature || metrics.nextFeatureCost === null) && styles.disabledBtn,
        ]}
      >
        <Text
          style={styles.primaryBtnText}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.78}
        >
          {metrics.nextFeatureCost === null
            ? t('common.maxLevel')
            : t('businesses.detail.shipFeatureBtn', {
                cost: formatMoney(metrics.nextFeatureCost, i18n.language, { compact: true }),
              })}
        </Text>
      </Pressable>

      <Pressable
        onPress={() => runSaasGrowthCampaign(business.id)}
        disabled={!canRunGrowth}
        style={[styles.secondaryBtn, !canRunGrowth && styles.disabledBtn]}
      >
        <Text
          style={styles.secondaryBtnText}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.78}
        >
          {t('businesses.detail.growthCampaignBtn', {
            cost: formatMoney(metrics.nextGrowthCost, i18n.language, { compact: true }),
          })}
        </Text>
      </Pressable>

      <Pressable
        onPress={() => hireSaasEngineer(business.id)}
        disabled={!canHireEng}
        style={[styles.secondaryBtn, !canHireEng && styles.disabledBtn]}
      >
        <Text
          style={styles.secondaryBtnText}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.78}
        >
          {t('businesses.detail.hireEngineerBtn', {
            count: saas.engineers,
            cost: formatMoney(SAAS_STARTUP_CONFIG.ENGINEER_HIRE_COST, i18n.language, {
              compact: true,
            }),
          })}
        </Text>
      </Pressable>
    </View>
  );
}
