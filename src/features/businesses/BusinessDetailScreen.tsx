import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowLeft,
  BarChart3,
  LayoutGrid,
  Sparkles,
  Trash2,
} from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PageHeader } from '@/components/PageHeader';
import { ScreenContainer } from '@/components/ScreenContainer';
import {
  BUSINESS_CATEGORIES,
  MERGER_BLUEPRINTS,
  SECTOR_GRADIENTS,
  type ActiveBusinessSectorId,
} from '@/config/businesses';
import {
  ZERO_MONEY,
  getActiveHoldingSynergies,
  getBusinessHourlyNumbers,
  getBusinessResaleValue,
  getBusinessUpgradeCost,
  getNextUpgradeProfitGrowth,
  gtMoney,
  gteMoney,
  isNegative,
  type SectorId,
} from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { colors, spacing } from '@/theme';
import { formatMoney } from '@/utils/format';

import { StickyBalanceFooter } from './BusinessesScreen';
import { businessDetailStyles as styles } from './components/businessDetailStyles';
import { renderHeroSectorGlyph } from './components/SectorGlyph';
import { SectorDetailRenderer } from './sectors/registry';

const CUSTOM_TAB_SECTORS = new Set<SectorId>([
  'game_studio',
  'saas_startup',
  'auction_house',
  'global_airline',
]);

export function BusinessDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t, i18n } = useTranslation();

  const businesses = useGameStore((s) => s.gameState.businesses);
  const holdings = useGameStore((s) => s.gameState.holdings);
  const ecosystemLinks = useGameStore((s) => s.gameState.ecosystemLinks);
  const balance = useGameStore((s) => s.gameState.profile.balance);
  const economy = useGameStore((s) => s.gameState.economy);

  const upgradeBusiness = useGameStore((s) => s.upgradeBusiness);
  const sellBusiness = useGameStore((s) => s.sellBusiness);

  const business = businesses.find((b) => b.id === id);

  const [activeTab, setActiveTab] = useState<'overview' | 'operations'>('overview');
  const [nowMs, setNowMs] = useState(() => Date.now());

  const hasLiveStudioActivity =
    business?.sectorId === 'game_studio' &&
    Boolean(
      business.gameStudioState?.activeProject ||
        (business.gameStudioState?.publishedGames.length ?? 0) > 0,
    );
  const hasLiveSaasActivity =
    business?.sectorId === 'saas_startup' &&
    Boolean(
      (business.saasState?.activeSprints.length ?? 0) > 0 ||
        (business.saasState?.b2bContracts.length ?? 0) > 0,
    );
  const hasActiveTournament =
    business?.sectorId === 'esports_club' && Boolean(business.esportsState?.activeTournament);
  const hasLiveAuctionActivity =
    business?.sectorId === 'auction_house' &&
    Boolean(
      business.auctionState?.inventory.some((l) => l.status === 'listed') ||
        (business.auctionState && nowMs - business.auctionState.lastMarketRefreshAtMs < 35_000),
    );
  const hasActiveMergerOperation = Boolean(business?.mergerOps?.activeOperation);
  const hasLiveDeveloperActivity = Boolean(business?.propertyDeveloperState?.activeProject);
  const hasLiveFashionHype = Boolean(
    business?.fashionState?.activeDropId && business.fashionState.activeDropEndsAtMs > nowMs,
  );
  const hasLiveAiTraining = Boolean(business?.aiLabState?.activeTraining);

  useEffect(() => {
    if (
      !hasLiveStudioActivity &&
      !hasLiveSaasActivity &&
      !hasActiveTournament &&
      !hasLiveAuctionActivity &&
      !hasActiveMergerOperation &&
      !hasLiveDeveloperActivity &&
      !hasLiveFashionHype &&
      !hasLiveAiTraining
    ) {
      return;
    }
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [
    hasLiveStudioActivity,
    hasLiveSaasActivity,
    hasActiveTournament,
    hasLiveAuctionActivity,
    hasActiveMergerOperation,
    hasLiveDeveloperActivity,
    hasLiveFashionHype,
    hasLiveAiTraining,
  ]);

  const synergyBonusPct = useMemo(() => {
    if (!business || business.mergerId) return 0;
    const active = getActiveHoldingSynergies(businesses);
    let pct = 0;
    for (const syn of active) {
      if (syn.sectors.includes(business.sectorId as ActiveBusinessSectorId)) {
        pct += Math.round(Number(syn.bonusMultiplier) * 100);
      }
    }
    return pct;
  }, [business, businesses]);

  const hourly = useMemo(
    () =>
      business
        ? getBusinessHourlyNumbers(
            business,
            economy,
            economy.lastUpdatedAtMs,
            businesses,
            holdings,
            ecosystemLinks,
          )
        : null,
    [business, economy, businesses, holdings, ecosystemLinks],
  );

  const expectedGrowth = useMemo(
    () =>
      business
        ? getNextUpgradeProfitGrowth(
            business,
            economy,
            businesses,
            economy.lastUpdatedAtMs,
            holdings,
            ecosystemLinks,
          )
        : null,
    [business, economy, businesses, holdings, ecosystemLinks],
  );

  if (!business || !hourly) {
    return (
      <ScreenContainer>
        <PageHeader title={t('businesses.title')} />
        <Text style={styles.mutedText}>{t('businesses.emptyCompanies')}</Text>
      </ScreenContainer>
    );
  }

  const negNet = isNegative(hourly.hourlyNetProfit);
  const gradientColors = SECTOR_GRADIENTS[business.sectorId] ?? ['#2563EB', '#1D4ED8'];
  const categoryMeta = BUSINESS_CATEGORIES.find((c) => c.sectorId === business.sectorId);
  const mergerMeta = MERGER_BLUEPRINTS.find((m) => m.resultSectorId === business.sectorId);
  const accentColor = categoryMeta?.accentColor ?? mergerMeta?.accentColor ?? colors.primary;
  const sectorLabel = categoryMeta
    ? t(categoryMeta.nameKey)
    : t(`businesses.sectors.${business.sectorId}.name`, { defaultValue: business.sectorId });

  const upgradeCost = getBusinessUpgradeCost(business);
  const canUpgrade = upgradeCost !== null && gteMoney(balance, upgradeCost);
  const showPositiveGrowth = expectedGrowth !== null && gtMoney(expectedGrowth, ZERO_MONEY);

  const resaleValue = getBusinessResaleValue(business);
  const handleSellPress = () => {
    Alert.alert(
      t('businesses.detail.sellCompanyTitle'),
      t('businesses.detail.sellCompanyConfirm', {
        name: business.name,
        value: formatMoney(resaleValue, i18n.language, { compact: false }),
      }),
      [
        { text: t('businesses.detail.cancel'), style: 'cancel' },
        {
          text: t('businesses.detail.confirmSell'),
          style: 'destructive',
          onPress: () => {
            if (sellBusiness(business.id)) {
              router.back();
            }
          },
        },
      ],
    );
  };

  return (
    <View style={styles.root}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Edge-to-Edge Sector Colored Gradient Hero */}
        <LinearGradient
          colors={[...gradientColors]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.heroGradient, { paddingTop: insets.top + spacing.sm }]}
        >
          <View style={styles.heroNavRow}>
            <Pressable
              onPress={() => router.back()}
              hitSlop={12}
              style={({ pressed }) => [styles.heroIconBtn, pressed && styles.pressed]}
            >
              <ArrowLeft size={22} color="#FFFFFF" />
            </Pressable>

            <Pressable
              onPress={handleSellPress}
              style={({ pressed }) => [styles.heroSellPill, pressed && styles.pressed]}
            >
              <Trash2 size={14} color="#FFFFFF" />
              <Text style={styles.heroSellText}>
                {formatMoney(resaleValue, i18n.language, { compact: true })}
              </Text>
            </Pressable>
          </View>

          <View style={styles.heroIdentity}>
            <View style={styles.heroBadgeCircle}>
              {renderHeroSectorGlyph(business.sectorId, 30, '#FFFFFF')}
            </View>
            <Text style={styles.heroTitle} numberOfLines={2}>
              {business.name}
            </Text>
          </View>
        </LinearGradient>

        {/* Floating Overlapping Income Card */}
        <View style={styles.floatingIncomeCard}>
          <View style={styles.floatingIncomeBody}>
            <Text
              style={[
                styles.floatingIncomeAmount,
                negNet ? styles.dangerText : styles.textDark,
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.62}
            >
              {formatMoney(hourly.hourlyNetProfit, i18n.language, { compact: false })}
            </Text>
            <Text style={styles.floatingIncomeCaption}>
              {t('businesses.detail.incomePerHour')}
            </Text>
          </View>

          {synergyBonusPct > 0 ? (
            <View style={styles.synergyFooter}>
              <Sparkles size={14} color={colors.emeraldDark} />
              <Text style={styles.synergyFooterText}>
                {t('businesses.detail.synergyActive', { pct: synergyBonusPct })}
              </Text>
            </View>
          ) : null}
        </View>

        {/* Compact 2-Column KPI Tiles */}
        <View style={styles.kpiRow}>
          <View style={styles.kpiTileSmall}>
            <BarChart3 size={20} color={colors.textSecondary} />
            <Text style={styles.kpiValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
              {business.level}
            </Text>
            <Text style={styles.kpiLabel} numberOfLines={1}>
              {t('businesses.detail.stageLabel')}
            </Text>
          </View>
          <View style={styles.kpiTileWide}>
            <LayoutGrid size={20} color={accentColor} />
            <Text
              style={styles.kpiValue}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.72}
            >
              {sectorLabel}
            </Text>
            <Text style={styles.kpiLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.78}>
              {formatMoney(business.valuation, i18n.language, { compact: true })} •{' '}
              {business.employees} {t('businesses.detail.employees').toLowerCase()}
            </Text>
          </View>
        </View>

        {/* Generic 2-Tab Switcher for sectors without custom sub-tabs */}
        {!business.mergerId && !CUSTOM_TAB_SECTORS.has(business.sectorId) ? (
          <View style={styles.tabSwitchContainer}>
            <Pressable
              onPress={() => setActiveTab('overview')}
              style={[styles.tabPill, activeTab === 'overview' && styles.tabPillActive]}
            >
              <Text
                style={[styles.tabPillText, activeTab === 'overview' && styles.tabPillTextActive]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.78}
              >
                {t('businesses.detail.tabOverview')}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setActiveTab('operations')}
              style={[styles.tabPill, activeTab === 'operations' && styles.tabPillActive]}
            >
              <Text
                style={[
                  styles.tabPillText,
                  activeTab === 'operations' && styles.tabPillTextActive,
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.78}
              >
                {t('businesses.detail.tabManage')}
              </Text>
            </Pressable>
          </View>
        ) : null}

        <View style={styles.contentColumn}>
          <SectorDetailRenderer
            business={business}
            balance={balance}
            activeTab={activeTab}
            setActiveTab={setActiveTab}
            nowMs={nowMs}
            accentColor={accentColor}
            upgradeCost={upgradeCost}
            expectedGrowth={expectedGrowth}
            canUpgrade={canUpgrade}
            showPositiveGrowth={showPositiveGrowth}
            onUpgrade={() => upgradeBusiness(business.id)}
          />
        </View>
      </ScrollView>

      {/* Pinned Always-Visible Balance Bar */}
      <StickyBalanceFooter balance={balance} />
    </View>
  );
}
