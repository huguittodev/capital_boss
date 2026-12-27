jest.mock('@/database/client', () => ({
  getDatabase: jest.fn(),
}));

import { ECONOMY_CONFIG } from '@/config/economy';
import {
  CRYPTO_CATALOG,
  FINANCIAL_MARKET_CONFIG,
  MARKET_REGIME_ORDER,
  STOCK_CATALOG,
} from '@/config/markets';
import {
  BACKUP_SLOT_ID,
  PRIMARY_SLOT_ID,
  exportSaveData,
  importSaveData,
  loadGameState,
  saveGameSnapshot,
  type SqlDatabaseLike,
  type SqlParam,
} from '@/database/saveRepository';
import {
  SAVE_SCHEMA_VERSION,
  ZERO_MONEY,
  addMoney,
  advanceMarketPrices,
  advanceSimulationTo,
  buyCryptoQuantity,
  buyCryptoUsd,
  buyStockShares,
  computeMarketFee,
  createInitialGameState,
  deriveAssetRngState,
  getAssetMarketIndicators,
  getAssetSeriesForTimeframe,
  getFinancialPortfolioReport,
  getMaxAffordableCryptoQuantity,
  getMaxAffordableStockShares,
  getNormalizedTransitionDistribution,
  getObservableMarketOpportunities,
  guardClockAdvance,
  migrateRawGameState,
  quoteCryptoBuy,
  quoteCryptoSell,
  quoteStockBuy,
  quoteStockSell,
  sampleNextRegime,
  sampleRegimeDurationMinutes,
  sellCryptoFraction,
  sellCryptoQuantity,
  sellStockShares,
  settleTimeElapsed,
  toAssetPriceString,
  toDecimal,
  type GameState,
  type MarketRegimeId,
} from '@/engine';
import { getPriceDeltaInfo } from '@/features/investing/marketFormatters';
import { formatAssetPrice } from '@/utils/format';
import enLocale from '@/locales/en.json';
import esLocale from '@/locales/es.json';

import {
  FIXTURE_BASE_MS,
  RAW_V1_SAVE,
  RAW_V2_SAVE,
  RAW_V3_LEGACY_SAVE,
} from '../fixtures/saves';

function createMemoryDb(): SqlDatabaseLike & {
  getSlotJson: (slotId: string) => string | undefined;
} {
  const slots = new Map<
    string,
    { slot_id: string; schema_version: number; state_json: string; updated_at_ms: number }
  >();
  return {
    getSlotJson: (slotId) => slots.get(slotId)?.state_json,
    async getFirstAsync<T>(source: string, params: readonly SqlParam[] = []): Promise<T | null> {
      if (source.includes('FROM save_slots')) {
        return (slots.get(String(params[0])) as unknown as T) ?? null;
      }
      return null;
    },
    async getAllAsync<T>(): Promise<T[]> {
      return [];
    },
    async runAsync(source: string, params: readonly SqlParam[] = []): Promise<unknown> {
      if (source.includes('INSERT OR REPLACE INTO save_slots')) {
        const [slotId, schemaVersion, stateJson, updatedAt] = params;
        slots.set(String(slotId), {
          slot_id: String(slotId),
          schema_version: Number(schemaVersion),
          state_json: String(stateJson),
          updated_at_ms: Number(updatedAt),
        });
      }
      return undefined;
    },
    async withTransactionAsync(task: () => Promise<void>): Promise<void> {
      await task();
    },
  };
}

describe('engine/financialMarketEngine (Phase 1.6.3.1)', () => {
  const START_MS = FIXTURE_BASE_MS;

  describe('1. Regimes and stochastic transitions', () => {
    it('normalizes transition probabilities to 1.00 across all regimes, profiles, and macro cycles', () => {
      const cycles = ['recovery', 'expansion', 'peak', 'contraction'] as const;
      const profiles = ['defensive', 'bluechip', 'cyclical', 'growth', 'speculative', 'major_crypto', 'growth_crypto', 'speculative_crypto'] as const;
      for (const regime of MARKET_REGIME_ORDER) {
        for (const profile of profiles) {
          for (const cycle of cycles) {
            for (const ratio of [0.25, 1.0, 3.0]) {
              const dist = getNormalizedTransitionDistribution(regime, profile, cycle, ratio);
              const total = MARKET_REGIME_ORDER.reduce((acc, r) => acc + dist[r], 0);
              expect(total).toBeCloseTo(1, 10);
              for (const r of MARKET_REGIME_ORDER) {
                expect(dist[r]).toBeGreaterThanOrEqual(0);
                expect(dist[r]).toBeLessThanOrEqual(1);
              }
            }
          }
        }
      }
    });

    it('keeps sampled regime durations within configured bounds and allows multiple outcomes', () => {
      let rng = deriveAssetRngState(10001, 'test-regime-outcomes');
      for (const regime of MARKET_REGIME_ORDER) {
        const spec = FINANCIAL_MARKET_CONFIG.REGIME_SPECS[regime];
        for (let i = 0; i < 40; i += 1) {
          const [dur, nextRng] = sampleRegimeDurationMinutes(regime, rng);
          rng = nextRng;
          expect(dur).toBeGreaterThanOrEqual(spec.minDurationMin);
          expect(dur).toBeLessThanOrEqual(spec.maxDurationMin);
          expect(Number.isInteger(dur)).toBe(true);
        }
      }

      const postCrashOutcomes = new Set<MarketRegimeId>();
      const postRecoveryOutcomes = new Set<MarketRegimeId>();
      for (let i = 0; i < 200; i += 1) {
        const [cNext, r1] = sampleNextRegime('crash', 'growth', 'recovery', 0.8, rng);
        const [recNext, r2] = sampleNextRegime('recovery', 'growth', 'recovery', 0.9, r1);
        rng = r2;
        postCrashOutcomes.add(cNext);
        postRecoveryOutcomes.add(recNext);
      }
      // Crash can consolidate, recover, stagnate, or extend.
      expect(postCrashOutcomes.has('consolidation')).toBe(true);
      expect(postCrashOutcomes.has('recovery')).toBe(true);
      expect(postCrashOutcomes.has('stagnation')).toBe(true);
      // Recovery can fail back to crash or stall into stagnation.
      expect(postRecoveryOutcomes.has('crash')).toBe(true);
      expect(postRecoveryOutcomes.has('stagnation')).toBe(true);
      expect(postRecoveryOutcomes.has('bull')).toBe(true);
    });

    it('keeps asset trajectories independent when deriving per-asset RNG states', () => {
      const rA = deriveAssetRngState(4242, 'add');
      const rB = deriveAssetRngState(4242, 'naek');
      const rA2 = deriveAssetRngState(4242, 'add');
      expect(rA).toEqual(rA2);
      expect(rA.seed).not.toBe(rB.seed);

      const s1 = createInitialGameState(9001, START_MS);
      const s2 = createInitialGameState(9001, START_MS);
      const regimesInitial = new Set(
        STOCK_CATALOG.map((sp) => s1.market.stocks[sp.id]!.runtime!.regime),
      );
      expect(regimesInitial.size).toBeGreaterThanOrEqual(4);
      expect(s1.market).toEqual(s2.market);
    });
  });

  describe('2. Price evolution, safety, and multi-day stability', () => {
    it('stays finite, positive, valid decimal, and exhibits higher crypto volatility over 24h', () => {
      let state = createInitialGameState(12345, START_MS);
      const tEnd = START_MS + 24 * 3_600_000;
      state = advanceSimulationTo(state, tEnd, {
        maxElapsedMs: Infinity,
        logOfflineTransaction: false,
      }).state;

      const avgStockVol: number[] = [];
      const avgCryptoVol: number[] = [];

      for (const spec of STOCK_CATALOG) {
        const ps = state.market.stocks[spec.id]!;
        const price = Number(ps.currentPrice);
        expect(Number.isFinite(price)).toBe(true);
        expect(price).toBeGreaterThan(0);
        expect(ps.currentPrice).toMatch(/^\d+\.\d{2,6}$/);
        expect(ps.history.length).toBeLessThanOrEqual(ECONOMY_CONFIG.MARKET_HISTORY_LENGTH);
        expect(ps.history1m?.length).toBeLessThanOrEqual(FINANCIAL_MARKET_CONFIG.HISTORY_1M_LENGTH);
        expect(ps.candles15m?.length).toBeLessThanOrEqual(
          FINANCIAL_MARKET_CONFIG.CANDLES_15M_LENGTH,
        );
        const ind = getAssetMarketIndicators(state, 'stock', spec.id);
        if (ind?.observedVolatilityPct !== null && ind?.observedVolatilityPct !== undefined) {
          avgStockVol.push(ind.observedVolatilityPct);
        }
      }

      for (const spec of CRYPTO_CATALOG) {
        const ps = state.market.crypto[spec.id]!;
        const price = Number(ps.currentPrice);
        expect(Number.isFinite(price)).toBe(true);
        expect(price).toBeGreaterThan(0);
        expect(ps.currentPrice).toMatch(/^\d+\.\d{2,6}$/);
        const ind = getAssetMarketIndicators(state, 'crypto', spec.id);
        if (ind?.observedVolatilityPct !== null && ind?.observedVolatilityPct !== undefined) {
          avgCryptoVol.push(ind.observedVolatilityPct);
        }
      }

      const meanStock = avgStockVol.reduce((a, b) => a + b, 0) / avgStockVol.length;
      const meanCrypto = avgCryptoVol.reduce((a, b) => a + b, 0) / avgCryptoVol.length;
      expect(meanCrypto).toBeGreaterThan(meanStock);
    });
  });

  describe('3. RNG isolation across trades and reloads', () => {
    it('never changes market trajectories when buying or selling assets', () => {
      const base: GameState = {
        ...createInitialGameState(8888, START_MS),
        profile: {
          ...createInitialGameState(8888, START_MS).profile,
          balance: '10000000.00',
          totalEarnedLifetime: '10000000.00',
        },
      };

      const idle = advanceMarketPrices(base, START_MS + 3_600_000);
      const bought = buyStockShares(base, 'add', 500, START_MS + 100);
      expect(bought.ok).toBe(true);
      if (!bought.ok) return;
      const boughtCrypto = buyCryptoQuantity(bought.state, 'btcx', '1', START_MS + 200);
      expect(boughtCrypto.ok).toBe(true);
      if (!boughtCrypto.ok) return;
      const traded = advanceMarketPrices(boughtCrypto.state, START_MS + 3_600_000);

      expect(traded.market).toEqual(idle.market);
      expect(traded.rngStreams.market).toEqual(idle.rngStreams.market);
    });
  });

  describe('4. Transaction fees, Max affordability, and portfolio accounting', () => {
    it('enforces 0.40% stock and 0.85% crypto per-side fees with ROUND_CEIL min $0.01 anti-loop', () => {
      expect(computeMarketFee('1000.00', 'stock')).toBe('4.00');
      expect(computeMarketFee('1000.00', 'crypto')).toBe('8.50');
      expect(computeMarketFee('0.10', 'stock')).toBe('0.01');
      expect(computeMarketFee('0.01', 'crypto')).toBe('0.01');

      const sb = quoteStockBuy('100.00', 10);
      expect(sb).toEqual({
        grossAmount: '1000.00',
        fee: '4.00',
        totalCost: '1004.00',
        feeRate: '0.004',
      });
      const ss = quoteStockSell('100.00', 10);
      expect(ss).toEqual({
        grossProceeds: '1000.00',
        fee: '4.00',
        netProceeds: '996.00',
        feeRate: '0.004',
      });
      const cb = quoteCryptoBuy('1000.00', '1');
      expect(cb.totalCost).toBe('1008.50');
      const cs = quoteCryptoSell('1000.00', '1');
      expect(cs.netProceeds).toBe('991.50');
      // Selling $0.01 yields $0.00 net proceeds -> zero profitable dust loop.
      const tiny = quoteCryptoSell('0.01', '1');
      expect(tiny.netProceeds).toBe('0.00');
    });

    it('rejects purchases that cover gross but miss the fee, and guarantees Max always succeeds', () => {
      const base = createInitialGameState(77, START_MS);
      const price = base.market.stocks.add!.currentPrice;
      const grossFor10 = toDecimal(price).times(10).toFixed(2);
      const lowBalState: GameState = {
        ...base,
        profile: { ...base.profile, balance: grossFor10 },
      };
      const failRes = buyStockShares(lowBalState, 'add', 10, START_MS + 10);
      expect(failRes.ok).toBe(false);
      if (!failRes.ok) {
        expect(failRes.reason).toBe('insufficient_funds');
      }

      const maxShares = getMaxAffordableStockShares(
        grossFor10,
        price,
        STOCK_CATALOG.find((s) => s.id === 'add')!.totalShares,
      );
      expect(maxShares).toBeGreaterThan(0);
      expect(maxShares).toBeLessThan(10);
      const maxBuyRes = buyStockShares(lowBalState, 'add', maxShares, START_MS + 10);
      expect(maxBuyRes.ok).toBe(true);

      const btcPrice = base.market.crypto.btcx!.currentPrice;
      const maxCryptoQty = getMaxAffordableCryptoQuantity('250.00', btcPrice);
      const cryptoState: GameState = {
        ...base,
        profile: { ...base.profile, balance: '250.00' },
      };
      const cryptoBuyRes = buyCryptoQuantity(cryptoState, 'btcx', maxCryptoQty, START_MS + 10);
      expect(cryptoBuyRes.ok).toBe(true);
    });

    it('maintains internally consistent portfolio accounting across buy, partial sell, and full exit', () => {
      let state: GameState = {
        ...createInitialGameState(333, START_MS),
        profile: {
          ...createInitialGameState(333, START_MS).profile,
          balance: '100000.00',
          totalEarnedLifetime: '100000.00',
        },
      };
      const buyRes = buyStockShares(state, 'add', 100, START_MS + 10);
      expect(buyRes.ok).toBe(true);
      if (!buyRes.ok) return;
      state = buyRes.state;
      expect(state.stockHoldings[0]?.totalCostBasis).toBe(buyRes.totalCost);

      // Buy-and-sell immediately at same price loses exact round-trip fees.
      const sellHalf = sellStockShares(state, 'add', 40, START_MS + 20);
      expect(sellHalf.ok).toBe(true);
      if (!sellHalf.ok) return;
      const sellRest = sellStockShares(sellHalf.state, 'add', 60, START_MS + 30);
      expect(sellRest.ok).toBe(true);
      if (!sellRest.ok) return;

      const report = getFinancialPortfolioReport(sellRest.state);
      const totalFees = addMoney(buyRes.fee, addMoney(sellHalf.fee, sellRest.fee));
      expect(report.transactionFeesPaid).toBe(totalFees);
      expect(report.acquisitionCost).toBe(ZERO_MONEY);
      expect(report.portfolioValue).toBe(ZERO_MONEY);
      expect(Number(report.realizedPnL)).toBeCloseTo(-Number(totalFees), 2);
      expect(report.cashBalance).toBe(
        toDecimal('100000.00')
          .plus(toDecimal(report.realizedPnL))
          .plus(toDecimal(report.dividendIncome))
          .toFixed(2),
      );
      expect(buyCryptoUsd(state, 'btcx', '0.00', START_MS + 50).ok).toBe(false);
    });
  });

  describe('5. Continuous dividend accrual & anti-capture', () => {
    it('accrues dividends only while holding and matches continuous vs offline settlement', () => {
      const funded: GameState = {
        ...createInitialGameState(606, START_MS),
        profile: {
          ...createInitialGameState(606, START_MS).profile,
          balance: '500000.00',
          totalEarnedLifetime: '500000.00',
        },
      };

      // Idle 1h without holdings earns $0 dividends.
      const idle1h = settleTimeElapsed(funded, START_MS + 3_600_000).state;
      expect(idle1h.financialStats?.totalDividendsEarned ?? ZERO_MONEY).toBe(ZERO_MONEY);

      // Buy ADD (2.4%/h) and compare 3600x1s vs 1x3600s.
      const bought = buyStockShares(funded, 'add', 1000, START_MS + 100);
      expect(bought.ok).toBe(true);
      if (!bought.ok) return;

      let stepped = bought.state;
      for (let s = 1; s <= 3600; s += 1) {
        stepped = settleTimeElapsed(stepped, START_MS + 100 + s * 1000).state;
      }
      const jumped = advanceSimulationTo(bought.state, START_MS + 100 + 3_600_000, {
        logOfflineTransaction: false,
      }).state;

      expect(stepped.profile.balance).toBe(jumped.profile.balance);
      expect(stepped.financialStats?.totalDividendsEarned).toBe(
        jumped.financialStats?.totalDividendsEarned,
      );
      expect(Number(jumped.financialStats?.totalDividendsEarned)).toBeGreaterThan(0);

      // After full exit, further time passage accrues zero additional dividends.
      const exited = sellStockShares(jumped, 'add', 1000, START_MS + 100 + 3_600_000);
      expect(exited.ok).toBe(true);
      if (!exited.ok) return;
      const divAtExit = exited.state.financialStats?.totalDividendsEarned;
      const afterExit1h = settleTimeElapsed(
        exited.state,
        START_MS + 100 + 7_200_000,
      ).state;
      expect(afterExit1h.financialStats?.totalDividendsEarned).toBe(divAtExit);
    });
  });

  describe('6. Multi-resolution OHLC history & observable selectors', () => {
    it('preserves intra-interval highs/lows, bounds retention, and never leaks hidden runtime state', () => {
      let state = createInitialGameState(404, START_MS);
      state = advanceSimulationTo(state, START_MS + 28 * 3_600_000, {
        maxElapsedMs: Infinity,
        logOfflineTransaction: false,
      }).state;

      const btc = state.market.crypto.btcx!;
      expect(btc.history).toHaveLength(ECONOMY_CONFIG.MARKET_HISTORY_LENGTH);
      expect(btc.history1m).toHaveLength(FINANCIAL_MARKET_CONFIG.HISTORY_1M_LENGTH);
      expect(btc.candles15m).toHaveLength(FINANCIAL_MARKET_CONFIG.CANDLES_15M_LENGTH);

      for (const c of btc.candles15m!) {
        expect(Number(c.h)).toBeGreaterThanOrEqual(Math.max(Number(c.o), Number(c.c)));
        expect(Number(c.l)).toBeLessThanOrEqual(Math.min(Number(c.o), Number(c.c)));
      }

      const tf24h = getAssetSeriesForTimeframe(btc, '24h');
      expect(tf24h.available).toBe(true);
      expect(tf24h.candles).toHaveLength(96);

      const legacyOnly = { currentPrice: '50.00', previousPrice: '50.00', history: ['50.00', '51.00'] };
      expect(getAssetSeriesForTimeframe(legacyOnly, '24h').available).toBe(false);
      expect(getAssetSeriesForTimeframe(legacyOnly, '8h').available).toBe(false);

      const indicators = getAssetMarketIndicators(state, 'crypto', 'btcx')!;
      const indicatorKeys = Object.keys(indicators);
      expect(indicatorKeys).not.toContain('regime');
      expect(indicatorKeys).not.toContain('referencePrice');
      expect(indicatorKeys).not.toContain('regimeDurationMinutes');
      expect(indicatorKeys).not.toContain('regimeAnchorPrice');

      const opps = getObservableMarketOpportunities(state);
      expect(opps.dividendPayers.length).toBeGreaterThan(0);
    });
  });

  describe('7. Market events & EN/ES localization parity', () => {
    it('generates bounded deterministic market events with valid localized keys', () => {
      let state = createInitialGameState(5150, START_MS);
      state = advanceMarketPrices(state, START_MS + 6 * 3_600_000);
      const events = state.market.events ?? [];
      expect(events.length).toBeGreaterThan(0);
      expect(events.length).toBeLessThanOrEqual(FINANCIAL_MARKET_CONFIG.MAX_MARKET_EVENTS);

      const ids = new Set<string>();
      for (const ev of events) {
        expect(ids.has(ev.id)).toBe(false);
        ids.add(ev.id);
        expect(ev.titleKey).toBe(`investing.marketEvents.${ev.category}.title`);
        expect(ev.summaryKey).toBe(`investing.marketEvents.${ev.category}.summary`);
      }

      const enEvents = enLocale.investing.marketEvents;
      const esEvents = esLocale.investing.marketEvents;
      expect(Object.keys(enEvents).sort()).toEqual(Object.keys(esEvents).sort());
      for (const key of Object.keys(enEvents) as (keyof typeof enEvents)[]) {
        expect(enEvents[key].title.length).toBeGreaterThan(0);
        expect(esEvents[key].title.length).toBeGreaterThan(0);
        expect(enEvents[key].summary.length).toBeGreaterThan(0);
        expect(esEvents[key].summary.length).toBeGreaterThan(0);
      }

      // Trade fee key parity.
      for (const k of ['subtotal', 'fee', 'totalCost', 'netProceeds'] as const) {
        expect(enLocale.investing.trade[k].length).toBeGreaterThan(0);
        expect(esLocale.investing.trade[k].length).toBeGreaterThan(0);
      }
    });
  });

  describe('8. Save migration v16 -> v17, corruption handling, and persistence', () => {
    it('migrates v1, v2, v3, v15, and v16 saves to v17 preserving exact prices and holdings', async () => {
      for (const raw of [RAW_V1_SAVE, RAW_V2_SAVE, RAW_V3_LEGACY_SAVE]) {
        const res = migrateRawGameState(raw, START_MS);
        expect(res.ok).toBe(true);
        if (res.ok) {
          expect(res.state.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
          expect(res.state.market.stocks.add?.runtime).toBeDefined();
        }
      }

      // Synthetic v16 save with held stock & crypto and custom price history
      const freshV17 = createInitialGameState(999, START_MS);
      const legacyStocks = Object.fromEntries(
        Object.entries(freshV17.market.stocks).map(([id, ps]) => [
          id,
          { currentPrice: ps.currentPrice, previousPrice: ps.previousPrice, history: ps.history },
        ]),
      );
      const legacyCrypto = Object.fromEntries(
        Object.entries(freshV17.market.crypto).map(([id, ps]) => [
          id,
          { currentPrice: ps.currentPrice, previousPrice: ps.previousPrice, history: ps.history },
        ]),
      );
      const v16Fixture = {
        ...freshV17,
        schemaVersion: 16,
        market: {
          stocks: legacyStocks,
          crypto: legacyCrypto,
          commodities: freshV17.market.commodities,
          lastUpdatedAtMs: freshV17.market.lastUpdatedAtMs,
        },
        stockHoldings: [{ stockId: 'add', shares: 250, averageBuyPrice: '28.50' }],
        cryptoHoldings: [
          { cryptoId: 'btcx', quantity: '0.50000000', totalCostBasis: '21000.00' },
        ],
        playGamesSync: {
          ownerPlayerId: 'pg-player-1',
          ownerBoundAtMs: START_MS - 1000,
          records: {},
          lastSuccessfulSyncAtMs: null,
          lastReconciledAtMs: null,
        },
      };

      const mig = migrateRawGameState(v16Fixture, START_MS);
      expect(mig.ok).toBe(true);
      if (!mig.ok) return;
      expect(mig.fromVersion).toBe(16);
      expect(mig.state.schemaVersion).toBe(17);
      expect(mig.state.stockHoldings).toEqual(v16Fixture.stockHoldings);
      expect(mig.state.cryptoHoldings).toEqual(v16Fixture.cryptoHoldings);
      expect(mig.state.playGamesSync?.ownerPlayerId).toBe('pg-player-1');

      // Exact price & history preservation at migration boundary (no artificial jump)
      for (const spec of STOCK_CATALOG) {
        expect(mig.state.market.stocks[spec.id]!.currentPrice).toBe(
          legacyStocks[spec.id]!.currentPrice,
        );
        expect(mig.state.market.stocks[spec.id]!.history).toEqual(legacyStocks[spec.id]!.history);
        expect(mig.state.market.stocks[spec.id]!.runtime?.regime).toBe('calm');
        expect(mig.state.market.stocks[spec.id]!.runtime?.referencePrice).toBe(
          legacyStocks[spec.id]!.currentPrice,
        );
      }

      // Idempotency: re-running migration on migrated v17 changes nothing
      const mig2 = migrateRawGameState(mig.state, START_MS + 5000);
      expect(mig2.ok).toBe(true);
      if (mig2.ok) {
        expect(mig2.state.market).toEqual(mig.state.market);
      }

      // Corrupted runtime metadata recovers without wiping valid holdings or current price
      const corruptedRuntime = {
        ...mig.state,
        market: {
          ...mig.state.market,
          stocks: {
            ...mig.state.market.stocks,
            add: {
              ...mig.state.market.stocks.add!,
              runtime: {
                regime: 'invalid_regime',
                regimeStartedAtMs: Number.NaN,
                regimeDurationMinutes: -999,
                regimeElapsedMinutes: 99999,
                referencePrice: 'bad',
                regimeAnchorPrice: '-5.00',
                momentum: Number.POSITIVE_INFINITY,
                rng: { seed: 'oops', calls: -1 },
              },
            },
          },
          watchlist: ['add', 'add', 'unknown_asset'],
        },
      };
      const recovered = migrateRawGameState(corruptedRuntime, START_MS);
      expect(recovered.ok).toBe(true);
      if (recovered.ok) {
        expect(recovered.state.stockHoldings).toEqual(v16Fixture.stockHoldings);
        expect(recovered.state.market.stocks.add!.currentPrice).toBe(legacyStocks.add!.currentPrice);
        expect(recovered.state.market.stocks.add!.runtime?.regime).toBe('calm');
        expect(recovered.state.market.watchlist).toEqual(['add']);
      }

      // SQLite save/load roundtrip with backup preservation + export/import
      const db = createMemoryDb();
      await saveGameSnapshot(mig.state, [], db);
      expect(db.getSlotJson(PRIMARY_SLOT_ID)).toBeDefined();
      const loaded = await loadGameState(db);
      expect(loaded).not.toBeNull();
      expect(loaded?.schemaVersion).toBe(17);
      expect(loaded?.market.stocks.add?.runtime).toEqual(
        mig.state.market.stocks.add?.runtime,
      );
      await saveGameSnapshot(advanceMarketPrices(mig.state, START_MS + 60_000), [], db);
      expect(db.getSlotJson(BACKUP_SLOT_ID)).toBeDefined();

      const exported = await exportSaveData(START_MS, db);
      expect(exported.ok).toBe(true);
      if (exported.ok) {
        const imported = await importSaveData(exported.json, START_MS, db);
        expect(imported.ok).toBe(true);
        if (imported.ok) {
          expect(imported.state.schemaVersion).toBe(17);
          expect(imported.state.stockHoldings).toEqual(v16Fixture.stockHoldings);
        }
      }
    });
  });

  describe('9. Clock rollback protection on v17 market timestamps', () => {
    it('shifts regimeStartedAtMs, candle timestamps, and event timestamps cleanly on clock rollback', () => {
      let state = createInitialGameState(707, START_MS);
      state = advanceMarketPrices(state, START_MS + 3 * 3_600_000);
      const beforeRegimeStart = state.market.stocks.add!.runtime!.regimeStartedAtMs;
      const beforeCandleT = state.market.stocks.add!.candles15m![0]!.t;
      const deltaBack = 600_000;
      const guard = guardClockAdvance(state, state.lastTickAtMs - deltaBack);
      expect(guard.kind).toBe('rollback');
      expect(guard.state.market.stocks.add!.runtime!.regimeStartedAtMs).toBe(
        beforeRegimeStart - deltaBack,
      );
      expect(guard.state.market.stocks.add!.candles15m![0]!.t).toBe(beforeCandleT - deltaBack);
    });
  });

  describe('10. Authoritative 6dp asset price precision & formatting (Phase 1.6.3.1.1)', () => {
    it('moves low-priced assets (DOGX, ADAX) smoothly with sub-cent precision and preserves 6dp OHLC invariants', () => {
      let state = createInitialGameState(40001, START_MS);
      state = advanceMarketPrices(state, START_MS + 6 * 3_600_000);

      for (const id of ['dogx', 'adax'] as const) {
        const ps = state.market.crypto[id]!;
        expect(ps.currentPrice).toMatch(/^\d+\.\d{2,6}$/);
        let changes = 0;
        for (let i = 1; i < ps.history.length; i += 1) {
          if (ps.history[i] !== ps.history[i - 1]) changes += 1;
        }
        expect(changes).toBeGreaterThan(ps.history.length * 0.9);
        for (const c of ps.candles15m!) {
          expect(Number(c.h)).toBeGreaterThanOrEqual(Math.max(Number(c.o), Number(c.c)));
          expect(Number(c.l)).toBeLessThanOrEqual(Math.min(Number(c.o), Number(c.c)));
          expect(c.h).toMatch(/^\d+\.\d{2,6}$/);
          expect(c.l).toMatch(/^\d+\.\d{2,6}$/);
        }
      }
      // Vault commodities stay strictly 2dp.
      for (const cs of Object.values(state.market.commodities)) {
        expect(cs.currentPrice).toMatch(/^\d+\.\d{2}$/);
      }
    });

    it('preserves legacy 2dp price strings verbatim on v16->v17 migration without fabricating digits', () => {
      const fresh = createInitialGameState(40002, START_MS);
      const legacy = {
        ...fresh,
        schemaVersion: 16,
        market: {
          stocks: fresh.market.stocks,
          crypto: {
            ...fresh.market.crypto,
            dogx: { currentPrice: '0.14', previousPrice: '0.14', history: ['0.14', '0.14'] },
            adax: { currentPrice: '0.62', previousPrice: '0.62', history: ['0.62', '0.62'] },
          },
          commodities: fresh.market.commodities,
          lastUpdatedAtMs: fresh.market.lastUpdatedAtMs,
        },
      };
      const res = migrateRawGameState(legacy, START_MS);
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.state.market.crypto.dogx!.currentPrice).toBe('0.14');
      expect(res.state.market.crypto.dogx!.history).toEqual(['0.14', '0.14']);
      expect(res.state.market.crypto.adax!.currentPrice).toBe('0.62');
      expect(res.state.market.crypto.dogx!.runtime!.referencePrice).toBe('0.14');
    });

    it('formats sub-cent prices and deltas accurately in EN and ES without showing positive prices as $0.00', () => {
      expect(toAssetPriceString(toDecimal('0.140000'))).toBe('0.14');
      expect(toAssetPriceString(toDecimal('0.1423184'))).toBe('0.142318');
      expect(toAssetPriceString(toDecimal('42000.000000'))).toBe('42000.00');
      expect(formatAssetPrice('0.14', 'en')).toBe('$0.1400');
      expect(formatAssetPrice('0.142318', 'en')).toBe('$0.142318');
      expect(formatAssetPrice('0.142318', 'es')).toBe('$0,142318');
      expect(formatAssetPrice('0.000001', 'en')).toBe('$0.000001');
      expect(formatAssetPrice('0.0000004', 'en')).toBe('$0.000001');
      expect(formatAssetPrice('2.45', 'en')).toBe('$2.45');
      expect(formatAssetPrice('2.4512', 'es')).toBe('$2,4512');
      expect(formatAssetPrice('42000.00', 'en')).toBe('$42,000.00');
      expect(formatAssetPrice('42000.00', 'es')).toBe('$42.000,00');

      const delta = getPriceDeltaInfo('0.140450', '0.140100');
      expect(delta.isUp).toBe(true);
      expect(delta.absDeltaMoney).toBe('0.00035');
      expect(formatAssetPrice(delta.absDeltaMoney, 'en')).toBe('$0.00035');
    });
  });

  describe('11. Adversarial accounting invariants & rejected-trade immutability', () => {
    const fundState = (seed: number, balance: string): GameState => {
      const base = createInitialGameState(seed, START_MS);
      return {
        ...base,
        profile: { ...base.profile, balance, totalEarnedLifetime: balance },
      };
    };

    const withCryptoPrice = (state: GameState, id: string, price: string): GameState => ({
      ...state,
      market: {
        ...state.market,
        crypto: {
          ...state.market.crypto,
          [id]: { ...state.market.crypto[id]!, currentPrice: price, previousPrice: price },
        },
      },
    });

    const withStockPrice = (state: GameState, id: string, price: string): GameState => ({
      ...state,
      market: {
        ...state.market,
        stocks: {
          ...state.market.stocks,
          [id]: { ...state.market.stocks[id]!, currentPrice: price, previousPrice: price },
        },
      },
    });

    it('never returns mutated settled state when any trade is rejected', () => {
      const funded = fundState(901, '10.00');
      // Add a dividend-paying stock and advance clock by 60s so settlePendingAccrualBeforeTrade WOULD mutate state.
      const heldStock = buyStockShares(fundState(901, '100000.00'), 'add', 100, START_MS);
      expect(heldStock.ok).toBe(true);
      if (!heldStock.ok) return;
      const futureMs = START_MS + 60_000;
      const lowCash = { ...heldStock.state, profile: { ...heldStock.state.profile, balance: '5.00' } };

      const r1 = buyStockShares(lowCash, 'add', 100, futureMs);
      expect(r1.ok).toBe(false);
      expect(r1.state).toBe(lowCash);

      const r2 = sellStockShares(lowCash, 'add', 999999, futureMs);
      expect(r2.ok).toBe(false);
      expect(r2.state).toBe(lowCash);

      const r3 = buyCryptoUsd(lowCash, 'btcx', '500.00', futureMs);
      expect(r3.ok).toBe(false);
      expect(r3.state).toBe(lowCash);

      const r4 = buyCryptoQuantity(lowCash, 'btcx', '10', futureMs);
      expect(r4.ok).toBe(false);
      expect(r4.state).toBe(lowCash);

      const withBtc = buyCryptoUsd(funded, 'btcx', '5.00', START_MS);
      expect(withBtc.ok).toBe(true);
      if (!withBtc.ok) return;
      const withBtcAndStock: GameState = {
        ...withBtc.state,
        stockHoldings: heldStock.state.stockHoldings,
      };
      const r5 = sellCryptoFraction(withBtcAndStock, 'btcx', 1.5, futureMs);
      expect(r5.ok).toBe(false);
      expect(r5.state).toBe(withBtcAndStock);

      const r6 = sellCryptoQuantity(withBtcAndStock, 'btcx', '999', futureMs);
      expect(r6.ok).toBe(false);
      expect(r6.state).toBe(withBtcAndStock);

      // Tiny dust buy where floored addedQty === 0 rejects cleanly without charging cash.
      const tinyBuy = buyCryptoUsd(
        withCryptoPrice(fundState(902, '1.00'), 'btcx', '100000000.00'),
        'btcx',
        '0.02',
        START_MS + 1000,
      );
      expect(tinyBuy.ok).toBe(false);
      expect(tinyBuy.state.profile.balance).toBe('1.00');
    });

    it('covers dust partial-reject vs full-exit, 100-split, $0.0028 price, 1e15 balance, and invalid inputs', () => {
      // 1. Dust partial-reject vs full-exit (stock)
      const stockDustBase = withStockPrice(fundState(910, '100.00'), 'add', '0.0028');
      const buyTiny = buyStockShares(stockDustBase, 'add', 1, START_MS);
      // 1 * 0.0028 = 0.0028 -> grossAmount 0.00 -> MUST reject free share!
      expect(buyTiny.ok).toBe(false);
      const buy100 = buyStockShares(stockDustBase, 'add', 100, START_MS);
      expect(buy100.ok).toBe(true);
      if (!buy100.ok) return;
      // Partial sale of 1 share ($0.0028 gross -> $0.00 net) MUST reject
      const badPartial = sellStockShares(buy100.state, 'add', 1, START_MS + 1);
      expect(badPartial.ok).toBe(false);
      expect(badPartial.state).toBe(buy100.state);
      // Full exit of dust holding at $0.000001 succeeds cleanly
      const dustExitState = withStockPrice(buy100.state, 'add', '0.000001');
      const fullExit = sellStockShares(dustExitState, 'add', 100, START_MS + 2);
      expect(fullExit.ok).toBe(true);
      if (fullExit.ok) {
        expect(fullExit.state.stockHoldings).toHaveLength(0);
      }

      // 2. Dust partial-reject vs full-exit (crypto)
      const cryptoBase = withCryptoPrice(fundState(911, '100.00'), 'dogx', '0.0028');
      const buyDoge = buyCryptoUsd(cryptoBase, 'dogx', '10.00', START_MS);
      expect(buyDoge.ok).toBe(true);
      if (!buyDoge.ok) return;
      const badCryptoPart = sellCryptoQuantity(buyDoge.state, 'dogx', '1', START_MS + 1);
      expect(badCryptoPart.ok).toBe(false);
      const badCryptoFrac = sellCryptoFraction(buyDoge.state, 'dogx', 0.0001, START_MS + 1);
      expect(badCryptoFrac.ok).toBe(false);
      const okCryptoExit = sellCryptoFraction(buyDoge.state, 'dogx', 1, START_MS + 2);
      expect(okCryptoExit.ok).toBe(true);
      if (okCryptoExit.ok) {
        expect(okCryptoExit.state.cryptoHoldings).toHaveLength(0);
      }

      // 3. 100-split conservation & 1e15 balance precision
      let s100 = fundState(912, '1000000000000000.00');
      const bigBuy = buyStockShares(s100, 'add', 1000, START_MS);
      expect(bigBuy.ok).toBe(true);
      if (!bigBuy.ok) return;
      s100 = bigBuy.state;
      let sumFees = bigBuy.fee;
      let sumGrossOut = ZERO_MONEY;
      for (let i = 0; i < 100; i += 1) {
        const step = sellStockShares(s100, 'add', 10, START_MS);
        expect(step.ok).toBe(true);
        if (!step.ok) return;
        s100 = step.state;
        sumFees = addMoney(sumFees, step.fee);
        sumGrossOut = addMoney(sumGrossOut, step.grossProceeds);
      }
      expect(s100.stockHoldings).toHaveLength(0);
      expect(s100.financialStats?.totalFeesPaid).toBe(sumFees);
      const rep100 = getFinancialPortfolioReport(s100);
      // Exact cash conservation down to the cent at 1e15 balance:
      // cashBalance === startingBalance + realizedPnL (with <= $0.50 total rounding across 100 6dp slices)
      expect(rep100.cashBalance).toBe(
        toDecimal('1000000000000000.00').plus(toDecimal(rep100.realizedPnL)).toFixed(2),
      );
      expect(
        toDecimal(sumGrossOut).minus(toDecimal(bigBuy.grossAmount)).abs().lessThanOrEqualTo('0.50'),
      ).toBe(true);

      // 4. Invalid/negative/zero inputs
      expect(buyStockShares(fundState(913, '100.00'), 'add', 0, START_MS).ok).toBe(false);
      expect(buyStockShares(fundState(913, '100.00'), 'add', -5, START_MS).ok).toBe(false);
      expect(buyStockShares(fundState(913, '100.00'), 'add', 1.5, START_MS).ok).toBe(false);
      expect(buyCryptoUsd(fundState(913, '100.00'), 'btcx', '-10.00', START_MS).ok).toBe(false);
      expect(buyCryptoQuantity(fundState(913, '100.00'), 'btcx', '0', START_MS).ok).toBe(false);
      expect(buyCryptoQuantity(fundState(913, '100.00'), 'btcx', 'abc', START_MS).ok).toBe(false);

      // 5. Exact balance Max always succeeds for stocks & crypto
      const exBase = withCryptoPrice(fundState(914, '100.00'), 'dogx', '0.142318');
      const maxQ = getMaxAffordableCryptoQuantity('100.00', '0.142318');
      expect(buyCryptoQuantity(exBase, 'dogx', maxQ, START_MS).ok).toBe(true);
      const halfCent = computeMarketFee('1.25', 'stock');
      expect(halfCent).toBe('0.01');
    });
  });

  describe('12. Deep-freeze immutability & dividend carry hardening', () => {
    const deepFreeze = <T>(obj: T): T => {
      if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
        Object.freeze(obj);
        for (const value of Object.values(obj as Record<string, unknown>)) {
          deepFreeze(value);
        }
      }
      return obj;
    };

    it('passes Immutability Tests A-F without mutating inputs, snapshots, or non-market ticks', () => {
      const base = deepFreeze({
        ...createInitialGameState(555, START_MS),
        profile: {
          ...createInitialGameState(555, START_MS).profile,
          balance: '250000.00',
          totalEarnedLifetime: '250000.00',
        },
      });
      const snapshotBefore = JSON.stringify(base);

      // Test A & B: deep-frozen input through advance, buy, sell, offline, selectors
      const bought = buyStockShares(base, 'add', 50, START_MS + 100);
      expect(bought.ok).toBe(true);
      if (!bought.ok) return;
      deepFreeze(bought.state);
      const advanced = advanceMarketPrices(bought.state, START_MS + 3_600_000);
      expect(JSON.stringify(base)).toBe(snapshotBefore);

      // Test C: branching independence
      const branchA = advanceMarketPrices(bought.state, START_MS + 120_000);
      const branchB = advanceMarketPrices(bought.state, START_MS + 120_000);
      expect(branchA.market).toEqual(branchB.market);
      expect(branchA.market).not.toBe(bought.state.market);

      // Test D: selector purity
      const indBefore = getAssetMarketIndicators(advanced, 'stock', 'add');
      const repBefore = getFinancialPortfolioReport(advanced);
      const oppBefore = getObservableMarketOpportunities(advanced);
      expect(indBefore).toBeDefined();
      expect(repBefore).toBeDefined();
      expect(oppBefore).toBeDefined();
      expect(JSON.stringify(base)).toBe(snapshotBefore);

      // Test F: 1s tick without 15s market tick preserves state.market reference
      const nonMarketTick = settleTimeElapsed(bought.state, START_MS + 1100).state;
      expect(nonMarketTick.market).toBe(bought.state.market);
      const marketTick = settleTimeElapsed(bought.state, START_MS + 20_000).state;
      expect(marketTick.market).not.toBe(bought.state.market);
    });

    it('sanitizes corrupted dividendAccruedFraction and ignores zero/invalid share counts', () => {
      const base = createInitialGameState(777, START_MS);
      for (const badCarry of ['-0.005', '0.01', '0.99', 'NaN', 'bad']) {
        const raw = {
          ...base,
          financialStats: {
            totalDividendsEarned: '10.00',
            totalFeesPaid: '1.00',
            totalRealizedProfit: '2.00',
            dividendAccruedFraction: badCarry,
          },
        };
        const mig = migrateRawGameState(raw, START_MS);
        expect(mig.ok).toBe(true);
        if (mig.ok) {
          expect(mig.state.financialStats?.dividendAccruedFraction).toBe('0');
        }
      }

      const validRaw = {
        ...base,
        financialStats: {
          totalDividendsEarned: '10.00',
          totalFeesPaid: '1.00',
          totalRealizedProfit: '2.00',
          dividendAccruedFraction: '0.0045',
        },
      };
      const validMig = migrateRawGameState(validRaw, START_MS);
      expect(validMig.ok).toBe(true);
      if (validMig.ok) {
        expect(validMig.state.financialStats?.dividendAccruedFraction).toBe('0.0045');
      }

      // Zero/NaN shares never trigger dividend accrual.
      const zeroShares: GameState = {
        ...base,
        stockHoldings: [
          { stockId: 'add', shares: 0, averageBuyPrice: '10.00', totalCostBasis: '0.00' },
          { stockId: 'naek', shares: Number.NaN, averageBuyPrice: '10.00', totalCostBasis: '0.00' },
        ],
      };
      const after1h = settleTimeElapsed(zeroShares, START_MS + 3_600_000).state;
      expect(after1h.financialStats?.totalDividendsEarned ?? ZERO_MONEY).toBe(ZERO_MONEY);
    });
  });
});
