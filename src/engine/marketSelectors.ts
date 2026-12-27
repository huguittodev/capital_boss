import {
  CRYPTO_CATALOG,
  FINANCIAL_MARKET_CONFIG,
  STOCK_CATALOG,
  findCryptoSpec,
  findStockSpec,
} from '@/config/markets';

import {
  ZERO_MONEY,
  addMoney,
  subMoney,
  toAssetPriceString,
  toDecimal,
  toMoneyString,
  type MoneyString,
} from './money';
import {
  getCryptoPortfolioSummary,
  getNetWorth,
  getStockPortfolioSummary,
} from './selectors';
import type {
  GameState,
  MarketAssetPriceState,
  MarketOhlcCandle,
  MarketTimeframeId,
} from './types';

export interface MarketTimeframeSeries {
  readonly timeframe: MarketTimeframeId;
  readonly available: boolean;
  readonly prices: readonly MoneyString[];
  readonly candles: readonly MarketOhlcCandle[];
  readonly stepMs: number;
  readonly high: MoneyString | null;
  readonly low: MoneyString | null;
  readonly changePct: number | null;
}

/**
 * Extracts strictly observable historical data for a requested chart timeframe.
 * Returns `available: false` when insufficient real history exists (never fabricates data).
 */
export function getAssetSeriesForTimeframe(
  priceState: MarketAssetPriceState,
  timeframe: MarketTimeframeId,
): MarketTimeframeSeries {
  const hist15s = priceState.history;
  const hist1m = priceState.history1m ?? [];
  const candles = priceState.candles15m ?? [];

  let prices: readonly MoneyString[] = [];
  let windowCandles: readonly MarketOhlcCandle[] = [];
  let stepMs = 60_000;
  let minRequired = 2;

  switch (timeframe) {
    case '15m':
      prices = hist15s.slice(-60);
      stepMs = 15_000;
      minRequired = 2;
      break;
    case '1h':
      prices = hist1m.length >= 2 ? hist1m.slice(-60) : hist15s;
      stepMs = hist1m.length >= 2 ? 60_000 : 15_000;
      minRequired = 10;
      break;
    case '4h':
      windowCandles = candles.slice(-16);
      prices = windowCandles.map((c) => c.c);
      stepMs = FINANCIAL_MARKET_CONFIG.CANDLE_15M_INTERVAL_MS;
      minRequired = 4;
      break;
    case '8h':
      windowCandles = candles.slice(-32);
      prices = windowCandles.map((c) => c.c);
      stepMs = FINANCIAL_MARKET_CONFIG.CANDLE_15M_INTERVAL_MS;
      minRequired = 8;
      break;
    case '24h':
      windowCandles = candles.slice(-96);
      prices = windowCandles.map((c) => c.c);
      stepMs = FINANCIAL_MARKET_CONFIG.CANDLE_15M_INTERVAL_MS;
      minRequired = 16;
      break;
  }

  const available = prices.length >= minRequired;
  if (!available) {
    return {
      timeframe,
      available: false,
      prices,
      candles: windowCandles,
      stepMs,
      high: null,
      low: null,
      changePct: null,
    };
  }

  let highDec = toDecimal(prices[0]!);
  let lowDec = highDec;

  if (windowCandles.length > 0) {
    highDec = toDecimal(windowCandles[0]!.h);
    lowDec = toDecimal(windowCandles[0]!.l);
    for (let i = 1; i < windowCandles.length; i += 1) {
      const c = windowCandles[i]!;
      const h = toDecimal(c.h);
      const l = toDecimal(c.l);
      if (h.greaterThan(highDec)) highDec = h;
      if (l.lessThan(lowDec)) lowDec = l;
    }
  } else {
    for (let i = 1; i < prices.length; i += 1) {
      const d = toDecimal(prices[i]!);
      if (d.greaterThan(highDec)) highDec = d;
      if (d.lessThan(lowDec)) lowDec = d;
    }
  }

  const firstNum = toDecimal(prices[0]!).toNumber();
  const lastNum = toDecimal(prices[prices.length - 1]!).toNumber();
  const changePct =
    firstNum > 0 && Number.isFinite(lastNum) ? ((lastNum - firstNum) / firstNum) * 100 : null;

  return {
    timeframe,
    available: true,
    prices,
    candles: windowCandles,
    stepMs,
    high: toAssetPriceString(highDec),
    low: toAssetPriceString(lowDec),
    changePct: changePct !== null && Number.isFinite(changePct) ? changePct : null,
  };
}

export interface AssetMarketIndicators {
  readonly assetId: string;
  readonly kind: 'stock' | 'crypto';
  readonly currentPrice: MoneyString;
  readonly previousPrice: MoneyString;
  readonly change15mPct: number | null;
  readonly change1hPct: number | null;
  readonly change24hPct: number | null;
  readonly recentHigh: MoneyString | null;
  readonly recentLow: MoneyString | null;
  /** Percentage drawdown from observable recent high (<= 0 when below high). */
  readonly drawdownFromHighPct: number | null;
  /** Percentage gain from observable recent low (>= 0 when above low). */
  readonly reboundFromLowPct: number | null;
  /** Short-horizon observable momentum (% change over last 15m close-to-close). */
  readonly momentum15mPct: number | null;
  /** Sample std-dev of 1m log-returns (%) over retained fine history. */
  readonly observedVolatilityPct: number | null;
  readonly dividendHourlyRate: number;
  readonly sideFeeRate: string;
  readonly ownedQuantity: string;
  readonly positionValue: MoneyString;
  readonly costBasis: MoneyString;
  readonly unrealizedPnL: MoneyString;
  readonly unrealizedPnLPct: number | null;
}

function computePctChange(prices: readonly MoneyString[], lookbackIndexOffset: number): number | null {
  if (prices.length < 2) return null;
  const idx = prices.length - 1 - lookbackIndexOffset;
  if (idx < 0) return null;
  const start = toDecimal(prices[idx]!).toNumber();
  const end = toDecimal(prices[prices.length - 1]!).toNumber();
  if (start <= 0 || !Number.isFinite(end)) return null;
  return ((end - start) / start) * 100;
}

function computeObservedVolatilityPct(prices1m: readonly MoneyString[]): number | null {
  if (prices1m.length < 6) return null;
  const rets: number[] = [];
  for (let i = 1; i < prices1m.length; i += 1) {
    const prev = toDecimal(prices1m[i - 1]!).toNumber();
    const cur = toDecimal(prices1m[i]!).toNumber();
    if (prev > 0 && cur > 0) {
      rets.push(Math.log(cur / prev));
    }
  }
  if (rets.length < 5) return null;
  const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
  const variance = rets.reduce((a, r) => a + (r - mean) * (r - mean), 0) / rets.length;
  const stdPct = Math.sqrt(Math.max(0, variance)) * 100;
  return Number.isFinite(stdPct) ? stdPct : null;
}

/**
 * Pure observable market indicators selector.
 * STRICT INVARIANT: Never exposes hidden `regime`, `regimeDurationMinutes`, `referencePrice`,
 * `regimeAnchorPrice`, or future PRNG outcomes.
 */
export function getAssetMarketIndicators(
  state: GameState,
  kind: 'stock' | 'crypto',
  assetId: string,
): AssetMarketIndicators | null {
  const priceState =
    kind === 'stock' ? state.market.stocks[assetId] : state.market.crypto[assetId];
  if (!priceState) return null;

  const stockSpec = kind === 'stock' ? findStockSpec(assetId) : undefined;
  const cryptoSpec = kind === 'crypto' ? findCryptoSpec(assetId) : undefined;
  if (kind === 'stock' && !stockSpec) return null;
  if (kind === 'crypto' && !cryptoSpec) return null;

  const hist1m = priceState.history1m ?? [];
  const candles = priceState.candles15m ?? [];
  const currentDec = toDecimal(priceState.currentPrice);
  const currentNum = currentDec.toNumber();

  let recentHighDec = currentDec;
  let recentLowDec = currentDec;
  let hasRange = false;

  if (candles.length > 0) {
    hasRange = true;
    recentHighDec = toDecimal(candles[0]!.h);
    recentLowDec = toDecimal(candles[0]!.l);
    for (let i = 1; i < candles.length; i += 1) {
      const c = candles[i]!;
      const h = toDecimal(c.h);
      const l = toDecimal(c.l);
      if (h.greaterThan(recentHighDec)) recentHighDec = h;
      if (l.lessThan(recentLowDec)) recentLowDec = l;
    }
  } else if (hist1m.length >= 2) {
    hasRange = true;
    recentHighDec = toDecimal(hist1m[0]!);
    recentLowDec = recentHighDec;
    for (let i = 1; i < hist1m.length; i += 1) {
      const d = toDecimal(hist1m[i]!);
      if (d.greaterThan(recentHighDec)) recentHighDec = d;
      if (d.lessThan(recentLowDec)) recentLowDec = d;
    }
  }

  const highNum = recentHighDec.toNumber();
  const lowNum = recentLowDec.toNumber();
  const drawdownFromHighPct =
    hasRange && highNum > 0 ? ((currentNum - highNum) / highNum) * 100 : null;
  const reboundFromLowPct =
    hasRange && lowNum > 0 ? ((currentNum - lowNum) / lowNum) * 100 : null;

  const change15mPct =
    hist1m.length >= 16
      ? computePctChange(hist1m, 15)
      : computePctChange(priceState.history, Math.min(59, priceState.history.length - 1));
  const change1hPct = hist1m.length >= 61 ? computePctChange(hist1m, 60) : null;
  const change24hPct =
    candles.length >= 16
      ? (() => {
          const open = toDecimal(candles[0]!.o).toNumber();
          return open > 0 ? ((currentNum - open) / open) * 100 : null;
        })()
      : null;

  let ownedQuantity = '0';
  let positionValue: MoneyString = ZERO_MONEY;
  let costBasis: MoneyString = ZERO_MONEY;
  if (kind === 'stock') {
    const h = state.stockHoldings.find((item) => item.stockId === assetId);
    if (h) {
      ownedQuantity = String(h.shares);
      positionValue = toMoneyString(currentDec.times(h.shares));
      costBasis = h.totalCostBasis ?? toMoneyString(toDecimal(h.averageBuyPrice).times(h.shares));
    }
  } else {
    const h = state.cryptoHoldings.find((item) => item.cryptoId === assetId);
    if (h) {
      ownedQuantity = h.quantity;
      positionValue = toMoneyString(currentDec.times(toDecimal(h.quantity)));
      costBasis = h.totalCostBasis;
    }
  }

  const unrealizedPnL = subMoney(positionValue, costBasis);
  const basisNum = toDecimal(costBasis).toNumber();
  const unrealizedPnLPct =
    basisNum > 0 ? (toDecimal(unrealizedPnL).toNumber() / basisNum) * 100 : null;

  return {
    assetId,
    kind,
    currentPrice: priceState.currentPrice,
    previousPrice: priceState.previousPrice,
    change15mPct,
    change1hPct,
    change24hPct,
    recentHigh: hasRange ? toAssetPriceString(recentHighDec) : null,
    recentLow: hasRange ? toAssetPriceString(recentLowDec) : null,
    drawdownFromHighPct,
    reboundFromLowPct,
    momentum15mPct: change15mPct,
    observedVolatilityPct: computeObservedVolatilityPct(hist1m),
    dividendHourlyRate: stockSpec?.dividendHourlyRate ?? 0,
    sideFeeRate:
      kind === 'stock'
        ? FINANCIAL_MARKET_CONFIG.FEES.STOCK_SIDE_RATE
        : FINANCIAL_MARKET_CONFIG.FEES.CRYPTO_SIDE_RATE,
    ownedQuantity,
    positionValue,
    costBasis,
    unrealizedPnL,
    unrealizedPnLPct,
  };
}

export interface FinancialPortfolioReport {
  readonly cashBalance: MoneyString;
  readonly stocksValue: MoneyString;
  readonly cryptoValue: MoneyString;
  readonly portfolioValue: MoneyString;
  readonly acquisitionCost: MoneyString;
  readonly unrealizedPnL: MoneyString;
  readonly realizedPnL: MoneyString;
  readonly dividendIncome: MoneyString;
  readonly transactionFeesPaid: MoneyString;
  /** Realized + Unrealized + Dividends (fees already reflected in cost basis & net proceeds). */
  readonly totalFinancialReturn: MoneyString;
  readonly netWorth: MoneyString;
}

export function getFinancialPortfolioReport(state: GameState): FinancialPortfolioReport {
  const stockSummary = getStockPortfolioSummary(state);
  const cryptoSummary = getCryptoPortfolioSummary(state);
  const portfolioValue = addMoney(stockSummary.totalValue, cryptoSummary.totalValue);
  const acquisitionCost = addMoney(stockSummary.totalCostBasis, cryptoSummary.totalCostBasis);
  const unrealizedPnL = subMoney(portfolioValue, acquisitionCost);
  const realizedPnL = state.financialStats?.totalRealizedProfit ?? ZERO_MONEY;
  const dividendIncome = state.financialStats?.totalDividendsEarned ?? ZERO_MONEY;
  const transactionFeesPaid = state.financialStats?.totalFeesPaid ?? ZERO_MONEY;
  const totalFinancialReturn = addMoney(addMoney(unrealizedPnL, realizedPnL), dividendIncome);

  return {
    cashBalance: state.profile.balance,
    stocksValue: stockSummary.totalValue,
    cryptoValue: cryptoSummary.totalValue,
    portfolioValue,
    acquisitionCost,
    unrealizedPnL,
    realizedPnL,
    dividendIncome,
    transactionFeesPaid,
    totalFinancialReturn,
    netWorth: getNetWorth(state),
  };
}

export interface ObservableMarketOpportunitySummary {
  readonly depressedStocks: readonly string[];
  readonly depressedCrypto: readonly string[];
  readonly risingMomentumAssets: readonly string[];
  readonly stabilizingAfterDropAssets: readonly string[];
  readonly dividendPayers: readonly string[];
  readonly distinctCategoriesCount: number;
}

/**
 * Classifies strictly observable market candidates (never guarantees profitable outcomes).
 */
export function getObservableMarketOpportunities(
  state: GameState,
): ObservableMarketOpportunitySummary {
  const depressedStocks: string[] = [];
  const depressedCrypto: string[] = [];
  const risingMomentumAssets: string[] = [];
  const stabilizingAfterDropAssets: string[] = [];
  const dividendPayers: string[] = [];

  for (const spec of STOCK_CATALOG) {
    const ind = getAssetMarketIndicators(state, 'stock', spec.id);
    if (!ind) continue;
    if (spec.dividendHourlyRate >= FINANCIAL_MARKET_CONFIG.DIVIDEND_HIGHLIGHT_MIN_RATE) {
      dividendPayers.push(spec.id);
    }
    if (ind.drawdownFromHighPct !== null && ind.drawdownFromHighPct <= -22) {
      depressedStocks.push(spec.id);
      if (ind.change15mPct !== null && ind.change15mPct >= 1.5) {
        stabilizingAfterDropAssets.push(spec.id);
      }
    }
    if (
      ind.reboundFromLowPct !== null &&
      ind.reboundFromLowPct >= 20 &&
      ind.change15mPct !== null &&
      ind.change15mPct >= 4
    ) {
      risingMomentumAssets.push(spec.id);
    }
  }

  for (const spec of CRYPTO_CATALOG) {
    const ind = getAssetMarketIndicators(state, 'crypto', spec.id);
    if (!ind) continue;
    if (ind.drawdownFromHighPct !== null && ind.drawdownFromHighPct <= -40) {
      depressedCrypto.push(spec.id);
      if (ind.change15mPct !== null && ind.change15mPct >= 2.0) {
        stabilizingAfterDropAssets.push(spec.id);
      }
    }
    if (
      ind.reboundFromLowPct !== null &&
      ind.reboundFromLowPct >= 25 &&
      ind.change15mPct !== null &&
      ind.change15mPct >= 5
    ) {
      risingMomentumAssets.push(spec.id);
    }
  }

  const distinctCategoriesCount =
    (depressedStocks.length > 0 ? 1 : 0) +
    (depressedCrypto.length > 0 ? 1 : 0) +
    (risingMomentumAssets.length > 0 ? 1 : 0) +
    (stabilizingAfterDropAssets.length > 0 ? 1 : 0);

  return {
    depressedStocks,
    depressedCrypto,
    risingMomentumAssets,
    stabilizingAfterDropAssets,
    dividendPayers,
    distinctCategoriesCount,
  };
}
