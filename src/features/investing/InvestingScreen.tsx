import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { Briefcase, ChevronRight, Flame, Scale } from '@/components/icons';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BrandLogo } from '@/components/BrandLogo';
import { StableImage } from '@/components/StableImage';
import { STOCK_CATALOG, findCryptoSpec } from '@/config/markets';
import {
  getCryptoPortfolioSummary,
  getRealEstateSummary,
  getStockPortfolioSummary,
  hasAffordableNewProperty,
  toDecimal,
  toMoneyString,
} from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import {
  borderWidths,
  colors,
  financialStyles,
  fontFamilies,
  opacities,
  radii,
  spacing,
  typography,
} from '@/theme';
import { formatMoney } from '@/utils/format';
import { useSafeTopInset } from '@/utils/safeArea';

import { formatCryptoDisplayQuantity, getHoldingDeltaInfo } from './marketFormatters';
import { REAL_ESTATE_BANNERS } from './propertyPhotos';

type InvestingTab = 'shares' | 'realEstate' | 'crypto';

export function InvestingScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const safeTop = useSafeTopInset();
  const [activeTab, setActiveTab] = useState<InvestingTab>('shares');

  const market = useGameStore((s) => s.gameState.market);
  const stockHoldings = useGameStore((s) => s.gameState.stockHoldings);
  const ownedProperties = useGameStore((s) => s.gameState.ownedProperties);
  const cryptoHoldings = useGameStore((s) => s.gameState.cryptoHoldings);
  const hasNewProperty = useGameStore((s) =>
    hasAffordableNewProperty(s.gameState.ownedProperties, s.gameState.profile.balance),
  );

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
          qtyText: formatCryptoDisplayQuantity(holding.quantity, i18n.language),
          value,
          delta,
        };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null);
  }, [cryptoHoldings, i18n.language, market.crypto]);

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
    <View
      style={[
        styles.safeArea,
        {
          paddingTop: safeTop,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
      ]}
    >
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
                <Briefcase size={17} color={colors.primaryAccent} />
                <Text style={styles.portfolioHeaderTitle} numberOfLines={1}>
                  {t('investing.portfolioTitle')}
                </Text>
              </View>
              <View style={styles.chevronCircle}>
                <ChevronRight size={15} color={colors.primaryAccent} />
              </View>
            </View>

            <LinearGradient
              colors={['#161521', '#121216']}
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
                    stockPnlPositive ? financialStyles.positiveText : financialStyles.negativeText,
                  ]}
                >
                  {stockPnlPositive ? '+ ' : ''}
                  {formatMoney(stockSummary.unrealizedPnL, i18n.language)} (
                  {Math.abs(stockSummary.unrealizedPnLPct).toFixed(2)}%)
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
              colors={['#1D1631', '#14141A']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.marketBanner}
            >
              <View style={styles.bannerCopy}>
                <Text style={styles.bannerTitle}>{t('investing.stockMarket')}</Text>
                <Text style={styles.bannerSub}>{t('investing.stockMarketSub')}</Text>
              </View>
              <View style={styles.marketChevronBox}>
                <ChevronRight size={20} color={colors.primaryAccent} />
              </View>
            </LinearGradient>
          </Pressable>

          {topDividendStock ? (
            <View style={styles.featureSection}>
              <View style={styles.featureHeaderRow}>
                <Scale size={20} color={colors.information} />
                <Text style={styles.featureHeading}>{t('investing.stableIncome')}</Text>
              </View>
              <Text style={styles.featureSub}>{t('investing.stableIncomeSub')}</Text>

              <View style={styles.featureRow}>
                <Pressable
                  onPress={() => router.push(`/investing/stock/${topDividendStock.id}`)}
                  style={({ pressed }) => [
                    styles.featureAssetTile,
                    styles.featureAssetInfoTone,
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
                    <Text style={[styles.featureAssetPct, { color: colors.information }]}>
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
                    style={({ pressed }) => [styles.featureBuyPrimaryBtn, pressed && styles.pressed]}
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
                    <Text style={[styles.showAllText, { color: colors.information }]}>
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
                <Flame size={20} color={colors.warning} />
                <Text style={styles.featureHeading}>{t('investing.growthPotential')}</Text>
              </View>
              <Text style={styles.featureSub}>{t('investing.growthPotentialSub')}</Text>

              <View style={styles.featureRow}>
                <Pressable
                  onPress={() => router.push(`/investing/stock/${topGrowthStock.id}`)}
                  style={({ pressed }) => [
                    styles.featureAssetTile,
                    styles.featureAssetWarningTone,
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
                    <Text style={[styles.featureAssetPct, { color: colors.warning }]}>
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
                    style={({ pressed }) => [styles.featureBuySecondaryBtn, pressed && styles.pressed]}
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
                    <Text style={[styles.showAllText, { color: colors.warning }]}>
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
            colors={[...colors.heroGradient]}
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
                <StableImage
                  source={REAL_ESTATE_BANNERS.market}
                  style={StyleSheet.absoluteFill}
                />
                <LinearGradient
                  colors={['rgba(10, 10, 12, 0.42)', 'rgba(10, 10, 12, 0.84)']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 0, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />
                <View style={styles.myPropHeaderRow}>
                  <Text style={styles.realEstateCardTitle}>{t('investing.realEstateTitle')}</Text>
                  {hasNewProperty ? (
                    <View style={styles.cardNewBadge}>
                      <Text style={styles.cardNewBadgeText} numberOfLines={1}>
                        {t('common.newBadge')}
                      </Text>
                    </View>
                  ) : null}
                </View>
                <Text style={styles.realEstateCardSub}>{t('investing.realEstateSub')}</Text>
              </View>
            </Pressable>

            <Pressable
              onPress={() => router.push('/investing/my-properties')}
              style={({ pressed }) => [styles.realEstateCardOuter, pressed && styles.pressed]}
            >
              <View style={styles.realEstateCard}>
                <StableImage
                  source={REAL_ESTATE_BANNERS.myProperty}
                  style={StyleSheet.absoluteFill}
                />
                <LinearGradient
                  colors={['rgba(10, 10, 12, 0.42)', 'rgba(10, 10, 12, 0.84)']}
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
            colors={['#1B152A', '#121216']}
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
                  cryptoPnlPositive ? financialStyles.positiveText : financialStyles.negativeText,
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.78}
              >
                {cryptoPnlPositive ? '▲ ' : '▼ '}
                {formatMoney(cryptoSummary.unrealizedPnL, i18n.language)} (
                {Math.abs(cryptoSummary.unrealizedPnLPct).toFixed(2)}%)
              </Text>

              <Pressable
                onPress={() => router.push('/investing/crypto')}
                style={({ pressed }) => [styles.cryptoBuyPill, pressed && styles.pressed]}
              >
                <Text style={styles.cryptoBuyPillText}>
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
                      {formatMoney(row.value, i18n.language, {
                        compact: toDecimal(row.value).abs().gte('1000000000'),
                      })}
                    </Text>
                    <Text
                      style={[
                        styles.coinDelta,
                        row.delta.isUp ? financialStyles.positiveText : financialStyles.negativeText,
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
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  headerBlock: {
    backgroundColor: colors.background,
    borderBottomWidth: borderWidths.hairline,
    borderBottomColor: colors.borderSubtle,
  },
  pageTitle: {
    ...typography.h1,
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
    borderBottomColor: colors.primaryGlow,
  },
  tabText: {
    ...typography.bodyMedium,
    color: colors.textMuted,
  },
  tabTextActive: {
    color: colors.textPrimary,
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
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderStrong,
  },
  portfolioHeader: {
    backgroundColor: colors.surfaceElevated,
    borderBottomWidth: borderWidths.hairline,
    borderBottomColor: colors.borderSubtle,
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
    ...typography.cardTitle,
    color: colors.textPrimary,
    flexShrink: 1,
  },
  chevronCircle: {
    width: 26,
    height: 26,
    borderRadius: radii.sm,
    backgroundColor: colors.primarySubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  portfolioBody: {
    padding: spacing.lg,
    gap: 4,
  },
  portfolioCaption: {
    ...typography.secondary,
    color: colors.textSecondary,
  },
  portfolioValue: {
    ...typography.display,
    fontSize: 28,
    color: colors.textPrimary,
    ...financialStyles.tabularValue,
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
    ...typography.secondary,
    fontFamily: fontFamilies.bold,
  },
  pnlAllTime: {
    ...typography.caption,
    color: colors.textMuted,
  },
  yieldCaption: {
    ...typography.secondary,
    color: colors.textSecondary,
  },
  yieldValue: {
    ...typography.metric,
    fontSize: 23,
    color: colors.textPrimary,
  },
  bannerWrap: {
    borderRadius: radii.xl,
    overflow: 'hidden',
    borderWidth: borderWidths.hairline,
    borderColor: colors.primaryBorder,
  },
  marketBanner: {
    paddingHorizontal: spacing.lg,
    paddingVertical: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  bannerCopy: {
    gap: 3,
    flex: 1,
  },
  bannerTitle: {
    ...typography.h2,
    color: colors.textPrimary,
  },
  bannerSub: {
    ...typography.secondary,
    color: colors.textSecondary,
  },
  marketChevronBox: {
    width: 34,
    height: 34,
    borderRadius: radii.md,
    backgroundColor: colors.primarySubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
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
    ...typography.h3,
    color: colors.textPrimary,
  },
  featureSub: {
    ...typography.secondary,
    color: colors.textSecondary,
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
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderRadius: radii.md,
    borderLeftWidth: 3,
  },
  featureAssetInfoTone: {
    borderLeftColor: colors.information,
  },
  featureAssetWarningTone: {
    borderLeftColor: colors.warning,
  },
  featureAssetInfo: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  featureAssetName: {
    ...typography.cardTitle,
    color: colors.textPrimary,
  },
  featureAssetPct: {
    ...typography.bodyMedium,
    ...financialStyles.tabularValue,
  },
  featureActionCol: {
    width: 104,
    flexShrink: 0,
    alignItems: 'center',
    gap: spacing.xs,
  },
  featureBuyPrimaryBtn: {
    width: '100%',
    minHeight: 42,
    backgroundColor: colors.primary,
    borderWidth: borderWidths.hairline,
    borderColor: colors.primaryBorder,
    borderRadius: radii.md,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureBuySecondaryBtn: {
    width: '100%',
    minHeight: 42,
    backgroundColor: colors.surfaceElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.warningBorder,
    borderRadius: radii.md,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureBuyBtnText: {
    ...typography.bodyMedium,
    color: colors.textOnPrimary,
    fontFamily: fontFamilies.semibold,
  },
  showAllText: {
    ...typography.caption,
    fontFamily: fontFamilies.semibold,
  },
  realEstateBody: {
    flex: 1,
  },
  realEstateHero: {
    paddingTop: 40,
    paddingBottom: 52,
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
    borderBottomLeftRadius: radii.xxl,
    borderBottomRightRadius: radii.xxl,
    borderBottomWidth: borderWidths.hairline,
    borderBottomColor: colors.borderSubtle,
  },
  rentHeroAmount: {
    ...typography.display,
    color: colors.successAccent,
    ...financialStyles.tabularValue,
  },
  rentHeroLabel: {
    ...typography.secondary,
    color: colors.textSecondary,
    marginTop: 4,
  },
  realEstateCardsWrap: {
    paddingHorizontal: spacing.lg,
    marginTop: -22,
    gap: spacing.md,
  },
  realEstateCardOuter: {
    borderRadius: radii.xl,
    overflow: 'hidden',
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderStrong,
  },
  realEstateCard: {
    minHeight: 156,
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
    backgroundColor: colors.primarySubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.primaryBorder,
    paddingHorizontal: 10,
    paddingVertical: 2,
    borderRadius: radii.full,
  },
  propCountText: {
    ...typography.caption,
    color: colors.primaryAccent,
    fontFamily: fontFamilies.bold,
  },
  realEstateCardTitle: {
    ...typography.h1,
    fontSize: 22,
    color: colors.textPrimary,
    marginBottom: 4,
  },
  realEstateCardSub: {
    ...typography.secondary,
    color: colors.textSecondary,
    maxWidth: '88%',
  },
  cryptoHeroCard: {
    borderRadius: radii.xl,
    borderWidth: borderWidths.hairline,
    borderColor: colors.primaryBorder,
    padding: spacing.lg,
    minHeight: 160,
    justifyContent: 'space-between',
  },
  cryptoHeroCaption: {
    ...typography.secondary,
    color: colors.textSecondary,
  },
  cryptoHeroValue: {
    ...typography.display,
    color: colors.textPrimary,
    ...financialStyles.tabularValue,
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
    ...typography.secondary,
    fontFamily: fontFamilies.semibold,
    flex: 1,
    minWidth: 0,
  },
  cryptoBuyPill: {
    backgroundColor: colors.primary,
    borderWidth: borderWidths.hairline,
    borderColor: colors.primaryBorder,
    paddingHorizontal: spacing.xl,
    paddingVertical: 10,
    borderRadius: radii.md,
    flexShrink: 0,
  },
  cryptoBuyPillText: {
    ...typography.bodyMedium,
    color: colors.textOnPrimary,
    fontFamily: fontFamilies.semibold,
  },
  coinsHeading: {
    ...typography.h2,
    color: colors.textPrimary,
  },
  emptyCoinsBox: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.lg,
    padding: spacing.lg,
    alignItems: 'center',
    gap: spacing.xs,
  },
  emptyCoinsText: {
    ...typography.secondary,
    color: colors.textSecondary,
  },
  emptyCoinsAction: {
    ...typography.bodyMedium,
    color: colors.primaryAccent,
    fontFamily: fontFamilies.semibold,
  },
  coinsList: {
    borderTopWidth: borderWidths.hairline,
    borderTopColor: colors.borderSubtle,
  },
  coinRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    borderBottomWidth: borderWidths.hairline,
    borderBottomColor: colors.borderSubtle,
  },
  coinMeta: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  coinName: {
    ...typography.cardTitle,
    color: colors.textPrimary,
  },
  coinQty: {
    ...typography.caption,
    color: colors.textMuted,
    ...financialStyles.tabularValue,
  },
  coinValCol: {
    alignItems: 'flex-end',
    flexShrink: 0,
    maxWidth: '48%',
    gap: 2,
  },
  coinVal: {
    ...typography.cardTitle,
    color: colors.textPrimary,
    ...financialStyles.tabularValue,
  },
  coinDelta: {
    ...typography.caption,
    fontFamily: fontFamilies.semibold,
  },
  pressed: {
    opacity: opacities.pressed,
    transform: [{ scale: 0.988 }],
  },
  cardNewBadge: {
    backgroundColor: colors.primary,
    borderRadius: radii.full,
    paddingHorizontal: 9,
    paddingVertical: 3,
    flexShrink: 0,
  },
  cardNewBadgeText: {
    color: colors.textOnPrimary,
    fontFamily: fontFamilies.bold,
    fontSize: 11,
    lineHeight: 13,
  },
});
