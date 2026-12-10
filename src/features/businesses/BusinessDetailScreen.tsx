import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowLeft,
  BarChart3,
  Clock,
  LayoutGrid,
  PlaySquare,
  Trash2,
} from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { PageHeader } from '@/components/PageHeader';
import { ScreenContainer } from '@/components/ScreenContainer';
import {
  BUSINESS_CATEGORIES,
  MERGER_BLUEPRINTS,
  SECTOR_GRADIENTS,
} from '@/config/businesses';
import { getBusinessUpgradeDurationSeconds } from '@/config/upgradeTimers';
import {
  ZERO_MONEY,
  getActiveIncomeBoostRatio,
  getBusinessHourlyNumbers,
  getBusinessResaleValue,
  getBusinessUpgradeCost,
  getNextUpgradeProfitGrowth,
  gtMoney,
  gteMoney,
  isNegative,
  toDecimal,
  type SectorId,
} from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { colors, fontFamilies, radii, spacing, typography } from '@/theme';
import { formatDuration, formatMoney } from '@/utils/format';
import { useSafeTopInset } from '@/utils/safeArea';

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
  const safeTop = useSafeTopInset();
  const { t, i18n } = useTranslation();

  const businesses = useGameStore((s) => s.gameState.businesses);
  const holdings = useGameStore((s) => s.gameState.holdings);
  const ecosystemLinks = useGameStore((s) => s.gameState.ecosystemLinks);
  const balance = useGameStore((s) => s.gameState.profile.balance);
  const economy = useGameStore((s) => s.gameState.economy);
  const adBoosts = useGameStore((s) => s.gameState.adBoosts);
  const adWatchingPlacement = useGameStore((s) => s.adWatchingPlacement);

  const startBusinessUpgrade = useGameStore((s) => s.startBusinessUpgrade);
  const watchAdForUpgradeSpeedup = useGameStore((s) => s.watchAdForUpgradeSpeedup);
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
  const hasPendingUpgrade = Boolean(business?.pendingUpgrade);

  useEffect(() => {
    if (
      !hasLiveStudioActivity &&
      !hasLiveSaasActivity &&
      !hasActiveTournament &&
      !hasLiveAuctionActivity &&
      !hasActiveMergerOperation &&
      !hasLiveDeveloperActivity &&
      !hasLiveFashionHype &&
      !hasLiveAiTraining &&
      !hasPendingUpgrade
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
    hasPendingUpgrade,
  ]);

  const activeBoostRatio = getActiveIncomeBoostRatio(adBoosts, economy.lastUpdatedAtMs);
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
            activeBoostRatio,
          )
        : null,
    [business, economy, businesses, holdings, ecosystemLinks, activeBoostRatio],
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
  const gradientColors = SECTOR_GRADIENTS[business.sectorId] ?? ['#1E1B4B', '#312E81'];
  const categoryMeta = BUSINESS_CATEGORIES.find((c) => c.sectorId === business.sectorId);
  const mergerMeta = MERGER_BLUEPRINTS.find((m) => m.resultSectorId === business.sectorId);
  const accentColor = categoryMeta?.accentColor ?? mergerMeta?.accentColor ?? colors.primary;
  const sectorLabel = categoryMeta
    ? t(categoryMeta.nameKey)
    : t(`businesses.sectors.${business.sectorId}.name`, { defaultValue: business.sectorId });

  const pendingUpgrade = business.pendingUpgrade ?? null;
  const upgradeCost = pendingUpgrade ? null : getBusinessUpgradeCost(business);
  const canUpgrade = !pendingUpgrade && upgradeCost !== null && gteMoney(balance, upgradeCost);
  const nextUpgradeDurationSec =
    !pendingUpgrade && upgradeCost !== null
      ? getBusinessUpgradeDurationSeconds(business.sectorId, business.level)
      : null;
  const pendingRemainingMs = pendingUpgrade
    ? Math.max(0, pendingUpgrade.completesAtMs - nowMs)
    : 0;
  const pendingTotalMs = pendingUpgrade
    ? Math.max(1, pendingUpgrade.completesAtMs - pendingUpgrade.startedAtMs)
    : 1;
  const pendingProgressPct = pendingUpgrade
    ? Math.min(100, Math.max(0, Math.round(((pendingTotalMs - pendingRemainingMs) / pendingTotalMs) * 100)))
    : 0;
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
          style={[styles.heroGradient, { paddingTop: safeTop + spacing.sm }]}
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
              {formatMoney(hourly.hourlyNetProfit, i18n.language, {
                compact: toDecimal(hourly.hourlyNetProfit).abs().gte('1000000000000'),
              })}
            </Text>
            <Text style={styles.floatingIncomeCaption}>
              {t('businesses.detail.incomePerHour')}
            </Text>
          </View>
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

        {/* Timed Upgrade Progress + Voluntary Rewarded Ad -50% Speedup */}
        {pendingUpgrade ? (
          <View style={upgradeStyles.card}>
            <View style={upgradeStyles.header}>
              <View style={upgradeStyles.titleWrap}>
                <Clock size={18} color={colors.primaryAccent} />
                <Text style={upgradeStyles.title} numberOfLines={2}>
                  {t('businesses.detail.upgradingToStage', { level: pendingUpgrade.targetLevel })}
                </Text>
              </View>
              <Text style={upgradeStyles.timerText}>
                {formatDuration(pendingRemainingMs)}
              </Text>
            </View>
            <View style={upgradeStyles.track}>
              <View style={[upgradeStyles.fill, { width: `${pendingProgressPct}%` }]} />
            </View>
            <Pressable
              onPress={() => {
                void watchAdForUpgradeSpeedup(business.id);
              }}
              disabled={adWatchingPlacement !== null}
              style={({ pressed }) => [upgradeStyles.adBtn, pressed && styles.pressed]}
            >
              <PlaySquare size={17} color="#FFFFFF" />
              <Text style={upgradeStyles.adBtnText}>
                {adWatchingPlacement === 'upgrade_speedup'
                  ? t('ads.loadingAd')
                  : t('businesses.detail.speedUpAdBtn')}
              </Text>
            </Pressable>
          </View>
        ) : nextUpgradeDurationSec !== null ? (
          <View style={upgradeStyles.waitHintRow}>
            <Clock size={14} color={colors.textSecondary} />
            <Text style={upgradeStyles.waitHintText}>
              {t('businesses.detail.upgradeWaitDuration', {
                duration: formatDuration(nextUpgradeDurationSec * 1000),
              })}
            </Text>
          </View>
        ) : null}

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
            onUpgrade={() => startBusinessUpgrade(business.id)}
          />
        </View>
      </ScrollView>

      {/* Pinned Always-Visible Balance Bar */}
      <StickyBalanceFooter balance={balance} />
    </View>
  );
}

const upgradeStyles = StyleSheet.create({
  card: {
    marginHorizontal: spacing.lg,
    backgroundColor: colors.primarySubtle,
    borderColor: colors.primaryBorder,
    borderWidth: 1,
    borderRadius: radii.xl,
    padding: spacing.md,
    gap: spacing.sm,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  titleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flex: 1,
    minWidth: 0,
  },
  title: {
    ...typography.body,
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
    flexShrink: 1,
  },
  timerText: {
    ...typography.body,
    color: colors.primaryAccent,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
    flexShrink: 0,
  },
  track: {
    height: 8,
    borderRadius: radii.full,
    backgroundColor: colors.surfaceInteractive,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: radii.full,
    backgroundColor: colors.primary,
  },
  adBtn: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    backgroundColor: colors.success,
    borderRadius: radii.md,
    paddingVertical: 11,
  },
  adBtnText: {
    ...typography.bodyMedium,
    color: colors.textOnPrimary,
    fontFamily: fontFamilies.bold,
  },
  waitHintRow: {
    marginHorizontal: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  waitHintText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontFamily: fontFamilies.semibold,
  },
});
