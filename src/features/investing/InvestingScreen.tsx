import { ArrowLeft, Star } from '@/components/icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { StableImage } from '@/components/StableImage';
import {
  computeStockHourlyDividendsExact,
  getFinancialPortfolioReport,
  getObservableAssetViewModels,
  getObservableMarketNews,
  getPortfolioAllocation,
  getRealEstateSummary,
  hasAffordableNewProperty,
  toMoneyString,
  type ObservableAssetViewModel,
} from '@/engine';
import { useFinancialMarketUiStore } from '@/stores/useFinancialMarketUiStore';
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

import { FinancialDashboardView } from './components/FinancialDashboardView';
import { MarketAssetListView } from './components/MarketAssetListView';
import { PortfolioView } from './components/PortfolioView';
import { REAL_ESTATE_BANNERS } from './propertyPhotos';

export function InvestingScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const safeTop = useSafeTopInset();

  const [favoritesSearch, setFavoritesSearch] = useState('');

  const topTab = useFinancialMarketUiStore((s) => s.topTab);
  const marketsView = useFinancialMarketUiStore((s) => s.marketsView);
  const portfolioSort = useFinancialMarketUiStore((s) => s.portfolioSort);
  const declineThresholdPct = useFinancialMarketUiStore((s) => s.declineThresholdPct);
  const advancedPortfolioExpanded = useFinancialMarketUiStore((s) => s.advancedPortfolioExpanded);
  const portfolioSortOpen = useFinancialMarketUiStore((s) => s.portfolioSortOpen);
  const landingNewsExpanded = useFinancialMarketUiStore((s) => s.landingNewsExpanded);
  const advancedFiltersOpen = useFinancialMarketUiStore((s) => s.advancedFiltersOpen);

  const setTopTab = useFinancialMarketUiStore((s) => s.setTopTab);
  const setMarketsView = useFinancialMarketUiStore((s) => s.setMarketsView);
  const setPortfolioSort = useFinancialMarketUiStore((s) => s.setPortfolioSort);
  const setDeclineThresholdPct = useFinancialMarketUiStore((s) => s.setDeclineThresholdPct);
  const setAdvancedPortfolioExpanded = useFinancialMarketUiStore(
    (s) => s.setAdvancedPortfolioExpanded,
  );
  const setPortfolioSortOpen = useFinancialMarketUiStore((s) => s.setPortfolioSortOpen);
  const setLandingNewsExpanded = useFinancialMarketUiStore((s) => s.setLandingNewsExpanded);
  const setAdvancedFiltersOpen = useFinancialMarketUiStore((s) => s.setAdvancedFiltersOpen);

  const market = useGameStore((s) => s.gameState.market);
  const stockHoldings = useGameStore((s) => s.gameState.stockHoldings);
  const cryptoHoldings = useGameStore((s) => s.gameState.cryptoHoldings);
  const financialStats = useGameStore((s) => s.gameState.financialStats);
  const balance = useGameStore((s) => s.gameState.profile.balance);
  const lastTickAtMs = useGameStore((s) => s.gameState.lastTickAtMs);
  const ownedProperties = useGameStore((s) => s.gameState.ownedProperties);
  const ownedPropertyHistory = useGameStore((s) => s.gameState.ownedPropertyHistory);
  const toggleWatchlistAsset = useGameStore((s) => s.toggleWatchlistAsset);

  const hasNewProperty = useMemo(
    () => hasAffordableNewProperty(ownedProperties, balance, ownedPropertyHistory),
    [balance, ownedProperties, ownedPropertyHistory],
  );

  // Scoped snapshot avoids recalculating on unrelated business/tap state changes.
  const marketSnapshot = useMemo(() => {
    const base = useGameStore.getState().gameState;
    return {
      ...base,
      market,
      stockHoldings,
      cryptoHoldings,
      financialStats,
      lastTickAtMs,
      profile: { ...base.profile, balance },
    };
  }, [balance, cryptoHoldings, financialStats, lastTickAtMs, market, stockHoldings]);

  const models = useMemo(() => getObservableAssetViewModels(marketSnapshot), [marketSnapshot]);
  const report = useMemo(() => getFinancialPortfolioReport(marketSnapshot), [marketSnapshot]);
  const allocation = useMemo(() => getPortfolioAllocation(marketSnapshot), [marketSnapshot]);
  const hourlyDividendsEstimate = useMemo(
    () => toMoneyString(computeStockHourlyDividendsExact(marketSnapshot)),
    [marketSnapshot],
  );
  const newsItems = useMemo(
    () => getObservableMarketNews(marketSnapshot, { limit: 6 }),
    [marketSnapshot],
  );
  const realEstateSummary = useMemo(
    () => getRealEstateSummary({ ...useGameStore.getState().gameState, ownedProperties }),
    [ownedProperties],
  );

  const watchlistCount = market.watchlist?.length ?? 0;

  const handlePressAsset = useCallback(
    (item: ObservableAssetViewModel) => {
      router.push(
        item.kind === 'stock'
          ? `/investing/stock/${item.assetId}`
          : `/investing/crypto/${item.assetId}`,
      );
    },
    [router],
  );

  const handlePressNewsAsset = useCallback(
    (kind: 'stock' | 'crypto', assetId: string) => {
      router.push(
        kind === 'stock' ? `/investing/stock/${assetId}` : `/investing/crypto/${assetId}`,
      );
    },
    [router],
  );

  const handleOpenStocks = useCallback(
    (filter?: string) => {
      if (filter) {
        router.push({ pathname: '/investing/stocks', params: { filter } });
      } else {
        router.push('/investing/stocks');
      }
    },
    [router],
  );

  const handleOpenCrypto = useCallback(
    (filter?: string) => {
      if (filter) {
        router.push({ pathname: '/investing/crypto', params: { filter } });
      } else {
        router.push('/investing/crypto');
      }
    },
    [router],
  );

  const isFavoritesView = topTab === 'markets' && marketsView === 'favorites';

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
        <View style={styles.titleRow}>
          <Text style={styles.pageTitle}>{t('investing.title')}</Text>
          {topTab === 'markets' ? (
            <Pressable
              onPress={() =>
                setMarketsView(marketsView === 'favorites' ? 'landing' : 'favorites')
              }
              accessibilityRole="button"
              accessibilityState={{ selected: marketsView === 'favorites' }}
              accessibilityLabel={t('investing.watchlist.title')}
              style={({ pressed }) => [
                styles.watchlistHeaderBtn,
                marketsView === 'favorites' && styles.watchlistHeaderBtnActive,
                pressed && styles.pressed,
              ]}
            >
              <Star
                size={15}
                color={
                  watchlistCount > 0 || marketsView === 'favorites'
                    ? colors.gold
                    : colors.textSecondary
                }
                fill={watchlistCount > 0 ? colors.gold : 'transparent'}
              />
              <Text style={styles.watchlistHeaderText}>
                {watchlistCount > 0 ? watchlistCount : t('investing.watchlist.short')}
              </Text>
            </Pressable>
          ) : null}
        </View>

        <View style={styles.tabRow}>
          <Pressable
            onPress={() => setTopTab('markets')}
            accessibilityRole="tab"
            accessibilityState={{ selected: topTab === 'markets' }}
            style={[styles.tabItem, topTab === 'markets' && styles.tabItemActive]}
          >
            <Text
              style={[styles.tabText, topTab === 'markets' && styles.tabTextActive]}
              numberOfLines={1}
            >
              {t('investing.topTabs.markets')}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setTopTab('realEstate')}
            accessibilityRole="tab"
            accessibilityState={{ selected: topTab === 'realEstate' }}
            style={[styles.tabItem, topTab === 'realEstate' && styles.tabItemActive]}
          >
            <View style={styles.tabLabelRow}>
              <Text
                style={[styles.tabText, topTab === 'realEstate' && styles.tabTextActive]}
                numberOfLines={1}
              >
                {t('investing.tabs.realEstate')}
              </Text>
              {hasNewProperty ? <View style={styles.dotBadge} /> : null}
            </View>
          </Pressable>
        </View>
      </View>

      {isFavoritesView ? (
        <View style={styles.flex}>
          <Pressable
            onPress={() => setMarketsView('landing')}
            accessibilityRole="button"
            style={styles.inlineBackBar}
          >
            <ArrowLeft size={18} color={colors.textSecondary} />
            <Text style={styles.inlineBackText}>{t('investing.actions.backToMarkets')}</Text>
            <Text style={styles.inlineBackTitle}>· {t('investing.watchlist.title')}</Text>
          </Pressable>
          <MarketAssetListView
            models={models}
            assetClass="all"
            searchQuery={favoritesSearch}
            onChangeSearchQuery={setFavoritesSearch}
            filter="watchlist"
            onChangeFilter={() => {}}
            sort="default"
            onChangeSort={() => {}}
            declineThresholdPct={declineThresholdPct}
            onChangeDeclineThresholdPct={setDeclineThresholdPct}
            advancedOpen={advancedFiltersOpen}
            onToggleAdvancedOpen={() => setAdvancedFiltersOpen(!advancedFiltersOpen)}
            language={i18n.language}
            onPressAsset={handlePressAsset}
            onToggleWatchlist={toggleWatchlistAsset}
            bottomPadding={spacing.xl + insets.bottom}
            hideFilterControls
          />
        </View>
      ) : (
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: spacing.xl + insets.bottom },
          ]}
          showsVerticalScrollIndicator={false}
        >
          {topTab === 'markets' && marketsView === 'landing' ? (
            <FinancialDashboardView
              models={models}
              report={report}
              hourlyDividendsEstimate={hourlyDividendsEstimate}
              newsItems={newsItems}
              declineThresholdPct={declineThresholdPct}
              language={i18n.language}
              detailsExpanded={advancedPortfolioExpanded}
              onToggleDetails={() => setAdvancedPortfolioExpanded(!advancedPortfolioExpanded)}
              newsExpanded={landingNewsExpanded}
              onToggleNews={() => setLandingNewsExpanded(!landingNewsExpanded)}
              onPressAsset={handlePressAsset}
              onPressNewsAsset={handlePressNewsAsset}
              onToggleWatchlist={toggleWatchlistAsset}
              onOpenStocks={() => handleOpenStocks()}
              onOpenCrypto={() => handleOpenCrypto()}
              onOpenPortfolio={() => setMarketsView('portfolio')}
              onOpenDeepDeclines={() => handleOpenStocks('deep_decline')}
              onOpenBiggestGains={() => handleOpenCrypto('gainers')}
            />
          ) : null}

          {topTab === 'markets' && marketsView === 'portfolio' ? (
            <View>
              <Pressable
                onPress={() => setMarketsView('landing')}
                accessibilityRole="button"
                style={styles.inlineBackBar}
              >
                <ArrowLeft size={18} color={colors.textSecondary} />
                <Text style={styles.inlineBackText}>{t('investing.actions.backToMarkets')}</Text>
                <Text style={styles.inlineBackTitle}>· {t('investing.actions.myPortfolio')}</Text>
              </Pressable>
              <PortfolioView
                models={models}
                report={report}
                allocation={allocation}
                hourlyDividendsEstimate={hourlyDividendsEstimate}
                sort={portfolioSort}
                onChangeSort={setPortfolioSort}
                sortOpen={portfolioSortOpen}
                onToggleSortOpen={() => setPortfolioSortOpen(!portfolioSortOpen)}
                advancedExpanded={advancedPortfolioExpanded}
                onToggleAdvancedExpanded={() =>
                  setAdvancedPortfolioExpanded(!advancedPortfolioExpanded)
                }
                language={i18n.language}
                onPressAsset={handlePressAsset}
                onExploreMarkets={() => handleOpenStocks()}
              />
            </View>
          ) : null}

          {topTab === 'realEstate' ? (
            <View style={styles.realEstateBody}>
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
                  </View>
                </Pressable>
              </View>
            </View>
          ) : null}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  headerBlock: {
    backgroundColor: colors.background,
    borderBottomWidth: borderWidths.hairline,
    borderBottomColor: colors.borderSubtle,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
  },
  pageTitle: { ...typography.h1, color: colors.textPrimary },
  watchlistHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.full,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  watchlistHeaderBtnActive: {
    borderColor: colors.prestigeBorder,
    backgroundColor: colors.goldSoft,
  },
  watchlistHeaderText: {
    ...typography.micro,
    color: colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  tabRow: { flexDirection: 'row', paddingHorizontal: spacing.md },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: spacing.sm,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabItemActive: { borderBottomColor: colors.primaryGlow },
  tabLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tabText: { ...typography.bodyMedium, color: colors.textMuted },
  tabTextActive: { color: colors.textPrimary },
  dotBadge: {
    width: 7,
    height: 7,
    borderRadius: radii.full,
    backgroundColor: colors.primaryGlow,
  },
  inlineBackBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.xs,
  },
  inlineBackText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontFamily: fontFamilies.semibold,
  },
  inlineBackTitle: {
    ...typography.caption,
    color: colors.textMuted,
  },
  scroll: { flex: 1, backgroundColor: colors.background },
  scrollContent: { flexGrow: 1 },
  realEstateBody: { flex: 1 },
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
  rentHeroLabel: { ...typography.secondary, color: colors.textSecondary, marginTop: 4 },
  realEstateCardsWrap: { paddingHorizontal: spacing.lg, marginTop: -22, gap: spacing.md },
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
  myPropHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  propCountPill: {
    backgroundColor: colors.primarySubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.primaryBorder,
    paddingHorizontal: 10,
    paddingVertical: 2,
    borderRadius: radii.full,
  },
  propCountText: { ...typography.caption, color: colors.primaryAccent, fontFamily: fontFamilies.bold },
  realEstateCardTitle: { ...typography.h1, fontSize: 22, color: colors.textPrimary },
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
  pressed: { opacity: opacities.pressed, transform: [{ scale: 0.988 }] },
});
