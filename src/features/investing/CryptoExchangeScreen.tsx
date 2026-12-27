import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { PageHeader } from '@/components/PageHeader';
import { ScreenContainer } from '@/components/ScreenContainer';
import {
  getObservableAssetViewModels,
  type MarketFilterId,
  type MarketSortId,
  type ObservableAssetViewModel,
} from '@/engine';
import { useFinancialMarketUiStore } from '@/stores/useFinancialMarketUiStore';
import { useGameStore } from '@/stores/useGameStore';
import { spacing } from '@/theme';

import { MarketAssetListView } from './components/MarketAssetListView';

function resolveInitialParams(filter?: string): { filter: MarketFilterId; sort: MarketSortId } {
  switch (filter) {
    case 'owned':
      return { filter: 'owned', sort: 'portfolio_value_desc' };
    case 'watchlist':
      return { filter: 'watchlist', sort: 'default' };
    case 'deep_decline':
      return { filter: 'deep_decline', sort: 'largest_decline' };
    case 'gainers':
      return { filter: 'all', sort: 'largest_gain' };
    default:
      return { filter: 'all', sort: 'default' };
  }
}

export function CryptoExchangeScreen() {
  const { filter: filterParam } = useLocalSearchParams<{ filter?: string }>();
  const { t, i18n } = useTranslation();
  const router = useRouter();

  const gameState = useGameStore((s) => s.gameState);
  const toggleWatchlistAsset = useGameStore((s) => s.toggleWatchlistAsset);

  const searchQuery = useFinancialMarketUiStore((s) => s.searchQuery);
  const cryptoFilter = useFinancialMarketUiStore((s) => s.cryptoFilter);
  const cryptoSort = useFinancialMarketUiStore((s) => s.cryptoSort);
  const declineThresholdPct = useFinancialMarketUiStore((s) => s.declineThresholdPct);
  const advancedFiltersOpen = useFinancialMarketUiStore((s) => s.advancedFiltersOpen);
  const setSearchQuery = useFinancialMarketUiStore((s) => s.setSearchQuery);
  const setCryptoFilter = useFinancialMarketUiStore((s) => s.setCryptoFilter);
  const setCryptoSort = useFinancialMarketUiStore((s) => s.setCryptoSort);
  const setDeclineThresholdPct = useFinancialMarketUiStore((s) => s.setDeclineThresholdPct);
  const setAdvancedFiltersOpen = useFinancialMarketUiStore((s) => s.setAdvancedFiltersOpen);

  useEffect(() => {
    if (filterParam) {
      const resolved = resolveInitialParams(filterParam);
      setCryptoFilter(resolved.filter);
      setCryptoSort(resolved.sort);
    }
  }, [filterParam, setCryptoFilter, setCryptoSort]);

  const models = useMemo(() => getObservableAssetViewModels(gameState), [gameState]);

  const handlePressAsset = useCallback(
    (item: ObservableAssetViewModel) => {
      router.push(`/investing/crypto/${item.assetId}`);
    },
    [router],
  );

  return (
    <ScreenContainer scrollable={false} noPadding>
      <View style={styles.topHeader}>
        <PageHeader title={t('investing.cryptoExchange')} />
      </View>

      <MarketAssetListView
        models={models}
        assetClass="crypto"
        searchQuery={searchQuery}
        onChangeSearchQuery={setSearchQuery}
        filter={cryptoFilter}
        onChangeFilter={setCryptoFilter}
        sort={cryptoSort}
        onChangeSort={setCryptoSort}
        declineThresholdPct={declineThresholdPct}
        onChangeDeclineThresholdPct={setDeclineThresholdPct}
        advancedOpen={advancedFiltersOpen}
        onToggleAdvancedOpen={() => setAdvancedFiltersOpen(!advancedFiltersOpen)}
        language={i18n.language}
        onPressAsset={handlePressAsset}
        onToggleWatchlist={toggleWatchlistAsset}
        bottomPadding={76}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  topHeader: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
  },
});
