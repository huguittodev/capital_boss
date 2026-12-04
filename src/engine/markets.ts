import { ECONOMY_CONFIG } from '@/config/economy';
import {
  CRYPTO_CATALOG,
  REAL_ESTATE_CATALOG,
  STOCK_CATALOG,
  findCryptoSpec,
  findRealEstateSpec,
  findStockSpec,
} from '@/config/markets';

import {
  MoneyDecimal,
  ZERO_MONEY,
  addMoney,
  gteMoney,
  subMoney,
  toDecimal,
  toMoneyString,
  type MoneyString,
} from './money';
import { nextFloat, type SeededRngState } from './prng';
import {
  createSequencedTransaction,
  getDomainRng,
  withDomainRng,
} from './txHelpers';
import type {
  CryptoHolding,
  EngineResult,
  GameState,
  MarketAssetPriceState,
  MarketState,
  OwnedProperty,
  StockHolding,
  TimestampMs,
  TransactionRecord,
} from './types';

function clampAssetPrice(
  rawNext: InstanceType<typeof MoneyDecimal>,
  fairDec: InstanceType<typeof MoneyDecimal>,
  minFactor: number,
  maxFactor: number,
): MoneyString {
  const minBound = MoneyDecimal.max(fairDec.times(toDecimal(minFactor)), toDecimal('0.01'));
  const maxBound = fairDec.times(toDecimal(maxFactor));
  const clamped = MoneyDecimal.min(maxBound, MoneyDecimal.max(minBound, rawNext));
  return toMoneyString(clamped);
}

function stepAssetPrice(
  current: MoneyString,
  fairPrice: MoneyString,
  volatility: number,
  minFactor: number,
  maxFactor: number,
  rng: SeededRngState,
): readonly [MoneyString, SeededRngState] {
  const [u, nextRng] = nextFloat(rng);
  const currentDec = toDecimal(current);
  const fairDec = toDecimal(fairPrice);

  // Softened mean-reverting step so live ticks extend the smooth curve naturally.
  const reversionPull = fairDec.minus(currentDec).dividedBy(fairDec).times('0.07');
  const shock = toDecimal(u - 0.5)
    .times(2)
    .times(toDecimal(volatility * 0.42));
  const multiplier = toDecimal(1).plus(reversionPull).plus(shock);

  return [
    clampAssetPrice(currentDec.times(multiplier), fairDec, minFactor, maxFactor),
    nextRng,
  ] as const;
}

function generateAssetHistory(
  fairPrice: MoneyString,
  volatility: number,
  minFactor: number,
  maxFactor: number,
  steps: number,
  rng: SeededRngState,
  anchorEndPrice?: MoneyString,
): readonly [MoneyString, MoneyString, MoneyString[], SeededRngState] {
  let currentRng = rng;
  const fairDec = toDecimal(fairPrice);
  const startBase = anchorEndPrice ?? fairPrice;
  let price = startBase;
  let prev = startBase;
  let drift = 0;
  const rawHistory: MoneyString[] = [price];

  for (let i = 0; i < steps; i += 1) {
    const [u1, r1] = nextFloat(currentRng);
    const [u2, r2] = nextFloat(r1);
    currentRng = r2;

    const currentDec = toDecimal(price);
    const reversionPull = fairDec.minus(currentDec).dividedBy(fairDec).toNumber() * 0.032;
    drift = drift * 0.88 + (u1 - 0.5) * 0.012;
    const microNoise = (u2 - 0.5) * volatility * 0.28;
    const multiplier = toDecimal(1 + reversionPull + drift + microNoise);

    prev = price;
    price = clampAssetPrice(currentDec.times(multiplier), fairDec, minFactor, maxFactor);
    rawHistory.push(price);
  }

  if (!anchorEndPrice || rawHistory.length <= 1) {
    return [price, prev, rawHistory, currentRng] as const;
  }

  // Smoothly blend the tail of a backfill prefix into the saved first history price.
  const anchorDec = toDecimal(anchorEndPrice);
  const lastRawDec = toDecimal(rawHistory[rawHistory.length - 1] ?? anchorEndPrice);
  const diffDec = anchorDec.minus(lastRawDec);
  const blended = rawHistory.map((item, idx) => {
    const t = idx / Math.max(1, rawHistory.length - 1);
    const adjusted = toDecimal(item).plus(diffDec.times(toDecimal(t * t)));
    return clampAssetPrice(adjusted, fairDec, minFactor, maxFactor);
  });

  return [price, prev, blended, currentRng] as const;
}

const INITIAL_HISTORY_POINTS = 120;

export function ensureCatalogMarketEntries(
  market: MarketState,
  rng: SeededRngState,
  nowMs: TimestampMs,
): readonly [MarketState, SeededRngState] {
  let currentRng = rng;
  let changed = false;
  const nextStocks: Record<string, MarketAssetPriceState> = { ...market.stocks };
  const nextCrypto: Record<string, MarketAssetPriceState> = { ...market.crypto };

  for (const spec of STOCK_CATALOG) {
    const existing = nextStocks[spec.id];
    if (!existing) {
      const [price, prev, history, nextRng] = generateAssetHistory(
        spec.fairPrice,
        spec.volatility,
        0.6,
        1.6,
        INITIAL_HISTORY_POINTS - 1,
        currentRng,
      );
      currentRng = nextRng;
      nextStocks[spec.id] = { currentPrice: price, previousPrice: prev, history };
      changed = true;
    } else if (existing.history.length < INITIAL_HISTORY_POINTS) {
      const missingSteps = INITIAL_HISTORY_POINTS - existing.history.length - 1;
      const [, , prefixHistory, nextRng] = generateAssetHistory(
        spec.fairPrice,
        spec.volatility,
        0.6,
        1.6,
        Math.max(0, missingSteps),
        currentRng,
        existing.history[0] ?? existing.currentPrice,
      );
      currentRng = nextRng;
      nextStocks[spec.id] = {
        ...existing,
        history: [...prefixHistory, ...existing.history].slice(-ECONOMY_CONFIG.MARKET_HISTORY_LENGTH),
      };
      changed = true;
    }
  }

  for (const spec of CRYPTO_CATALOG) {
    const existing = nextCrypto[spec.id];
    if (!existing) {
      const [price, prev, history, nextRng] = generateAssetHistory(
        spec.fairPrice,
        spec.volatility,
        0.35,
        2.4,
        INITIAL_HISTORY_POINTS - 1,
        currentRng,
      );
      currentRng = nextRng;
      nextCrypto[spec.id] = { currentPrice: price, previousPrice: prev, history };
      changed = true;
    } else if (existing.history.length < INITIAL_HISTORY_POINTS) {
      const missingSteps = INITIAL_HISTORY_POINTS - existing.history.length - 1;
      const [, , prefixHistory, nextRng] = generateAssetHistory(
        spec.fairPrice,
        spec.volatility,
        0.35,
        2.4,
        Math.max(0, missingSteps),
        currentRng,
        existing.history[0] ?? existing.currentPrice,
      );
      currentRng = nextRng;
      nextCrypto[spec.id] = {
        ...existing,
        history: [...prefixHistory, ...existing.history].slice(-ECONOMY_CONFIG.MARKET_HISTORY_LENGTH),
      };
      changed = true;
    }
  }

  if (!changed) {
    return [market, currentRng] as const;
  }

  return [
    {
      stocks: nextStocks,
      crypto: nextCrypto,
      lastUpdatedAtMs: market.lastUpdatedAtMs || nowMs,
    },
    currentRng,
  ] as const;
}

export function createInitialMarketState(
  rng: SeededRngState,
  nowMs: TimestampMs,
): readonly [MarketState, SeededRngState] {
  return ensureCatalogMarketEntries(
    {
      stocks: {},
      crypto: {},
      lastUpdatedAtMs: nowMs,
    },
    rng,
    nowMs,
  );
}

export interface MarketAssetWorkingBuffer {
  price: MoneyString;
  prev: MoneyString;
  history: MoneyString[];
}

export interface MarketWorkingBuffers {
  readonly stocks: Record<string, MarketAssetWorkingBuffer>;
  readonly crypto: Record<string, MarketAssetWorkingBuffer>;
  lastUpdatedAtMs: TimestampMs;
}

export function createMarketWorkingBuffers(market: MarketState): MarketWorkingBuffers {
  const stocks: Record<string, MarketAssetWorkingBuffer> = {};
  for (const spec of STOCK_CATALOG) {
    const existing = market.stocks[spec.id];
    stocks[spec.id] = existing
      ? {
          price: existing.currentPrice,
          prev: existing.previousPrice,
          history: [...existing.history],
        }
      : {
          price: spec.fairPrice,
          prev: spec.fairPrice,
          history: [spec.fairPrice],
        };
  }

  const crypto: Record<string, MarketAssetWorkingBuffer> = {};
  for (const spec of CRYPTO_CATALOG) {
    const existing = market.crypto[spec.id];
    crypto[spec.id] = existing
      ? {
          price: existing.currentPrice,
          prev: existing.previousPrice,
          history: [...existing.history],
        }
      : {
          price: spec.fairPrice,
          prev: spec.fairPrice,
          history: [spec.fairPrice],
        };
  }

  return {
    stocks,
    crypto,
    lastUpdatedAtMs: market.lastUpdatedAtMs,
  };
}

export function stepMarketWorkingBuffers(
  buffers: MarketWorkingBuffers,
  marketRng: SeededRngState,
): SeededRngState {
  let currentRng = marketRng;

  for (const spec of STOCK_CATALOG) {
    const entry = buffers.stocks[spec.id]!;
    entry.prev = entry.price;
    const [nextPrice, nextRng] = stepAssetPrice(
      entry.price,
      spec.fairPrice,
      spec.volatility,
      0.6,
      1.6,
      currentRng,
    );
    entry.price = nextPrice;
    currentRng = nextRng;
    entry.history.push(nextPrice);
  }

  for (const spec of CRYPTO_CATALOG) {
    const entry = buffers.crypto[spec.id]!;
    entry.prev = entry.price;
    const [nextPrice, nextRng] = stepAssetPrice(
      entry.price,
      spec.fairPrice,
      spec.volatility,
      0.35,
      2.4,
      currentRng,
    );
    entry.price = nextPrice;
    currentRng = nextRng;
    entry.history.push(nextPrice);
  }

  buffers.lastUpdatedAtMs += ECONOMY_CONFIG.MARKET_TICK_INTERVAL_MS;
  return currentRng;
}

export function finalizeMarketWorkingBuffers(buffers: MarketWorkingBuffers): MarketState {
  const maxLen = ECONOMY_CONFIG.MARKET_HISTORY_LENGTH;
  const stocks: Record<string, MarketAssetPriceState> = {};
  for (const spec of STOCK_CATALOG) {
    const entry = buffers.stocks[spec.id]!;
    const hist =
      entry.history.length > maxLen
        ? entry.history.slice(entry.history.length - maxLen)
        : [...entry.history];
    stocks[spec.id] = {
      currentPrice: entry.price,
      previousPrice: entry.prev,
      history: hist,
    };
  }

  const crypto: Record<string, MarketAssetPriceState> = {};
  for (const spec of CRYPTO_CATALOG) {
    const entry = buffers.crypto[spec.id]!;
    const hist =
      entry.history.length > maxLen
        ? entry.history.slice(entry.history.length - maxLen)
        : [...entry.history];
    crypto[spec.id] = {
      currentPrice: entry.price,
      previousPrice: entry.prev,
      history: hist,
    };
  }

  return {
    stocks,
    crypto,
    lastUpdatedAtMs: buffers.lastUpdatedAtMs,
  };
}

export function advanceMarketPrices(state: GameState, nowMs: TimestampMs): GameState {
  const elapsedMs = Math.max(0, nowMs - state.market.lastUpdatedAtMs);
  const steps = Math.floor(elapsedMs / ECONOMY_CONFIG.MARKET_TICK_INTERVAL_MS);

  if (steps <= 0) {
    return state;
  }

  const buffers = createMarketWorkingBuffers(state.market);
  let currentRng = getDomainRng(state, 'market');

  for (let s = 0; s < steps; s += 1) {
    currentRng = stepMarketWorkingBuffers(buffers, currentRng);
  }

  return {
    ...state,
    market: finalizeMarketWorkingBuffers(buffers),
    ...withDomainRng(state, 'market', currentRng),
  };
}

export function buyStockShares(
  state: GameState,
  stockId: string,
  shares: number,
  nowMs: TimestampMs,
): EngineResult<{ readonly holding: StockHolding; readonly transaction: TransactionRecord }> {
  if (!Number.isInteger(shares) || shares <= 0) {
    return { ok: false, reason: 'invalid_input', state };
  }
  const spec = findStockSpec(stockId);
  const priceState = state.market.stocks[stockId];
  if (!spec || !priceState) {
    return { ok: false, reason: 'item_not_found', state };
  }

  const existing = state.stockHoldings.find((h) => h.stockId === stockId);
  const ownedShares = existing?.shares ?? 0;
  if (ownedShares + shares > spec.totalShares) {
    return { ok: false, reason: 'insufficient_shares', state };
  }

  const sharePrice = priceState.currentPrice;
  const totalCost = toMoneyString(toDecimal(sharePrice).times(shares));
  if (!gteMoney(state.profile.balance, totalCost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const totalSharesAfter = ownedShares + shares;
  const prevCostBasis = existing
    ? toDecimal(existing.averageBuyPrice).times(ownedShares)
    : toDecimal(0);
  const newAvgPrice = toMoneyString(
    prevCostBasis.plus(toDecimal(totalCost)).dividedBy(totalSharesAfter),
  );

  const updatedHolding: StockHolding = {
    stockId,
    shares: totalSharesAfter,
    averageBuyPrice: newAvgPrice,
  };

  const nextHoldings = existing
    ? state.stockHoldings.map((h) => (h.stockId === stockId ? updatedHolding : h))
    : [...state.stockHoldings, updatedHolding];

  const nextBalance = subMoney(state.profile.balance, totalCost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'stock_buy',
    subMoney(ZERO_MONEY, totalCost),
    nextBalance,
    nowMs,
    stockId,
  );

  return {
    ok: true,
    holding: updatedHolding,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      stockHoldings: nextHoldings,
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function sellStockShares(
  state: GameState,
  stockId: string,
  shares: number,
  nowMs: TimestampMs,
): EngineResult<{ readonly proceeds: MoneyString; readonly transaction: TransactionRecord }> {
  if (!Number.isInteger(shares) || shares <= 0) {
    return { ok: false, reason: 'invalid_input', state };
  }
  const existing = state.stockHoldings.find((h) => h.stockId === stockId);
  const priceState = state.market.stocks[stockId];
  if (!existing || !priceState) {
    return { ok: false, reason: 'item_not_found', state };
  }
  if (shares > existing.shares) {
    return { ok: false, reason: 'insufficient_shares', state };
  }

  const proceeds = toMoneyString(toDecimal(priceState.currentPrice).times(shares));
  const remaining = existing.shares - shares;

  const nextHoldings =
    remaining <= 0
      ? state.stockHoldings.filter((h) => h.stockId !== stockId)
      : state.stockHoldings.map((h) =>
          h.stockId === stockId ? { ...h, shares: remaining } : h,
        );

  const nextBalance = addMoney(state.profile.balance, proceeds);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'stock_sell',
    proceeds,
    nextBalance,
    nowMs,
    stockId,
  );

  return {
    ok: true,
    proceeds,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      stockHoldings: nextHoldings,
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function buyRealEstateProperty(
  state: GameState,
  propertyId: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly property: OwnedProperty; readonly transaction: TransactionRecord }> {
  if (state.ownedProperties.some((p) => p.propertyId === propertyId)) {
    return { ok: false, reason: 'already_owned', state };
  }
  const spec = findRealEstateSpec(propertyId);
  if (!spec) {
    return { ok: false, reason: 'item_not_found', state };
  }
  if (!gteMoney(state.profile.balance, spec.price)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const property: OwnedProperty = {
    propertyId: spec.id,
    upgradeLevel: 0,
    investedTotal: spec.price,
    purchasedAtMs: nowMs,
  };

  const nextBalance = subMoney(state.profile.balance, spec.price);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'property_buy',
    subMoney(ZERO_MONEY, spec.price),
    nextBalance,
    nowMs,
    spec.id,
  );

  return {
    ok: true,
    property,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      ownedProperties: [...state.ownedProperties, property],
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function upgradeRealEstateProperty(
  state: GameState,
  propertyId: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly property: OwnedProperty; readonly transaction: TransactionRecord }> {
  const existing = state.ownedProperties.find((p) => p.propertyId === propertyId);
  const spec = findRealEstateSpec(propertyId);
  if (!existing || !spec) {
    return { ok: false, reason: 'item_not_found', state };
  }
  if (existing.upgradeLevel >= ECONOMY_CONFIG.REAL_ESTATE_MAX_UPGRADES) {
    return { ok: false, reason: 'max_level_reached', state };
  }

  const cost = toMoneyString(
    toDecimal(spec.price)
      .times(toDecimal(spec.upgradeCostRatio))
      .times(existing.upgradeLevel + 1),
  );
  if (!gteMoney(state.profile.balance, cost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const updated: OwnedProperty = {
    ...existing,
    upgradeLevel: existing.upgradeLevel + 1,
    investedTotal: addMoney(existing.investedTotal, cost),
  };

  const nextProperties = state.ownedProperties.map((p) =>
    p.propertyId === propertyId ? updated : p,
  );

  const nextBalance = subMoney(state.profile.balance, cost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'property_upgrade',
    subMoney(ZERO_MONEY, cost),
    nextBalance,
    nowMs,
    propertyId,
  );

  return {
    ok: true,
    property: updated,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      ownedProperties: nextProperties,
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function sellRealEstateProperty(
  state: GameState,
  propertyId: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly resaleValue: MoneyString; readonly transaction: TransactionRecord }> {
  const existing = state.ownedProperties.find((p) => p.propertyId === propertyId);
  if (!existing) {
    return { ok: false, reason: 'item_not_found', state };
  }

  const resaleValue = toMoneyString(
    toDecimal(existing.investedTotal).times(toDecimal(ECONOMY_CONFIG.REAL_ESTATE_RESALE_FACTOR)),
  );

  const nextBalance = addMoney(state.profile.balance, resaleValue);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'property_sell',
    resaleValue,
    nextBalance,
    nowMs,
    propertyId,
  );

  return {
    ok: true,
    resaleValue,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      ownedProperties: state.ownedProperties.filter((p) => p.propertyId !== propertyId),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function buyCryptoUsd(
  state: GameState,
  cryptoId: string,
  usdAmount: MoneyString,
  nowMs: TimestampMs,
): EngineResult<{ readonly holding: CryptoHolding; readonly transaction: TransactionRecord }> {
  const spec = findCryptoSpec(cryptoId);
  const priceState = state.market.crypto[cryptoId];
  if (!spec || !priceState) {
    return { ok: false, reason: 'item_not_found', state };
  }

  const usdDec = toDecimal(usdAmount);
  if (usdDec.lessThanOrEqualTo(0)) {
    return { ok: false, reason: 'invalid_input', state };
  }
  const normalizedUsd = toMoneyString(usdDec);
  if (!gteMoney(state.profile.balance, normalizedUsd)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const coinPriceDec = toDecimal(priceState.currentPrice);
  const addedQty = toDecimal(normalizedUsd).dividedBy(coinPriceDec);

  const existing = state.cryptoHoldings.find((h) => h.cryptoId === cryptoId);
  const prevQty = existing ? toDecimal(existing.quantity) : toDecimal(0);
  const totalQty = prevQty.plus(addedQty).toDecimalPlaces(8, MoneyDecimal.ROUND_DOWN);

  if (totalQty.lessThanOrEqualTo(0)) {
    return { ok: false, reason: 'invalid_input', state };
  }

  const updatedHolding: CryptoHolding = {
    cryptoId,
    quantity: totalQty.toFixed(8),
    totalCostBasis: existing
      ? addMoney(existing.totalCostBasis, normalizedUsd)
      : normalizedUsd,
  };

  const nextHoldings = existing
    ? state.cryptoHoldings.map((h) => (h.cryptoId === cryptoId ? updatedHolding : h))
    : [...state.cryptoHoldings, updatedHolding];

  const nextBalance = subMoney(state.profile.balance, normalizedUsd);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'crypto_buy',
    subMoney(ZERO_MONEY, normalizedUsd),
    nextBalance,
    nowMs,
    cryptoId,
  );

  return {
    ok: true,
    holding: updatedHolding,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      cryptoHoldings: nextHoldings,
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function sellCryptoFraction(
  state: GameState,
  cryptoId: string,
  fraction: number,
  nowMs: TimestampMs,
): EngineResult<{ readonly proceeds: MoneyString; readonly transaction: TransactionRecord }> {
  if (!Number.isFinite(fraction) || fraction <= 0 || fraction > 1) {
    return { ok: false, reason: 'invalid_input', state };
  }

  const existing = state.cryptoHoldings.find((h) => h.cryptoId === cryptoId);
  const priceState = state.market.crypto[cryptoId];
  if (!existing || !priceState) {
    return { ok: false, reason: 'item_not_found', state };
  }

  const heldQty = toDecimal(existing.quantity);
  if (heldQty.lessThanOrEqualTo(0)) {
    return { ok: false, reason: 'item_not_found', state };
  }

  const isFullExit = fraction >= 0.9999;
  const soldQty = isFullExit
    ? heldQty
    : heldQty.times(toDecimal(fraction)).toDecimalPlaces(8, MoneyDecimal.ROUND_DOWN);

  const proceeds = toMoneyString(soldQty.times(toDecimal(priceState.currentPrice)));

  let nextHoldings: readonly CryptoHolding[];
  if (isFullExit) {
    nextHoldings = state.cryptoHoldings.filter((h) => h.cryptoId !== cryptoId);
  } else {
    const remainingQty = heldQty.minus(soldQty);
    const remainingBasis = toMoneyString(
      toDecimal(existing.totalCostBasis).times(toDecimal(1 - fraction)),
    );
    nextHoldings = state.cryptoHoldings.map((h) =>
      h.cryptoId === cryptoId
        ? {
            ...h,
            quantity: remainingQty.toFixed(8),
            totalCostBasis: remainingBasis,
          }
        : h,
    );
  }

  const nextBalance = addMoney(state.profile.balance, proceeds);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'crypto_sell',
    proceeds,
    nextBalance,
    nowMs,
    cryptoId,
  );

  return {
    ok: true,
    proceeds,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      cryptoHoldings: nextHoldings,
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

type MoneyDecimalValue = InstanceType<typeof MoneyDecimal>;

function parsePositiveCryptoQty(quantityStr: string): MoneyDecimalValue | null {
  const trimmed = quantityStr.trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(trimmed)) {
    return null;
  }
  try {
    const dec = new MoneyDecimal(trimmed).toDecimalPlaces(8, MoneyDecimal.ROUND_DOWN);
    return dec.greaterThan(0) ? dec : null;
  } catch {
    return null;
  }
}

export function trimCryptoQuantityString(qtyDec: MoneyDecimalValue): string {
  const fixed = qtyDec.toDecimalPlaces(8, MoneyDecimal.ROUND_DOWN).toFixed(8);
  const trimmed = fixed.replace(/\.?0+$/, '');
  return trimmed.length > 0 ? trimmed : '0';
}

export function getMaxAffordableCryptoQuantity(
  balance: MoneyString,
  coinPrice: MoneyString,
): string {
  const balanceDec = toDecimal(balance);
  const priceDec = toDecimal(coinPrice);
  if (balanceDec.lessThanOrEqualTo(0) || priceDec.lessThanOrEqualTo(0)) {
    return '0';
  }
  let qty = balanceDec.dividedBy(priceDec).toDecimalPlaces(8, MoneyDecimal.ROUND_DOWN);
  if (qty.greaterThan(0) && toDecimal(toMoneyString(qty.times(priceDec))).greaterThan(balanceDec)) {
    qty = MoneyDecimal.max(toDecimal(0), qty.minus('0.00000001'));
  }
  return qty.greaterThan(0) ? trimCryptoQuantityString(qty) : '0';
}

export function buyCryptoQuantity(
  state: GameState,
  cryptoId: string,
  quantityStr: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly holding: CryptoHolding; readonly transaction: TransactionRecord }> {
  const spec = findCryptoSpec(cryptoId);
  const priceState = state.market.crypto[cryptoId];
  if (!spec || !priceState) {
    return { ok: false, reason: 'item_not_found', state };
  }

  const qtyDec = parsePositiveCryptoQty(quantityStr);
  if (!qtyDec) {
    return { ok: false, reason: 'invalid_input', state };
  }

  const normalizedUsd = toMoneyString(qtyDec.times(toDecimal(priceState.currentPrice)));
  if (toDecimal(normalizedUsd).lessThanOrEqualTo(0)) {
    return { ok: false, reason: 'invalid_input', state };
  }
  if (!gteMoney(state.profile.balance, normalizedUsd)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const existing = state.cryptoHoldings.find((h) => h.cryptoId === cryptoId);
  const prevQty = existing ? toDecimal(existing.quantity) : toDecimal(0);
  const totalQty = prevQty.plus(qtyDec).toDecimalPlaces(8, MoneyDecimal.ROUND_DOWN);

  const updatedHolding: CryptoHolding = {
    cryptoId,
    quantity: totalQty.toFixed(8),
    totalCostBasis: existing
      ? addMoney(existing.totalCostBasis, normalizedUsd)
      : normalizedUsd,
  };

  const nextHoldings = existing
    ? state.cryptoHoldings.map((h) => (h.cryptoId === cryptoId ? updatedHolding : h))
    : [...state.cryptoHoldings, updatedHolding];

  const nextBalance = subMoney(state.profile.balance, normalizedUsd);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'crypto_buy',
    subMoney(ZERO_MONEY, normalizedUsd),
    nextBalance,
    nowMs,
    cryptoId,
  );

  return {
    ok: true,
    holding: updatedHolding,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      cryptoHoldings: nextHoldings,
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function sellCryptoQuantity(
  state: GameState,
  cryptoId: string,
  quantityStr: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly proceeds: MoneyString; readonly transaction: TransactionRecord }> {
  const existing = state.cryptoHoldings.find((h) => h.cryptoId === cryptoId);
  const priceState = state.market.crypto[cryptoId];
  if (!existing || !priceState) {
    return { ok: false, reason: 'item_not_found', state };
  }

  const heldQty = toDecimal(existing.quantity);
  if (heldQty.lessThanOrEqualTo(0)) {
    return { ok: false, reason: 'item_not_found', state };
  }

  const soldQty = parsePositiveCryptoQty(quantityStr);
  if (!soldQty) {
    return { ok: false, reason: 'invalid_input', state };
  }
  if (soldQty.greaterThan(heldQty)) {
    return { ok: false, reason: 'insufficient_shares', state };
  }

  const isFullExit = heldQty.minus(soldQty).lessThan('0.00000001');
  const effectiveSoldQty = isFullExit ? heldQty : soldQty;
  const proceeds = toMoneyString(effectiveSoldQty.times(toDecimal(priceState.currentPrice)));

  let nextHoldings: readonly CryptoHolding[];
  if (isFullExit) {
    nextHoldings = state.cryptoHoldings.filter((h) => h.cryptoId !== cryptoId);
  } else {
    const remainingQty = heldQty.minus(effectiveSoldQty);
    const remainingFraction = remainingQty.dividedBy(heldQty);
    const remainingBasis = toMoneyString(toDecimal(existing.totalCostBasis).times(remainingFraction));
    nextHoldings = state.cryptoHoldings.map((h) =>
      h.cryptoId === cryptoId
        ? {
            ...h,
            quantity: remainingQty.toFixed(8),
            totalCostBasis: remainingBasis,
          }
        : h,
    );
  }

  const nextBalance = addMoney(state.profile.balance, proceeds);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'crypto_sell',
    proceeds,
    nextBalance,
    nowMs,
    cryptoId,
  );

  return {
    ok: true,
    proceeds,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      cryptoHoldings: nextHoldings,
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function getRealEstateCatalogCount(): number {
  return REAL_ESTATE_CATALOG.length;
}
