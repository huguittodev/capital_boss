import { create } from 'zustand';

import type {
  MarketFilterId,
  MarketSortId,
  MarketTimeframeId,
  PortfolioHoldingSortId,
} from '@/engine';

export type InvestingTopTab = 'markets' | 'realEstate';
export type FinancialMarketSegment = 'overview' | 'stocks' | 'crypto' | 'portfolio';
export type MarketsInlineView = 'landing' | 'portfolio' | 'favorites';
export type ChartDisplayMode = 'line' | 'candles';
export type DeclineThresholdOption = 15 | 25 | 40;

interface FinancialMarketUiState {
  readonly topTab: InvestingTopTab;
  readonly marketsView: MarketsInlineView;
  readonly marketSegment: FinancialMarketSegment;
  readonly searchQuery: string;
  readonly stocksFilter: MarketFilterId;
  readonly stocksSort: MarketSortId;
  readonly cryptoFilter: MarketFilterId;
  readonly cryptoSort: MarketSortId;
  readonly portfolioSort: PortfolioHoldingSortId;
  readonly declineThresholdPct: DeclineThresholdOption;
  readonly preferredChartMode: ChartDisplayMode;
  readonly preferredChartRange: MarketTimeframeId;

  // Ephemeral progressive disclosure flags (always default collapsed for casual clarity)
  readonly advancedFiltersOpen: boolean;
  readonly advancedDetailsExpanded: boolean;
  readonly advancedPortfolioExpanded: boolean;
  readonly chartSettingsOpen: boolean;
  readonly portfolioSortOpen: boolean;
  readonly landingNewsExpanded: boolean;

  readonly setTopTab: (tab: InvestingTopTab) => void;
  readonly setMarketsView: (view: MarketsInlineView) => void;
  readonly setMarketSegment: (segment: FinancialMarketSegment) => void;
  readonly setSearchQuery: (query: string) => void;
  readonly setStocksFilter: (filter: MarketFilterId) => void;
  readonly setStocksSort: (sort: MarketSortId) => void;
  readonly setCryptoFilter: (filter: MarketFilterId) => void;
  readonly setCryptoSort: (sort: MarketSortId) => void;
  readonly setPortfolioSort: (sort: PortfolioHoldingSortId) => void;
  readonly setDeclineThresholdPct: (threshold: DeclineThresholdOption) => void;
  readonly setPreferredChartMode: (mode: ChartDisplayMode) => void;
  readonly setPreferredChartRange: (range: MarketTimeframeId) => void;
  readonly setAdvancedFiltersOpen: (open: boolean) => void;
  readonly setAdvancedDetailsExpanded: (expanded: boolean) => void;
  readonly setAdvancedPortfolioExpanded: (expanded: boolean) => void;
  readonly setChartSettingsOpen: (open: boolean) => void;
  readonly setPortfolioSortOpen: (open: boolean) => void;
  readonly setLandingNewsExpanded: (expanded: boolean) => void;
  readonly openDiscoveryView: (
    segment: 'stocks' | 'crypto',
    filter: MarketFilterId,
    sort?: MarketSortId,
  ) => void;
}

/**
 * Ephemeral, non-persisted UI state store for the financial market interface.
 * Defaults strictly to the simplified casual experience while preserving advanced
 * disclosures within the current session once explicitly opened.
 */
export const useFinancialMarketUiStore = create<FinancialMarketUiState>((set) => ({
  topTab: 'markets',
  marketsView: 'landing',
  marketSegment: 'overview',
  searchQuery: '',
  stocksFilter: 'all',
  stocksSort: 'default',
  cryptoFilter: 'all',
  cryptoSort: 'default',
  portfolioSort: 'value_desc',
  declineThresholdPct: 25,
  preferredChartMode: 'line',
  preferredChartRange: '1h',

  advancedFiltersOpen: false,
  advancedDetailsExpanded: false,
  advancedPortfolioExpanded: false,
  chartSettingsOpen: false,
  portfolioSortOpen: false,
  landingNewsExpanded: false,

  setTopTab: (topTab) => set({ topTab }),
  setMarketsView: (marketsView) =>
    set({
      marketsView,
      marketSegment: marketsView === 'portfolio' ? 'portfolio' : 'overview',
    }),
  setMarketSegment: (marketSegment) =>
    set({
      marketSegment,
      marketsView: marketSegment === 'portfolio' ? 'portfolio' : 'landing',
    }),
  setSearchQuery: (searchQuery) => set({ searchQuery }),
  setStocksFilter: (stocksFilter) => set({ stocksFilter }),
  setStocksSort: (stocksSort) => set({ stocksSort }),
  setCryptoFilter: (cryptoFilter) => set({ cryptoFilter }),
  setCryptoSort: (cryptoSort) => set({ cryptoSort }),
  setPortfolioSort: (portfolioSort) => set({ portfolioSort }),
  setDeclineThresholdPct: (declineThresholdPct) => set({ declineThresholdPct }),
  setPreferredChartMode: (preferredChartMode) => set({ preferredChartMode }),
  setPreferredChartRange: (preferredChartRange) => set({ preferredChartRange }),
  setAdvancedFiltersOpen: (advancedFiltersOpen) => set({ advancedFiltersOpen }),
  setAdvancedDetailsExpanded: (advancedDetailsExpanded) => set({ advancedDetailsExpanded }),
  setAdvancedPortfolioExpanded: (advancedPortfolioExpanded) => set({ advancedPortfolioExpanded }),
  setChartSettingsOpen: (chartSettingsOpen) => set({ chartSettingsOpen }),
  setPortfolioSortOpen: (portfolioSortOpen) => set({ portfolioSortOpen }),
  setLandingNewsExpanded: (landingNewsExpanded) => set({ landingNewsExpanded }),
  openDiscoveryView: (segment, filter, sort = 'default') =>
    set((state) => ({
      topTab: 'markets',
      marketsView: 'landing',
      marketSegment: segment,
      searchQuery: '',
      ...(segment === 'stocks'
        ? { stocksFilter: filter, stocksSort: sort }
        : { cryptoFilter: filter, cryptoSort: sort }),
      declineThresholdPct: state.declineThresholdPct,
    })),
}));
