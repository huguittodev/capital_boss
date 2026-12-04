import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { Briefcase, ChevronRight, Flame, Scale } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { BrandLogo } from '@/components/BrandLogo';
import { STOCK_CATALOG, findCryptoSpec } from '@/config/markets';
import {
  getCryptoPortfolioSummary,
  getRealEstateSummary,
  getStockPortfolioSummary,
  toDecimal,
  toMoneyString,
} from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { colors, radii, spacing, typography } from '@/theme';
import { formatMoney } from '@/utils/format';

import { formatCryptoDisplayQuantity, getHoldingDeltaInfo } from './marketFormatters';
import { REAL_ESTATE_BANNERS } from './propertyPhotos';

type InvestingTab = 'shares' | 'realEstate' | 'crypto';

export function InvestingScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [activeTab, setActiveTab] = useState<InvestingTab>('shares');

  const market = useGameStore((s) => s.gameState.market);
  const stockHoldings = useGameStore((s) => s.gameState.stockHoldings);
  const ownedProperties = useGameStore((s) => s.gameState.ownedProperties);
  const cryptoHoldings = useGameStore((s) => s.gameState.cryptoHoldings);

  const stockSummary = useMemo(
    () =>
      getStockPortfolioSummary({
        ...useGameStore.getState().gameState,
        market,
        stockHoldings,
      }),
    [market, stockHoldings],
  );
  const realEstateSummary = useMemo(
    () =>
      getRealEstateSummary({
        ...useGameStore.getState().gameState,
        ownedProperties,
      }),
    [ownedProperties],
  );
  const cryptoSummary = useMemo(
    () =>
      getCryptoPortfolioSummary({
        ...useGameStore.getState().gameState,
        market,
        cryptoHoldings,
      }),
    [cryptoHoldings, market],
  );

  const topDividendStock = useMemo(() => {
    return [...STOCK_CATALOG].sort((a, b) => b.dividendHourlyRate - a.dividendHourlyRate)[0];
  }, []);

  const topGrowthStock = useMemo(() => {
    return (
      STOCK_CATALOG.find((s) => s.id === 'naek') ??
      STOCK_CATALOG.find((s) => s.highlight === 'growth') ??
      STOCK_CATALOG[0]
    );
  }, []);

  const stockPnlPositive = !stockSummary.unrealizedPnL.startsWith('-');
  const cryptoPnlPositive = !cryptoSummary.unrealizedPnL.startsWith('-');

  const ownedCryptoRows = useMemo(() => {
    return cryptoHoldings
      .filter((holding) => toDecimal(holding.quantity).greaterThan(0))
      .map((holding) => {
        const spec = findCryptoSpec(holding.cryptoId);
        const priceState = market.crypto[holding.cryptoId];
        if (!spec || !priceState) return null;
        const heldDec = toDecimal(holding.quantity);
        const value = toMoneyString(heldDec.times(toDecimal(priceState.currentPrice)));
        const delta = getHoldingDeltaInfo(value, holding.totalCostBasis);
        return {
          holding,
          spec,
          qtyText: formatCryptoDisplayQuantity(holding.quantity),
          value,
          delta,
        };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null);
  }, [cryptoHoldings, market.crypto]);

  const growthUpsidePct = useMemo(() => {
    if (!topGrowthStock) return '0.00';
    const current = market.stocks[topGrowthStock.id]?.currentPrice ?? topGrowthStock.fairPrice;
    const upside = toDecimal(topGrowthStock.fairPrice)
      .times('1.22')
      .minus(toDecimal(current))
      .dividedBy(toDecimal(current))
      .times(100)
      .toNumber();
    return Math.max(8.5, upside).toFixed(2);
  }, [market.stocks, topGrowthStock]);

  const tabs: readonly { readonly id: InvestingTab; readonly label: string }[] = [
    { id: 'shares', label: t('investing.tabs.shares') },
    { id: 'realEstate', label: t('investing.tabs.realEstate') },
    { id: 'crypto', label: t('investing.tabs.crypto') },
  ];

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <View style={styles.headerBlock}>
        <Text style={styles.pageTitle}>{t('investing.title')}</Text>
        <View style={styles.tabRow}>
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <Pressable
                key={tab.id}
                onPress={() => setActiveTab(tab.id)}
                style={[styles.tabItem, active && styles.tabItemActive]}
              >
                <Text
                  style={[styles.tabText, active && styles.tabTextActive]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.75}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: spacing.lg + insets.bottom },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.tabBody, activeTab !== 'shares' && styles.hiddenTab]}>
            <Pressable
              onPress={() =>
                router.push({ pathname: '/investing/stocks', params: { filter: 'owned' } })
              }
              style={({ pressed }) => [styles.portfolioCard, pressed && styles.pressed]}
            >
              <View style={styles.portfolioHeader}>
                <View style={styles.portfolioHeaderLeft}>
                  <Briefcase size={18} color="#FFFFFF" />
                  <Text style={styles.portfolioHeaderTitle} numberOfLines={1}>
                    {t('investing.portfolioTitle')}
                  </Text>
                </View>
                <View style={styles.chevronCircle}>
                  <ChevronRight size={16} color="#2B7FFF" />
                </View>
              </View>

              <LinearGradient
                colors={['#F2F8FF', '#DFEEFF']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.portfolioBody}
              >
                <Text style={styles.portfolioCaption}>{t('investing.portfolioValue')}</Text>
                <Text
                  style={styles.portfolioValue}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.7}
                >
                  {formatMoney(stockSummary.totalValue, i18n.language)}
                </Text>
                <View style={styles.pnlInlineRow}>
                  <Text
                    style={[
                      styles.pnlInlineValue,
                      { color: stockPnlPositive ? colors.emeraldDark : colors.danger },
                    ]}
                  >
                    {stockPnlPositive ? '+ ' : ''}
                    {formatMoney(stockSummary.unrealizedPnL, i18n.language)} (
                    {Math.abs(stockSummary.unrealizedPnLPct).toFixed(2)} %)
                  </Text>
                  <Text style={styles.pnlAllTime}>{t('investing.forAllTime')}</Text>
                </View>

                <Text style={styles.yieldCaption}>{t('investing.estimatedYield')}</Text>
                <Text
                  style={styles.yieldValue}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.7}
                >
                  {formatMoney(stockSummary.hourlyDividends, i18n.language)}
                </Text>
              </LinearGradient>
            </Pressable>

            <Pressable
              onPress={() => router.push('/investing/stocks')}
              style={({ pressed }) => [styles.bannerWrap, pressed && styles.pressed]}
            >
              <LinearGradient
                colors={['#3A8BFF', '#2573F0']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.marketBanner}
              >
                <View style={styles.bannerCopy}>
                  <Text style={styles.bannerTitle}>{t('investing.stockMarket')}</Text>
                  <Text style={styles.bannerSub}>{t('investing.stockMarketSub')}</Text>
                </View>
                <ChevronRight size={22} color="#FFFFFF" />
              </LinearGradient>
            </Pressable>

            {topDividendStock ? (
              <View style={styles.featureSection}>
                <View style={styles.featureHeaderRow}>
                  <Scale size={24} color="#3B82F6" />
                  <Text style={styles.featureHeading}>{t('investing.stableIncome')}</Text>
                </View>
                <Text style={styles.featureSub}>{t('investing.stableIncomeSub')}</Text>

                <View style={styles.featureRow}>
                  <Pressable
                    onPress={() => router.push(`/investing/stock/${topDividendStock.id}`)}
                    style={({ pressed }) => [
                      styles.featureAssetTile,
                      styles.featureAssetBlue,
                      pressed && styles.pressed,
                    ]}
                  >
                    <BrandLogo
                      id={topDividendStock.id}
                      kind="stock"
                      size={42}
                      fallbackColor={topDividendStock.accentColor}
                      fallbackLabel={topDividendStock.ticker}
                    />
                    <View style={styles.featureAssetInfo}>
                      <Text style={styles.featureAssetName} numberOfLines={1}>
                        {topDividendStock.name}
                      </Text>
                      <Text style={[styles.featureAssetPct, { color: '#2B7FFF' }]}>
                        {(topDividendStock.dividendHourlyRate * 100).toFixed(2)}%
                      </Text>
                    </View>
                  </Pressable>

                  <View style={styles.featureActionCol}>
                    <Pressable
                      onPress={() =>
                        router.push({
                          pathname: '/investing/stock/[id]',
                          params: { id: topDividendStock.id, mode: 'buy' },
                        })
                      }
                      style={({ pressed }) => [styles.featureBuyBlueBtn, pressed && styles.pressed]}
                    >
                      <Text
                        style={styles.featureBuyBtnText}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.78}
                      >
                        {t('common.buy')}
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() =>
                        router.push({
                          pathname: '/investing/stocks',
                          params: { filter: 'dividends' },
                        })
                      }
                      hitSlop={8}
                    >
                      <Text
                        style={[styles.showAllText, { color: '#3B82F6' }]}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.78}
                      >
                        {t('investing.showAll')} →
                      </Text>
                    </Pressable>
                  </View>
                </View>
              </View>
            ) : null}

            {topGrowthStock ? (
              <View style={styles.featureSection}>
                <View style={styles.featureHeaderRow}>
                  <Flame size={24} color="#F97316" />
                  <Text style={styles.featureHeading}>{t('investing.growthPotential')}</Text>
                </View>
                <Text style={styles.featureSub}>{t('investing.growthPotentialSub')}</Text>

                <View style={styles.featureRow}>
                  <Pressable
                    onPress={() => router.push(`/investing/stock/${topGrowthStock.id}`)}
                    style={({ pressed }) => [
                      styles.featureAssetTile,
                      styles.featureAssetOrange,
                      pressed && styles.pressed,
                    ]}
                  >
                    <BrandLogo
                      id={topGrowthStock.id}
                      kind="stock"
                      size={42}
                      fallbackColor={topGrowthStock.accentColor}
                      fallbackLabel={topGrowthStock.ticker}
                    />
                    <View style={styles.featureAssetInfo}>
                      <Text style={styles.featureAssetName} numberOfLines={1}>
                        {topGrowthStock.name}
                      </Text>
                      <Text style={[styles.featureAssetPct, { color: '#D97706' }]}>
                        {growthUpsidePct}%
                      </Text>
                    </View>
                  </Pressable>

                  <View style={styles.featureActionCol}>
                    <Pressable
                      onPress={() =>
                        router.push({
                          pathname: '/investing/stock/[id]',
                          params: { id: topGrowthStock.id, mode: 'buy' },
                        })
                      }
                      style={({ pressed }) => [styles.featureBuyOrangeBtn, pressed && styles.pressed]}
                    >
                      <Text
                        style={styles.featureBuyBtnText}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.78}
                      >
                        {t('common.buy')}
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() =>
                        router.push({
                          pathname: '/investing/stocks',
                          params: { filter: 'growth' },
                        })
                      }
                      hitSlop={8}
                    >
                      <Text
                        style={[styles.showAllText, { color: '#D97706' }]}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.78}
                      >
                        {t('investing.showAll')} →
                      </Text>
                    </Pressable>
                  </View>
                </View>
              </View>
            ) : null}
          </View>

          <View style={[styles.realEstateBody, activeTab !== 'realEstate' && styles.hiddenTab]}>
            <LinearGradient
              colors={['#FFFFFF', '#E6F0FE', '#8BC0FA']}
              start={{ x: 0.5, y: 0 }}
              end={{ x: 0.5, y: 1 }}
              style={styles.realEstateHero}
            >
              <Text
                style={styles.rentHeroAmount}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.68}
              >
                {formatMoney(realEstateSummary.totalHourlyRent, i18n.language)}
              </Text>
              <Text style={styles.rentHeroLabel}>{t('investing.rentalIncomePerHour')}</Text>
            </LinearGradient>

            <View style={styles.realEstateCardsWrap}>
              <Pressable
                onPress={() => router.push('/investing/real-estate')}
                style={({ pressed }) => [styles.realEstateCardOuter, pressed && styles.pressed]}
              >
                <View style={styles.realEstateCard}>
                  <Image
                    source={REAL_ESTATE_BANNERS.market}
                    style={StyleSheet.absoluteFill}
                    contentFit="cover"
                  />
                  <LinearGradient
                    colors={['rgba(15, 23, 42, 0.35)', 'rgba(15, 23, 42, 0.72)']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 0, y: 1 }}
                    style={StyleSheet.absoluteFill}
                  />
                  <Text style={styles.realEstateCardTitle}>{t('investing.realEstateTitle')}</Text>
                  <Text style={styles.realEstateCardSub}>{t('investing.realEstateSub')}</Text>
                </View>
              </Pressable>

              <Pressable
                onPress={() => router.push('/investing/my-properties')}
                style={({ pressed }) => [styles.realEstateCardOuter, pressed && styles.pressed]}
              >
                <View style={styles.realEstateCard}>
                  <Image
                    source={REAL_ESTATE_BANNERS.myProperty}
                    style={StyleSheet.absoluteFill}
                    contentFit="cover"
                  />
                  <LinearGradient
                    colors={['rgba(15, 23, 42, 0.35)', 'rgba(15, 23, 42, 0.72)']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 0, y: 1 }}
                    style={StyleSheet.absoluteFill}
                  />
                  <View style={styles.myPropHeaderRow}>
                    <Text style={styles.realEstateCardTitle}>{t('investing.myProperties')}</Text>
                    {realEstateSummary.ownedCount > 0 ? (
                      <View style={styles.propCountPill}>
                        <Text style={styles.propCountText}>{realEstateSummary.ownedCount}</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.realEstateCardSub}>{t('investing.myPropertiesSub')}</Text>
                </View>
              </Pressable>
            </View>
          </View>

          <View style={[styles.tabBody, activeTab !== 'crypto' && styles.hiddenTab]}>
            <LinearGradient
              colors={['#2E4D7B', '#18253E']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.cryptoHeroCard}
            >
              <Text style={styles.cryptoHeroCaption}>{t('investing.cryptoValue')}</Text>
              <Text
                style={styles.cryptoHeroValue}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.68}
              >
                {formatMoney(cryptoSummary.totalValue, i18n.language)}
              </Text>

              <View style={styles.cryptoHeroBottom}>
                <Text
                  style={[
                    styles.cryptoHeroDelta,
                    { color: cryptoPnlPositive ? '#10B981' : '#F87171' },
                  ]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.78}
                >
                  {cryptoPnlPositive ? '▲ ' : '▼ '}
                  {formatMoney(cryptoSummary.unrealizedPnL, i18n.language)} (
                  {Math.abs(cryptoSummary.unrealizedPnLPct).toFixed(2)} %)
                </Text>

                <Pressable
                  onPress={() => router.push('/investing/crypto')}
                  style={({ pressed }) => [styles.cryptoBuyPill, pressed && styles.pressed]}
                >
                  <Text style={styles.cryptoBuyPillText} numberOfLines={1}>
                    {t('investing.cryptoDetail.buy')}
                  </Text>
                </Pressable>
              </View>
            </LinearGradient>

            <Text style={styles.coinsHeading}>{t('investing.myCoins')}</Text>

            {ownedCryptoRows.length === 0 ? (
              <Pressable
                onPress={() => router.push('/investing/crypto')}
                style={({ pressed }) => [styles.emptyCoinsBox, pressed && styles.pressed]}
              >
                <Text style={styles.emptyCoinsText}>{t('investing.emptyCoins')}</Text>
                <Text style={styles.emptyCoinsAction}>{t('investing.cryptoExchange')} →</Text>
              </Pressable>
            ) : (
              <View style={styles.coinsList}>
                {ownedCryptoRows.map((row) => (
                  <Pressable
                    key={row.spec.id}
                    onPress={() => router.push(`/investing/crypto/${row.spec.id}`)}
                    style={({ pressed }) => [styles.coinRow, pressed && styles.pressed]}
                  >
                    <BrandLogo
                      id={row.spec.id}
                      kind="crypto"
                      size={44}
                      fallbackColor={row.spec.accentColor}
                      fallbackLabel={row.spec.symbol}
                    />
                    <View style={styles.coinMeta}>
                      <Text style={styles.coinName} numberOfLines={1}>
                        {row.spec.name}
                      </Text>
                      <Text style={styles.coinQty} numberOfLines={1}>
                        {row.qtyText} {row.spec.symbol}
                      </Text>
                    </View>
                    <View style={styles.coinValCol}>
                      <Text
                        style={styles.coinVal}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.7}
                      >
                        {formatMoney(row.value, i18n.language, { compact: false })}
                      </Text>
                      <Text
                        style={[
                          styles.coinDelta,
                          { color: row.delta.isUp ? colors.emeraldDark : colors.danger },
                        ]}
                        numberOfLines={1}
                      >
                        {row.delta.arrowChar} {row.delta.pctText}
                      </Text>
                    </View>
                  </Pressable>
                ))}
              </View>
            )}
          </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  headerBlock: {
    backgroundColor: colors.background,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  pageTitle: {
    ...typography.h1,
    fontSize: 30,
    color: colors.textPrimary,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
  },
  tabRow: {
    flexDirection: 'row',
    paddingHorizontal: spacing.md,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: spacing.sm,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabItemActive: {
    borderBottomColor: '#2B7FFF',
  },
  tabText: {
    ...typography.body,
    color: colors.textSecondary,
    fontWeight: '600',
    fontSize: 15,
  },
  tabTextActive: {
    color: '#2B7FFF',
  },
  scroll: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scrollContent: {
    flexGrow: 1,
  },
  tabBody: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    gap: spacing.lg,
  },
  hiddenTab: {
    display: 'none',
  },
  portfolioCard: {
    borderRadius: radii.xl,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#DCEAFE',
  },
  portfolioHeader: {
    backgroundColor: '#2B7FFF',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  portfolioHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    minWidth: 0,
    gap: spacing.sm,
  },
  portfolioHeaderTitle: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 16,
    flexShrink: 1,
  },
  chevronCircle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  portfolioBody: {
    padding: spacing.lg,
    gap: 4,
  },
  portfolioCaption: {
    ...typography.body,
    color: colors.textSecondary,
    fontSize: 14,
  },
  portfolioValue: {
    ...typography.h1,
    fontSize: 28,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  pnlInlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexWrap: 'wrap',
    marginBottom: spacing.md,
  },
  pnlInlineValue: {
    ...typography.caption,
    fontWeight: '700',
    fontSize: 13.5,
    fontVariant: ['tabular-nums'],
  },
  pnlAllTime: {
    ...typography.caption,
    color: '#3B82F6',
    fontSize: 13,
  },
  yieldCaption: {
    ...typography.body,
    color: colors.textSecondary,
    fontSize: 14,
  },
  yieldValue: {
    ...typography.h1,
    fontSize: 24,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  bannerWrap: {
    borderRadius: radii.xl,
    overflow: 'hidden',
  },
  marketBanner: {
    paddingHorizontal: spacing.lg,
    paddingVertical: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  bannerCopy: {
    gap: 3,
    flex: 1,
  },
  bannerTitle: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '800',
  },
  bannerSub: {
    color: 'rgba(255,255,255,0.88)',
    fontSize: 14,
  },
  featureSection: {
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
  featureHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  featureHeading: {
    ...typography.h2,
    fontSize: 20,
    color: colors.textPrimary,
  },
  featureSub: {
    ...typography.body,
    color: colors.textSecondary,
    fontSize: 14,
    marginBottom: spacing.xs,
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  featureAssetTile: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: '#F4F7FC',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderRadius: radii.sm,
    borderLeftWidth: 3,
  },
  featureAssetBlue: {
    borderLeftColor: '#2B7FFF',
  },
  featureAssetOrange: {
    borderLeftColor: '#F59E0B',
  },
  featureAssetInfo: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  featureAssetName: {
    ...typography.h2,
    fontSize: 16,
    color: colors.textPrimary,
  },
  featureAssetPct: {
    ...typography.body,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  featureActionCol: {
    width: 124,
    flexShrink: 0,
    alignItems: 'center',
    gap: spacing.xs,
  },
  featureBuyBlueBtn: {
    width: '100%',
    backgroundColor: '#2B7FFF',
    borderRadius: radii.full,
    paddingVertical: 10,
    alignItems: 'center',
  },
  featureBuyOrangeBtn: {
    width: '100%',
    backgroundColor: '#F59E0B',
    borderRadius: radii.full,
    paddingVertical: 10,
    alignItems: 'center',
  },
  featureBuyBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 15,
  },
  showAllText: {
    fontWeight: '600',
    fontSize: 14,
  },
  realEstateBody: {
    flex: 1,
  },
  realEstateHero: {
    paddingTop: 56,
    paddingBottom: 64,
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
    borderBottomLeftRadius: 36,
    borderBottomRightRadius: 36,
  },
  rentHeroAmount: {
    ...typography.h1,
    fontSize: 34,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  rentHeroLabel: {
    ...typography.body,
    color: colors.textSecondary,
    fontSize: 15,
    marginTop: 4,
  },
  realEstateCardsWrap: {
    paddingHorizontal: spacing.lg,
    marginTop: -24,
    gap: spacing.md,
  },
  realEstateCardOuter: {
    borderRadius: radii.xl,
    overflow: 'hidden',
  },
  realEstateCard: {
    minHeight: 160,
    padding: spacing.lg,
    justifyContent: 'center',
    position: 'relative',
    overflow: 'hidden',
  },
  myPropHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  propCountPill: {
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 10,
    paddingVertical: 2,
    borderRadius: radii.full,
  },
  propCountText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
  realEstateCardTitle: {
    color: '#FFFFFF',
    fontSize: 24,
    fontWeight: '800',
    marginBottom: 4,
  },
  realEstateCardSub: {
    color: 'rgba(255,255,255,0.88)',
    fontSize: 14,
    maxWidth: '88%',
  },
  cryptoHeroCard: {
    borderRadius: radii.xl,
    padding: spacing.lg,
    minHeight: 164,
    justifyContent: 'space-between',
  },
  cryptoHeroCaption: {
    color: 'rgba(255,255,255,0.78)',
    fontSize: 15,
  },
  cryptoHeroValue: {
    color: '#FFFFFF',
    fontSize: 32,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    marginTop: 4,
  },
  cryptoHeroBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  cryptoHeroDelta: {
    fontSize: 14,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    flex: 1,
    minWidth: 0,
  },
  cryptoBuyPill: {
    backgroundColor: 'rgba(255,255,255,0.16)',
    paddingHorizontal: spacing.xl,
    paddingVertical: 10,
    borderRadius: radii.md,
    flexShrink: 0,
  },
  cryptoBuyPillText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 15,
  },
  coinsHeading: {
    ...typography.h2,
    fontSize: 22,
    color: colors.textPrimary,
  },
  emptyCoinsBox: {
    backgroundColor: '#F3F6FA',
    borderRadius: radii.lg,
    padding: spacing.lg,
    alignItems: 'center',
    gap: spacing.xs,
  },
  emptyCoinsText: {
    ...typography.body,
    color: colors.textSecondary,
  },
  emptyCoinsAction: {
    color: '#2B7FFF',
    fontWeight: '700',
    fontSize: 15,
  },
  coinsList: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  coinRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  coinMeta: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  coinName: {
    ...typography.h2,
    fontSize: 16,
    color: colors.textPrimary,
  },
  coinQty: {
    ...typography.caption,
    color: colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  coinValCol: {
    alignItems: 'flex-end',
    flexShrink: 0,
    maxWidth: '48%',
    gap: 2,
  },
  coinVal: {
    ...typography.h2,
    fontSize: 16,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  coinDelta: {
    ...typography.caption,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  pressed: {
    opacity: 0.86,
  },
});
