import { ECONOMY_CONFIG } from '@/config/economy';
import {
  CRYPTO_CATALOG,
  FINANCIAL_MARKET_CONFIG,
  STOCK_CATALOG,
  findCryptoSpec,
  findStockSpec,
} from '@/config/markets';

import { getAssetMarketIndicators } from './marketSelectors';
import {
  ZERO_MONEY,
  toDecimal,
  toMoneyString,
  type MoneyString,
} from './money';
import type {
  FinancialMarketEvent,
  GameState,
  MarketAssetPriceState,
  MarketOhlcCandle,
  MarketSectorId,
  MarketTimeframeId,
  TimestampMs,
} from './types';

export type AssetDiscoveryTag =
  | 'deep_decline'
  | 'moderate_decline'
  | 'stabilizing'
  | 'positive_momentum'
  | 'high_volatility'
  | 'dividend_payer';

export type AssetCoverageLabel = '15m' | '1h' | '4h' | '8h' | '24h' | 'limited';

export type MarketAssetClassFilter = 'all' | 'stock' | 'crypto';

export type MarketFilterId =
  | 'all'
  | 'stocks'
  | 'crypto'
  | 'owned'
  | 'watchlist'
  | 'deep_decline'
  | 'momentum'
  | 'stabilizing'
  | 'dividends'
  | 'high_volatility';

export type MarketSortId =
  | 'default'
  | 'largest_decline'
  | 'largest_gain'
  | 'price_desc'
  | 'price_asc'
  | 'dividend_desc'
  | 'volatility_desc'
  | 'portfolio_value_desc'
  | 'pnl_desc'
  | 'alphabetical';

export type PortfolioHoldingSortId =
  | 'value_desc'
  | 'profit_desc'
  | 'loss_desc'
  | 'return_pct_desc'
  | 'alphabetical';

export interface ObservableAssetViewModel {
  readonly assetId: string;
  readonly kind: 'stock' | 'crypto';
  readonly name: string;
  readonly symbol: string;
  readonly accentColor: string;
  readonly sector: MarketSectorId;
  readonly catalogOrder: number;
  readonly currentPrice: MoneyString;
  readonly previousPrice: MoneyString;
  readonly change15mPct: number | null;
  readonly change1hPct: number | null;
  readonly change24hPct: number | null;
  readonly primaryChangePct: number;
  readonly primaryChangePeriod: '15m' | '1h' | '24h' | 'tick';
  readonly recentHigh: MoneyString | null;
  readonly recentLow: MoneyString | null;
  readonly drawdownFromHighPct: number | null;
  readonly reboundFromLowPct: number | null;
  readonly observedVolatilityPct: number | null;
  readonly coverageMinutes: number;
  readonly coverageLabel: AssetCoverageLabel;
  readonly dividendHourlyRate: number;
  readonly estimatedHourlyDividend: MoneyString;
  readonly sideFeeRate: string;
  readonly ownedQuantity: string;
  readonly ownedShares: number;
  readonly positionValue: MoneyString;
  readonly costBasis: MoneyString;
  readonly averageBuyPrice: MoneyString | null;
  readonly unrealizedPnL: MoneyString;
  readonly unrealizedPnLPct: number | null;
  readonly isOwned: boolean;
  readonly isWatchlisted: boolean;
  readonly sparkline: readonly number[];
  readonly tags: readonly AssetDiscoveryTag[];
}

export interface ChartLinePoint {
  readonly t: TimestampMs;
  readonly price: number;
  readonly priceStr: MoneyString;
}

export interface FinancialChartSeries {
  readonly timeframe: MarketTimeframeId;
  readonly available: boolean;
  readonly candlesAvailable: boolean;
  readonly linePoints: readonly ChartLinePoint[];
  readonly candles: readonly MarketOhlcCandle[];
  readonly stepMs: number;
  readonly coverageMinutes: number;
  readonly targetMinutes: number;
  readonly isPartialCoverage: boolean;
  readonly isLastCandleForming: boolean;
  readonly periodHigh: MoneyString | null;
  readonly periodLow: MoneyString | null;
  readonly periodChangePct: number | null;
}

export interface RankedMarketDiscovery {
  readonly deepDeclines: readonly ObservableAssetViewModel[];
  readonly topGainers: readonly ObservableAssetViewModel[];
  readonly topLosers: readonly ObservableAssetViewModel[];
  readonly stabilizing: readonly ObservableAssetViewModel[];
  readonly risingMomentum: readonly ObservableAssetViewModel[];
  readonly highVolatility: readonly ObservableAssetViewModel[];
  readonly dividendLeaders: readonly ObservableAssetViewModel[];
}

export interface PortfolioAllocationSlice {
  readonly key: string;
  readonly label: string;
  readonly value: MoneyString;
  readonly pct: number;
  readonly color: string;
  readonly kind: 'stock' | 'crypto' | 'other';
}

export interface PortfolioAllocationSummary {
  readonly totalValue: MoneyString;
  readonly stocksValue: MoneyString;
  readonly cryptoValue: MoneyString;
  readonly stocksPct: number;
  readonly cryptoPct: number;
  readonly topSlices: readonly PortfolioAllocationSlice[];
}

export interface ObservableMarketNewsItem extends FinancialMarketEvent {
  /** Non-negative age relative to the central simulation clock (`state.lastTickAtMs`). */
  readonly ageMs: number;
}

const SPARKLINE_MAX_POINTS = 24;
const ONE_MINUTE_MS = 60_000;
const FIVE_MINUTES_MS = 300_000;
const FIFTEEN_MINUTES_MS = FINANCIAL_MARKET_CONFIG.CANDLE_15M_INTERVAL_MS;
const TICK_15S_MS = ECONOMY_CONFIG.MARKET_TICK_INTERVAL_MS;
const OTHER_SLICE_COLOR = '#52525B';

const TIMEFRAME_TARGET_MINUTES: Readonly<Record<MarketTimeframeId, number>> = {
  '15m': 15,
  '1h': 60,
  '4h': 240,
  '8h': 480,
  '24h': 1440,
};

function computeCoverageMinutes(priceState: MarketAssetPriceState): number {
  const candlesMins = (priceState.candles15m?.length ?? 0) * 15;
  const hist1mMins = priceState.history1m?.length ?? 0;
  const hist15sMins = priceState.history.length * 0.25;
  return Math.max(candlesMins, hist1mMins, hist15sMins);
}

function resolveCoverageLabel(coverageMinutes: number): AssetCoverageLabel {
  if (coverageMinutes >= 1440 * 0.85) return '24h';
  if (coverageMinutes >= 480 * 0.85) return '8h';
  if (coverageMinutes >= 240 * 0.85) return '4h';
  if (coverageMinutes >= 60 * 0.85) return '1h';
  if (coverageMinutes >= 15 * 0.85) return '15m';
  return 'limited';
}

function computeTickChangePct(currentPrice: MoneyString, previousPrice: MoneyString): number {
  const prev = Number(previousPrice);
  const cur = Number(currentPrice);
  if (!(prev > 0 && Number.isFinite(prev) && Number.isFinite(cur))) {
    return 0;
  }
  return ((cur - prev) / prev) * 100;
}

/**
 * Downsamples a series while preserving first point, last point, and per-bucket
 * min/max extrema in strict chronological order without fabricating prices.
 */
export function downsampleChartPointsPreservingExtrema<T>(
  points: readonly T[],
  maxPoints: number,
  getValue: (point: T) => number,
): readonly T[] {
  const safeMax = Math.max(2, Math.floor(maxPoints));
  if (points.length <= safeMax) {
    return [...points];
  }

  const lastIdx = points.length - 1;
  const innerTarget = safeMax - 2;
  const bucketCount = Math.max(1, Math.floor(innerTarget / 2));
  const innerLen = points.length - 2;
  const out: T[] = [points[0]!];

  for (let b = 0; b < bucketCount; b += 1) {
    const start = 1 + Math.floor((b * innerLen) / bucketCount);
    const end = 1 + Math.floor(((b + 1) * innerLen) / bucketCount);
    if (start >= end) continue;

    let minIdx = start;
    let maxIdx = start;
    let minVal = getValue(points[start]!);
    let maxVal = minVal;

    for (let i = start + 1; i < end; i += 1) {
      const v = getValue(points[i]!);
      if (v < minVal) {
        minVal = v;
        minIdx = i;
      }
      if (v > maxVal) {
        maxVal = v;
        maxIdx = i;
      }
    }

    if (minIdx === maxIdx) {
      out.push(points[minIdx]!);
    } else if (minIdx < maxIdx) {
      out.push(points[minIdx]!, points[maxIdx]!);
    } else {
      out.push(points[maxIdx]!, points[minIdx]!);
    }
  }

  out.push(points[lastIdx]!);
  return out;
}

/**
 * O(1) clamped nearest-point index lookup for touch scrubbing across chart canvases.
 */
export function findNearestChartPointIndex(count: number, normalizedX: number): number {
  if (count <= 1 || !Number.isFinite(normalizedX)) {
    return 0;
  }
  const clamped = Math.max(0, Math.min(1, normalizedX));
  return Math.min(count - 1, Math.max(0, Math.round(clamped * (count - 1))));
}

function buildSparkline(priceState: MarketAssetPriceState): readonly number[] {
  const source =
    priceState.history1m && priceState.history1m.length >= 2
      ? priceState.history1m.slice(-60)
      : priceState.history.slice(-60);
  const nums: number[] = [];
  for (let i = 0; i < source.length; i += 1) {
    const n = Number(source[i]);
    if (Number.isFinite(n) && n > 0) {
      nums.push(n);
    }
  }
  if (nums.length === 0) {
    const fallback = Number(priceState.currentPrice);
    return Number.isFinite(fallback) && fallback > 0 ? [fallback] : [0];
  }
  return downsampleChartPointsPreservingExtrema(nums, SPARKLINE_MAX_POINTS, (v) => v);
}

function deriveObservableTags(
  kind: 'stock' | 'crypto',
  drawdownFromHighPct: number | null,
  reboundFromLowPct: number | null,
  change15mPct: number | null,
  observedVolatilityPct: number | null,
  dividendHourlyRate: number,
): readonly AssetDiscoveryTag[] {
  const tags: AssetDiscoveryTag[] = [];
  const deepLimit = kind === 'stock' ? -30 : -45;
  const moderateLimit = kind === 'stock' ? -15 : -25;
  const volLimit = kind === 'stock' ? 0.8 : 1.6;

  const isDeep = drawdownFromHighPct !== null && drawdownFromHighPct <= deepLimit;
  const isModerate =
    !isDeep && drawdownFromHighPct !== null && drawdownFromHighPct <= moderateLimit;

  if (isDeep) {
    tags.push('deep_decline');
  } else if (isModerate) {
    tags.push('moderate_decline');
  }

  if ((isDeep || isModerate) && change15mPct !== null && change15mPct >= 1.5) {
    tags.push('stabilizing');
  }

  if (
    reboundFromLowPct !== null &&
    reboundFromLowPct >= 20 &&
    change15mPct !== null &&
    change15mPct >= 3.5
  ) {
    tags.push('positive_momentum');
  }

  if (observedVolatilityPct !== null && observedVolatilityPct >= volLimit) {
    tags.push('high_volatility');
  }

  if (kind === 'stock' && dividendHourlyRate >= FINANCIAL_MARKET_CONFIG.DIVIDEND_HIGHLIGHT_MIN_RATE) {
    tags.push('dividend_payer');
  }

  return tags;
}

/**
 * Pure observable presentation selector for all 26 financial assets.
 * STRICT INVARIANT: Never reads `priceState.runtime`, regimes, reference prices, or RNG state.
 */
export function getObservableAssetViewModels(
  state: GameState,
): readonly ObservableAssetViewModel[] {
  const watchlistSet = new Set(state.market.watchlist ?? []);
  const stockHoldingsMap = new Map(state.stockHoldings.map((h) => [h.stockId, h]));
  const cryptoHoldingsMap = new Map(state.cryptoHoldings.map((h) => [h.cryptoId, h]));
  const out: ObservableAssetViewModel[] = [];

  for (let i = 0; i < STOCK_CATALOG.length; i += 1) {
    const spec = STOCK_CATALOG[i]!;
    const priceState = state.market.stocks[spec.id];
    const ind = getAssetMarketIndicators(state, 'stock', spec.id);
    if (!priceState || !ind) continue;

    const holding = stockHoldingsMap.get(spec.id);
    const ownedShares =
      holding && holding.shares > 0 && Number.isFinite(holding.shares) ? holding.shares : 0;
    const isOwned = ownedShares > 0;
    const coverageMinutes = computeCoverageMinutes(priceState);
    const estimatedHourlyDividend = isOwned
      ? toMoneyString(
          toDecimal(priceState.currentPrice)
            .times(ownedShares)
            .times(toDecimal(spec.dividendHourlyRate)),
        )
      : ZERO_MONEY;

    const primaryChangePeriod: ObservableAssetViewModel['primaryChangePeriod'] =
      ind.change1hPct !== null
        ? '1h'
        : ind.change15mPct !== null
          ? '15m'
          : 'tick';
    const primaryChangePct =
      primaryChangePeriod === '1h'
        ? ind.change1hPct!
        : primaryChangePeriod === '15m'
          ? ind.change15mPct!
          : computeTickChangePct(priceState.currentPrice, priceState.previousPrice);

    out.push({
      assetId: spec.id,
      kind: 'stock',
      name: spec.name,
      symbol: spec.ticker,
      accentColor: spec.accentColor,
      sector: spec.sector,
      catalogOrder: i,
      currentPrice: ind.currentPrice,
      previousPrice: ind.previousPrice,
      change15mPct: ind.change15mPct,
      change1hPct: ind.change1hPct,
      change24hPct: ind.change24hPct,
      primaryChangePct,
      primaryChangePeriod,
      recentHigh: ind.recentHigh,
      recentLow: ind.recentLow,
      drawdownFromHighPct: ind.drawdownFromHighPct,
      reboundFromLowPct: ind.reboundFromLowPct,
      observedVolatilityPct: ind.observedVolatilityPct,
      coverageMinutes,
      coverageLabel: resolveCoverageLabel(coverageMinutes),
      dividendHourlyRate: spec.dividendHourlyRate,
      estimatedHourlyDividend,
      sideFeeRate: ind.sideFeeRate,
      ownedQuantity: ind.ownedQuantity,
      ownedShares,
      positionValue: ind.positionValue,
      costBasis: ind.costBasis,
      averageBuyPrice: isOwned && holding ? holding.averageBuyPrice : null,
      unrealizedPnL: ind.unrealizedPnL,
      unrealizedPnLPct: ind.unrealizedPnLPct,
      isOwned,
      isWatchlisted: watchlistSet.has(spec.id),
      sparkline: buildSparkline(priceState),
      tags: deriveObservableTags(
        'stock',
        ind.drawdownFromHighPct,
        ind.reboundFromLowPct,
        ind.change15mPct,
        ind.observedVolatilityPct,
        spec.dividendHourlyRate,
      ),
    });
  }

  for (let i = 0; i < CRYPTO_CATALOG.length; i += 1) {
    const spec = CRYPTO_CATALOG[i]!;
    const priceState = state.market.crypto[spec.id];
    const ind = getAssetMarketIndicators(state, 'crypto', spec.id);
    if (!priceState || !ind) continue;

    const holding = cryptoHoldingsMap.get(spec.id);
    const heldDec = holding ? toDecimal(holding.quantity) : toDecimal(0);
    const isOwned = heldDec.greaterThan(0);
    const coverageMinutes = computeCoverageMinutes(priceState);

    const primaryChangePeriod: ObservableAssetViewModel['primaryChangePeriod'] =
      ind.change1hPct !== null
        ? '1h'
        : ind.change15mPct !== null
          ? '15m'
          : 'tick';
    const primaryChangePct =
      primaryChangePeriod === '1h'
        ? ind.change1hPct!
        : primaryChangePeriod === '15m'
          ? ind.change15mPct!
          : computeTickChangePct(priceState.currentPrice, priceState.previousPrice);

    const averageBuyPrice =
      isOwned && holding
        ? toMoneyString(toDecimal(holding.totalCostBasis).dividedBy(heldDec), 6).replace(
            /(\.\d{2,}?)0+$/,
            '$1',
          )
        : null;

    out.push({
      assetId: spec.id,
      kind: 'crypto',
      name: spec.name,
      symbol: spec.symbol,
      accentColor: spec.accentColor,
      sector: spec.sector,
      catalogOrder: STOCK_CATALOG.length + i,
      currentPrice: ind.currentPrice,
      previousPrice: ind.previousPrice,
      change15mPct: ind.change15mPct,
      change1hPct: ind.change1hPct,
      change24hPct: ind.change24hPct,
      primaryChangePct,
      primaryChangePeriod,
      recentHigh: ind.recentHigh,
      recentLow: ind.recentLow,
      drawdownFromHighPct: ind.drawdownFromHighPct,
      reboundFromLowPct: ind.reboundFromLowPct,
      observedVolatilityPct: ind.observedVolatilityPct,
      coverageMinutes,
      coverageLabel: resolveCoverageLabel(coverageMinutes),
      dividendHourlyRate: 0,
      estimatedHourlyDividend: ZERO_MONEY,
      sideFeeRate: ind.sideFeeRate,
      ownedQuantity: ind.ownedQuantity,
      ownedShares: 0,
      positionValue: ind.positionValue,
      costBasis: ind.costBasis,
      averageBuyPrice,
      unrealizedPnL: ind.unrealizedPnL,
      unrealizedPnLPct: ind.unrealizedPnLPct,
      isOwned,
      isWatchlisted: watchlistSet.has(spec.id),
      sparkline: buildSparkline(priceState),
      tags: deriveObservableTags(
        'crypto',
        ind.drawdownFromHighPct,
        ind.reboundFromLowPct,
        ind.change15mPct,
        ind.observedVolatilityPct,
        0,
      ),
    });
  }

  return out;
}

export interface RankedDiscoveryOptions {
  readonly maxPerSection?: number;
  readonly declineThresholdPct?: number;
}

/**
 * Ranks strictly observable movements into capped discovery lists without mutating input.
 */
export function getRankedMarketDiscovery(
  models: readonly ObservableAssetViewModel[],
  options?: RankedDiscoveryOptions,
): RankedMarketDiscovery {
  const max = Math.max(1, options?.maxPerSection ?? 4);
  const declineThreshold = Math.abs(options?.declineThresholdPct ?? 25);

  const deepDeclines = [...models]
    .filter((m) => m.drawdownFromHighPct !== null && m.drawdownFromHighPct <= -declineThreshold)
    .sort((a, b) => {
      const diff = (a.drawdownFromHighPct ?? 0) - (b.drawdownFromHighPct ?? 0);
      return diff !== 0 ? diff : a.catalogOrder - b.catalogOrder;
    })
    .slice(0, max);

  const topGainers = [...models]
    .filter((m) => m.primaryChangePct > 0)
    .sort((a, b) => {
      const diff = b.primaryChangePct - a.primaryChangePct;
      return diff !== 0 ? diff : a.catalogOrder - b.catalogOrder;
    })
    .slice(0, max);

  const topLosers = [...models]
    .filter((m) => m.primaryChangePct < 0)
    .sort((a, b) => {
      const diff = a.primaryChangePct - b.primaryChangePct;
      return diff !== 0 ? diff : a.catalogOrder - b.catalogOrder;
    })
    .slice(0, max);

  const stabilizing = [...models]
    .filter((m) => m.tags.includes('stabilizing'))
    .sort((a, b) => {
      const diff = (a.drawdownFromHighPct ?? 0) - (b.drawdownFromHighPct ?? 0);
      return diff !== 0 ? diff : a.catalogOrder - b.catalogOrder;
    })
    .slice(0, max);

  const risingMomentum = [...models]
    .filter((m) => m.tags.includes('positive_momentum'))
    .sort((a, b) => {
      const diff = (b.change15mPct ?? 0) - (a.change15mPct ?? 0);
      return diff !== 0 ? diff : a.catalogOrder - b.catalogOrder;
    })
    .slice(0, max);

  const highVolatility = [...models]
    .filter((m) => m.observedVolatilityPct !== null)
    .sort((a, b) => {
      const diff = (b.observedVolatilityPct ?? 0) - (a.observedVolatilityPct ?? 0);
      return diff !== 0 ? diff : a.catalogOrder - b.catalogOrder;
    })
    .slice(0, max);

  const dividendLeaders = [...models]
    .filter((m) => m.kind === 'stock' && m.dividendHourlyRate > 0)
    .sort((a, b) => {
      const diff = b.dividendHourlyRate - a.dividendHourlyRate;
      return diff !== 0 ? diff : a.catalogOrder - b.catalogOrder;
    })
    .slice(0, max);

  return {
    deepDeclines,
    topGainers,
    topLosers,
    stabilizing,
    risingMomentum,
    highVolatility,
    dividendLeaders,
  };
}

export interface MarketFilterSortOptions {
  readonly searchQuery?: string;
  readonly assetClass?: MarketAssetClassFilter;
  readonly filter?: MarketFilterId;
  readonly sort?: MarketSortId;
  readonly declineThresholdPct?: number;
}

/**
 * Pure, immutable, tie-broken search, filter, and sort helper.
 */
export function filterAndSortMarketAssets(
  models: readonly ObservableAssetViewModel[],
  options: MarketFilterSortOptions = {},
): readonly ObservableAssetViewModel[] {
  const {
    searchQuery = '',
    assetClass = 'all',
    filter = 'all',
    declineThresholdPct = 25,
  } = options;

  let sort: MarketSortId = options.sort ?? 'default';
  if (assetClass === 'crypto' && sort === 'dividend_desc') {
    sort = 'default';
  }

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const threshold = -Math.abs(declineThresholdPct);

  const filtered = models.filter((m) => {
    if (assetClass !== 'all' && m.kind !== assetClass) return false;
    if (normalizedQuery.length > 0) {
      const matchName = m.name.toLowerCase().includes(normalizedQuery);
      const matchSymbol = m.symbol.toLowerCase().includes(normalizedQuery);
      if (!matchName && !matchSymbol) return false;
    }

    switch (filter) {
      case 'stocks':
        return m.kind === 'stock';
      case 'crypto':
        return m.kind === 'crypto';
      case 'owned':
        return m.isOwned;
      case 'watchlist':
        return m.isWatchlisted;
      case 'deep_decline':
        return m.drawdownFromHighPct !== null && m.drawdownFromHighPct <= threshold;
      case 'momentum':
        return m.tags.includes('positive_momentum');
      case 'stabilizing':
        return m.tags.includes('stabilizing');
      case 'dividends':
        return m.kind === 'stock' && m.dividendHourlyRate > 0;
      case 'high_volatility':
        return m.tags.includes('high_volatility');
      case 'all':
      default:
        return true;
    }
  });

  if (sort === 'default') {
    return filtered;
  }

  return [...filtered].sort((a, b) => {
    let cmp = 0;
    switch (sort) {
      case 'largest_decline':
        cmp = (a.drawdownFromHighPct ?? 0) - (b.drawdownFromHighPct ?? 0);
        break;
      case 'largest_gain':
        cmp = b.primaryChangePct - a.primaryChangePct;
        break;
      case 'price_desc':
        cmp = toDecimal(b.currentPrice).comparedTo(toDecimal(a.currentPrice));
        break;
      case 'price_asc':
        cmp = toDecimal(a.currentPrice).comparedTo(toDecimal(b.currentPrice));
        break;
      case 'dividend_desc':
        cmp = b.dividendHourlyRate - a.dividendHourlyRate;
        break;
      case 'volatility_desc':
        cmp = (b.observedVolatilityPct ?? -1) - (a.observedVolatilityPct ?? -1);
        break;
      case 'portfolio_value_desc':
        cmp = toDecimal(b.positionValue).comparedTo(toDecimal(a.positionValue));
        break;
      case 'pnl_desc':
        cmp = toDecimal(b.unrealizedPnL).comparedTo(toDecimal(a.unrealizedPnL));
        break;
      case 'alphabetical':
        cmp = a.name.localeCompare(b.name);
        break;
    }
    return cmp !== 0 ? cmp : a.catalogOrder - b.catalogOrder;
  });
}

export function sortPortfolioHoldings(
  models: readonly ObservableAssetViewModel[],
  sort: PortfolioHoldingSortId,
): readonly ObservableAssetViewModel[] {
  const owned = models.filter((m) => m.isOwned);
  return [...owned].sort((a, b) => {
    let cmp = 0;
    switch (sort) {
      case 'value_desc':
        cmp = toDecimal(b.positionValue).comparedTo(toDecimal(a.positionValue));
        break;
      case 'profit_desc':
        cmp = toDecimal(b.unrealizedPnL).comparedTo(toDecimal(a.unrealizedPnL));
        break;
      case 'loss_desc':
        cmp = toDecimal(a.unrealizedPnL).comparedTo(toDecimal(b.unrealizedPnL));
        break;
      case 'return_pct_desc':
        cmp = (b.unrealizedPnLPct ?? Number.NEGATIVE_INFINITY) - (a.unrealizedPnLPct ?? Number.NEGATIVE_INFINITY);
        break;
      case 'alphabetical':
        cmp = a.name.localeCompare(b.name);
        break;
    }
    return cmp !== 0 ? cmp : a.catalogOrder - b.catalogOrder;
  });
}

/**
 * Computes honest market-value portfolio allocation excluding spendable cash.
 */
export function getPortfolioAllocation(
  state: GameState,
  maxTopSlices: number = 4,
): PortfolioAllocationSummary {
  let stocksDec = toDecimal(0);
  let cryptoDec = toDecimal(0);
  const slices: { key: string; label: string; valueDec: ReturnType<typeof toDecimal>; color: string; kind: 'stock' | 'crypto' }[] = [];

  for (const h of state.stockHoldings) {
    if (!(h.shares > 0 && Number.isFinite(h.shares))) continue;
    const spec = findStockSpec(h.stockId);
    const ps = state.market.stocks[h.stockId];
    if (!spec || !ps) continue;
    const val = toDecimal(ps.currentPrice).times(h.shares);
    if (val.lessThanOrEqualTo(0)) continue;
    stocksDec = stocksDec.plus(val);
    slices.push({
      key: `stock:${spec.id}`,
      label: spec.ticker,
      valueDec: val,
      color: spec.accentColor,
      kind: 'stock',
    });
  }

  for (const h of state.cryptoHoldings) {
    const qty = toDecimal(h.quantity);
    if (qty.lessThanOrEqualTo(0)) continue;
    const spec = findCryptoSpec(h.cryptoId);
    const ps = state.market.crypto[h.cryptoId];
    if (!spec || !ps) continue;
    const val = toDecimal(ps.currentPrice).times(qty);
    if (val.lessThanOrEqualTo(0)) continue;
    cryptoDec = cryptoDec.plus(val);
    slices.push({
      key: `crypto:${spec.id}`,
      label: spec.symbol,
      valueDec: val,
      color: spec.accentColor,
      kind: 'crypto',
    });
  }

  const totalDec = stocksDec.plus(cryptoDec);
  if (totalDec.lessThanOrEqualTo(0)) {
    return {
      totalValue: ZERO_MONEY,
      stocksValue: ZERO_MONEY,
      cryptoValue: ZERO_MONEY,
      stocksPct: 0,
      cryptoPct: 0,
      topSlices: [],
    };
  }

  const sorted = [...slices].sort((a, b) => b.valueDec.comparedTo(a.valueDec));
  const top: PortfolioAllocationSlice[] = sorted.slice(0, maxTopSlices).map((item) => ({
    key: item.key,
    label: item.label,
    value: toMoneyString(item.valueDec),
    pct: Math.max(0, Math.min(100, item.valueDec.dividedBy(totalDec).times(100).toNumber())),
    color: item.color,
    kind: item.kind,
  }));

  if (sorted.length > maxTopSlices) {
    let otherDec = toDecimal(0);
    for (let i = maxTopSlices; i < sorted.length; i += 1) {
      otherDec = otherDec.plus(sorted[i]!.valueDec);
    }
    if (otherDec.greaterThan(0)) {
      top.push({
        key: 'other',
        label: 'other',
        value: toMoneyString(otherDec),
        pct: Math.max(0, Math.min(100, otherDec.dividedBy(totalDec).times(100).toNumber())),
        color: OTHER_SLICE_COLOR,
        kind: 'other',
      });
    }
  }

  return {
    totalValue: toMoneyString(totalDec),
    stocksValue: toMoneyString(stocksDec),
    cryptoValue: toMoneyString(cryptoDec),
    stocksPct: stocksDec.dividedBy(totalDec).times(100).toNumber(),
    cryptoPct: cryptoDec.dividedBy(totalDec).times(100).toNumber(),
    topSlices: top,
  };
}

function normalizeOhlcCandle(c: MarketOhlcCandle): MarketOhlcCandle | null {
  const o = Number(c.o);
  const h = Number(c.h);
  const l = Number(c.l);
  const close = Number(c.c);
  if (
    !Number.isFinite(c.t) ||
    !Number.isFinite(o) ||
    !Number.isFinite(h) ||
    !Number.isFinite(l) ||
    !Number.isFinite(close) ||
    o <= 0 ||
    close <= 0
  ) {
    return null;
  }
  const safeHigh = Math.max(h, o, close);
  const safeLow = Math.min(l, o, close);
  return {
    t: c.t,
    o: c.o,
    h: safeHigh === h ? c.h : safeHigh === o ? c.o : c.c,
    l: safeLow === l ? c.l : safeLow === o ? c.o : c.c,
    c: c.c,
  };
}

function aggregateGenuineBuckets(
  points: readonly ChartLinePoint[],
  bucketMs: number,
): readonly MarketOhlcCandle[] {
  const buckets = new Map<TimestampMs, { pts: ChartLinePoint[] }>();
  for (let i = 0; i < points.length; i += 1) {
    const pt = points[i]!;
    const bucketT = Math.floor(pt.t / bucketMs) * bucketMs;
    const entry = buckets.get(bucketT);
    if (entry) {
      entry.pts.push(pt);
    } else {
      buckets.set(bucketT, { pts: [pt] });
    }
  }

  const out: MarketOhlcCandle[] = [];
  for (const [bucketT, entry] of buckets.entries()) {
    // Never fabricate intra-interval highs/lows from a single observation.
    if (entry.pts.length < 2) continue;
    const first = entry.pts[0]!;
    const last = entry.pts[entry.pts.length - 1]!;
    let highPt = first;
    let lowPt = first;
    for (let i = 1; i < entry.pts.length; i += 1) {
      const p = entry.pts[i]!;
      if (p.price > highPt.price) highPt = p;
      if (p.price < lowPt.price) lowPt = p;
    }
    out.push({
      t: bucketT,
      o: first.priceStr,
      h: highPt.priceStr,
      l: lowPt.priceStr,
      c: last.priceStr,
    });
  }
  return out.sort((a, b) => a.t - b.t);
}

/**
 * Builds an honest, timestamp-ordered, deduplicated multi-resolution chart series.
 * Never fabricates missing historical samples or synthetic OHLC wicks.
 */
export function buildFinancialChartSeries(
  priceState: MarketAssetPriceState,
  lastUpdatedAtMs: TimestampMs,
  timeframe: MarketTimeframeId,
): FinancialChartSeries {
  const targetMinutes = TIMEFRAME_TARGET_MINUTES[timeframe];
  const hist15s = priceState.history ?? [];
  const hist1m = priceState.history1m ?? [];
  const rawCandles = priceState.candles15m ?? [];

  let linePoints: ChartLinePoint[] = [];
  let candles: readonly MarketOhlcCandle[] = [];
  let stepMs = ONE_MINUTE_MS;
  let coverageMinutes = 0;
  let isLastCandleForming = false;

  const mapRawPricesToLine = (
    prices: readonly MoneyString[],
    intervalMs: number,
  ): ChartLinePoint[] => {
    const startT = lastUpdatedAtMs - Math.max(0, prices.length - 1) * intervalMs;
    const seen = new Set<TimestampMs>();
    const pts: ChartLinePoint[] = [];
    for (let i = 0; i < prices.length; i += 1) {
      const str = prices[i]!;
      const num = Number(str);
      if (!Number.isFinite(num) || num <= 0) continue;
      const t = startT + i * intervalMs;
      if (seen.has(t)) continue;
      seen.add(t);
      pts.push({ t, price: num, priceStr: str });
    }
    return pts;
  };

  if (timeframe === '15m') {
    const slice = hist15s.slice(-60);
    stepMs = TICK_15S_MS;
    linePoints = mapRawPricesToLine(slice, TICK_15S_MS);
    candles = aggregateGenuineBuckets(linePoints, ONE_MINUTE_MS);
    coverageMinutes = linePoints.length >= 2 ? (linePoints.length - 1) * 0.25 : 0;
    isLastCandleForming = true;
  } else if (timeframe === '1h') {
    const use1m = hist1m.length >= 2;
    const slice = use1m ? hist1m.slice(-60) : hist15s.slice(-60);
    stepMs = use1m ? ONE_MINUTE_MS : TICK_15S_MS;
    linePoints = mapRawPricesToLine(slice, stepMs);
    candles = use1m ? aggregateGenuineBuckets(linePoints, FIVE_MINUTES_MS) : [];
    coverageMinutes =
      linePoints.length >= 2 ? ((linePoints.length - 1) * stepMs) / ONE_MINUTE_MS : 0;
    isLastCandleForming = use1m;
  } else {
    const maxCandles = timeframe === '4h' ? 16 : timeframe === '8h' ? 32 : 96;
    stepMs = FIFTEEN_MINUTES_MS;
    const byBucket = new Map<TimestampMs, MarketOhlcCandle>();
    for (let i = 0; i < rawCandles.length; i += 1) {
      const normalized = normalizeOhlcCandle(rawCandles[i]!);
      if (normalized) {
        byBucket.set(normalized.t, normalized);
      }
    }
    const orderedCandles = [...byBucket.values()]
      .sort((a, b) => a.t - b.t)
      .slice(-maxCandles);
    candles = orderedCandles;
    linePoints = orderedCandles.map((c) => ({
      t: c.t,
      price: Number(c.c),
      priceStr: c.c,
    }));
    coverageMinutes = orderedCandles.length * 15;
    if (orderedCandles.length > 0) {
      const lastT = orderedCandles[orderedCandles.length - 1]!.t;
      isLastCandleForming = lastUpdatedAtMs >= lastT && lastUpdatedAtMs < lastT + FIFTEEN_MINUTES_MS;
    }
  }

  const available = linePoints.length >= 2;
  const candlesAvailable = candles.length >= 2;
  let periodHigh: MoneyString | null = null;
  let periodLow: MoneyString | null = null;
  let periodChangePct: number | null = null;

  if (linePoints.length > 0) {
    let highNum = linePoints[0]!.price;
    let lowNum = linePoints[0]!.price;
    periodHigh = linePoints[0]!.priceStr;
    periodLow = linePoints[0]!.priceStr;

    if (candles.length > 0 && timeframe !== '15m' && timeframe !== '1h') {
      highNum = Number(candles[0]!.h);
      lowNum = Number(candles[0]!.l);
      periodHigh = candles[0]!.h;
      periodLow = candles[0]!.l;
      for (let i = 1; i < candles.length; i += 1) {
        const c = candles[i]!;
        const hn = Number(c.h);
        const ln = Number(c.l);
        if (hn > highNum) {
          highNum = hn;
          periodHigh = c.h;
        }
        if (ln < lowNum) {
          lowNum = ln;
          periodLow = c.l;
        }
      }
    } else {
      for (let i = 1; i < linePoints.length; i += 1) {
        const p = linePoints[i]!;
        if (p.price > highNum) {
          highNum = p.price;
          periodHigh = p.priceStr;
        }
        if (p.price < lowNum) {
          lowNum = p.price;
          periodLow = p.priceStr;
        }
      }
    }

    if (available) {
      const first = linePoints[0]!.price;
      const last = linePoints[linePoints.length - 1]!.price;
      if (first > 0 && Number.isFinite(last)) {
        periodChangePct = ((last - first) / first) * 100;
      }
    }
  }

  return {
    timeframe,
    available,
    candlesAvailable,
    linePoints,
    candles,
    stepMs,
    coverageMinutes,
    targetMinutes,
    isPartialCoverage: coverageMinutes < targetMinutes * 0.85,
    isLastCandleForming,
    periodHigh,
    periodLow,
    periodChangePct,
  };
}

export interface ObservableMarketNewsOptions {
  readonly assetId?: string;
  readonly kind?: 'stock' | 'crypto';
  readonly limit?: number;
}

/**
 * Returns deterministic fictional market events with simulation-clock relative ages.
 * STRICT INVARIANT: Never uses `Date.now()` and never exposes future or hidden regime state.
 */
export function getObservableMarketNews(
  state: GameState,
  options: ObservableMarketNewsOptions = {},
): readonly ObservableMarketNewsItem[] {
  const { assetId, kind, limit = 12 } = options;
  const rawEvents = state.market.events ?? [];
  const simNowMs = Math.max(state.lastTickAtMs, state.market.lastUpdatedAtMs);

  const filtered = rawEvents.filter((ev) => {
    if (assetId !== undefined && ev.assetId !== assetId) return false;
    if (kind !== undefined && ev.assetKind !== kind) return false;
    return ev.createdAtMs <= simNowMs;
  });

  return [...filtered]
    .sort((a, b) => b.createdAtMs - a.createdAtMs)
    .slice(0, Math.max(0, limit))
    .map((ev) => ({
      id: ev.id,
      assetId: ev.assetId,
      assetKind: ev.assetKind,
      ...(ev.sectorId ? { sectorId: ev.sectorId } : {}),
      category: ev.category,
      createdAtMs: ev.createdAtMs,
      titleKey: ev.titleKey,
      summaryKey: ev.summaryKey,
      params: ev.params,
      impactTone: ev.impactTone,
      ageMs: Math.max(0, simNowMs - ev.createdAtMs),
    }));
}
