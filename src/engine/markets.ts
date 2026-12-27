import { ECONOMY_CONFIG } from '@/config/economy';
import {
  FINANCIAL_MARKET_CONFIG,
  REAL_ESTATE_CATALOG,
  REAL_ESTATE_CONFIG,
  findCryptoSpec,
  findRealEstateSpec,
  findStockSpec,
} from '@/config/markets';

import {
  advanceMarketPrices,
  createInitialMarketState,
  createMarketWorkingBuffers,
  ensureCatalogMarketEntries,
  finalizeMarketWorkingBuffers,
  stepMarketWorkingBuffers,
  type EnsureCatalogMarketOptions,
  type MarketWorkingBuffers,
} from './marketRegimes';
import {
  MoneyDecimal,
  ZERO_MONEY,
  addMoney,
  gteMoney,
  subMoney,
  toAssetPriceString,
  toDecimal,
  toMoneyString,
  type MoneyString,
} from './money';
import { appendUniquePropertyHistory } from './ownershipHistory';
import {
  computeContractedBaseRent,
  computeOwnedPropertyHourlyRentDec,
  computeOwnedPropertyResaleValue,
  deriveRealEstateRentalFactor,
  getImmutableRealEstateSeed,
  getPropertyEstimatedRentRange,
  getPropertyRenovationCost,
  getPropertyRenovationCounts,
  isValidRenovationTrack,
  isValueRenovationCapReached,
} from './realEstate';
import { advanceSimulationTo } from './simulation';
import { createSequencedTransaction } from './txHelpers';
import type {
  CryptoHolding,
  EngineResult,
  FinancialPortfolioStats,
  GameState,
  OwnedProperty,
  PropertyRenovationTrack,
  StockHolding,
  TimestampMs,
  TransactionRecord,
} from './types';

export {
  advanceMarketPrices,
  createInitialMarketState,
  createMarketWorkingBuffers,
  ensureCatalogMarketEntries,
  finalizeMarketWorkingBuffers,
  stepMarketWorkingBuffers,
  type EnsureCatalogMarketOptions,
  type MarketWorkingBuffers,
};

export type MarketAssetKind = 'stock' | 'crypto';

export interface MarketBuyQuote {
  readonly grossAmount: MoneyString;
  readonly fee: MoneyString;
  readonly totalCost: MoneyString;
  readonly feeRate: string;
}

export interface MarketSellQuote {
  readonly grossProceeds: MoneyString;
  readonly fee: MoneyString;
  readonly netProceeds: MoneyString;
  readonly feeRate: string;
}

export function getMarketFeeRate(kind: MarketAssetKind): string {
  return kind === 'stock'
    ? FINANCIAL_MARKET_CONFIG.FEES.STOCK_SIDE_RATE
    : FINANCIAL_MARKET_CONFIG.FEES.CRYPTO_SIDE_RATE;
}

/**
 * Computes the per-side transaction fee using ROUND_CEIL to 2 decimals with a
 * minimum fee floor so tiny repeated trades cannot form a zero-fee rounding loop.
 */
export function computeMarketFee(notional: MoneyString, kind: MarketAssetKind): MoneyString {
  const notionalDec = toDecimal(notional);
  if (notionalDec.lessThanOrEqualTo(0)) {
    return ZERO_MONEY;
  }
  const rateDec = toDecimal(getMarketFeeRate(kind));
  const minFeeDec = toDecimal(FINANCIAL_MARKET_CONFIG.FEES.MIN_FEE);
  const rawFee = notionalDec.times(rateDec).toDecimalPlaces(2, MoneyDecimal.ROUND_CEIL);
  return toMoneyString(MoneyDecimal.max(minFeeDec, rawFee));
}

export function quoteStockBuy(sharePrice: MoneyString, shares: number): MarketBuyQuote {
  const feeRate = getMarketFeeRate('stock');
  if (!Number.isInteger(shares) || shares <= 0) {
    return { grossAmount: ZERO_MONEY, fee: ZERO_MONEY, totalCost: ZERO_MONEY, feeRate };
  }
  const grossAmount = toMoneyString(toDecimal(sharePrice).times(shares));
  const fee = computeMarketFee(grossAmount, 'stock');
  return {
    grossAmount,
    fee,
    totalCost: addMoney(grossAmount, fee),
    feeRate,
  };
}

export function quoteStockSell(sharePrice: MoneyString, shares: number): MarketSellQuote {
  const feeRate = getMarketFeeRate('stock');
  if (!Number.isInteger(shares) || shares <= 0) {
    return { grossProceeds: ZERO_MONEY, fee: ZERO_MONEY, netProceeds: ZERO_MONEY, feeRate };
  }
  const grossProceeds = toMoneyString(toDecimal(sharePrice).times(shares));
  const computedFee = computeMarketFee(grossProceeds, 'stock');
  const feeDec = MoneyDecimal.min(toDecimal(grossProceeds), toDecimal(computedFee));
  const fee = toMoneyString(feeDec);
  return {
    grossProceeds,
    fee,
    netProceeds: subMoney(grossProceeds, fee),
    feeRate,
  };
}

/**
 * Returns the maximum integer share quantity affordable INCLUDING the per-side buy fee.
 */
export function getMaxAffordableStockShares(
  balance: MoneyString,
  sharePrice: MoneyString,
  maxCatalogShares: number,
): number {
  const balanceDec = toDecimal(balance);
  const priceDec = toDecimal(sharePrice);
  const cap = Math.max(0, Math.floor(maxCatalogShares));
  if (balanceDec.lessThanOrEqualTo(0) || priceDec.lessThanOrEqualTo(0) || cap === 0) {
    return 0;
  }
  const rateDec = toDecimal(getMarketFeeRate('stock'));
  const approxDenom = priceDec.times(toDecimal(1).plus(rateDec));
  let shares = Math.min(cap, Math.max(0, balanceDec.dividedBy(approxDenom).floor().toNumber()));

  // Guard against ROUND_CEIL / MIN_FEE edge cases so the returned Max always succeeds.
  while (shares > 0 && !gteMoney(balance, quoteStockBuy(sharePrice, shares).totalCost)) {
    shares -= 1;
  }
  return shares;
}

function getStockCostBasis(holding: StockHolding): MoneyString {
  if (holding.totalCostBasis !== undefined) {
    return holding.totalCostBasis;
  }
  return toMoneyString(toDecimal(holding.averageBuyPrice).times(holding.shares));
}

function updateFinancialStats(
  prev: FinancialPortfolioStats | undefined,
  feeDelta: MoneyString,
  realizedProfitDelta: MoneyString = ZERO_MONEY,
): FinancialPortfolioStats {
  const base: FinancialPortfolioStats = prev ?? {
    totalDividendsEarned: ZERO_MONEY,
    totalFeesPaid: ZERO_MONEY,
    totalRealizedProfit: ZERO_MONEY,
    dividendAccruedFraction: '0',
  };
  return {
    totalDividendsEarned: base.totalDividendsEarned,
    totalFeesPaid: addMoney(base.totalFeesPaid, feeDelta),
    totalRealizedProfit: addMoney(base.totalRealizedProfit, realizedProfitDelta),
    dividendAccruedFraction: base.dividendAccruedFraction,
  };
}

/**
 * Settles any outstanding passive/dividend accrual strictly before mutating holdings
 * so newly purchased shares never earn retroactive dividends and sold shares keep earned accrual.
 */
function settlePendingAccrualBeforeTrade(state: GameState, nowMs: TimestampMs): GameState {
  if (!Number.isFinite(nowMs) || nowMs <= state.lastTickAtMs) {
    return state;
  }
  const hasAnyPassive =
    state.businesses.length > 0 ||
    state.stockHoldings.length > 0 ||
    state.ownedProperties.length > 0;
  const elapsedMs = nowMs - state.lastTickAtMs;
  if (!hasAnyPassive && elapsedMs < ECONOMY_CONFIG.MARKET_TICK_INTERVAL_MS) {
    return state;
  }
  return advanceSimulationTo(state, nowMs, {
    logOfflineTransaction: false,
  }).state;
}

export function buyStockShares(
  state: GameState,
  stockId: string,
  shares: number,
  nowMs: TimestampMs,
): EngineResult<{
  readonly holding: StockHolding;
  readonly grossAmount: MoneyString;
  readonly fee: MoneyString;
  readonly totalCost: MoneyString;
  readonly transaction: TransactionRecord;
}> {
  if (!Number.isInteger(shares) || shares <= 0) {
    return { ok: false, reason: 'invalid_input', state };
  }
  const spec = findStockSpec(stockId);
  if (!spec || !state.market.stocks[stockId]) {
    return { ok: false, reason: 'item_not_found', state };
  }

  const settled = settlePendingAccrualBeforeTrade(state, nowMs);
  const priceState = settled.market.stocks[stockId];
  if (!priceState) {
    return { ok: false, reason: 'item_not_found', state };
  }

  const existing = settled.stockHoldings.find((h) => h.stockId === stockId);
  const ownedShares = existing?.shares ?? 0;
  if (ownedShares + shares > spec.totalShares) {
    return { ok: false, reason: 'insufficient_shares', state };
  }

  const quote = quoteStockBuy(priceState.currentPrice, shares);
  if (toDecimal(quote.grossAmount).lessThanOrEqualTo(0)) {
    return { ok: false, reason: 'invalid_input', state };
  }
  if (!gteMoney(settled.profile.balance, quote.totalCost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const totalSharesAfter = ownedShares + shares;
  const prevBasis = existing ? getStockCostBasis(existing) : ZERO_MONEY;
  const nextTotalCostBasis = addMoney(prevBasis, quote.totalCost);
  const newAvgPrice = toAssetPriceString(
    toDecimal(nextTotalCostBasis).dividedBy(totalSharesAfter),
  );

  const updatedHolding: StockHolding = {
    stockId,
    shares: totalSharesAfter,
    averageBuyPrice: newAvgPrice,
    totalCostBasis: nextTotalCostBasis,
  };

  const nextHoldings = existing
    ? settled.stockHoldings.map((h) => (h.stockId === stockId ? updatedHolding : h))
    : [...settled.stockHoldings, updatedHolding];

  const nextBalance = subMoney(settled.profile.balance, quote.totalCost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    settled.profile.nextTxSeq,
    'stock_buy',
    subMoney(ZERO_MONEY, quote.totalCost),
    nextBalance,
    nowMs,
    stockId,
  );

  return {
    ok: true,
    holding: updatedHolding,
    grossAmount: quote.grossAmount,
    fee: quote.fee,
    totalCost: quote.totalCost,
    transaction,
    state: {
      ...settled,
      profile: { ...settled.profile, balance: nextBalance, nextTxSeq },
      stockHoldings: nextHoldings,
      financialStats: updateFinancialStats(settled.financialStats, quote.fee),
      lastTickAtMs: Math.max(settled.lastTickAtMs, nowMs),
    },
  };
}

export function sellStockShares(
  state: GameState,
  stockId: string,
  shares: number,
  nowMs: TimestampMs,
): EngineResult<{
  readonly grossProceeds: MoneyString;
  readonly fee: MoneyString;
  readonly proceeds: MoneyString;
  readonly realizedProfit: MoneyString;
  readonly transaction: TransactionRecord;
}> {
  if (!Number.isInteger(shares) || shares <= 0) {
    return { ok: false, reason: 'invalid_input', state };
  }
  if (!state.stockHoldings.some((h) => h.stockId === stockId) || !state.market.stocks[stockId]) {
    return { ok: false, reason: 'item_not_found', state };
  }

  const settled = settlePendingAccrualBeforeTrade(state, nowMs);
  const existing = settled.stockHoldings.find((h) => h.stockId === stockId);
  const priceState = settled.market.stocks[stockId];
  if (!existing || !priceState) {
    return { ok: false, reason: 'item_not_found', state };
  }
  if (shares > existing.shares) {
    return { ok: false, reason: 'insufficient_shares', state };
  }

  const quote = quoteStockSell(priceState.currentPrice, shares);
  const totalBasis = getStockCostBasis(existing);
  const isFullExit = shares === existing.shares;
  if (
    !isFullExit &&
    (toDecimal(quote.grossProceeds).lessThanOrEqualTo(0) ||
      toDecimal(quote.netProceeds).lessThanOrEqualTo(0))
  ) {
    return { ok: false, reason: 'invalid_input', state };
  }

  let soldBasis: MoneyString;
  let nextHoldings: readonly StockHolding[];
  if (isFullExit) {
    soldBasis = totalBasis;
    nextHoldings = settled.stockHoldings.filter((h) => h.stockId !== stockId);
  } else {
    const remaining = existing.shares - shares;
    const remainingBasis = toMoneyString(
      toDecimal(totalBasis).times(remaining).dividedBy(existing.shares),
    );
    soldBasis = subMoney(totalBasis, remainingBasis);
    const nextAvg = toAssetPriceString(toDecimal(remainingBasis).dividedBy(remaining));
    nextHoldings = settled.stockHoldings.map((h) =>
      h.stockId === stockId
        ? {
            ...h,
            shares: remaining,
            averageBuyPrice: nextAvg,
            totalCostBasis: remainingBasis,
          }
        : h,
    );
  }

  const realizedProfit = subMoney(quote.netProceeds, soldBasis);
  const nextBalance = addMoney(settled.profile.balance, quote.netProceeds);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    settled.profile.nextTxSeq,
    'stock_sell',
    quote.netProceeds,
    nextBalance,
    nowMs,
    stockId,
  );

  return {
    ok: true,
    grossProceeds: quote.grossProceeds,
    fee: quote.fee,
    proceeds: quote.netProceeds,
    realizedProfit,
    transaction,
    state: {
      ...settled,
      profile: { ...settled.profile, balance: nextBalance, nextTxSeq },
      stockHoldings: nextHoldings,
      financialStats: updateFinancialStats(settled.financialStats, quote.fee, realizedProfit),
      lastTickAtMs: Math.max(settled.lastTickAtMs, nowMs),
    },
  };
}

export function buyRealEstateProperty(
  state: GameState,
  propertyId: string,
  nowMs: TimestampMs,
): EngineResult<{
  readonly property: OwnedProperty;
  readonly actualHourlyRent: MoneyString;
  readonly estimatedMinRent: MoneyString;
  readonly estimatedMaxRent: MoneyString;
  readonly totalHourlyRentAfter: MoneyString;
  readonly transaction: TransactionRecord;
}> {
  if (state.ownedProperties.some((p) => p.propertyId === propertyId)) {
    return { ok: false, reason: 'already_owned', state };
  }
  const spec = findRealEstateSpec(propertyId);
  if (!spec) {
    return { ok: false, reason: 'item_not_found', state };
  }

  // RE-001 fix: settle all pending passive/rental/dividend income before advancing lastTickAtMs.
  const settled = settlePendingAccrualBeforeTrade(state, nowMs);
  if (settled.ownedProperties.some((p) => p.propertyId === propertyId)) {
    return { ok: false, reason: 'already_owned', state };
  }
  if (!gteMoney(settled.profile.balance, spec.price)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const realEstateSeed = getImmutableRealEstateSeed(settled);
  const rentalMultiplier = deriveRealEstateRentalFactor(realEstateSeed, spec.id);
  const range = getPropertyEstimatedRentRange(spec);
  const contractedBaseRent = computeContractedBaseRent(spec, spec.demand, rentalMultiplier);

  const property: OwnedProperty = {
    propertyId: spec.id,
    upgradeLevel: 0,
    investedTotal: spec.price,
    purchasedAtMs: nowMs,
    economicModel: REAL_ESTATE_CONFIG.ECONOMIC_MODEL_R2,
    rentalMultiplier,
    demandAtPurchase: spec.demand,
    contractedBaseRent,
    legacyUpgradeCount: 0,
    renovations: [],
  };

  const nextProperties = [...settled.ownedProperties, property];
  let totalRentAfterDec = toDecimal(0);
  for (let i = 0; i < nextProperties.length; i += 1) {
    const item = nextProperties[i]!;
    const itemSpec = findRealEstateSpec(item.propertyId);
    if (itemSpec) {
      totalRentAfterDec = totalRentAfterDec.plus(computeOwnedPropertyHourlyRentDec(item, itemSpec));
    }
  }

  const nextBalance = subMoney(settled.profile.balance, spec.price);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    settled.profile.nextTxSeq,
    'property_buy',
    subMoney(ZERO_MONEY, spec.price),
    nextBalance,
    nowMs,
    spec.id,
  );

  return {
    ok: true,
    property,
    actualHourlyRent: contractedBaseRent,
    estimatedMinRent: range.estimatedMinRent,
    estimatedMaxRent: range.estimatedMaxRent,
    totalHourlyRentAfter: toMoneyString(totalRentAfterDec),
    transaction,
    state: {
      ...settled,
      profile: { ...settled.profile, balance: nextBalance, nextTxSeq },
      ownedProperties: nextProperties,
      ownedPropertyHistory: appendUniquePropertyHistory(settled.ownedPropertyHistory, spec.id),
      realEstateSeed,
      lastTickAtMs: Math.max(settled.lastTickAtMs, nowMs),
    },
  };
}

export function upgradeRealEstateProperty(
  state: GameState,
  propertyId: string,
  nowMs: TimestampMs,
  track: PropertyRenovationTrack = 'rental',
): EngineResult<{
  readonly property: OwnedProperty;
  readonly track: PropertyRenovationTrack;
  readonly cost: MoneyString;
  readonly previousHourlyRent: MoneyString;
  readonly newHourlyRent: MoneyString;
  readonly addedHourlyRent: MoneyString;
  readonly previousResaleValue: MoneyString;
  readonly newResaleValue: MoneyString;
  readonly transaction: TransactionRecord;
}> {
  if (!isValidRenovationTrack(track)) {
    return { ok: false, reason: 'invalid_input', state };
  }
  const initialExisting = state.ownedProperties.find((p) => p.propertyId === propertyId);
  const spec = findRealEstateSpec(propertyId);
  if (!initialExisting || !spec) {
    return { ok: false, reason: 'item_not_found', state };
  }
  const initialCounts = getPropertyRenovationCounts(initialExisting);
  if (initialCounts.total >= ECONOMY_CONFIG.REAL_ESTATE_MAX_UPGRADES) {
    return { ok: false, reason: 'max_level_reached', state };
  }
  if (track === 'value' && isValueRenovationCapReached(initialExisting, spec)) {
    return { ok: false, reason: 'value_renovation_cap_reached', state };
  }

  // RE-001 fix: settle all pending passive/rental/dividend income before applying renovation.
  const settled = settlePendingAccrualBeforeTrade(state, nowMs);
  const existing = settled.ownedProperties.find((p) => p.propertyId === propertyId);
  if (!existing) {
    return { ok: false, reason: 'item_not_found', state };
  }
  const counts = getPropertyRenovationCounts(existing);
  if (counts.total >= ECONOMY_CONFIG.REAL_ESTATE_MAX_UPGRADES) {
    return { ok: false, reason: 'max_level_reached', state };
  }
  if (track === 'value' && isValueRenovationCapReached(existing, spec)) {
    return { ok: false, reason: 'value_renovation_cap_reached', state };
  }

  const cost = getPropertyRenovationCost(spec, counts.total);
  if (cost === null) {
    return { ok: false, reason: 'max_level_reached', state };
  }
  if (!gteMoney(settled.profile.balance, cost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const previousHourlyRent = toMoneyString(computeOwnedPropertyHourlyRentDec(existing, spec));
  const previousResaleValue = computeOwnedPropertyResaleValue(existing, spec);

  const updated: OwnedProperty = {
    ...existing,
    upgradeLevel: counts.total + 1,
    investedTotal: addMoney(existing.investedTotal, cost),
    legacyUpgradeCount: counts.legacyCount,
    renovations: [...counts.renovations, track],
  };

  const newHourlyRent = toMoneyString(computeOwnedPropertyHourlyRentDec(updated, spec));
  const addedHourlyRent = subMoney(newHourlyRent, previousHourlyRent);
  const newResaleValue = computeOwnedPropertyResaleValue(updated, spec);

  const nextProperties = settled.ownedProperties.map((p) =>
    p.propertyId === propertyId ? updated : p,
  );

  const nextBalance = subMoney(settled.profile.balance, cost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    settled.profile.nextTxSeq,
    'property_upgrade',
    subMoney(ZERO_MONEY, cost),
    nextBalance,
    nowMs,
    propertyId,
  );

  return {
    ok: true,
    property: updated,
    track,
    cost,
    previousHourlyRent,
    newHourlyRent,
    addedHourlyRent,
    previousResaleValue,
    newResaleValue,
    transaction,
    state: {
      ...settled,
      profile: { ...settled.profile, balance: nextBalance, nextTxSeq },
      ownedProperties: nextProperties,
      lastTickAtMs: Math.max(settled.lastTickAtMs, nowMs),
    },
  };
}

export function sellRealEstateProperty(
  state: GameState,
  propertyId: string,
  nowMs: TimestampMs,
): EngineResult<{
  readonly resaleValue: MoneyString;
  readonly lostHourlyRent: MoneyString;
  readonly investedTotal: MoneyString;
  readonly transaction: TransactionRecord;
}> {
  const initialExisting = state.ownedProperties.find((p) => p.propertyId === propertyId);
  const spec = findRealEstateSpec(propertyId);
  if (!initialExisting || !spec) {
    return { ok: false, reason: 'item_not_found', state };
  }

  // RE-001 fix: settle all pending passive/rental/dividend income before removing property.
  const settled = settlePendingAccrualBeforeTrade(state, nowMs);
  const existing = settled.ownedProperties.find((p) => p.propertyId === propertyId);
  if (!existing) {
    return { ok: false, reason: 'item_not_found', state };
  }

  const resaleValue = computeOwnedPropertyResaleValue(existing, spec);
  const lostHourlyRent = toMoneyString(computeOwnedPropertyHourlyRentDec(existing, spec));

  const nextBalance = addMoney(settled.profile.balance, resaleValue);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    settled.profile.nextTxSeq,
    'property_sell',
    resaleValue,
    nextBalance,
    nowMs,
    propertyId,
  );

  return {
    ok: true,
    resaleValue,
    lostHourlyRent,
    investedTotal: existing.investedTotal,
    transaction,
    state: {
      ...settled,
      profile: { ...settled.profile, balance: nextBalance, nextTxSeq },
      ownedProperties: settled.ownedProperties.filter((p) => p.propertyId !== propertyId),
      ownedPropertyHistory: appendUniquePropertyHistory(
        settled.ownedPropertyHistory,
        existing.propertyId,
      ),
      lastTickAtMs: Math.max(settled.lastTickAtMs, nowMs),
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

export function quoteCryptoBuy(coinPrice: MoneyString, quantityStr: string): MarketBuyQuote {
  const feeRate = getMarketFeeRate('crypto');
  const qtyDec = parsePositiveCryptoQty(quantityStr);
  if (!qtyDec) {
    return { grossAmount: ZERO_MONEY, fee: ZERO_MONEY, totalCost: ZERO_MONEY, feeRate };
  }
  const grossAmount = toMoneyString(qtyDec.times(toDecimal(coinPrice)));
  if (toDecimal(grossAmount).lessThanOrEqualTo(0)) {
    return { grossAmount: ZERO_MONEY, fee: ZERO_MONEY, totalCost: ZERO_MONEY, feeRate };
  }
  const fee = computeMarketFee(grossAmount, 'crypto');
  return {
    grossAmount,
    fee,
    totalCost: addMoney(grossAmount, fee),
    feeRate,
  };
}

export function quoteCryptoSell(coinPrice: MoneyString, quantityStr: string): MarketSellQuote {
  const feeRate = getMarketFeeRate('crypto');
  const qtyDec = parsePositiveCryptoQty(quantityStr);
  if (!qtyDec) {
    return { grossProceeds: ZERO_MONEY, fee: ZERO_MONEY, netProceeds: ZERO_MONEY, feeRate };
  }
  const grossProceeds = toMoneyString(qtyDec.times(toDecimal(coinPrice)));
  const computedFee = computeMarketFee(grossProceeds, 'crypto');
  const feeDec = MoneyDecimal.min(toDecimal(grossProceeds), toDecimal(computedFee));
  const fee = toMoneyString(feeDec);
  return {
    grossProceeds,
    fee,
    netProceeds: subMoney(grossProceeds, fee),
    feeRate,
  };
}

/**
 * Returns the maximum crypto quantity (8dp) affordable INCLUDING the per-side buy fee.
 */
export function getMaxAffordableCryptoQuantity(
  balance: MoneyString,
  coinPrice: MoneyString,
): string {
  const balanceDec = toDecimal(balance);
  const priceDec = toDecimal(coinPrice);
  const minFeeDec = toDecimal(FINANCIAL_MARKET_CONFIG.FEES.MIN_FEE);
  if (balanceDec.lessThanOrEqualTo(minFeeDec) || priceDec.lessThanOrEqualTo(0)) {
    return '0';
  }
  const rateDec = toDecimal(getMarketFeeRate('crypto'));
  const approxDenom = priceDec.times(toDecimal(1).plus(rateDec));
  let qty = balanceDec.dividedBy(approxDenom).toDecimalPlaces(8, MoneyDecimal.ROUND_DOWN);

  const stepDown = (current: MoneyDecimalValue, step: string): MoneyDecimalValue =>
    MoneyDecimal.max(toDecimal(0), current.minus(step));

  // Coarsely adjust down if MIN_FEE dominates on small balances, then fine-tune 1 satoshi.
  let guard = 0;
  while (qty.greaterThan(0) && guard < 24) {
    const q = quoteCryptoBuy(coinPrice, trimCryptoQuantityString(qty));
    if (gteMoney(balance, q.totalCost)) break;
    const excessDec = toDecimal(q.totalCost).minus(balanceDec);
    const qtyReduction = excessDec.dividedBy(priceDec).toDecimalPlaces(8, MoneyDecimal.ROUND_CEIL);
    qty = qtyReduction.greaterThan(0) ? stepDown(qty, qtyReduction.toFixed(8)) : stepDown(qty, '0.00000001');
    guard += 1;
  }

  return qty.greaterThan(0) && toDecimal(quoteCryptoBuy(coinPrice, trimCryptoQuantityString(qty)).grossAmount).greaterThan(0)
    ? trimCryptoQuantityString(qty)
    : '0';
}

export function buyCryptoUsd(
  state: GameState,
  cryptoId: string,
  usdAmount: MoneyString,
  nowMs: TimestampMs,
): EngineResult<{
  readonly holding: CryptoHolding;
  readonly grossAmount: MoneyString;
  readonly fee: MoneyString;
  readonly totalCost: MoneyString;
  readonly transaction: TransactionRecord;
}> {
  const spec = findCryptoSpec(cryptoId);
  if (!spec || !state.market.crypto[cryptoId]) {
    return { ok: false, reason: 'item_not_found', state };
  }

  const usdDec = toDecimal(usdAmount);
  if (usdDec.lessThanOrEqualTo(0)) {
    return { ok: false, reason: 'invalid_input', state };
  }
  const totalSpend = toMoneyString(usdDec);
  const settled = settlePendingAccrualBeforeTrade(state, nowMs);
  const priceState = settled.market.crypto[cryptoId];
  if (!priceState) {
    return { ok: false, reason: 'item_not_found', state };
  }
  if (!gteMoney(settled.profile.balance, totalSpend)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  // usdAmount represents TOTAL cash budget spent (inclusive of per-side buy fee).
  const rateDec = toDecimal(getMarketFeeRate('crypto'));
  const rawGrossDec = toDecimal(totalSpend).dividedBy(toDecimal(1).plus(rateDec));
  const minFeeDec = toDecimal(FINANCIAL_MARKET_CONFIG.FEES.MIN_FEE);
  let grossDec = rawGrossDec.toDecimalPlaces(2, MoneyDecimal.ROUND_DOWN);
  let fee = computeMarketFee(toMoneyString(grossDec), 'crypto');
  if (toDecimal(grossDec).plus(toDecimal(fee)).greaterThan(toDecimal(totalSpend))) {
    grossDec = MoneyDecimal.max(toDecimal(0), toDecimal(totalSpend).minus(toDecimal(fee)));
    fee = computeMarketFee(toMoneyString(grossDec), 'crypto');
  }
  if (grossDec.lessThanOrEqualTo(0) || toDecimal(totalSpend).lessThanOrEqualTo(minFeeDec)) {
    return { ok: false, reason: 'invalid_input', state };
  }
  const grossAmount = toMoneyString(grossDec);
  const totalCost = addMoney(grossAmount, fee);
  if (!gteMoney(settled.profile.balance, totalCost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const coinPriceDec = toDecimal(priceState.currentPrice);
  const addedQty = grossDec.dividedBy(coinPriceDec).toDecimalPlaces(8, MoneyDecimal.ROUND_DOWN);
  if (addedQty.lessThanOrEqualTo(0)) {
    return { ok: false, reason: 'invalid_input', state };
  }
  const existing = settled.cryptoHoldings.find((h) => h.cryptoId === cryptoId);
  const prevQty = existing ? toDecimal(existing.quantity) : toDecimal(0);
  const totalQty = prevQty.plus(addedQty).toDecimalPlaces(8, MoneyDecimal.ROUND_DOWN);

  if (totalQty.lessThanOrEqualTo(0)) {
    return { ok: false, reason: 'invalid_input', state };
  }

  const updatedHolding: CryptoHolding = {
    cryptoId,
    quantity: totalQty.toFixed(8),
    totalCostBasis: existing ? addMoney(existing.totalCostBasis, totalCost) : totalCost,
  };

  const nextHoldings = existing
    ? settled.cryptoHoldings.map((h) => (h.cryptoId === cryptoId ? updatedHolding : h))
    : [...settled.cryptoHoldings, updatedHolding];

  const nextBalance = subMoney(settled.profile.balance, totalCost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    settled.profile.nextTxSeq,
    'crypto_buy',
    subMoney(ZERO_MONEY, totalCost),
    nextBalance,
    nowMs,
    cryptoId,
  );

  return {
    ok: true,
    holding: updatedHolding,
    grossAmount,
    fee,
    totalCost,
    transaction,
    state: {
      ...settled,
      profile: { ...settled.profile, balance: nextBalance, nextTxSeq },
      cryptoHoldings: nextHoldings,
      financialStats: updateFinancialStats(settled.financialStats, fee),
      lastTickAtMs: Math.max(settled.lastTickAtMs, nowMs),
    },
  };
}

export function sellCryptoFraction(
  state: GameState,
  cryptoId: string,
  fraction: number,
  nowMs: TimestampMs,
): EngineResult<{
  readonly grossProceeds: MoneyString;
  readonly fee: MoneyString;
  readonly proceeds: MoneyString;
  readonly realizedProfit: MoneyString;
  readonly transaction: TransactionRecord;
}> {
  if (!Number.isFinite(fraction) || fraction <= 0 || fraction > 1) {
    return { ok: false, reason: 'invalid_input', state };
  }
  if (!state.cryptoHoldings.some((h) => h.cryptoId === cryptoId) || !state.market.crypto[cryptoId]) {
    return { ok: false, reason: 'item_not_found', state };
  }

  const settled = settlePendingAccrualBeforeTrade(state, nowMs);
  const existing = settled.cryptoHoldings.find((h) => h.cryptoId === cryptoId);
  const priceState = settled.market.crypto[cryptoId];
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
  if (soldQty.lessThanOrEqualTo(0)) {
    return { ok: false, reason: 'invalid_input', state };
  }

  const quote = quoteCryptoSell(priceState.currentPrice, soldQty.toFixed(8));
  if (
    !isFullExit &&
    (toDecimal(quote.grossProceeds).lessThanOrEqualTo(0) ||
      toDecimal(quote.netProceeds).lessThanOrEqualTo(0))
  ) {
    return { ok: false, reason: 'invalid_input', state };
  }

  let soldBasis: MoneyString;
  let nextHoldings: readonly CryptoHolding[];
  if (isFullExit) {
    soldBasis = existing.totalCostBasis;
    nextHoldings = settled.cryptoHoldings.filter((h) => h.cryptoId !== cryptoId);
  } else {
    const remainingQty = heldQty.minus(soldQty);
    const remainingBasis = toMoneyString(
      toDecimal(existing.totalCostBasis).times(remainingQty.dividedBy(heldQty)),
    );
    soldBasis = subMoney(existing.totalCostBasis, remainingBasis);
    nextHoldings = settled.cryptoHoldings.map((h) =>
      h.cryptoId === cryptoId
        ? {
            ...h,
            quantity: remainingQty.toFixed(8),
            totalCostBasis: remainingBasis,
          }
        : h,
    );
  }

  const realizedProfit = subMoney(quote.netProceeds, soldBasis);
  const nextBalance = addMoney(settled.profile.balance, quote.netProceeds);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    settled.profile.nextTxSeq,
    'crypto_sell',
    quote.netProceeds,
    nextBalance,
    nowMs,
    cryptoId,
  );

  return {
    ok: true,
    grossProceeds: quote.grossProceeds,
    fee: quote.fee,
    proceeds: quote.netProceeds,
    realizedProfit,
    transaction,
    state: {
      ...settled,
      profile: { ...settled.profile, balance: nextBalance, nextTxSeq },
      cryptoHoldings: nextHoldings,
      financialStats: updateFinancialStats(settled.financialStats, quote.fee, realizedProfit),
      lastTickAtMs: Math.max(settled.lastTickAtMs, nowMs),
    },
  };
}

export function buyCryptoQuantity(
  state: GameState,
  cryptoId: string,
  quantityStr: string,
  nowMs: TimestampMs,
): EngineResult<{
  readonly holding: CryptoHolding;
  readonly grossAmount: MoneyString;
  readonly fee: MoneyString;
  readonly totalCost: MoneyString;
  readonly transaction: TransactionRecord;
}> {
  const spec = findCryptoSpec(cryptoId);
  if (!spec || !state.market.crypto[cryptoId]) {
    return { ok: false, reason: 'item_not_found', state };
  }

  const qtyDec = parsePositiveCryptoQty(quantityStr);
  if (!qtyDec) {
    return { ok: false, reason: 'invalid_input', state };
  }

  const settled = settlePendingAccrualBeforeTrade(state, nowMs);
  const priceState = settled.market.crypto[cryptoId];
  if (!priceState) {
    return { ok: false, reason: 'item_not_found', state };
  }

  const quote = quoteCryptoBuy(priceState.currentPrice, qtyDec.toFixed(8));
  if (toDecimal(quote.grossAmount).lessThanOrEqualTo(0)) {
    return { ok: false, reason: 'invalid_input', state };
  }
  if (!gteMoney(settled.profile.balance, quote.totalCost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const existing = settled.cryptoHoldings.find((h) => h.cryptoId === cryptoId);
  const prevQty = existing ? toDecimal(existing.quantity) : toDecimal(0);
  const totalQty = prevQty.plus(qtyDec).toDecimalPlaces(8, MoneyDecimal.ROUND_DOWN);

  const updatedHolding: CryptoHolding = {
    cryptoId,
    quantity: totalQty.toFixed(8),
    totalCostBasis: existing ? addMoney(existing.totalCostBasis, quote.totalCost) : quote.totalCost,
  };

  const nextHoldings = existing
    ? settled.cryptoHoldings.map((h) => (h.cryptoId === cryptoId ? updatedHolding : h))
    : [...settled.cryptoHoldings, updatedHolding];

  const nextBalance = subMoney(settled.profile.balance, quote.totalCost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    settled.profile.nextTxSeq,
    'crypto_buy',
    subMoney(ZERO_MONEY, quote.totalCost),
    nextBalance,
    nowMs,
    cryptoId,
  );

  return {
    ok: true,
    holding: updatedHolding,
    grossAmount: quote.grossAmount,
    fee: quote.fee,
    totalCost: quote.totalCost,
    transaction,
    state: {
      ...settled,
      profile: { ...settled.profile, balance: nextBalance, nextTxSeq },
      cryptoHoldings: nextHoldings,
      financialStats: updateFinancialStats(settled.financialStats, quote.fee),
      lastTickAtMs: Math.max(settled.lastTickAtMs, nowMs),
    },
  };
}

export function sellCryptoQuantity(
  state: GameState,
  cryptoId: string,
  quantityStr: string,
  nowMs: TimestampMs,
): EngineResult<{
  readonly grossProceeds: MoneyString;
  readonly fee: MoneyString;
  readonly proceeds: MoneyString;
  readonly realizedProfit: MoneyString;
  readonly transaction: TransactionRecord;
}> {
  if (!state.cryptoHoldings.some((h) => h.cryptoId === cryptoId) || !state.market.crypto[cryptoId]) {
    return { ok: false, reason: 'item_not_found', state };
  }

  const soldQty = parsePositiveCryptoQty(quantityStr);
  if (!soldQty) {
    return { ok: false, reason: 'invalid_input', state };
  }

  const settled = settlePendingAccrualBeforeTrade(state, nowMs);
  const existing = settled.cryptoHoldings.find((h) => h.cryptoId === cryptoId);
  const priceState = settled.market.crypto[cryptoId];
  if (!existing || !priceState) {
    return { ok: false, reason: 'item_not_found', state };
  }

  const heldQty = toDecimal(existing.quantity);
  if (heldQty.lessThanOrEqualTo(0)) {
    return { ok: false, reason: 'item_not_found', state };
  }
  if (soldQty.greaterThan(heldQty)) {
    return { ok: false, reason: 'insufficient_shares', state };
  }

  const isFullExit = heldQty.minus(soldQty).lessThan('0.00000001');
  const effectiveSoldQty = isFullExit ? heldQty : soldQty;
  const quote = quoteCryptoSell(priceState.currentPrice, effectiveSoldQty.toFixed(8));
  if (
    !isFullExit &&
    (toDecimal(quote.grossProceeds).lessThanOrEqualTo(0) ||
      toDecimal(quote.netProceeds).lessThanOrEqualTo(0))
  ) {
    return { ok: false, reason: 'invalid_input', state };
  }

  let soldBasis: MoneyString;
  let nextHoldings: readonly CryptoHolding[];
  if (isFullExit) {
    soldBasis = existing.totalCostBasis;
    nextHoldings = settled.cryptoHoldings.filter((h) => h.cryptoId !== cryptoId);
  } else {
    const remainingQty = heldQty.minus(effectiveSoldQty);
    const remainingFraction = remainingQty.dividedBy(heldQty);
    const remainingBasis = toMoneyString(
      toDecimal(existing.totalCostBasis).times(remainingFraction),
    );
    soldBasis = subMoney(existing.totalCostBasis, remainingBasis);
    nextHoldings = settled.cryptoHoldings.map((h) =>
      h.cryptoId === cryptoId
        ? {
            ...h,
            quantity: remainingQty.toFixed(8),
            totalCostBasis: remainingBasis,
          }
        : h,
    );
  }

  const realizedProfit = subMoney(quote.netProceeds, soldBasis);
  const nextBalance = addMoney(settled.profile.balance, quote.netProceeds);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    settled.profile.nextTxSeq,
    'crypto_sell',
    quote.netProceeds,
    nextBalance,
    nowMs,
    cryptoId,
  );

  return {
    ok: true,
    grossProceeds: quote.grossProceeds,
    fee: quote.fee,
    proceeds: quote.netProceeds,
    realizedProfit,
    transaction,
    state: {
      ...settled,
      profile: { ...settled.profile, balance: nextBalance, nextTxSeq },
      cryptoHoldings: nextHoldings,
      financialStats: updateFinancialStats(settled.financialStats, quote.fee, realizedProfit),
      lastTickAtMs: Math.max(settled.lastTickAtMs, nowMs),
    },
  };
}

/**
 * Pure, immutable watchlist toggle backed by existing schema v17 `market.watchlist`.
 * Has zero effect on simulation clock, RNG streams, asset prices, holdings, or achievements.
 */
export function toggleMarketWatchlistAsset(
  state: GameState,
  assetId: string,
): EngineResult<{
  readonly isWatchlisted: boolean;
  readonly watchlist: readonly string[];
}> {
  if (!findStockSpec(assetId) && !findCryptoSpec(assetId)) {
    return { ok: false, reason: 'item_not_found', state };
  }

  const prev = state.market.watchlist ?? [];
  const deduped: string[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < prev.length; i += 1) {
    const id = prev[i]!;
    if (seen.has(id)) continue;
    if (!findStockSpec(id) && !findCryptoSpec(id)) continue;
    seen.add(id);
    deduped.push(id);
  }

  let isWatchlisted: boolean;
  let nextWatchlist: string[];
  if (seen.has(assetId)) {
    nextWatchlist = deduped.filter((id) => id !== assetId);
    isWatchlisted = false;
  } else {
    nextWatchlist = [...deduped, assetId];
    isWatchlisted = true;
  }

  return {
    ok: true,
    isWatchlisted,
    watchlist: nextWatchlist,
    state: {
      ...state,
      market: {
        ...state.market,
        watchlist: nextWatchlist,
      },
    },
  };
}

export function getRealEstateCatalogCount(): number {
  return REAL_ESTATE_CATALOG.length;
}
