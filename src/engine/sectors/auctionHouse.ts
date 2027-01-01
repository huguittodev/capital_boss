import {
  AUCTION_HOUSE_CONFIG,
  findAuctionCategorySpec,
  getAuctionBayCapacity,
  type AuctionArchetypeSpec,
} from '@/config/auctionHouse';

import { getBusinessEcosystemModifiers } from '../corporateGroup';
import {
  ZERO_MONEY,
  addMoney,
  gtMoney,
  gteMoney,
  isNegative,
  subMoney,
  toDecimal,
  toMoneyString,
  type MoneyString,
} from '../money';
import { createRngState, nextFloat, nextInt, type SeededRngState } from '../prng';
import {
  createSequencedTransaction,
  generateDeterministicId,
  getDomainRng,
  withDomainRng,
} from '../txHelpers';
import type {
  AuctionAppraisalVerdict,
  AuctionCategoryId,
  AuctionClueId,
  AuctionDemandLevel,
  AuctionHistoryEntry,
  AuctionHouseState,
  AuctionLotOffer,
  AuctionOwnedLot,
  AuctionPartKey,
  AuctionPartState,
  AuctionRarityId,
  BusinessEntity,
  EcosystemLinkInstance,
  EngineResult,
  GameState,
  TimestampMs,
  TransactionRecord,
} from '../types';
import type { SectorEngineAdapter } from './types';

export interface AuctionHouseMetrics {
  readonly bayCapacity: number;
  readonly usedBays: number;
  readonly freeBays: number;
  readonly unlockedCategories: readonly AuctionCategoryId[];
  readonly hourlyShowroomRevenue: MoneyString;
  readonly hourlyWorkshopOverhead: MoneyString;
  readonly hourlyNetProfit: MoneyString;
  readonly nextUpgradeCost: MoneyString | null;
  readonly refreshCooldownRemainingMs: number;
  readonly expressRefreshCost: MoneyString;
}

export function getAuctionHouseMetrics(
  auction: AuctionHouseState,
  nowMs: TimestampMs = auction.lastMarketRefreshAtMs,
): AuctionHouseMetrics {
  const levelFactor = Math.max(1, auction.showroomLevel);
  const repBonus = toDecimal(1).plus(toDecimal(auction.reputation).dividedBy(250));

  const hourlyRevDec = toDecimal(AUCTION_HOUSE_CONFIG.BASE_HOURLY_SHOWROOM_REVENUE)
    .times(toDecimal(AUCTION_HOUSE_CONFIG.LEVEL_REVENUE_RATE).pow(levelFactor - 1))
    .times(repBonus);
  const hourlyExpDec = toDecimal(AUCTION_HOUSE_CONFIG.BASE_HOURLY_WORKSHOP_OVERHEAD).times(
    toDecimal(AUCTION_HOUSE_CONFIG.LEVEL_OVERHEAD_RATE).pow(levelFactor - 1),
  );
  const netDec = hourlyRevDec.minus(hourlyExpDec);

  const nextUpgradeCost =
    auction.showroomLevel >= AUCTION_HOUSE_CONFIG.MAX_SHOWROOM_LEVEL
      ? null
      : toMoneyString(
          toDecimal(AUCTION_HOUSE_CONFIG.UPGRADE_BASE_COST).times(
            toDecimal(AUCTION_HOUSE_CONFIG.UPGRADE_COST_RATE).pow(auction.showroomLevel - 1),
          ),
        );

  const elapsedSinceRefresh = Math.max(0, nowMs - auction.lastMarketRefreshAtMs);
  const refreshCooldownRemainingMs = Math.max(
    0,
    AUCTION_HOUSE_CONFIG.MARKET_REFRESH_COOLDOWN_MS - elapsedSinceRefresh,
  );
  const expressRefreshCost = toMoneyString(
    toDecimal(AUCTION_HOUSE_CONFIG.EXPRESS_REFRESH_BASE_COST).times(
      toDecimal(AUCTION_HOUSE_CONFIG.EXPRESS_REFRESH_COST_RATE).pow(levelFactor - 1),
    ),
  );

  const unlockedCategories = AUCTION_HOUSE_CONFIG.CATEGORIES.filter(
    (c) => auction.showroomLevel >= c.unlockLevel,
  ).map((c) => c.id);

  const bayCapacity = getAuctionBayCapacity(auction.showroomLevel);
  const usedBays = auction.inventory.length;

  return {
    bayCapacity,
    usedBays,
    freeBays: Math.max(0, bayCapacity - usedBays),
    unlockedCategories,
    hourlyShowroomRevenue: toMoneyString(hourlyRevDec),
    hourlyWorkshopOverhead: toMoneyString(hourlyExpDec),
    hourlyNetProfit: toMoneyString(netDec),
    nextUpgradeCost,
    refreshCooldownRemainingMs,
    expressRefreshCost,
  };
}

export function computeLotConditionScore(parts: readonly AuctionPartState[]): number {
  let weightedSum = 0;
  let totalWeight = 0;
  for (const part of parts) {
    weightedSum += Math.max(0, Math.min(100, part.condition)) * part.impactWeight;
    totalWeight += part.impactWeight;
  }
  if (totalWeight <= 0) return 0;
  return Math.round(weightedSum / totalWeight);
}

export function computeLotMarketValue(
  lot: Pick<AuctionOwnedLot | AuctionLotOffer, 'trueBaseValue' | 'parts' | 'demandLevel'>,
  reputation: number,
  auctionSaleMult: number = 1,
): MoneyString {
  const condScore = computeLotConditionScore(lot.parts);
  const conditionFactor = Math.pow(Math.max(0.15, condScore / 100), 1.25);
  const demandMult = AUCTION_HOUSE_CONFIG.DEMAND_MULTIPLIERS[lot.demandLevel] ?? 1.0;
  const repMult =
    1 +
    Math.max(0, Math.min(100, reputation)) * AUCTION_HOUSE_CONFIG.MARKET_REPUTATION_BONUS_PER_POINT;
  const safeEcoMult = Math.max(1, auctionSaleMult);

  const valDec = toDecimal(lot.trueBaseValue)
    .times(toDecimal(conditionFactor))
    .times(toDecimal(demandMult))
    .times(toDecimal(repMult))
    .times(toDecimal(safeEcoMult));
  return toMoneyString(valDec);
}

export function getPartRestorationCost(
  lot: Pick<AuctionOwnedLot, 'trueBaseValue' | 'category'>,
  part: AuctionPartState,
): MoneyString {
  if (part.condition >= 100) {
    return ZERO_MONEY;
  }
  const cat = findAuctionCategorySpec(lot.category);
  const damagePct = Math.max(0, 100 - part.condition) / 100;
  // Finishing polish above 85% incurs a museum-grade labor premium, making 100% perfection
  // occasionally less profitable than leaving a minor 88% blemish.
  const diminishingPremium = part.condition >= 85 ? 4.0 : 1.0;
  const costDec = toDecimal(lot.trueBaseValue)
    .times(toDecimal(cat.restoreCostRate))
    .times(toDecimal(part.impactWeight))
    .times(toDecimal(damagePct))
    .times(toDecimal(diminishingPremium));
  return toMoneyString(costDec.greaterThan('15.00') ? costDec : toDecimal('15.00'));
}

export function getPartRestorationValueGain(
  lot: Pick<AuctionOwnedLot, 'trueBaseValue' | 'parts' | 'demandLevel'>,
  partKey: AuctionPartKey,
  reputation: number,
  auctionSaleMult: number = 1,
): MoneyString {
  const before = computeLotMarketValue(lot, reputation, auctionSaleMult);
  const simulatedParts = lot.parts.map((p) =>
    p.key === partKey ? { ...p, condition: 100, restored: true } : p,
  );
  const after = computeLotMarketValue(
    { ...lot, parts: simulatedParts },
    reputation,
    auctionSaleMult,
  );
  return subMoney(after, before);
}

export function getLotInstantSellPrice(
  lot: Pick<AuctionOwnedLot, 'trueBaseValue' | 'parts' | 'demandLevel'>,
  reputation: number,
  auctionSaleMult: number = 1,
): MoneyString {
  const marketVal = computeLotMarketValue(lot, reputation, auctionSaleMult);
  return toMoneyString(toDecimal(marketVal).times(AUCTION_HOUSE_CONFIG.INSTANT_SALE_FACTOR));
}

export interface AuctionListEstimateBreakdown {
  readonly grossPrice: MoneyString;
  readonly commissionFee: MoneyString;
  readonly netProceeds: MoneyString;
  readonly commissionRate: number;
}

export function getLotAuctionListBreakdown(
  lot: Pick<AuctionOwnedLot | AuctionLotOffer, 'trueBaseValue' | 'parts' | 'demandLevel'>,
  reputation: number,
  auctionSaleMult: number = 1,
): AuctionListEstimateBreakdown {
  const marketVal = computeLotMarketValue(lot, reputation, auctionSaleMult);
  const repBonus =
    1 +
    Math.max(0, Math.min(100, reputation)) * AUCTION_HOUSE_CONFIG.LISTED_REPUTATION_BONUS_PER_POINT;
  const grossPrice = toMoneyString(
    toDecimal(marketVal)
      .times(AUCTION_HOUSE_CONFIG.LISTED_SALE_BASE_FACTOR)
      .times(toDecimal(repBonus)),
  );
  const commissionRate = Number(AUCTION_HOUSE_CONFIG.LISTED_SALE_COMMISSION_RATE);
  const commissionFee = toMoneyString(
    toDecimal(grossPrice).times(AUCTION_HOUSE_CONFIG.LISTED_SALE_COMMISSION_RATE),
  );
  return {
    grossPrice,
    commissionFee,
    netProceeds: subMoney(grossPrice, commissionFee),
    commissionRate,
  };
}

export function getLotAuctionListEstimate(
  lot: Pick<AuctionOwnedLot | AuctionLotOffer, 'trueBaseValue' | 'parts' | 'demandLevel'>,
  reputation: number,
  auctionSaleMult: number = 1,
): MoneyString {
  return getLotAuctionListBreakdown(lot, reputation, auctionSaleMult).netProceeds;
}

/**
 * Pure deterministic appraiser bias in [-APPRAISAL_UNCERTAINTY_MAX_BIAS, +APPRAISAL_UNCERTAINTY_MAX_BIAS]
 * derived from offer.id via FNV-1a 32-bit hashing (zero Math.random(), zero PRNG stream drift).
 */
export function computeAppraisalBias(offerId: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < offerId.length; i += 1) {
    hash ^= offerId.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  const normalized = (hash % 10001) / 10000; // [0, 1]
  const maxBias = AUCTION_HOUSE_CONFIG.APPRAISAL_UNCERTAINTY_MAX_BIAS;
  return (normalized * 2 - 1) * maxBias;
}

/**
 * Classifies an inspected offer strictly from player-visible appraisal bounds
 * (estimatedMin, estimatedMax, askingPrice) without reading hidden trueBaseValue.
 */
export function getInspectedOfferVerdict(
  offer: Pick<AuctionLotOffer, 'inspected' | 'askingPrice' | 'estimatedMin' | 'estimatedMax'>,
  _reputation?: number,
  _auctionSaleMult?: number,
): AuctionAppraisalVerdict | null {
  if (!offer.inspected) return null;
  if (gtMoney(offer.askingPrice, offer.estimatedMax)) return 'overpriced';
  if (gtMoney(offer.estimatedMin, offer.askingPrice)) return 'good_value';
  return 'fair';
}

export function getPartRestorationImpactBand(
  lot: Pick<AuctionOwnedLot, 'trueBaseValue' | 'category' | 'parts' | 'demandLevel'>,
  part: AuctionPartState,
  reputation: number,
  auctionSaleMult: number = 1,
): 'high' | 'moderate' | 'low' {
  if (part.condition >= 100) return 'low';
  const cost = toDecimal(getPartRestorationCost(lot, part));
  if (cost.lte(0)) return 'low';
  const gain = toDecimal(getPartRestorationValueGain(lot, part.key, reputation, auctionSaleMult));
  const roiRatio = gain.dividedBy(cost);
  if (roiRatio.gte('1.20')) return 'high';
  if (roiRatio.gte('0.95')) return 'moderate';
  return 'low';
}

function pickOpportunityArchetype(
  rng: SeededRngState,
): { readonly archetype: AuctionArchetypeSpec; readonly rng: SeededRngState } {
  const [roll, nextRng] = nextFloat(rng);
  let cumulative = 0;
  for (const spec of AUCTION_HOUSE_CONFIG.OPPORTUNITY_ARCHETYPES) {
    cumulative += spec.weight;
    if (roll <= cumulative) {
      return { archetype: spec, rng: nextRng };
    }
  }
  const last =
    AUCTION_HOUSE_CONFIG.OPPORTUNITY_ARCHETYPES[
      AUCTION_HOUSE_CONFIG.OPPORTUNITY_ARCHETYPES.length - 1
    ]!;
  return { archetype: last, rng: nextRng };
}

function createInitialPartStates(
  clueId: AuctionClueId,
  rng: SeededRngState,
  highConditionTrap: boolean = false,
): { readonly parts: readonly AuctionPartState[]; readonly rng: SeededRngState } {
  let nextRng = rng;
  const parts: AuctionPartState[] = [];

  for (const spec of AUCTION_HOUSE_CONFIG.PART_SPECS) {
    let minCond = 52;
    let maxCond = 88;

    if (highConditionTrap) {
      minCond = 74;
      maxCond = 95;
    } else if (clueId === 'structural_fault' && spec.key === 'structure') {
      minCond = 26;
      maxCond = 50;
    } else if (clueId === 'cosmetic_wear' && spec.key === 'cosmetics') {
      minCond = 28;
      maxCond = 54;
    } else if (clueId === 'missing_papers' && spec.key === 'provenance') {
      minCond = 24;
      maxCond = 50;
    } else if (clueId === 'barn_find') {
      minCond = 45;
      maxCond = 78;
    } else if (clueId === 'collector_gem') {
      minCond = 68;
      maxCond = 94;
    } else if (clueId === 'estate_rush') {
      minCond = 62;
      maxCond = 92;
    }

    const [condRoll, rAfter] = nextInt(nextRng, minCond, maxCond);
    nextRng = rAfter;
    parts.push({
      key: spec.key,
      condition: condRoll,
      impactWeight: spec.impactWeight,
      restored: false,
    });
  }

  return { parts, rng: nextRng };
}

export function generateAuctionMarketLots(
  showroomLevel: number,
  rng: SeededRngState,
  nowMs: TimestampMs,
): { readonly lots: readonly AuctionLotOffer[]; readonly rng: SeededRngState } {
  let nextRng = rng;
  const unlockedCats = new Set(
    AUCTION_HOUSE_CONFIG.CATEGORIES.filter((c) => showroomLevel >= c.unlockLevel).map((c) => c.id),
  );
  const eligibleTemplates = AUCTION_HOUSE_CONFIG.TEMPLATES.filter((tpl) =>
    unlockedCats.has(tpl.category),
  );
  const pool = eligibleTemplates.length > 0 ? eligibleTemplates : AUCTION_HOUSE_CONFIG.TEMPLATES.slice(0, 4);

  const lots: AuctionLotOffer[] = [];
  for (let i = 0; i < AUCTION_HOUSE_CONFIG.MARKET_OFFERS_COUNT; i += 1) {
    const [tplIdx, r1] = nextInt(nextRng, 0, pool.length - 1);
    nextRng = r1;
    const tpl = pool[tplIdx]!;
    const catSpec = findAuctionCategorySpec(tpl.category);

    const [clueIdx, r2] = nextInt(nextRng, 0, AUCTION_HOUSE_CONFIG.CLUE_IDS.length - 1);
    nextRng = r2;
    const clueId = AUCTION_HOUSE_CONFIG.CLUE_IDS[clueIdx]!;

    const [baseRoll, r3] = nextFloat(nextRng);
    nextRng = r3;
    const minVal = toDecimal(tpl.minBaseValue);
    const maxVal = toDecimal(tpl.maxBaseValue);
    const trueBaseDec = minVal.plus(maxVal.minus(minVal).times(toDecimal(baseRoll)));
    const trueBaseValue = toMoneyString(trueBaseDec);

    const [demandRoll, r4] = nextFloat(nextRng);
    nextRng = r4;
    let demandLevel: AuctionDemandLevel = 'normal';
    if (clueId === 'collector_gem') {
      demandLevel = demandRoll < 0.7 ? 'hot' : 'normal';
    } else if (demandRoll < 0.22) {
      demandLevel = 'low';
    } else if (demandRoll > 0.72) {
      demandLevel = 'hot';
    }

    const archetypePick = pickOpportunityArchetype(nextRng);
    nextRng = archetypePick.rng;
    const archetype = archetypePick.archetype;

    const partsGen = createInitialPartStates(clueId, nextRng, Boolean(archetype.highConditionTrap));
    nextRng = partsGen.rng;

    const currentConditionMarketStr = computeLotMarketValue(
      { trueBaseValue, parts: partsGen.parts, demandLevel },
      50,
      1,
    );
    const currentMarketDec = toDecimal(currentConditionMarketStr);

    const [askRoll, r5a] = nextFloat(nextRng);
    nextRng = r5a;
    const [reserveRoll, r5b] = nextFloat(nextRng);
    nextRng = r5b;
    const [walkRoll, r5c] = nextFloat(nextRng);
    nextRng = r5c;

    const askRatio =
      archetype.askRatioMin + askRoll * (archetype.askRatioMax - archetype.askRatioMin);
    const reserveRatio =
      archetype.reserveRatioMin +
      reserveRoll * (archetype.reserveRatioMax - archetype.reserveRatioMin);
    const rawWalkawayRatio =
      archetype.walkawayRatioMin +
      walkRoll * (archetype.walkawayRatioMax - archetype.walkawayRatioMin);
    const walkawayRatio = Math.min(rawWalkawayRatio, reserveRatio * 0.84);

    const askingPriceDec = currentMarketDec.times(toDecimal(askRatio));
    const askingPrice = toMoneyString(askingPriceDec);
    const minAcceptablePrice = toMoneyString(askingPriceDec.times(toDecimal(reserveRatio)));
    const walkawayPrice = toMoneyString(askingPriceDec.times(toDecimal(walkawayRatio)));

    const spread =
      AUCTION_HOUSE_CONFIG.UNINSPECTED_BASE_SPREAD + (clueId === 'barn_find' ? 0.08 : 0);
    const [biasRoll, r6] = nextFloat(nextRng);
    nextRng = r6;
    const anchor = AUCTION_HOUSE_CONFIG.UNINSPECTED_ASK_ANCHOR;
    const blendedAnchor = askingPriceDec
      .times(toDecimal(anchor))
      .plus(currentMarketDec.times(toDecimal(1 - anchor)));
    const midpoint = blendedAnchor.times(toDecimal(0.94 + biasRoll * 0.12));
    const estimatedMin = toMoneyString(midpoint.times(toDecimal(1 - spread)));
    const estimatedMax = toMoneyString(midpoint.times(toDecimal(1 + spread)));

    const inspectionCostDec = askingPriceDec
      .times(toDecimal(catSpec.inspectionFeeRate))
      .toDecimalPlaces(2);
    const minInspectionDec = toDecimal(AUCTION_HOUSE_CONFIG.MIN_INSPECTION_FEE);
    const inspectionCost = toMoneyString(
      inspectionCostDec.greaterThan(minInspectionDec) ? inspectionCostDec : minInspectionDec,
    );

    const [offerId, r7] = generateDeterministicId(nextRng, 'lot', nowMs + i);
    nextRng = r7;

    lots.push({
      id: offerId,
      templateId: tpl.id,
      nameKey: tpl.nameKey,
      category: tpl.category,
      rarity: tpl.rarity,
      estimatedMin,
      estimatedMax,
      trueBaseValue,
      askingPrice,
      minAcceptablePrice,
      walkawayPrice,
      inspectionCost,
      inspected: false,
      clueId,
      demandLevel,
      parts: partsGen.parts,
      negotiationStatus: 'open',
      attemptsUsed: 0,
      maxAttempts: AUCTION_HOUSE_CONFIG.MAX_NEGOTIATION_ATTEMPTS,
      canCollect: tpl.canCollect,
    });
  }

  return { lots, rng: nextRng };
}

function finalizeAuctionLotSale(
  auction: AuctionHouseState,
  lot: AuctionOwnedLot,
  salePrice: MoneyString,
  nowMs: TimestampMs,
  saleMeta?: { readonly grossSalePrice?: MoneyString; readonly commissionFee?: MoneyString },
): {
  readonly nextAuction: AuctionHouseState;
  readonly netProfit: MoneyString;
  readonly inspectionCost: MoneyString;
  readonly grossSalePrice: MoneyString;
  readonly commissionFee: MoneyString;
} {
  // Inspection was already charged during inspectAuctionOffer; include it in cost basis only.
  const inspectionCost = lot.inspectionSpent ?? ZERO_MONEY;
  const totalCost = addMoney(addMoney(lot.purchasePrice, lot.restorationSpent), inspectionCost);
  const netProfit = subMoney(salePrice, totalCost);
  const grossSalePrice = saleMeta?.grossSalePrice ?? salePrice;
  const commissionFee = saleMeta?.commissionFee ?? ZERO_MONEY;
  const repDelta = isNegative(netProfit) ? -1 : gtMoney(netProfit, '0.00') ? 2 : 0;
  const nextRep = Math.max(0, Math.min(100, auction.reputation + repDelta));

  const historyEntry: AuctionHistoryEntry = {
    id: `${lot.id}-sold-${nowMs}`,
    nameKey: lot.nameKey,
    category: lot.category,
    rarity: lot.rarity,
    outcome: 'sold',
    totalCost,
    inspectionCost,
    grossSalePrice,
    commissionFee,
    salePrice,
    netProfit,
    resolvedAtMs: nowMs,
  };

  const wasRestoredAndProfitable =
    lot.parts.some((p) => p.restored) && gtMoney(netProfit, '0.00');

  return {
    netProfit,
    inspectionCost,
    grossSalePrice,
    commissionFee,
    nextAuction: {
      ...auction,
      reputation: nextRep,
      inventory: auction.inventory.filter((item) => item.id !== lot.id),
      lotsSold: auction.lotsSold + 1,
      profitableRestoredLotsSold:
        (auction.profitableRestoredLotsSold ?? 0) + (wasRestoredAndProfitable ? 1 : 0),
      totalRealizedProfit: addMoney(auction.totalRealizedProfit, netProfit),
      recentHistory: [historyEntry, ...auction.recentHistory].slice(
        0,
        AUCTION_HOUSE_CONFIG.MAX_RECENT_HISTORY,
      ),
    },
  };
}

export const auctionHouseSectorAdapter: SectorEngineAdapter = {
  buildInitialEntityBase: (businessName, nowMs) => {
    const cost = AUCTION_HOUSE_CONFIG.OPENING_COST;
    const starterSeed = (Math.abs(Math.floor(nowMs)) % 2_147_483_646) + 1;
    const generated = generateAuctionMarketLots(1, createRngState(starterSeed), nowMs);
    return {
      cost,
      base: {
        name: businessName,
        sectorId: 'auction_house',
        level: 1,
        employees: 2,
        initialCapital: cost,
        baseHourlyRevenue: ZERO_MONEY,
        baseHourlyExpense: AUCTION_HOUSE_CONFIG.BASE_HOURLY_WORKSHOP_OVERHEAD,
        reputation: 50,
        marketShare: 0.01,
        debt: ZERO_MONEY,
        valuation: cost,
        strategy: 'balanced',
        auctionState: {
          showroomLevel: 1,
          reputation: 50,
          marketLots: generated.lots,
          lastMarketRefreshAtMs: nowMs,
          inventory: [],
          collectedCount: 0,
          curatedGalleryValue: ZERO_MONEY,
          autoSellerEnabled: false,
          autoSellerMinMarginPct: 15,
          lotsSold: 0,
          totalRealizedProfit: ZERO_MONEY,
          recentHistory: [],
        },
        createdAtMs: nowMs,
      },
    };
  },
  getUpgradeCost: (business) =>
    business.auctionState ? getAuctionHouseMetrics(business.auctionState).nextUpgradeCost : null,
  simulateNextUpgrade: (business) => {
    if (!business.auctionState) return business;
    const nextLevel = Math.min(
      AUCTION_HOUSE_CONFIG.MAX_SHOWROOM_LEVEL,
      business.auctionState.showroomLevel + 1,
    );
    return {
      ...business,
      level: nextLevel,
      employees: 1 + nextLevel,
      auctionState: {
        ...business.auctionState,
        showroomLevel: nextLevel,
      },
    };
  },
  applyUpgrade: (business, upgradeCost) => {
    if (!business.auctionState) return business;
    const valBoost = toMoneyString(toDecimal(upgradeCost).times('0.85'));
    const next = auctionHouseSectorAdapter.simulateNextUpgrade(business);
    return {
      ...next,
      valuation: addMoney(business.valuation, valBoost),
    };
  },
  resolveRawBaseline: (business) => {
    if (!business.auctionState) {
      return {
        rawRevenue: toDecimal(business.baseHourlyRevenue),
        rawExpense: toDecimal(business.baseHourlyExpense),
      };
    }
    const metrics = getAuctionHouseMetrics(business.auctionState);
    return {
      rawRevenue: toDecimal(metrics.hourlyShowroomRevenue),
      rawExpense: toDecimal(metrics.hourlyWorkshopOverhead),
    };
  },
};

export function refreshAuctionMarket(
  state: GameState,
  businessId: string,
  nowMs: TimestampMs,
  expressPaid: boolean = false,
): EngineResult<{ readonly transaction?: TransactionRecord }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'auction_house' || !current.auctionState) {
    return { ok: false, reason: 'business_not_found', state };
  }

  const auction = current.auctionState;
  const metrics = getAuctionHouseMetrics(auction, nowMs);

  let nextBalance = state.profile.balance;
  let nextTxSeq = state.profile.nextTxSeq;
  let transaction: TransactionRecord | undefined;

  if (metrics.refreshCooldownRemainingMs > 0) {
    if (!expressPaid) {
      return { ok: false, reason: 'requirement_not_met', state };
    }
    if (!gteMoney(state.profile.balance, metrics.expressRefreshCost)) {
      return { ok: false, reason: 'insufficient_funds', state };
    }
    nextBalance = subMoney(state.profile.balance, metrics.expressRefreshCost);
    const [tx, seq] = createSequencedTransaction(
      nextTxSeq,
      'auction_inspect',
      subMoney(ZERO_MONEY, metrics.expressRefreshCost),
      nextBalance,
      nowMs,
      `${businessId}-refresh`,
    );
    transaction = tx;
    nextTxSeq = seq;
  }

  const generated = generateAuctionMarketLots(
    auction.showroomLevel,
    getDomainRng(state, 'gameplay'),
    nowMs,
  );

  const updatedBusiness: BusinessEntity = {
    ...current,
    auctionState: {
      ...auction,
      marketLots: generated.lots,
      lastMarketRefreshAtMs: nowMs,
    },
  };

  return {
    ok: true,
    transaction,
    state: {
      ...state,
      profile: {
        ...state.profile,
        balance: nextBalance,
        nextTxSeq,
      },
      businesses: state.businesses.map((b) => (b.id === businessId ? updatedBusiness : b)),
      ...withDomainRng(state, 'gameplay', generated.rng),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function inspectAuctionOffer(
  state: GameState,
  businessId: string,
  offerId: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly offer: AuctionLotOffer; readonly transaction: TransactionRecord }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'auction_house' || !current.auctionState) {
    return { ok: false, reason: 'business_not_found', state };
  }

  const auction = current.auctionState;
  const offer = auction.marketLots.find((o) => o.id === offerId);
  if (!offer) {
    return { ok: false, reason: 'item_not_found', state };
  }
  if (offer.inspected) {
    return { ok: false, reason: 'already_owned', state };
  }
  if (!gteMoney(state.profile.balance, offer.inspectionCost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const ecoMods = getBusinessEcosystemModifiers(current.id, current.sectorId, state.ecosystemLinks);
  const currentAppraised = computeLotMarketValue(
    offer,
    auction.reputation,
    ecoMods.auctionHouseSaleMult,
  );
  const appraisalBias = computeAppraisalBias(offer.id);
  const appraisedMid = toDecimal(currentAppraised).times(toDecimal(1 + appraisalBias));
  const spread = AUCTION_HOUSE_CONFIG.APPRAISAL_DISPLAY_SPREAD;
  const tightLow = toMoneyString(appraisedMid.times(toDecimal(1 - spread)));
  const tightHigh = toMoneyString(appraisedMid.times(toDecimal(1 + spread)));

  const inspectedOffer: AuctionLotOffer = {
    ...offer,
    inspected: true,
    estimatedMin: tightLow,
    estimatedMax: tightHigh,
  };

  const nextBalance = subMoney(state.profile.balance, offer.inspectionCost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'auction_inspect',
    subMoney(ZERO_MONEY, offer.inspectionCost),
    nextBalance,
    nowMs,
    offer.id,
  );

  const updatedBusiness: BusinessEntity = {
    ...current,
    auctionState: {
      ...auction,
      marketLots: auction.marketLots.map((o) => (o.id === offerId ? inspectedOffer : o)),
    },
  };

  return {
    ok: true,
    offer: inspectedOffer,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      businesses: state.businesses.map((b) => (b.id === businessId ? updatedBusiness : b)),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

function acquireOfferIntoWorkshop(
  state: GameState,
  current: BusinessEntity,
  auction: AuctionHouseState,
  offer: AuctionLotOffer,
  paidPrice: MoneyString,
  nowMs: TimestampMs,
): EngineResult<{
  readonly ownedLot: AuctionOwnedLot;
  readonly accepted: boolean;
  readonly transaction?: TransactionRecord;
}> {
  if (auction.inventory.length >= getAuctionBayCapacity(auction.showroomLevel)) {
    return { ok: false, reason: 'max_slots_reached', state };
  }
  if (!gteMoney(state.profile.balance, paidPrice)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const ownedLot: AuctionOwnedLot = {
    id: offer.id,
    templateId: offer.templateId,
    nameKey: offer.nameKey,
    category: offer.category,
    rarity: offer.rarity,
    purchasePrice: paidPrice,
    restorationSpent: ZERO_MONEY,
    inspectionSpent: offer.inspected ? offer.inspectionCost : ZERO_MONEY,
    trueBaseValue: offer.trueBaseValue,
    demandLevel: offer.demandLevel,
    clueId: offer.clueId,
    inspected: offer.inspected,
    parts: offer.parts,
    canCollect: offer.canCollect,
    status: 'workshop',
    acquiredAtMs: nowMs,
  };

  const nextBalance = subMoney(state.profile.balance, paidPrice);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'auction_buy',
    subMoney(ZERO_MONEY, paidPrice),
    nextBalance,
    nowMs,
    ownedLot.id,
  );

  const updatedBusiness: BusinessEntity = {
    ...current,
    auctionState: {
      ...auction,
      marketLots: auction.marketLots.filter((o) => o.id !== offer.id),
      inventory: [...auction.inventory, ownedLot],
    },
  };

  return {
    ok: true,
    ownedLot,
    accepted: true,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      businesses: state.businesses.map((b) => (b.id === current.id ? updatedBusiness : b)),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function buyAuctionOfferDirect(
  state: GameState,
  businessId: string,
  offerId: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly ownedLot: AuctionOwnedLot; readonly transaction: TransactionRecord }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'auction_house' || !current.auctionState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const auction = current.auctionState;
  const offer = auction.marketLots.find((o) => o.id === offerId);
  if (!offer) {
    return { ok: false, reason: 'item_not_found', state };
  }
  if (offer.negotiationStatus === 'walked_away') {
    return { ok: false, reason: 'requirement_not_met', state };
  }

  const buyPrice =
    offer.negotiationStatus === 'countered' && offer.counterPrice
      ? offer.counterPrice
      : offer.askingPrice;

  const acquired = acquireOfferIntoWorkshop(state, current, auction, offer, buyPrice, nowMs);
  if (!acquired.ok) {
    return acquired;
  }
  return {
    ok: true,
    ownedLot: acquired.ownedLot,
    transaction: acquired.transaction!,
    state: acquired.state,
  };
}

export function submitAuctionOfferBid(
  state: GameState,
  businessId: string,
  offerId: string,
  bidPrice: MoneyString,
  nowMs: TimestampMs,
): EngineResult<{
  readonly outcome: 'accepted' | 'countered' | 'walked_away';
  readonly ownedLot?: AuctionOwnedLot;
  readonly offer?: AuctionLotOffer;
  readonly transaction?: TransactionRecord;
}> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'auction_house' || !current.auctionState) {
    return { ok: false, reason: 'business_not_found', state };
  }

  const bidDec = toDecimal(bidPrice);
  if (!bidDec.isFinite() || bidDec.lte(0)) {
    return { ok: false, reason: 'invalid_input', state };
  }

  const auction = current.auctionState;
  const offer = auction.marketLots.find((o) => o.id === offerId);
  if (!offer) {
    return { ok: false, reason: 'item_not_found', state };
  }
  if (offer.negotiationStatus === 'walked_away') {
    return { ok: false, reason: 'requirement_not_met', state };
  }
  if (auction.inventory.length >= getAuctionBayCapacity(auction.showroomLevel)) {
    return { ok: false, reason: 'max_slots_reached', state };
  }
  if (!gteMoney(state.profile.balance, bidPrice)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const activeAskPrice =
    offer.negotiationStatus === 'countered' && offer.counterPrice
      ? offer.counterPrice
      : offer.askingPrice;
  const effectiveBidPrice = gteMoney(bidPrice, activeAskPrice) ? activeAskPrice : toMoneyString(bidDec);

  if (gteMoney(effectiveBidPrice, offer.minAcceptablePrice)) {
    const acquired = acquireOfferIntoWorkshop(
      state,
      current,
      auction,
      offer,
      effectiveBidPrice,
      nowMs,
    );
    if (!acquired.ok) {
      return acquired;
    }
    return {
      ok: true,
      outcome: 'accepted',
      ownedLot: acquired.ownedLot,
      transaction: acquired.transaction,
      state: acquired.state,
    };
  }

  const lowballFloor =
    offer.walkawayPrice ??
    toMoneyString(
      toDecimal(offer.askingPrice).times(AUCTION_HOUSE_CONFIG.LOWBALL_WALKAWAY_RATIO),
    );
  const nextAttempts = offer.attemptsUsed + 1;
  const isWalkAway =
    !gteMoney(effectiveBidPrice, lowballFloor) || nextAttempts >= offer.maxAttempts;

  if (isWalkAway) {
    const walkedOffer: AuctionLotOffer = {
      ...offer,
      negotiationStatus: 'walked_away',
      attemptsUsed: nextAttempts,
      lastBidPrice: effectiveBidPrice,
    };
    const updatedBusiness: BusinessEntity = {
      ...current,
      auctionState: {
        ...auction,
        marketLots: auction.marketLots.map((o) => (o.id === offerId ? walkedOffer : o)),
      },
    };
    return {
      ok: true,
      outcome: 'walked_away',
      offer: walkedOffer,
      state: {
        ...state,
        businesses: state.businesses.map((b) => (b.id === businessId ? updatedBusiness : b)),
        lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
      },
    };
  }

  const minDec = toDecimal(offer.minAcceptablePrice);
  const askDec = toDecimal(activeAskPrice);
  const anchorCounter = minDec.plus(
    askDec.minus(minDec).times(AUCTION_HOUSE_CONFIG.NEGOTIATION_COUNTER_STICKINESS),
  );
  const counterPrice = toMoneyString(anchorCounter);
  const counteredOffer: AuctionLotOffer = {
    ...offer,
    negotiationStatus: 'countered',
    attemptsUsed: nextAttempts,
    lastBidPrice: effectiveBidPrice,
    counterPrice,
  };
  const updatedBusiness: BusinessEntity = {
    ...current,
    auctionState: {
      ...auction,
      marketLots: auction.marketLots.map((o) => (o.id === offerId ? counteredOffer : o)),
    },
  };

  return {
    ok: true,
    outcome: 'countered',
    offer: counteredOffer,
    state: {
      ...state,
      businesses: state.businesses.map((b) => (b.id === businessId ? updatedBusiness : b)),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function restoreAuctionPart(
  state: GameState,
  businessId: string,
  lotId: string,
  partKey: AuctionPartKey,
  nowMs: TimestampMs,
): EngineResult<{ readonly lot: AuctionOwnedLot; readonly transaction: TransactionRecord }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'auction_house' || !current.auctionState) {
    return { ok: false, reason: 'business_not_found', state };
  }

  const auction = current.auctionState;
  const lot = auction.inventory.find((item) => item.id === lotId);
  if (!lot) {
    return { ok: false, reason: 'item_not_found', state };
  }
  if (lot.status !== 'workshop') {
    return { ok: false, reason: 'requirement_not_met', state };
  }

  const targetPart = lot.parts.find((p) => p.key === partKey);
  if (!targetPart) {
    return { ok: false, reason: 'invalid_input', state };
  }
  if (targetPart.condition >= 100) {
    return { ok: false, reason: 'max_level_reached', state };
  }

  const restoreCost = getPartRestorationCost(lot, targetPart);
  if (!gteMoney(state.profile.balance, restoreCost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const updatedLot: AuctionOwnedLot = {
    ...lot,
    restorationSpent: addMoney(lot.restorationSpent, restoreCost),
    parts: lot.parts.map((p) =>
      p.key === partKey ? { ...p, condition: 100, restored: true } : p,
    ),
  };

  const nextBalance = subMoney(state.profile.balance, restoreCost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'auction_restore',
    subMoney(ZERO_MONEY, restoreCost),
    nextBalance,
    nowMs,
    `${lot.id}:${partKey}`,
  );

  const updatedBusiness: BusinessEntity = {
    ...current,
    auctionState: {
      ...auction,
      inventory: auction.inventory.map((item) => (item.id === lotId ? updatedLot : item)),
    },
  };

  return {
    ok: true,
    lot: updatedLot,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      businesses: state.businesses.map((b) => (b.id === businessId ? updatedBusiness : b)),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function sellAuctionLotInstant(
  state: GameState,
  businessId: string,
  lotId: string,
  nowMs: TimestampMs,
): EngineResult<{
  readonly salePrice: MoneyString;
  readonly grossSalePrice: MoneyString;
  readonly commissionFee: MoneyString;
  readonly inspectionCost: MoneyString;
  readonly netProfit: MoneyString;
  readonly wasRestored: boolean;
  readonly transaction: TransactionRecord;
}> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'auction_house' || !current.auctionState) {
    return { ok: false, reason: 'business_not_found', state };
  }

  const auction = current.auctionState;
  const lot = auction.inventory.find((item) => item.id === lotId);
  if (!lot) {
    return { ok: false, reason: 'item_not_found', state };
  }
  if (lot.status !== 'workshop') {
    return { ok: false, reason: 'requirement_not_met', state };
  }

  const ecoMods = getBusinessEcosystemModifiers(current.id, current.sectorId, state.ecosystemLinks);
  const salePrice = getLotInstantSellPrice(
    lot,
    auction.reputation,
    ecoMods.auctionHouseSaleMult,
  );
  const settled = finalizeAuctionLotSale(auction, lot, salePrice, nowMs, {
    grossSalePrice: salePrice,
    commissionFee: ZERO_MONEY,
  });

  const nextBalance = addMoney(state.profile.balance, salePrice);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'auction_sale',
    salePrice,
    nextBalance,
    nowMs,
    lot.id,
  );

  const wasRestored = lot.parts.some((p) => p.restored);

  const updatedBusiness: BusinessEntity = {
    ...current,
    reputation: settled.nextAuction.reputation,
    auctionState: settled.nextAuction,
  };

  return {
    ok: true,
    salePrice,
    grossSalePrice: settled.grossSalePrice,
    commissionFee: settled.commissionFee,
    inspectionCost: settled.inspectionCost,
    netProfit: settled.netProfit,
    wasRestored,
    transaction,
    state: {
      ...state,
      profile: {
        ...state.profile,
        balance: nextBalance,
        totalEarnedLifetime: addMoney(state.profile.totalEarnedLifetime, salePrice),
        nextTxSeq,
      },
      businesses: state.businesses.map((b) => (b.id === businessId ? updatedBusiness : b)),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function listAuctionLotForSale(
  state: GameState,
  businessId: string,
  lotId: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly lot: AuctionOwnedLot }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'auction_house' || !current.auctionState) {
    return { ok: false, reason: 'business_not_found', state };
  }

  const auction = current.auctionState;
  const lot = auction.inventory.find((item) => item.id === lotId);
  if (!lot) {
    return { ok: false, reason: 'item_not_found', state };
  }
  if (lot.status !== 'workshop') {
    return { ok: false, reason: 'requirement_not_met', state };
  }

  const ecoMods = getBusinessEcosystemModifiers(current.id, current.sectorId, state.ecosystemLinks);
  const catSpec = findAuctionCategorySpec(lot.category);
  const breakdown = getLotAuctionListBreakdown(
    lot,
    auction.reputation,
    ecoMods.auctionHouseSaleMult,
  );
  const listedLot: AuctionOwnedLot = {
    ...lot,
    status: 'listed',
    listingStartedAtMs: nowMs,
    listingEndsAtMs: nowMs + catSpec.listingDurationMs,
    listedEstimatePrice: breakdown.netProceeds,
    listedGrossPrice: breakdown.grossPrice,
    listedCommissionFee: breakdown.commissionFee,
  };

  const updatedBusiness: BusinessEntity = {
    ...current,
    auctionState: {
      ...auction,
      inventory: auction.inventory.map((item) => (item.id === lotId ? listedLot : item)),
    },
  };

  return {
    ok: true,
    lot: listedLot,
    state: {
      ...state,
      businesses: state.businesses.map((b) => (b.id === businessId ? updatedBusiness : b)),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function claimAuctionListedLot(
  state: GameState,
  businessId: string,
  lotId: string,
  nowMs: TimestampMs,
): EngineResult<{
  readonly salePrice: MoneyString;
  readonly grossSalePrice: MoneyString;
  readonly commissionFee: MoneyString;
  readonly inspectionCost: MoneyString;
  readonly netProfit: MoneyString;
  readonly wasRestored: boolean;
  readonly transaction: TransactionRecord;
}> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'auction_house' || !current.auctionState) {
    return { ok: false, reason: 'business_not_found', state };
  }

  const auction = current.auctionState;
  const lot = auction.inventory.find((item) => item.id === lotId);
  if (!lot) {
    return { ok: false, reason: 'item_not_found', state };
  }
  if (lot.status !== 'listed' || !lot.listingEndsAtMs || nowMs < lot.listingEndsAtMs) {
    return { ok: false, reason: 'requirement_not_met', state };
  }

  const ecoMods = getBusinessEcosystemModifiers(current.id, current.sectorId, state.ecosystemLinks);
  // Honor already-committed listing estimates with zero retroactive commission on legacy saves.
  const hasCommittedPrice = Boolean(lot.listedEstimatePrice);
  const freshBreakdown = hasCommittedPrice
    ? null
    : getLotAuctionListBreakdown(lot, auction.reputation, ecoMods.auctionHouseSaleMult);
  const salePrice = hasCommittedPrice ? lot.listedEstimatePrice! : freshBreakdown!.netProceeds;
  const grossSalePrice = hasCommittedPrice
    ? (lot.listedGrossPrice ?? salePrice)
    : freshBreakdown!.grossPrice;
  const commissionFee = hasCommittedPrice
    ? (lot.listedCommissionFee ?? ZERO_MONEY)
    : freshBreakdown!.commissionFee;

  const settled = finalizeAuctionLotSale(auction, lot, salePrice, nowMs, {
    grossSalePrice,
    commissionFee,
  });

  const nextBalance = addMoney(state.profile.balance, salePrice);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'auction_sale',
    salePrice,
    nextBalance,
    nowMs,
    lot.id,
  );

  const wasRestored = lot.parts.some((p) => p.restored);

  const updatedBusiness: BusinessEntity = {
    ...current,
    reputation: settled.nextAuction.reputation,
    auctionState: settled.nextAuction,
  };

  return {
    ok: true,
    salePrice,
    grossSalePrice: settled.grossSalePrice,
    commissionFee: settled.commissionFee,
    inspectionCost: settled.inspectionCost,
    netProfit: settled.netProfit,
    wasRestored,
    transaction,
    state: {
      ...state,
      profile: {
        ...state.profile,
        balance: nextBalance,
        totalEarnedLifetime: addMoney(state.profile.totalEarnedLifetime, salePrice),
        nextTxSeq,
      },
      businesses: state.businesses.map((b) => (b.id === businessId ? updatedBusiness : b)),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function collectAuctionLotToGallery(
  state: GameState,
  businessId: string,
  lotId: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly curatedValueAdded: MoneyString }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'auction_house' || !current.auctionState) {
    return { ok: false, reason: 'business_not_found', state };
  }

  const auction = current.auctionState;
  const lot = auction.inventory.find((item) => item.id === lotId);
  if (!lot) {
    return { ok: false, reason: 'item_not_found', state };
  }
  if (lot.status !== 'workshop' || !lot.canCollect) {
    return { ok: false, reason: 'requirement_not_met', state };
  }

  const ecoMods = getBusinessEcosystemModifiers(current.id, current.sectorId, state.ecosystemLinks);
  const curatedValueAdded = computeLotMarketValue(
    lot,
    auction.reputation,
    ecoMods.auctionHouseSaleMult,
  );
  const inspectionCost = lot.inspectionSpent ?? ZERO_MONEY;
  const totalCost = addMoney(addMoney(lot.purchasePrice, lot.restorationSpent), inspectionCost);

  const historyEntry: AuctionHistoryEntry = {
    id: `${lot.id}-collected-${nowMs}`,
    nameKey: lot.nameKey,
    category: lot.category,
    rarity: lot.rarity,
    outcome: 'collected',
    totalCost,
    inspectionCost,
    salePrice: curatedValueAdded,
    netProfit: subMoney(curatedValueAdded, totalCost),
    resolvedAtMs: nowMs,
  };

  // Curated pieces are added ONCE to business.valuation (the lot leaves inventory forever).
  const updatedBusiness: BusinessEntity = {
    ...current,
    valuation: addMoney(current.valuation, curatedValueAdded),
    reputation: Math.min(100, auction.reputation + 2),
    auctionState: {
      ...auction,
      reputation: Math.min(100, auction.reputation + 2),
      inventory: auction.inventory.filter((item) => item.id !== lotId),
      collectedCount: auction.collectedCount + 1,
      curatedGalleryValue: addMoney(auction.curatedGalleryValue, curatedValueAdded),
      recentHistory: [historyEntry, ...auction.recentHistory].slice(
        0,
        AUCTION_HOUSE_CONFIG.MAX_RECENT_HISTORY,
      ),
    },
  };

  return {
    ok: true,
    curatedValueAdded,
    state: {
      ...state,
      businesses: state.businesses.map((b) => (b.id === businessId ? updatedBusiness : b)),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function configureAuctionAutoSeller(
  state: GameState,
  businessId: string,
  enabled: boolean,
  minMarginPct: number,
): EngineResult<{ readonly auctionState: AuctionHouseState }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'auction_house' || !current.auctionState) {
    return { ok: false, reason: 'business_not_found', state };
  }

  const auction = current.auctionState;
  if (enabled && auction.showroomLevel < AUCTION_HOUSE_CONFIG.AUTO_SELLER_UNLOCK_LEVEL) {
    return { ok: false, reason: 'requirement_not_met', state };
  }
  const allowedMargins: readonly number[] = AUCTION_HOUSE_CONFIG.AUTO_SELLER_MARGIN_OPTIONS;
  if (!allowedMargins.includes(minMarginPct)) {
    return { ok: false, reason: 'invalid_input', state };
  }

  const nextAuction: AuctionHouseState = {
    ...auction,
    autoSellerEnabled: enabled,
    autoSellerMinMarginPct: minMarginPct,
  };

  return {
    ok: true,
    auctionState: nextAuction,
    state: {
      ...state,
      businesses: state.businesses.map((b) =>
        b.id === businessId ? { ...b, auctionState: nextAuction } : b,
      ),
    },
  };
}

function lotMeetsAutoSellerFloor(
  lot: AuctionOwnedLot,
  reputation: number,
  auctionSaleMult: number,
  minMarginPct: number,
): boolean {
  const inspectionCost = lot.inspectionSpent ?? ZERO_MONEY;
  const totalCost = addMoney(addMoney(lot.purchasePrice, lot.restorationSpent), inspectionCost);
  const netListedPrice = getLotAuctionListEstimate(lot, reputation, auctionSaleMult);
  const targetMin = toDecimal(totalCost).times(toDecimal(1 + minMarginPct / 100));
  return toDecimal(netListedPrice).gte(targetMin);
}

export function getNextAuctionHouseBoundaryMs(
  business: BusinessEntity,
  curMs: TimestampMs,
  endMs: TimestampMs,
  ecosystemLinks: readonly EcosystemLinkInstance[] = [],
): TimestampMs | null {
  const auction = business.auctionState;
  if (
    !auction ||
    !auction.autoSellerEnabled ||
    auction.showroomLevel < AUCTION_HOUSE_CONFIG.AUTO_SELLER_UNLOCK_LEVEL
  ) {
    return null;
  }

  const ecoMods = getBusinessEcosystemModifiers(business.id, business.sectorId, ecosystemLinks);
  let earliest: TimestampMs | null = null;

  for (const lot of auction.inventory) {
    if (lot.status === 'listed' && lot.listingEndsAtMs !== undefined) {
      if (lot.listingEndsAtMs <= endMs) {
        const clamped = Math.max(curMs, lot.listingEndsAtMs);
        earliest = earliest === null ? clamped : Math.min(earliest, clamped);
      }
    } else if (
      lot.status === 'workshop' &&
      lotMeetsAutoSellerFloor(
        lot,
        auction.reputation,
        ecoMods.auctionHouseSaleMult,
        auction.autoSellerMinMarginPct,
      )
    ) {
      return curMs;
    }
  }

  return earliest;
}

export function stepAuctionHouseAtBoundary(
  ctx: {
    readonly business: BusinessEntity;
    readonly balance: MoneyString;
    readonly totalEarnedLifetime: MoneyString;
    readonly nextTxSeq: number;
    readonly ecosystemLinks: readonly EcosystemLinkInstance[];
  },
  atMs: TimestampMs,
): {
  readonly business: BusinessEntity;
  readonly balance: MoneyString;
  readonly totalEarnedLifetime: MoneyString;
  readonly nextTxSeq: number;
  readonly changed: boolean;
} {
  let { business, balance, totalEarnedLifetime, nextTxSeq } = ctx;
  const auction = business.auctionState;
  if (
    !auction ||
    !auction.autoSellerEnabled ||
    auction.showroomLevel < AUCTION_HOUSE_CONFIG.AUTO_SELLER_UNLOCK_LEVEL
  ) {
    return { business, balance, totalEarnedLifetime, nextTxSeq, changed: false };
  }

  const ecoMods = getBusinessEcosystemModifiers(business.id, business.sectorId, ctx.ecosystemLinks);
  let nextAuction = auction;
  let changed = false;

  // 1. Auto-settle matured listings whose end time has been reached
  const currentInventory = [...nextAuction.inventory];
  for (const lot of currentInventory) {
    if (lot.status === 'listed' && lot.listingEndsAtMs !== undefined && lot.listingEndsAtMs <= atMs) {
      const hasCommittedPrice = Boolean(lot.listedEstimatePrice);
      const freshBreakdown = hasCommittedPrice
        ? null
        : getLotAuctionListBreakdown(lot, nextAuction.reputation, ecoMods.auctionHouseSaleMult);
      const salePrice = hasCommittedPrice ? lot.listedEstimatePrice! : freshBreakdown!.netProceeds;
      const grossSalePrice = hasCommittedPrice
        ? (lot.listedGrossPrice ?? salePrice)
        : freshBreakdown!.grossPrice;
      const commissionFee = hasCommittedPrice
        ? (lot.listedCommissionFee ?? ZERO_MONEY)
        : freshBreakdown!.commissionFee;
      const settled = finalizeAuctionLotSale(nextAuction, lot, salePrice, atMs, {
        grossSalePrice,
        commissionFee,
      });
      nextAuction = settled.nextAuction;
      balance = addMoney(balance, salePrice);
      totalEarnedLifetime = addMoney(totalEarnedLifetime, salePrice);
      const [, seq] = createSequencedTransaction(
        nextTxSeq,
        'auction_sale',
        salePrice,
        balance,
        atMs,
        `${lot.id}-auto`,
      );
      nextTxSeq = seq;
      changed = true;
    }
  }

  // 2. Auto-list qualifying workshop lots meeting minimum margin floor
  const updatedInventory: AuctionOwnedLot[] = [];
  for (const lot of nextAuction.inventory) {
    if (
      lot.status === 'workshop' &&
      lotMeetsAutoSellerFloor(
        lot,
        nextAuction.reputation,
        ecoMods.auctionHouseSaleMult,
        nextAuction.autoSellerMinMarginPct,
      )
    ) {
      const catSpec = findAuctionCategorySpec(lot.category);
      const breakdown = getLotAuctionListBreakdown(
        lot,
        nextAuction.reputation,
        ecoMods.auctionHouseSaleMult,
      );
      updatedInventory.push({
        ...lot,
        status: 'listed',
        listingStartedAtMs: atMs,
        listingEndsAtMs: atMs + catSpec.listingDurationMs,
        listedEstimatePrice: breakdown.netProceeds,
        listedGrossPrice: breakdown.grossPrice,
        listedCommissionFee: breakdown.commissionFee,
      });
      changed = true;
    } else {
      updatedInventory.push(lot);
    }
  }

  if (!changed) {
    return { business, balance, totalEarnedLifetime, nextTxSeq, changed: false };
  }

  nextAuction = {
    ...nextAuction,
    inventory: updatedInventory,
  };

  return {
    business: {
      ...business,
      reputation: nextAuction.reputation,
      auctionState: nextAuction,
    },
    balance,
    totalEarnedLifetime,
    nextTxSeq,
    changed: true,
  };
}

export interface AuctionLevelBenefitsNext {
  readonly level: number;
  readonly bayCapacity: number;
  readonly bayGain: number;
  readonly unlockedCategories: readonly AuctionCategoryId[];
  readonly passiveRevenueBonusPct: number;
}

export interface AuctionLevelBenefits {
  readonly level: number;
  readonly maxLevel: number;
  readonly bayCapacity: number;
  readonly unlockedCategories: readonly AuctionCategoryId[];
  readonly newlyUnlockedCategories: readonly AuctionCategoryId[];
  readonly availableRarities: readonly AuctionRarityId[];
  readonly unlockedTemplateCount: number;
  readonly totalTemplateCount: number;
  readonly baseValueMin: MoneyString;
  readonly baseValueMax: MoneyString;
  readonly topCategoryId: AuctionCategoryId;
  readonly topCategoryBaseValueMin: MoneyString;
  readonly topCategoryBaseValueMax: MoneyString;
  readonly estimatedPurchaseMin: MoneyString;
  readonly estimatedPurchaseMax: MoneyString;
  readonly estimatedResaleMin: MoneyString;
  readonly estimatedResaleMax: MoneyString;
  readonly restoreCostRateMinPct: number;
  readonly restoreCostRateMaxPct: number;
  readonly commissionRatePct: number;
  readonly nextLevel: AuctionLevelBenefitsNext | null;
}

const AUCTION_RARITY_ORDER: readonly AuctionRarityId[] = [
  'common',
  'uncommon',
  'rare',
  'legendary',
];

/**
 * Pure config-driven summary of Auction & Restoration House level benefits,
 * real unlocked rarities, purchase/resale ranges, restoration cost rates, and next level perks.
 */
export function getAuctionLevelBenefits(
  showroomLevel: number,
  reputation: number,
  auctionSaleMult: number = 1,
): AuctionLevelBenefits {
  const level = Math.max(
    1,
    Math.min(AUCTION_HOUSE_CONFIG.MAX_SHOWROOM_LEVEL, Math.floor(showroomLevel)),
  );
  const maxLevel = AUCTION_HOUSE_CONFIG.MAX_SHOWROOM_LEVEL;
  const bayCapacity = getAuctionBayCapacity(level);

  const unlockedCatSpecs = AUCTION_HOUSE_CONFIG.CATEGORIES.filter(
    (c) => level >= c.unlockLevel,
  );
  const unlockedCatSet = new Set(unlockedCatSpecs.map((c) => c.id));
  const newlyUnlockedCategories = unlockedCatSpecs
    .filter((c) => c.unlockLevel === level)
    .map((c) => c.id);

  const unlockedTemplates = AUCTION_HOUSE_CONFIG.TEMPLATES.filter((tpl) =>
    unlockedCatSet.has(tpl.category),
  );
  const pool =
    unlockedTemplates.length > 0 ? unlockedTemplates : AUCTION_HOUSE_CONFIG.TEMPLATES.slice(0, 1);

  const raritySet = new Set(pool.map((tpl) => tpl.rarity));
  const availableRarities = AUCTION_RARITY_ORDER.filter((r) => raritySet.has(r));

  let baseMinDec = toDecimal(pool[0]!.minBaseValue);
  let baseMaxDec = toDecimal(pool[0]!.maxBaseValue);
  for (const tpl of pool) {
    const tMin = toDecimal(tpl.minBaseValue);
    const tMax = toDecimal(tpl.maxBaseValue);
    if (tMin.lessThan(baseMinDec)) baseMinDec = tMin;
    if (tMax.greaterThan(baseMaxDec)) baseMaxDec = tMax;
  }

  const topCatSpec =
    unlockedCatSpecs[unlockedCatSpecs.length - 1] ?? AUCTION_HOUSE_CONFIG.CATEGORIES[0]!;
  const topCatTemplates = pool.filter((tpl) => tpl.category === topCatSpec.id);
  let topMinDec = toDecimal((topCatTemplates[0] ?? pool[0]!).minBaseValue);
  let topMaxDec = toDecimal((topCatTemplates[0] ?? pool[0]!).maxBaseValue);
  for (const tpl of topCatTemplates) {
    const tMin = toDecimal(tpl.minBaseValue);
    const tMax = toDecimal(tpl.maxBaseValue);
    if (tMin.lessThan(topMinDec)) topMinDec = tMin;
    if (tMax.greaterThan(topMaxDec)) topMaxDec = tMax;
  }

  // Real archetype & demand bounds matching generateAuctionMarketLots
  const minAskRatio = Math.min(
    ...AUCTION_HOUSE_CONFIG.OPPORTUNITY_ARCHETYPES.map((a) => a.askRatioMin),
  );
  const maxAskRatio = Math.max(
    ...AUCTION_HOUSE_CONFIG.OPPORTUNITY_ARCHETYPES.map((a) => a.askRatioMax),
  );
  const minDemandMult = Math.min(...Object.values(AUCTION_HOUSE_CONFIG.DEMAND_MULTIPLIERS));
  const maxDemandMult = Math.max(...Object.values(AUCTION_HOUSE_CONFIG.DEMAND_MULTIPLIERS));

  // Unrestored lots spawn with part condition roughly down to 35% (structural/cosmetic/provenance)
  const lowConditionParts: readonly AuctionPartState[] = AUCTION_HOUSE_CONFIG.PART_SPECS.map(
    (s) => ({ key: s.key, condition: 35, impactWeight: s.impactWeight, restored: false }),
  );
  const mintParts: readonly AuctionPartState[] = AUCTION_HOUSE_CONFIG.PART_SPECS.map((s) => ({
    key: s.key,
    condition: 100,
    impactWeight: s.impactWeight,
    restored: true,
  }));

  const minPurchaseValDec = toDecimal(
    computeLotMarketValue(
      { trueBaseValue: toMoneyString(baseMinDec), parts: lowConditionParts, demandLevel: 'low' },
      50,
      1,
    ),
  ).times(toDecimal(minAskRatio));
  const maxPurchaseValDec = toDecimal(
    computeLotMarketValue(
      { trueBaseValue: toMoneyString(baseMaxDec), parts: mintParts, demandLevel: 'hot' },
      50,
      1,
    ),
  ).times(toDecimal(maxAskRatio));

  const lowListed = getLotAuctionListBreakdown(
    { trueBaseValue: toMoneyString(baseMinDec), parts: mintParts, demandLevel: 'low' },
    reputation,
    auctionSaleMult,
  );
  const highListed = getLotAuctionListBreakdown(
    { trueBaseValue: toMoneyString(baseMaxDec), parts: mintParts, demandLevel: 'hot' },
    reputation,
    auctionSaleMult,
  );

  const restoreRates = unlockedCatSpecs.map((c) => Math.round(c.restoreCostRate * 100));
  const restoreCostRateMinPct = Math.min(...restoreRates);
  const restoreCostRateMaxPct = Math.max(...restoreRates);

  const commissionRatePct = Math.round(
    Number(AUCTION_HOUSE_CONFIG.LISTED_SALE_COMMISSION_RATE) * 100,
  );

  const nextLevel: AuctionLevelBenefitsNext | null =
    level >= maxLevel
      ? null
      : {
          level: level + 1,
          bayCapacity: getAuctionBayCapacity(level + 1),
          bayGain: Math.max(0, getAuctionBayCapacity(level + 1) - bayCapacity),
          unlockedCategories: AUCTION_HOUSE_CONFIG.CATEGORIES.filter(
            (c) => c.unlockLevel === level + 1,
          ).map((c) => c.id),
          passiveRevenueBonusPct: Math.round(
            (Number(AUCTION_HOUSE_CONFIG.LEVEL_REVENUE_RATE) - 1) * 100,
          ),
        };

  void minDemandMult;
  void maxDemandMult;

  return {
    level,
    maxLevel,
    bayCapacity,
    unlockedCategories: unlockedCatSpecs.map((c) => c.id),
    newlyUnlockedCategories,
    availableRarities,
    unlockedTemplateCount: pool.length,
    totalTemplateCount: AUCTION_HOUSE_CONFIG.TEMPLATES.length,
    baseValueMin: toMoneyString(baseMinDec),
    baseValueMax: toMoneyString(baseMaxDec),
    topCategoryId: topCatSpec.id,
    topCategoryBaseValueMin: toMoneyString(topMinDec),
    topCategoryBaseValueMax: toMoneyString(topMaxDec),
    estimatedPurchaseMin: toMoneyString(minPurchaseValDec),
    estimatedPurchaseMax: toMoneyString(maxPurchaseValDec),
    estimatedResaleMin: lowListed.netProceeds,
    estimatedResaleMax: highListed.netProceeds,
    restoreCostRateMinPct,
    restoreCostRateMaxPct,
    commissionRatePct,
    nextLevel,
  };
}
