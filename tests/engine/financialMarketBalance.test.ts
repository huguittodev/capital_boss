import {
  CRYPTO_CATALOG,
  FINANCIAL_MARKET_CONFIG,
  MARKET_REGIME_ORDER,
  STOCK_CATALOG,
} from '@/config/markets';
import {
  SAVE_SCHEMA_VERSION,
  advanceMarketPrices,
  advanceSimulationTo,
  buyCryptoUsd,
  buyStockShares,
  createInitialGameState,
  getNetWorth,
  getObservableAssetViewModels,
  getObservableMarketOpportunities,
  migrateRawGameState,
  sellCryptoFraction,
  sellStockShares,
  toDecimal,
  toggleMarketWatchlistAsset,
} from '@/engine';

const START_MS = 1_767_225_600_000;
const MS_HOUR = 3_600_000;

function makeFundedState(seed: number, cash = '250000.00') {
  const s = createInitialGameState(seed, START_MS);
  return {
    ...s,
    profile: {
      ...s.profile,
      balance: cash,
      totalEarnedLifetime: cash,
    },
  };
}

describe('Phase 1.6.3.3 — Financial Economy Calibration & Invariants', () => {
  it('maintains valid stochastic regime transition matrix, durations, bounds, fees, and catalog invariants', () => {
    expect(SAVE_SCHEMA_VERSION).toBe(17);
    expect(STOCK_CATALOG).toHaveLength(18);
    expect(CRYPTO_CATALOG).toHaveLength(8);

    // XOML share supply must stay exact for stock_monopolist achievement compatibility.
    const xoml = STOCK_CATALOG.find((s) => s.id === 'xoml');
    expect(xoml?.totalShares).toBe(120_000);

    // Fees remain transparent and unchanged.
    expect(FINANCIAL_MARKET_CONFIG.FEES.STOCK_SIDE_RATE).toBe('0.004');
    expect(FINANCIAL_MARKET_CONFIG.FEES.CRYPTO_SIDE_RATE).toBe('0.0085');
    expect(FINANCIAL_MARKET_CONFIG.FEES.MIN_FEE).toBe('0.01');

    // Regime transition rows sum cleanly to 1.0 and durations/drift/vol stay finite and valid.
    for (const regime of MARKET_REGIME_ORDER) {
      const spec = FINANCIAL_MARKET_CONFIG.REGIME_SPECS[regime];
      expect(spec.minDurationMin).toBeGreaterThan(0);
      expect(spec.maxDurationMin).toBeGreaterThanOrEqual(spec.minDurationMin);
      expect(spec.volMult).toBeGreaterThan(0);
      expect(Number.isFinite(spec.driftPerMin)).toBe(true);
      expect(spec.momentumDecay).toBeGreaterThan(0);
      expect(spec.momentumDecay).toBeLessThan(1);

      const row = FINANCIAL_MARKET_CONFIG.REGIME_TRANSITIONS[regime];
      const rowSum = Object.values(row).reduce((acc, v) => acc + (v ?? 0), 0);
      expect(Math.abs(rowSum - 1)).toBeLessThan(1e-9);
    }

    // Dividend highlight threshold is domain-driven and produces a healthy non-empty set.
    const highlighted = STOCK_CATALOG.filter(
      (s) => s.dividendHourlyRate >= FINANCIAL_MARKET_CONFIG.DIVIDEND_HIGHLIGHT_MIN_RATE,
    );
    expect(highlighted.length).toBeGreaterThanOrEqual(4);
    expect(highlighted.length).toBeLessThan(STOCK_CATALOG.length);

    // Dividend rates remain strictly bounded below mid/late illiquid business yields.
    const maxDiv = Math.max(...STOCK_CATALOG.map((s) => s.dividendHourlyRate));
    expect(maxDiv).toBeLessThanOrEqual(0.01);
    expect(maxDiv).toBeGreaterThan(0.004);
  });

  it('keeps discovery selectors and observable dividend tags synchronized with config threshold', () => {
    const s = makeFundedState(81001, '100000.00');
    const opps = getObservableMarketOpportunities(s);
    const expectedIds = STOCK_CATALOG.filter(
      (sp) => sp.dividendHourlyRate >= FINANCIAL_MARKET_CONFIG.DIVIDEND_HIGHLIGHT_MIN_RATE,
    )
      .map((sp) => sp.id)
      .sort();
    expect([...opps.dividendPayers].sort()).toEqual(expectedIds);

    const vms = getObservableAssetViewModels(s);
    const tagged = vms
      .filter((vm) => vm.tags.includes('dividend_payer'))
      .map((vm) => vm.assetId)
      .sort();
    expect(tagged).toEqual(expectedIds);
  });

  it('preserves exact determinism, partitioned equivalence, save/reload equivalence, and watchlist isolation', () => {
    const sBase = makeFundedState(81002, '300000.00');
    const b1 = buyStockShares(sBase, 'add', 200, START_MS);
    expect(b1.ok).toBe(true);
    const b2 = buyCryptoUsd(b1.state, 'btcx', '50000.00', START_MS);
    expect(b2.ok).toBe(true);

    const continuous = advanceSimulationTo(b2.state, START_MS + 4 * MS_HOUR, {
      logOfflineTransaction: false,
    }).state;

    let partitioned = b2.state;
    for (let h = 1; h <= 4; h += 1) {
      partitioned = advanceSimulationTo(partitioned, START_MS + h * MS_HOUR, {
        logOfflineTransaction: false,
      }).state;
    }

    expect(partitioned.profile.balance).toBe(continuous.profile.balance);
    expect(partitioned.financialStats?.totalDividendsEarned).toBe(
      continuous.financialStats?.totalDividendsEarned,
    );
    expect(partitioned.market.stocks.add!.currentPrice).toBe(
      continuous.market.stocks.add!.currentPrice,
    );
    expect(partitioned.market.crypto.btcx!.currentPrice).toBe(
      continuous.market.crypto.btcx!.currentPrice,
    );

    // Watchlist toggle has zero effect on prices, holdings, dividends, or cash.
    const wl = toggleMarketWatchlistAsset(b2.state, 'btcx');
    expect(wl.ok).toBe(true);
    const withWl = advanceSimulationTo(wl.state, START_MS + 4 * MS_HOUR, {
      logOfflineTransaction: false,
    }).state;
    expect(withWl.profile.balance).toBe(continuous.profile.balance);
    expect(withWl.market.crypto.btcx!.currentPrice).toBe(continuous.market.crypto.btcx!.currentPrice);

    // Save/reload round-trip remains exact.
    const mig = migrateRawGameState(JSON.parse(JSON.stringify(continuous)), continuous.lastTickAtMs);
    expect(mig.ok).toBe(true);
    if (mig.ok) {
      expect(getNetWorth(mig.state)).toBe(getNetWorth(continuous));
      expect(mig.state.market.stocks.add!.runtime?.referencePrice).toBe(
        continuous.market.stocks.add!.runtime?.referencePrice,
      );
    }
  });

  it('prospectively preserves existing v17 saves across all 7 regimes including pre-1.6.3.3 shorter durations and saturated references', () => {
    const base = makeFundedState(81003, '500000.00');
    const bought = buyStockShares(base, 'add', 150, START_MS);
    expect(bought.ok).toBe(true);

    const raw = JSON.parse(JSON.stringify(bought.state));
    // Simulate a legacy v17 save where assets hold pre-1.6.3.3 shorter durations (e.g. crash=12m)
    // and one asset sits at the reference ceiling (8x fair price).
    MARKET_REGIME_ORDER.forEach((regime, idx) => {
      const spec = STOCK_CATALOG[idx]!;
      const ps = raw.market.stocks[spec.id];
      ps.runtime.regime = regime;
      ps.runtime.regimeDurationMinutes = 12;
      ps.runtime.regimeElapsedMinutes = 5;
    });
    const addFair = toDecimal(STOCK_CATALOG.find((s) => s.id === 'add')!.fairPrice);
    const addCeil = addFair.times(FINANCIAL_MARKET_CONFIG.SAFETY_BOUNDS.REF_MAX_RATIO).toFixed(6);
    raw.market.stocks.add.runtime.referencePrice = addCeil;

    const mig = migrateRawGameState(raw, START_MS);
    expect(mig.ok).toBe(true);
    if (!mig.ok) return;

    // Preserves balances, holdings, cost basis, prices, and valid in-progress durations.
    expect(mig.state.profile.balance).toBe(bought.state.profile.balance);
    expect(mig.state.stockHoldings).toEqual(bought.state.stockHoldings);
    MARKET_REGIME_ORDER.forEach((regime, idx) => {
      const spec = STOCK_CATALOG[idx]!;
      const rt = mig.state.market.stocks[spec.id]!.runtime!;
      expect(rt.regime).toBe(regime);
      expect(rt.regimeDurationMinutes).toBe(12);
      expect(rt.regimeElapsedMinutes).toBe(5);
    });
    expect(mig.state.market.stocks.add!.runtime!.referencePrice).toBe(addCeil);

    // Advances cleanly without non-finite prices or sudden crashes.
    const next = advanceMarketPrices(mig.state, START_MS + 2 * MS_HOUR);
    expect(Number.isFinite(Number(next.market.stocks.add!.currentPrice))).toBe(true);
    expect(Number(next.market.stocks.add!.currentPrice)).toBeGreaterThan(0);
  });

  it('prevents profitable zero-time round-trip churn on both stocks and crypto', () => {
    const s0 = makeFundedState(81004, '100000.00');

    const sBuy = buyStockShares(s0, 'add', 500, START_MS);
    expect(sBuy.ok).toBe(true);
    const sSell = sellStockShares(sBuy.state, 'add', 500, START_MS);
    expect(sSell.ok).toBe(true);
    expect(toDecimal(sSell.state.profile.balance).lessThan(toDecimal(s0.profile.balance))).toBe(true);

    const cBuy = buyCryptoUsd(s0, 'btcx', '50000.00', START_MS);
    expect(cBuy.ok).toBe(true);
    const cSell = sellCryptoFraction(cBuy.state, 'btcx', 1, START_MS);
    expect(cSell.ok).toBe(true);
    expect(toDecimal(cSell.state.profile.balance).lessThan(toDecimal(s0.profile.balance))).toBe(true);
  });

  it('handles backward clock shifts safely without corrupting balances or market prices', () => {
    const s0 = makeFundedState(81005, '100000.00');
    const bought = buyStockShares(s0, 'koko', 100, START_MS);
    expect(bought.ok).toBe(true);
    const fwd = advanceSimulationTo(bought.state, START_MS + MS_HOUR, {
      logOfflineTransaction: false,
    }).state;
    const back = advanceSimulationTo(fwd, START_MS + 10_000, {
      logOfflineTransaction: false,
    });
    expect(back.summary.earned).toBe('0.00');
    expect(back.state.profile.balance).toBe(fwd.profile.balance);
  });
});
