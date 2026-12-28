import { CRYPTO_CATALOG, STOCK_CATALOG } from '@/config/markets';
import {
  advanceMarketPrices,
  buyCryptoQuantity,
  buyCryptoUsd,
  buyRealEstateProperty,
  buyStockShares,
  createInitialGameState,
  ensureCatalogMarketEntries,
  getCryptoPortfolioSummary,
  getFortuneBreakdown,
  getMaxAffordableCryptoQuantity,
  getRealEstateSummary,
  getStockPortfolioSummary,
  sellCryptoFraction,
  sellCryptoQuantity,
  sellRealEstateProperty,
  sellStockShares,
  settleTimeElapsed,
  upgradeRealEstateProperty,
} from '@/engine';

describe('engine/markets', () => {
  const START_MS = 1_700_000_000_000;

  it('produces deterministic market histories, v17 regime runtime, and bounded safety limits', () => {
    const s1 = createInitialGameState(777, START_MS);
    const s2 = createInitialGameState(777, START_MS);

    expect(s1.market).toEqual(s2.market);
    expect(s1.market.stocks.xoml?.history).toHaveLength(120);
    expect(s1.market.crypto.btcx?.history).toHaveLength(120);
    expect(s1.market.stocks.xoml?.history1m).toHaveLength(120);
    expect(s1.market.stocks.xoml?.candles15m?.length).toBeGreaterThanOrEqual(8);
    expect(s1.market.stocks.xoml?.runtime).toBeDefined();

    const a1 = advanceMarketPrices(s1, START_MS + 60_000);
    const a2 = advanceMarketPrices(s2, START_MS + 60_000);
    expect(a1.market).toEqual(a2.market);

    for (const spec of STOCK_CATALOG) {
      const price = Number(a1.market.stocks[spec.id]!.currentPrice);
      const fair = Number(spec.fairPrice);
      expect(price).toBeGreaterThanOrEqual(Math.max(0.01, fair * 0.02 - 0.01));
      expect(price).toBeLessThanOrEqual(fair * 25 + 0.01);
      expect(Number.isFinite(price)).toBe(true);
    }

    for (const spec of CRYPTO_CATALOG) {
      const price = Number(a1.market.crypto[spec.id]!.currentPrice);
      const fair = Number(spec.fairPrice);
      expect(price).toBeGreaterThanOrEqual(Math.max(0.01, fair * 0.02 - 0.01));
      expect(price).toBeLessThanOrEqual(fair * 25 + 0.01);
      expect(Number.isFinite(price)).toBe(true);
    }
  });

  it('handles stock buy/sell, weighted avg price, company control, and hourly dividends', () => {
    let state = createInitialGameState(42, START_MS);
    state = {
      ...state,
      profile: {
        ...state.profile,
        balance: '50000000.00',
        totalEarnedLifetime: '50000000.00',
      },
    };

    const buy1 = buyStockShares(state, 'xoml', 100, START_MS + 100);
    expect(buy1.ok).toBe(true);
    if (!buy1.ok) return;

    const summaryAfterBuy = getStockPortfolioSummary(buy1.state);
    expect(Number(summaryAfterBuy.hourlyDividends)).toBeGreaterThan(0);
    expect(Number(getFortuneBreakdown(buy1.state).stocks)).toBeGreaterThan(0);

    // 1 hour of passive stock dividends settles cleanly even with 0 businesses
    const afterHour = settleTimeElapsed(buy1.state, START_MS + 100 + 3_600_000);
    expect(Number(afterHour.summary.earned)).toBeGreaterThan(0);
    expect(afterHour.transaction?.type).toBe('offline_income');

    // Buy out remaining shares of XonMobyll (120,000 total)
    const buyAll = buyStockShares(afterHour.state, 'xoml', 119900, START_MS + 3_700_000);
    expect(buyAll.ok).toBe(true);
    if (!buyAll.ok) return;
    expect(getStockPortfolioSummary(buyAll.state).controlledCompaniesCount).toBe(1);

    // Selling 1000 shares reduces holding cleanly
    const sold = sellStockShares(buyAll.state, 'xoml', 1000, START_MS + 3_800_000);
    expect(sold.ok).toBe(true);
    if (sold.ok) {
      expect(getStockPortfolioSummary(sold.state).controlledCompaniesCount).toBe(0);
    }
  });

  it('handles real estate purchase, R2 renovation upgrades, hourly rent, and resale', () => {
    let state = createInitialGameState(99, START_MS);
    state = {
      ...state,
      profile: {
        ...state.profile,
        balance: '100000.00',
        totalEarnedLifetime: '100000.00',
      },
    };

    const bought = buyRealEstateProperty(state, 're_lisbon_studio', START_MS + 100);
    expect(bought.ok).toBe(true);
    if (!bought.ok) return;

    // Phase 1.6.6.1 (E4_focused_hybrid): re_lisbon_studio is residential/medium with base rent 632.50;
    // actual rent is deterministically inside [0.88x, 1.12x] => [556.60, 708.40].
    expect(bought.state.profile.balance).toBe('75000.00');
    const rentAfterBuy = Number(getRealEstateSummary(bought.state).totalHourlyRent);
    expect(rentAfterBuy).toBeGreaterThanOrEqual(556.6);
    expect(rentAfterBuy).toBeLessThanOrEqual(708.4);
    expect(getRealEstateSummary(bought.state).totalHourlyRent).toBe(bought.actualHourlyRent);
    expect(getFortuneBreakdown(bought.state).realEstate).toBe('25000.00');

    const upg = upgradeRealEstateProperty(bought.state, 're_lisbon_studio', START_MS + 200, 'rental');
    expect(upg.ok).toBe(true);
    if (!upg.ok) return;
    // R2 Lv1 renovation cost = 25000 * 0.25 = 6250 -> invested = 31250
    expect(upg.property.upgradeLevel).toBe(1);
    expect(upg.property.investedTotal).toBe('31250.00');
    expect(Number(getRealEstateSummary(upg.state).totalHourlyRent)).toBeGreaterThan(rentAfterBuy);

    // 1 hour rent settles cleanly
    const afterHour = settleTimeElapsed(upg.state, START_MS + 200 + 3_600_000);
    expect(Number(afterHour.summary.earned)).toBeGreaterThan(rentAfterBuy * 1.24);

    // Residential R2 resale = 90% of investedTotal (31250 * 0.90 = 28125.00)
    const sold = sellRealEstateProperty(afterHour.state, 're_lisbon_studio', START_MS + 3_700_000);
    expect(sold.ok).toBe(true);
    if (sold.ok) {
      expect(sold.resaleValue).toBe('28125.00');
      expect(sold.state.ownedProperties).toHaveLength(0);
    }
  });

  it('handles fractional crypto purchases and clean 100% exit without dust', () => {
    let state = createInitialGameState(55, START_MS);
    state = {
      ...state,
      profile: {
        ...state.profile,
        balance: '1000.00',
        totalEarnedLifetime: '1000.00',
      },
    };

    const bought = buyCryptoUsd(state, 'btcx', '100.00', START_MS + 100);
    expect(bought.ok).toBe(true);
    if (!bought.ok) return;

    expect(bought.state.profile.balance).toBe('900.00');
    expect(Number(bought.holding.quantity)).toBeGreaterThan(0);
    expect(Number(getCryptoPortfolioSummary(bought.state).totalValue)).toBeGreaterThan(95);
    expect(Number(getFortuneBreakdown(bought.state).crypto)).toBeGreaterThan(95);

    const sellHalf = sellCryptoFraction(bought.state, 'btcx', 0.5, START_MS + 200);
    expect(sellHalf.ok).toBe(true);
    if (!sellHalf.ok) return;
    expect(sellHalf.state.cryptoHoldings).toHaveLength(1);

    const sellAll = sellCryptoFraction(sellHalf.state, 'btcx', 1, START_MS + 300);
    expect(sellAll.ok).toBe(true);
    if (sellAll.ok) {
      expect(sellAll.state.cryptoHoldings).toHaveLength(0);
    }
  });

  it('backfills missing catalog entries and preserves short legacy histories honestly', () => {
    const state = createInitialGameState(123, START_MS);
    const { renolt: _dropped, ...restStocks } = state.market.stocks;
    const xomlShort = {
      ...state.market.stocks.xoml!,
      history: state.market.stocks.xoml!.history.slice(-12),
      history1m: undefined,
      candles15m: undefined,
      runtime: undefined,
    };

    const [patchedMarket] = ensureCatalogMarketEntries(
      {
        ...state.market,
        stocks: {
          ...restStocks,
          xoml: xomlShort,
        },
      },
      state.rng,
      START_MS + 1000,
    );

    // Missing catalog entries initialize honestly without fabricated historical crashes.
    expect(patchedMarket.stocks.renolt?.currentPrice).toBe('36.93');
    expect(patchedMarket.stocks.renolt?.history).toHaveLength(1);
    expect(patchedMarket.stocks.renolt?.runtime).toBeDefined();

    // Existing short legacy histories are preserved verbatim (never fabricated) with neutral runtime.
    expect(patchedMarket.stocks.xoml?.history).toHaveLength(12);
    expect(patchedMarket.stocks.xoml?.history).toEqual(xomlShort.history);
    expect(patchedMarket.stocks.xoml?.currentPrice).toBe(xomlShort.currentPrice);
    expect(patchedMarket.stocks.xoml?.runtime?.regime).toBe('calm');
    expect(patchedMarket.stocks.xoml?.runtime?.referencePrice).toBe(xomlShort.currentPrice);
    expect(patchedMarket.stocks.xoml?.history1m?.length).toBeGreaterThanOrEqual(1);
    expect(patchedMarket.stocks.xoml?.candles15m?.length).toBeGreaterThanOrEqual(1);
  });

  it('supports numeric quantity + Max crypto buy and sell cleanly', () => {
    let state = createInitialGameState(321, START_MS);
    state = {
      ...state,
      profile: {
        ...state.profile,
        balance: '1000.00',
        totalEarnedLifetime: '1000.00',
      },
    };

    const price = state.market.crypto.ethx!.currentPrice;
    const maxQty = getMaxAffordableCryptoQuantity(state.profile.balance, price);
    expect(Number(maxQty)).toBeGreaterThan(0);

    const boughtMax = buyCryptoQuantity(state, 'ethx', maxQty, START_MS + 100);
    expect(boughtMax.ok).toBe(true);
    if (!boughtMax.ok) return;

    const soldHalf = sellCryptoQuantity(boughtMax.state, 'ethx', '0.05', START_MS + 200);
    expect(soldHalf.ok).toBe(true);
    if (!soldHalf.ok) return;

    const remainingQty = soldHalf.state.cryptoHoldings[0]!.quantity;
    const soldRest = sellCryptoQuantity(soldHalf.state, 'ethx', remainingQty, START_MS + 300);
    expect(soldRest.ok).toBe(true);
    if (soldRest.ok) {
      expect(soldRest.state.cryptoHoldings).toHaveLength(0);
    }
  });
});
