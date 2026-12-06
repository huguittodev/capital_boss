import {
  ECOSYSTEM_ECONOMIC_CAPS,
  findEcosystemLinkBlueprint,
  findNonDestructiveHoldingBlueprint,
  type HoldingBlueprintSpec,
  type HoldingTierBenefitSpec,
} from '@/config/holdings';

import {
  ZERO_MONEY,
  addMoney,
  gteMoney,
  subMoney,
  toDecimal,
  type MoneyDecimal,
} from './money';
import {
  createSequencedTransaction,
  generateDeterministicId,
  getDomainRng,
  withDomainRng,
} from './txHelpers';
import type {
  BusinessEntity,
  EcosystemLinkInstance,
  EngineResult,
  GameState,
  HoldingEntity,
  HoldingFocusId,
  SectorId,
  TimestampMs,
  TransactionRecord,
} from './types';

export interface BusinessHoldingPerks {
  readonly holding: HoldingEntity | null;
  readonly blueprint: HoldingBlueprintSpec | null;
  readonly benefit: HoldingTierBenefitSpec | null;
  readonly revenueMultiplier: InstanceType<typeof MoneyDecimal>;
  readonly expenseMultiplier: InstanceType<typeof MoneyDecimal>;
}

export interface BusinessEcosystemModifiers {
  readonly activeLinks: readonly EcosystemLinkInstance[];
  readonly revenueMultiplier: InstanceType<typeof MoneyDecimal>;
  readonly expenseMultiplier: InstanceType<typeof MoneyDecimal>;
  readonly gameCopiesMult: number;
  readonly gameFanMult: number;
  readonly gameScoreBonus: number;
  readonly saasGrowthMult: number;
  readonly esportsTournamentFanMult: number;
  readonly auctionHouseSaleMult: number;
}

export function getHoldingTierSpec(
  blueprint: HoldingBlueprintSpec,
  tier: number,
): HoldingTierBenefitSpec {
  const safeTier = Math.max(1, Math.min(blueprint.tiers.length, Math.floor(tier)));
  return blueprint.tiers[safeTier - 1] ?? blueprint.tiers[0]!;
}

export function getNextHoldingTierSpec(
  blueprint: HoldingBlueprintSpec,
  tier: number,
): HoldingTierBenefitSpec | null {
  const safeTier = Math.max(1, Math.floor(tier));
  return blueprint.tiers[safeTier] ?? null;
}

export function findHoldingForBusiness(
  holdings: readonly HoldingEntity[],
  businessId: string,
): HoldingEntity | null {
  for (const h of holdings) {
    if (h.memberBusinessIds.includes(businessId)) {
      return h;
    }
  }
  return null;
}

export function isBusinessCompatibleWithHolding(
  business: BusinessEntity,
  blueprint: HoldingBlueprintSpec,
  options?: { readonly ignoreMinLevel?: boolean },
): boolean {
  if (business.mergerId) {
    return false;
  }
  if (!options?.ignoreMinLevel && business.level < blueprint.minMemberLevel) {
    return false;
  }
  if (blueprint.compatibleSectors.length === 0) {
    return true;
  }
  return blueprint.compatibleSectors.includes(business.sectorId);
}

export function getBusinessHoldingPerks(
  businessId: string,
  holdings: readonly HoldingEntity[],
): BusinessHoldingPerks {
  const holding = findHoldingForBusiness(holdings, businessId);
  if (!holding) {
    return {
      holding: null,
      blueprint: null,
      benefit: null,
      revenueMultiplier: toDecimal(1),
      expenseMultiplier: toDecimal(1),
    };
  }
  const blueprint = findNonDestructiveHoldingBlueprint(holding.blueprintId) ?? null;
  if (!blueprint) {
    return {
      holding,
      blueprint: null,
      benefit: null,
      revenueMultiplier: toDecimal(1),
      expenseMultiplier: toDecimal(1),
    };
  }
  const benefit = getHoldingTierSpec(blueprint, holding.tier);
  return {
    holding,
    blueprint,
    benefit,
    revenueMultiplier: toDecimal(1).plus(toDecimal(benefit.revenueBonusRatio)),
    expenseMultiplier: toDecimal(Math.max(0.5, 1 - benefit.expenseReductionRatio)),
  };
}

export function getBusinessEcosystemModifiers(
  businessId: string,
  sectorId: SectorId,
  ecosystemLinks: readonly EcosystemLinkInstance[],
): BusinessEcosystemModifiers {
  if (ecosystemLinks.length === 0) {
    return {
      activeLinks: [],
      revenueMultiplier: toDecimal(1),
      expenseMultiplier: toDecimal(1),
      gameCopiesMult: 1,
      gameFanMult: 1,
      gameScoreBonus: 0,
      saasGrowthMult: 1,
      esportsTournamentFanMult: 1,
      auctionHouseSaleMult: 1,
    };
  }

  const activeLinks: EcosystemLinkInstance[] = [];
  const appliedBlueprints = new Set<string>();
  let revenueBonus = 0;
  let expenseReduction = 0;
  let gameCopiesBonus = 0;
  let gameFanBonus = 0;
  let gameScoreBonus = 0;
  let saasGrowthBonus = 0;
  let esportsTournamentFanBonus = 0;
  let auctionSaleBonus = 0;

  for (const link of ecosystemLinks) {
    if (link.sourceBusinessId !== businessId && link.targetBusinessId !== businessId) {
      continue;
    }
    if (appliedBlueprints.has(link.blueprintId)) {
      continue;
    }
    const spec = findEcosystemLinkBlueprint(link.blueprintId);
    if (!spec) {
      continue;
    }
    appliedBlueprints.add(link.blueprintId);
    activeLinks.push(link);

    const mod = spec.sectorModifiers[sectorId];
    if (!mod) {
      continue;
    }
    revenueBonus += mod.revenueBonusRatio ?? 0;
    expenseReduction += mod.expenseReductionRatio ?? 0;
    gameCopiesBonus += mod.gameCopiesMultBonus ?? 0;
    gameFanBonus += mod.gameFanMultBonus ?? 0;
    gameScoreBonus += mod.gameScoreBonus ?? 0;
    saasGrowthBonus += mod.saasGrowthMultBonus ?? 0;
    esportsTournamentFanBonus += mod.esportsTournamentFanBonus ?? 0;
    auctionSaleBonus += mod.auctionHouseSaleBonus ?? 0;
  }

  const clampedRev = Math.min(ECOSYSTEM_ECONOMIC_CAPS.MAX_TOTAL_REVENUE_BONUS, Math.max(0, revenueBonus));
  const clampedExp = Math.min(ECOSYSTEM_ECONOMIC_CAPS.MAX_TOTAL_EXPENSE_REDUCTION, Math.max(0, expenseReduction));

  return {
    activeLinks,
    revenueMultiplier: toDecimal(1).plus(toDecimal(clampedRev)),
    expenseMultiplier: toDecimal(1).minus(toDecimal(clampedExp)),
    gameCopiesMult: 1 + Math.min(ECOSYSTEM_ECONOMIC_CAPS.MAX_GAME_COPIES_BONUS, Math.max(0, gameCopiesBonus)),
    gameFanMult: 1 + Math.min(ECOSYSTEM_ECONOMIC_CAPS.MAX_GAME_FAN_BONUS, Math.max(0, gameFanBonus)),
    gameScoreBonus: Math.min(ECOSYSTEM_ECONOMIC_CAPS.MAX_GAME_SCORE_BONUS, Math.max(0, gameScoreBonus)),
    saasGrowthMult: 1 + Math.min(ECOSYSTEM_ECONOMIC_CAPS.MAX_SAAS_GROWTH_BONUS, Math.max(0, saasGrowthBonus)),
    esportsTournamentFanMult:
      1 +
      Math.min(
        ECOSYSTEM_ECONOMIC_CAPS.MAX_ESPORTS_TOURNAMENT_FAN_BONUS,
        Math.max(0, esportsTournamentFanBonus),
      ),
    auctionHouseSaleMult:
      1 +
      Math.min(
        ECOSYSTEM_ECONOMIC_CAPS.MAX_AUCTION_SALE_BONUS,
        Math.max(0, auctionSaleBonus),
      ),
  };
}

export function createHolding(
  state: GameState,
  blueprintId: HoldingFocusId,
  customName: string | undefined,
  initialMemberIds: readonly string[],
  nowMs: TimestampMs,
): EngineResult<{
  readonly holding: HoldingEntity;
  readonly transaction: TransactionRecord;
}> {
  const blueprint = findNonDestructiveHoldingBlueprint(blueprintId);
  if (!blueprint) {
    return { ok: false, reason: 'invalid_input', state };
  }

  const uniqueMemberIds = Array.from(new Set(initialMemberIds));
  const tier1Spec = getHoldingTierSpec(blueprint, 1);
  if (
    uniqueMemberIds.length < blueprint.minMembers ||
    uniqueMemberIds.length > tier1Spec.maxMembers
  ) {
    return { ok: false, reason: 'requirement_not_met', state };
  }

  for (const bizId of uniqueMemberIds) {
    const biz = state.businesses.find((b) => b.id === bizId);
    if (!biz) {
      return { ok: false, reason: 'business_not_found', state };
    }
    if (!isBusinessCompatibleWithHolding(biz, blueprint)) {
      return { ok: false, reason: 'requirement_not_met', state };
    }
    if (findHoldingForBusiness(state.holdings, bizId) !== null) {
      return { ok: false, reason: 'already_in_holding', state };
    }
  }

  if (!gteMoney(state.profile.balance, blueprint.creationCost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const trimmed = customName?.trim();
  const cleanName = trimmed && trimmed.length > 0 ? trimmed.slice(0, 36) : blueprint.id;

  const [holdingId, rngAfterId] = generateDeterministicId(
    getDomainRng(state, 'gameplay'),
    'hold',
    nowMs,
  );

  const holding: HoldingEntity = {
    id: holdingId,
    name: cleanName,
    blueprintId,
    memberBusinessIds: uniqueMemberIds,
    tier: 1,
    headquartersInvestment: blueprint.creationCost,
    createdAtMs: nowMs,
  };

  const nextBalance = subMoney(state.profile.balance, blueprint.creationCost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'holding_create',
    subMoney(ZERO_MONEY, blueprint.creationCost),
    nextBalance,
    nowMs,
    holding.id,
  );

  return {
    ok: true,
    holding,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      holdings: [...state.holdings, holding],
      ...withDomainRng(state, 'gameplay', rngAfterId),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function renameHolding(
  state: GameState,
  holdingId: string,
  nextName: string,
): EngineResult<{ readonly holding: HoldingEntity }> {
  const existing = state.holdings.find((h) => h.id === holdingId);
  if (!existing) {
    return { ok: false, reason: 'holding_not_found', state };
  }
  const clean = nextName.trim().slice(0, 36);
  if (clean.length === 0) {
    return { ok: false, reason: 'invalid_input', state };
  }
  const updated: HoldingEntity = { ...existing, name: clean };
  return {
    ok: true,
    holding: updated,
    state: {
      ...state,
      holdings: state.holdings.map((h) => (h.id === holdingId ? updated : h)),
    },
  };
}

export function addBusinessToHolding(
  state: GameState,
  holdingId: string,
  businessId: string,
): EngineResult<{ readonly holding: HoldingEntity }> {
  const holding = state.holdings.find((h) => h.id === holdingId);
  if (!holding) {
    return { ok: false, reason: 'holding_not_found', state };
  }
  const blueprint = findNonDestructiveHoldingBlueprint(holding.blueprintId);
  if (!blueprint) {
    return { ok: false, reason: 'invalid_input', state };
  }
  const biz = state.businesses.find((b) => b.id === businessId);
  if (!biz) {
    return { ok: false, reason: 'business_not_found', state };
  }
  if (findHoldingForBusiness(state.holdings, businessId) !== null) {
    return { ok: false, reason: 'already_in_holding', state };
  }
  const tierSpec = getHoldingTierSpec(blueprint, holding.tier);
  if (holding.memberBusinessIds.length >= tierSpec.maxMembers) {
    return { ok: false, reason: 'max_slots_reached', state };
  }
  if (!isBusinessCompatibleWithHolding(biz, blueprint)) {
    return { ok: false, reason: 'requirement_not_met', state };
  }

  const updated: HoldingEntity = {
    ...holding,
    memberBusinessIds: [...holding.memberBusinessIds, businessId],
  };

  return {
    ok: true,
    holding: updated,
    state: {
      ...state,
      holdings: state.holdings.map((h) => (h.id === holdingId ? updated : h)),
    },
  };
}

export function removeBusinessFromHolding(
  state: GameState,
  holdingId: string,
  businessId: string,
): EngineResult<{ readonly holding: HoldingEntity }> {
  const holding = state.holdings.find((h) => h.id === holdingId);
  if (!holding) {
    return { ok: false, reason: 'holding_not_found', state };
  }
  if (!holding.memberBusinessIds.includes(businessId)) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const blueprint = findNonDestructiveHoldingBlueprint(holding.blueprintId);
  if (!blueprint) {
    return { ok: false, reason: 'invalid_input', state };
  }
  const remaining = holding.memberBusinessIds.filter((id) => id !== businessId);
  if (remaining.length < blueprint.minMembers) {
    return { ok: false, reason: 'requirement_not_met', state };
  }

  const updated: HoldingEntity = {
    ...holding,
    memberBusinessIds: remaining,
  };

  return {
    ok: true,
    holding: updated,
    state: {
      ...state,
      holdings: state.holdings.map((h) => (h.id === holdingId ? updated : h)),
    },
  };
}

export function upgradeHoldingTier(
  state: GameState,
  holdingId: string,
  nowMs: TimestampMs,
): EngineResult<{
  readonly holding: HoldingEntity;
  readonly transaction: TransactionRecord;
}> {
  const holding = state.holdings.find((h) => h.id === holdingId);
  if (!holding) {
    return { ok: false, reason: 'holding_not_found', state };
  }
  const blueprint = findNonDestructiveHoldingBlueprint(holding.blueprintId);
  if (!blueprint) {
    return { ok: false, reason: 'invalid_input', state };
  }
  const nextTierSpec = getNextHoldingTierSpec(blueprint, holding.tier);
  if (!nextTierSpec) {
    return { ok: false, reason: 'max_level_reached', state };
  }
  if (!gteMoney(state.profile.balance, nextTierSpec.upgradeCost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const updated: HoldingEntity = {
    ...holding,
    tier: nextTierSpec.tier,
    headquartersInvestment: addMoney(holding.headquartersInvestment, nextTierSpec.upgradeCost),
  };

  const nextBalance = subMoney(state.profile.balance, nextTierSpec.upgradeCost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'holding_upgrade',
    subMoney(ZERO_MONEY, nextTierSpec.upgradeCost),
    nextBalance,
    nowMs,
    holdingId,
  );

  return {
    ok: true,
    holding: updated,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      holdings: state.holdings.map((h) => (h.id === holdingId ? updated : h)),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function dissolveHolding(
  state: GameState,
  holdingId: string,
): EngineResult<{ readonly dissolvedHoldingId: string }> {
  const holding = state.holdings.find((h) => h.id === holdingId);
  if (!holding) {
    return { ok: false, reason: 'holding_not_found', state };
  }

  return {
    ok: true,
    dissolvedHoldingId: holdingId,
    state: {
      ...state,
      holdings: state.holdings.filter((h) => h.id !== holdingId),
    },
  };
}

export function establishEcosystemLink(
  state: GameState,
  blueprintId: string,
  sourceBusinessId: string,
  targetBusinessId: string,
  nowMs: TimestampMs,
): EngineResult<{
  readonly link: EcosystemLinkInstance;
  readonly transaction: TransactionRecord;
}> {
  const blueprint = findEcosystemLinkBlueprint(blueprintId);
  if (!blueprint) {
    return { ok: false, reason: 'invalid_input', state };
  }
  if (sourceBusinessId === targetBusinessId) {
    return { ok: false, reason: 'invalid_input', state };
  }
  if (state.ecosystemLinks.some((l) => l.blueprintId === blueprintId)) {
    return { ok: false, reason: 'already_owned', state };
  }

  const sourceBiz = state.businesses.find((b) => b.id === sourceBusinessId);
  const targetBiz = state.businesses.find((b) => b.id === targetBusinessId);
  if (!sourceBiz || !targetBiz) {
    return { ok: false, reason: 'business_not_found', state };
  }
  if (
    sourceBiz.mergerId ||
    targetBiz.mergerId ||
    sourceBiz.sectorId !== blueprint.sourceSector ||
    targetBiz.sectorId !== blueprint.targetSector
  ) {
    return { ok: false, reason: 'requirement_not_met', state };
  }
  if (sourceBiz.level < blueprint.sourceMinLevel || targetBiz.level < blueprint.targetMinLevel) {
    return { ok: false, reason: 'requirement_not_met', state };
  }
  if (!gteMoney(state.profile.balance, blueprint.activationCost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const [linkId, rngAfterId] = generateDeterministicId(
    getDomainRng(state, 'gameplay'),
    'ecol',
    nowMs,
  );
  const link: EcosystemLinkInstance = {
    id: linkId,
    blueprintId,
    sourceBusinessId,
    targetBusinessId,
    createdAtMs: nowMs,
  };

  const nextBalance = subMoney(state.profile.balance, blueprint.activationCost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'ecosystem_link',
    subMoney(ZERO_MONEY, blueprint.activationCost),
    nextBalance,
    nowMs,
    link.id,
  );

  return {
    ok: true,
    link,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      ecosystemLinks: [...state.ecosystemLinks, link],
      ...withDomainRng(state, 'gameplay', rngAfterId),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function removeEcosystemLink(
  state: GameState,
  linkId: string,
): EngineResult<{ readonly removedLinkId: string }> {
  const exists = state.ecosystemLinks.some((l) => l.id === linkId);
  if (!exists) {
    return { ok: false, reason: 'item_not_found', state };
  }
  return {
    ok: true,
    removedLinkId: linkId,
    state: {
      ...state,
      ecosystemLinks: state.ecosystemLinks.filter((l) => l.id !== linkId),
    },
  };
}

/**
 * Removes references to a sold or removed business from holdings and ecosystem links.
 * Holdings dropping below their minimum required member count are dissolved cleanly.
 */
export function detachBusinessFromCorporateStructures(
  holdings: readonly HoldingEntity[],
  ecosystemLinks: readonly EcosystemLinkInstance[],
  businessId: string,
): {
  readonly holdings: readonly HoldingEntity[];
  readonly ecosystemLinks: readonly EcosystemLinkInstance[];
} {
  const nextHoldings: HoldingEntity[] = [];
  for (const h of holdings) {
    if (!h.memberBusinessIds.includes(businessId)) {
      nextHoldings.push(h);
      continue;
    }
    const remaining = h.memberBusinessIds.filter((id) => id !== businessId);
    const blueprint = findNonDestructiveHoldingBlueprint(h.blueprintId);
    const minRequired = blueprint?.minMembers ?? 2;
    if (remaining.length >= minRequired) {
      nextHoldings.push({ ...h, memberBusinessIds: remaining });
    }
  }

  const nextLinks = ecosystemLinks.filter(
    (l) => l.sourceBusinessId !== businessId && l.targetBusinessId !== businessId,
  );

  return {
    holdings: nextHoldings,
    ecosystemLinks: nextLinks,
  };
}
