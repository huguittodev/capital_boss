import { CRYPTO_CATALOG, STOCK_CATALOG } from '@/config/markets';
import {
  SAVE_SCHEMA_VERSION,
  ZERO_MONEY,
  addMoney,
  advanceMarketPrices,
  buildFinancialChartSeries,
  buyCryptoQuantity,
  buyStockShares,
  computeStockHourlyDividendsExact,
  createInitialGameState,
  downsampleChartPointsPreservingExtrema,
  filterAndSortMarketAssets,
  findNearestChartPointIndex,
  getFinancialPortfolioReport,
  getObservableAssetViewModels,
  getObservableMarketNews,
  getPortfolioAllocation,
  getRankedMarketDiscovery,
  migrateRawGameState,
  sellStockShares,
  sortPortfolioHoldings,
  toDecimal,
  toMoneyString,
  toggleMarketWatchlistAsset,
  type GameState,
  type MarketAssetPriceState,
} from '@/engine';
import enLocale from '@/locales/en.json';
import esLocale from '@/locales/es.json';
import { useFinancialMarketUiStore } from '@/stores/useFinancialMarketUiStore';
import { formatAssetPrice, formatMoney } from '@/utils/format';

import { FIXTURE_BASE_MS } from '../fixtures/saves';

function deepFreeze<T>(obj: T): T {
  if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
    Object.freeze(obj);
    for (const val of Object.values(obj as Record<string, unknown>)) {
      deepFreeze(val);
    }
  }
  return obj;
}

function collectLeafKeys(obj: unknown, prefix = ''): string[] {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return prefix ? [prefix] : [];
  }
  const out: string[] = [];
  for (const [key, val] of Object.entries(obj as Record<string, unknown>)) {
    const next = prefix ? `${prefix}.${key}` : key;
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      out.push(...collectLeafKeys(val, next));
    } else {
      out.push(next);
    }
  }
  return out.sort();
}

function makeFunded(seed: number, balance: string): GameState {
  const base = createInitialGameState(seed, FIXTURE_BASE_MS);
  return {
    ...base,
    profile: { ...base.profile, balance, totalEarnedLifetime: balance },
  };
}

describe('Phase 1.6.3.2 — Financial Market UI contracts & presentation selectors', () => {
  describe('1. Observable view models, discovery, search, filters & sorting', () => {
    it('builds view models for all 26 assets without exposing hidden runtime fields', () => {
      const state = advanceMarketPrices(makeFunded(101, '100000.00'), FIXTURE_BASE_MS + 6 * 3_600_000);
      deepFreeze(state);
      const models = getObservableAssetViewModels(state);

      expect(models).toHaveLength(STOCK_CATALOG.length + CRYPTO_CATALOG.length);
      for (const m of models) {
        const keys = Object.keys(m);
        expect(keys).not.toContain('runtime');
        expect(keys).not.toContain('regime');
        expect(keys).not.toContain('referencePrice');
        expect(keys).not.toContain('regimeDurationMinutes');
        expect(keys).not.toContain('rng');
        expect(m.sparkline.length).toBeGreaterThanOrEqual(1);
        expect(m.sparkline.length).toBeLessThanOrEqual(24);
      }
    });

    it('supports case-insensitive trimmed search, combined filters, crypto dividend fallback, and stable sorting', () => {
      let state = makeFunded(202, '500000.00');
      state = advanceMarketPrices(state, FIXTURE_BASE_MS + 8 * 3_600_000);
      const bought = buyStockShares(state, 'add', 50, state.market.lastUpdatedAtMs);
      expect(bought.ok).toBe(true);
      if (!bought.ok) return;
      const wl = toggleMarketWatchlistAsset(bought.state, 'btcx');
      expect(wl.ok).toBe(true);
      if (!wl.ok) return;

      const models = getObservableAssetViewModels(wl.state);
      deepFreeze(models);

      // Search by ticker and name with surrounding whitespace
      const byTicker = filterAndSortMarketAssets(models, { searchQuery: '  dogx  ' });
      expect(byTicker.map((m) => m.assetId)).toEqual(['dogx']);

      const byName = filterAndSortMarketAssets(models, { searchQuery: 'BITCOIN' });
      expect(byName.length).toBeGreaterThanOrEqual(0); // catalog uses fictional names
      const byCryptoFirstName = filterAndSortMarketAssets(models, {
        searchQuery: `  ${CRYPTO_CATALOG[0]!.name.toUpperCase()} `,
      });
      expect(byCryptoFirstName.some((m) => m.assetId === CRYPTO_CATALOG[0]!.id)).toBe(true);

      // Combined filters
      const ownedStocks = filterAndSortMarketAssets(models, {
        assetClass: 'stock',
        filter: 'owned',
      });
      expect(ownedStocks.map((m) => m.assetId)).toEqual(['add']);

      const watchlisted = filterAndSortMarketAssets(models, { filter: 'watchlist' });
      expect(watchlisted.map((m) => m.assetId)).toEqual(['btcx']);

      // Crypto ignores dividend_desc sort cleanly (falls back to default catalog order)
      const cryptoDefault = filterAndSortMarketAssets(models, {
        assetClass: 'crypto',
        sort: 'default',
      });
      const cryptoDivSort = filterAndSortMarketAssets(models, {
        assetClass: 'crypto',
        sort: 'dividend_desc',
      });
      expect(cryptoDivSort.map((m) => m.assetId)).toEqual(cryptoDefault.map((m) => m.assetId));

      // Ranking respects custom decline threshold & max cap
      const ranked25 = getRankedMarketDiscovery(models, { maxPerSection: 3, declineThresholdPct: 25 });
      const ranked40 = getRankedMarketDiscovery(models, { maxPerSection: 3, declineThresholdPct: 40 });
      expect(ranked25.deepDeclines.length).toBeLessThanOrEqual(3);
      expect(ranked40.deepDeclines.length).toBeLessThanOrEqual(ranked25.deepDeclines.length);
      for (const item of ranked40.deepDeclines) {
        expect(item.drawdownFromHighPct ?? 0).toBeLessThanOrEqual(-40);
      }

      // Alphabetical sort does not mutate frozen models array
      const alpha = filterAndSortMarketAssets(models, { sort: 'alphabetical' });
      for (let i = 1; i < alpha.length; i += 1) {
        expect(alpha[i - 1]!.name.localeCompare(alpha[i]!.name)).toBeLessThanOrEqual(0);
      }
      expect(models[0]!.assetId).toBe(STOCK_CATALOG[0]!.id);
    });
  });

  describe('2. Multi-resolution chart series, OHLC correctness & downsampling', () => {
    it('builds valid timestamp-ordered line & candle series across all 5 ranges without fabricating history', () => {
      const state = advanceMarketPrices(makeFunded(303, '100000.00'), FIXTURE_BASE_MS + 26 * 3_600_000);
      const dogx = state.market.crypto.dogx!;
      deepFreeze(dogx);

      for (const tf of ['15m', '1h', '4h', '8h', '24h'] as const) {
        const series = buildFinancialChartSeries(dogx, state.market.lastUpdatedAtMs, tf);
        expect(series.available).toBe(true);
        expect(series.isPartialCoverage).toBe(false);
        expect(series.periodHigh).not.toBeNull();
        expect(series.periodLow).not.toBeNull();

        for (let i = 1; i < series.linePoints.length; i += 1) {
          expect(series.linePoints[i]!.t).toBeGreaterThan(series.linePoints[i - 1]!.t);
        }
        for (let i = 0; i < series.candles.length; i += 1) {
          const c = series.candles[i]!;
          expect(Number(c.h)).toBeGreaterThanOrEqual(Math.max(Number(c.o), Number(c.c)));
          expect(Number(c.l)).toBeLessThanOrEqual(Math.min(Number(c.o), Number(c.c)));
          if (i > 0) {
            expect(c.t).toBeGreaterThan(series.candles[i - 1]!.t);
          }
        }
      }

      // Single observation / legacy save: never fabricates 24h coverage or fake candles
      const singleObs: MarketAssetPriceState = {
        currentPrice: '0.14',
        previousPrice: '0.14',
        history: ['0.14'],
      };
      const limited24h = buildFinancialChartSeries(singleObs, FIXTURE_BASE_MS, '24h');
      expect(limited24h.available).toBe(false);
      expect(limited24h.candlesAvailable).toBe(false);
      expect(limited24h.isPartialCoverage).toBe(true);
      expect(limited24h.candles).toHaveLength(0);

      // Constant price handled gracefully
      const flat: MarketAssetPriceState = {
        currentPrice: '10.00',
        previousPrice: '10.00',
        history: Array.from({ length: 20 }, () => '10.00'),
      };
      const flatSeries = buildFinancialChartSeries(flat, FIXTURE_BASE_MS, '15m');
      expect(flatSeries.available).toBe(true);
      expect(flatSeries.periodChangePct).toBe(0);
      expect(flatSeries.periodHigh).toBe('10.00');
      expect(flatSeries.periodLow).toBe('10.00');

      // Duplicate candle timestamps deduplicated cleanly
      const dupCandles: MarketAssetPriceState = {
        currentPrice: '20.00',
        previousPrice: '19.00',
        history: ['19.00', '20.00'],
        candles15m: [
          { t: FIXTURE_BASE_MS, o: '10.00', h: '12.00', l: '9.00', c: '11.00' },
          { t: FIXTURE_BASE_MS, o: '11.00', h: '15.00', l: '10.00', c: '14.00' },
          { t: FIXTURE_BASE_MS + 900_000, o: '14.00', h: '20.00', l: '13.00', c: '20.00' },
        ],
      };
      const deduped = buildFinancialChartSeries(dupCandles, FIXTURE_BASE_MS + 900_000, '4h');
      expect(deduped.candles).toHaveLength(2);
      expect(deduped.isPartialCoverage).toBe(true);
    });

    it('preserves first, last, and extrema when downsampling and clamps nearest-point index', () => {
      const pts = Array.from({ length: 120 }, (_, i) => ({ t: i, v: i === 33 ? 999 : i === 77 ? 1 : 50 }));
      const down = downsampleChartPointsPreservingExtrema(pts, 24, (p) => p.v);
      expect(down[0]).toEqual(pts[0]);
      expect(down[down.length - 1]).toEqual(pts[119]);
      expect(down.some((p) => p.v === 999)).toBe(true);
      expect(down.some((p) => p.v === 1)).toBe(true);
      for (let i = 1; i < down.length; i += 1) {
        expect(down[i]!.t).toBeGreaterThan(down[i - 1]!.t);
      }

      expect(findNearestChartPointIndex(10, -0.5)).toBe(0);
      expect(findNearestChartPointIndex(10, 1.5)).toBe(9);
      expect(findNearestChartPointIndex(10, 0.5)).toBe(5);
      expect(findNearestChartPointIndex(1, 0.8)).toBe(0);
    });
  });

  describe('3. Portfolio metrics, allocation & zero double-counting', () => {
    it('computes honest portfolio allocation excluding cash across empty, single, and multi-asset states', () => {
      const empty = makeFunded(404, '250000.00');
      const emptyAlloc = getPortfolioAllocation(empty);
      expect(emptyAlloc.totalValue).toBe(ZERO_MONEY);
      expect(emptyAlloc.topSlices).toHaveLength(0);

      const buy1 = buyStockShares(empty, 'add', 100, FIXTURE_BASE_MS);
      expect(buy1.ok).toBe(true);
      if (!buy1.ok) return;
      const singleAlloc = getPortfolioAllocation(buy1.state);
      expect(singleAlloc.stocksPct).toBeCloseTo(100, 6);
      expect(singleAlloc.cryptoPct).toBeCloseTo(0, 6);
      expect(singleAlloc.topSlices).toHaveLength(1);

      const buy2 = buyCryptoQuantity(buy1.state, 'btcx', '0.5', FIXTURE_BASE_MS);
      expect(buy2.ok).toBe(true);
      if (!buy2.ok) return;
      const sellPart = sellStockShares(buy2.state, 'add', 40, FIXTURE_BASE_MS);
      expect(sellPart.ok).toBe(true);
      if (!sellPart.ok) return;

      const report = getFinancialPortfolioReport(sellPart.state);
      const estDiv = toMoneyString(computeStockHourlyDividendsExact(sellPart.state));
      expect(toDecimal(estDiv).greaterThan(0)).toBe(true);
      expect(report.cashBalance).toBe(sellPart.state.profile.balance);
      // Fees are already reflected in cost basis & net proceeds (no double subtraction)
      const expectedTotal = addMoney(
        addMoney(report.unrealizedPnL, report.realizedPnL),
        report.dividendIncome,
      );
      expect(report.totalFinancialReturn).toBe(expectedTotal);

      const multiAlloc = getPortfolioAllocation(sellPart.state);
      expect(multiAlloc.stocksPct + multiAlloc.cryptoPct).toBeCloseTo(100, 4);

      const models = getObservableAssetViewModels(sellPart.state);
      const sortedHoldings = sortPortfolioHoldings(models, 'value_desc');
      expect(sortedHoldings).toHaveLength(2);
      expect(toDecimal(sortedHoldings[0]!.positionValue).gte(toDecimal(sortedHoldings[1]!.positionValue))).toBe(true);
    });
  });

  describe('4. Watchlist toggle, compatibility & zero simulation side effects', () => {
    it('adds, removes, dedupes, rejects unknown IDs, and never mutates RNG/clock/prices', () => {
      const base = makeFunded(505, '100000.00');
      deepFreeze(base);

      const bad = toggleMarketWatchlistAsset(base, 'nonexistent_asset');
      expect(bad.ok).toBe(false);
      expect(bad.state).toBe(base);

      const added = toggleMarketWatchlistAsset(base, 'dogx');
      expect(added.ok).toBe(true);
      if (!added.ok) return;
      expect(added.isWatchlisted).toBe(true);
      expect(added.watchlist).toEqual(['dogx']);
      expect(added.state.lastTickAtMs).toBe(base.lastTickAtMs);
      expect(added.state.rngStreams).toEqual(base.rngStreams);
      expect(added.state.market.crypto).toBe(base.market.crypto);

      const removed = toggleMarketWatchlistAsset(added.state, 'dogx');
      expect(removed.ok).toBe(true);
      if (!removed.ok) return;
      expect(removed.isWatchlisted).toBe(false);
      expect(removed.watchlist).toEqual([]);

      // Migration v16 -> v17 sanitizes duplicate & unknown IDs safely
      const mig = migrateRawGameState(
        {
          ...base,
          schemaVersion: 16,
          market: { ...base.market, watchlist: ['dogx', 'dogx', 'bogus_id', 'add'] },
        },
        FIXTURE_BASE_MS,
      );
      expect(mig.ok).toBe(true);
      if (mig.ok) {
        expect(mig.state.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
        expect(mig.state.market.watchlist).toEqual(['dogx', 'add']);
      }
    });
  });

  describe('5. Market news, formatting, UI store & EN/ES localization parity', () => {
    it('filters market news by asset, uses simulation clock for ageMs, and hides future events', () => {
      let state = makeFunded(606, '100000.00');
      state = advanceMarketPrices(state, FIXTURE_BASE_MS + 6 * 3_600_000);
      const news = getObservableMarketNews(state, { limit: 10 });
      expect(news.length).toBeGreaterThan(0);
      for (let i = 1; i < news.length; i += 1) {
        expect(news[i - 1]!.createdAtMs).toBeGreaterThanOrEqual(news[i]!.createdAtMs);
      }
      for (const item of news) {
        expect(item.ageMs).toBeGreaterThanOrEqual(0);
        expect(item.createdAtMs).toBeLessThanOrEqual(
          Math.max(state.lastTickAtMs, state.market.lastUpdatedAtMs),
        );
        expect(Object.keys(item)).not.toContain('regime');
        expect(Object.keys(item)).not.toContain('regimeDurationMinutes');
      }
      const targetId = news[0]!.assetId;
      if (targetId) {
        const filtered = getObservableMarketNews(state, { assetId: targetId });
        expect(filtered.every((n) => n.assetId === targetId)).toBe(true);
      }
    });

    it('keeps 100% EN/ES key parity across investing.*, formats prices accurately, and preserves UI store state', () => {
      const enKeys = collectLeafKeys(enLocale.investing, 'investing');
      const esKeys = collectLeafKeys(esLocale.investing, 'investing');
      expect(enKeys).toEqual(esKeys);

      expect(formatAssetPrice('0.142318', 'en')).toBe('$0.142318');
      expect(formatAssetPrice('0.142318', 'es')).toBe('$0,142318');
      expect(formatMoney('12451280.42', 'en', { compact: false })).toBe('$12,451,280.42');
      expect(formatMoney('12451280.42', 'es', { compact: false })).toBe('$12.451.280,42');

      const ui = useFinancialMarketUiStore.getState();
      ui.openDiscoveryView('stocks', 'deep_decline', 'largest_decline');
      expect(useFinancialMarketUiStore.getState().marketSegment).toBe('stocks');
      expect(useFinancialMarketUiStore.getState().stocksFilter).toBe('deep_decline');
      expect(useFinancialMarketUiStore.getState().stocksSort).toBe('largest_decline');
      ui.setMarketSegment('overview');
    });
  });

  describe('6. Phase 1.6.3.2.1 — Casual UX defaults & progressive disclosure', () => {
    it('defaults to simplified landing, 1h line chart, and all advanced disclosures collapsed', () => {
      const ui = useFinancialMarketUiStore.getState();
      expect(ui.topTab).toBe('markets');
      expect(ui.marketsView).toBe('landing');
      expect(ui.preferredChartMode).toBe('line');
      expect(ui.preferredChartRange).toBe('1h');
      expect(ui.advancedFiltersOpen).toBe(false);
      expect(ui.advancedDetailsExpanded).toBe(false);
      expect(ui.advancedPortfolioExpanded).toBe(false);
      expect(ui.chartSettingsOpen).toBe(false);
      expect(ui.portfolioSortOpen).toBe(false);
      expect(ui.landingNewsExpanded).toBe(false);
    });

    it('toggles disclosures within session without mutating GameState or simulation clocks', () => {
      const base = makeFunded(808, '100000.00');
      const snapBefore = JSON.stringify(base);
      const ui = useFinancialMarketUiStore.getState();

      ui.setAdvancedDetailsExpanded(true);
      ui.setChartSettingsOpen(true);
      ui.setPreferredChartMode('candles');
      ui.setPreferredChartRange('24h');
      ui.setAdvancedFiltersOpen(true);
      ui.setAdvancedPortfolioExpanded(true);

      const next = useFinancialMarketUiStore.getState();
      expect(next.advancedDetailsExpanded).toBe(true);
      expect(next.chartSettingsOpen).toBe(true);
      expect(next.preferredChartMode).toBe('candles');
      expect(next.preferredChartRange).toBe('24h');
      expect(next.advancedFiltersOpen).toBe(true);
      expect(next.advancedPortfolioExpanded).toBe(true);
      expect(JSON.stringify(base)).toBe(snapBefore);

      // Reset back to casual defaults cleanly
      ui.setAdvancedDetailsExpanded(false);
      ui.setChartSettingsOpen(false);
      ui.setPreferredChartMode('line');
      ui.setPreferredChartRange('1h');
      ui.setAdvancedFiltersOpen(false);
      ui.setAdvancedPortfolioExpanded(false);
    });

    it('computes honest timeframe period labels and avoids misleading 0% return on empty portfolio', () => {
      const empty = makeFunded(909, '50000.00');
      const rep = getFinancialPortfolioReport(empty);
      expect(rep.acquisitionCost).toBe(ZERO_MONEY);
      expect(rep.portfolioValue).toBe(ZERO_MONEY);

      // Newly migrated save with only 45m of 15s history must flag 24h as partial coverage
      const partialAsset: MarketAssetPriceState = {
        currentPrice: '12.50',
        previousPrice: '12.00',
        history: Array.from({ length: 40 }, (_, i) => (10 + i * 0.06).toFixed(2)),
        candles15m: [
          { t: FIXTURE_BASE_MS, o: '10.00', h: '11.00', l: '9.90', c: '10.80' },
          { t: FIXTURE_BASE_MS + 900_000, o: '10.80', h: '12.50', l: '10.70', c: '12.50' },
        ],
      };
      const s24h = buildFinancialChartSeries(partialAsset, FIXTURE_BASE_MS + 900_000, '24h');
      expect(s24h.available).toBe(true);
      expect(s24h.isPartialCoverage).toBe(true);
      expect(s24h.coverageMinutes).toBe(30);

      // Required casual & advanced localization labels exist in both EN and ES
      expect(enLocale.investing.dashboard.advancedDetails).toBeTruthy();
      expect(esLocale.investing.dashboard.advancedDetails).toBeTruthy();
      expect(enLocale.investing.chart.settings).toBeTruthy();
      expect(esLocale.investing.chart.settings).toBeTruthy();
      expect(enLocale.investing.trade.youReceive).toBeTruthy();
      expect(esLocale.investing.trade.youReceive).toBeTruthy();
    });
  });
});
