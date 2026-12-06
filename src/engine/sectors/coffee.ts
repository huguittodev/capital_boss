import { COFFEE_CHAIN_CONFIG } from '@/config/businesses';

import {
  ZERO_MONEY,
  addMoney,
  gteMoney,
  subMoney,
  toDecimal,
  toMoneyString,
  type MoneyString,
} from '../money';
import { createSequencedTransaction } from '../txHelpers';
import type {
  BusinessEntity,
  CoffeeChainState,
  CoffeeMenuItemId,
  EngineResult,
  GameState,
  TimestampMs,
  TransactionRecord,
} from '../types';
import type { SectorEngineAdapter } from './types';

export interface CoffeeChainMetrics {
  readonly recommendedBaristas: number;
  readonly serviceQualityRatio: number;
  readonly franchiseLevel: number;
  readonly hourlyRevenue: MoneyString;
  readonly hourlyExpense: MoneyString;
  readonly hourlyNetProfit: MoneyString;
  readonly nextBranchCost: MoneyString | null;
  readonly nextFranchiseCost: MoneyString | null;
}

export function getCoffeeChainMetrics(coffee: CoffeeChainState): CoffeeChainMetrics {
  const recommendedBaristas = coffee.branches * COFFEE_CHAIN_CONFIG.BARISTAS_PER_BRANCH;
  const staffingRatio = Math.min(1, coffee.baristas / Math.max(1, recommendedBaristas));
  const serviceQualityRatio = 0.55 + 0.45 * staffingRatio;
  const franchiseLevel = Math.max(0, Math.min(COFFEE_CHAIN_CONFIG.MAX_FRANCHISE_LEVEL, coffee.franchiseLevel ?? 0));

  let menuBonus = toDecimal(1);
  for (const id of coffee.unlockedMenuItems) {
    const item = COFFEE_CHAIN_CONFIG.MENU_ITEMS.find((m) => m.id === id);
    if (item) {
      menuBonus = menuBonus.plus(toDecimal(item.revenueBonus));
    }
  }

  const franchiseMult = toDecimal(1).plus(
    toDecimal(COFFEE_CHAIN_CONFIG.FRANCHISE_BONUS_PER_LEVEL).times(franchiseLevel),
  );
  const repMult = toDecimal(1).plus(toDecimal(coffee.reputation).dividedBy(200));

  const revDec = toDecimal(COFFEE_CHAIN_CONFIG.BASE_HOURLY_REVENUE_PER_BRANCH)
    .times(coffee.branches)
    .times(menuBonus)
    .times(franchiseMult)
    .times(repMult)
    .times(toDecimal(serviceQualityRatio));

  const expDec = toDecimal(COFFEE_CHAIN_CONFIG.BASE_HOURLY_EXPENSE_PER_BRANCH)
    .times(coffee.branches)
    .plus(toDecimal(COFFEE_CHAIN_CONFIG.BARISTA_HOURLY_WAGE).times(coffee.baristas));
  const netDec = revDec.minus(expDec);

  const nextBranchCost =
    coffee.branches >= COFFEE_CHAIN_CONFIG.MAX_BRANCHES
      ? null
      : toMoneyString(
          toDecimal(COFFEE_CHAIN_CONFIG.BRANCH_UPGRADE_BASE_COST).times(
            toDecimal(COFFEE_CHAIN_CONFIG.BRANCH_UPGRADE_RATE).pow(coffee.branches - 1),
          ),
        );

  const nextFranchiseCost =
    franchiseLevel >= COFFEE_CHAIN_CONFIG.MAX_FRANCHISE_LEVEL
      ? null
      : toMoneyString(
          toDecimal(COFFEE_CHAIN_CONFIG.FRANCHISE_BASE_COST).times(
            toDecimal(COFFEE_CHAIN_CONFIG.FRANCHISE_COST_RATE).pow(franchiseLevel),
          ),
        );

  return {
    recommendedBaristas,
    serviceQualityRatio,
    franchiseLevel,
    hourlyRevenue: toMoneyString(revDec),
    hourlyExpense: toMoneyString(expDec),
    hourlyNetProfit: toMoneyString(netDec),
    nextBranchCost,
    nextFranchiseCost,
  };
}

export const coffeeSectorAdapter: SectorEngineAdapter = {
  buildInitialEntityBase: (businessName, nowMs) => {
    const cost = COFFEE_CHAIN_CONFIG.OPENING_COST;
    return {
      cost,
      base: {
        name: businessName,
        sectorId: 'coffee_chain',
        level: 1,
        employees: COFFEE_CHAIN_CONFIG.BARISTAS_PER_BRANCH,
        initialCapital: cost,
        baseHourlyRevenue: COFFEE_CHAIN_CONFIG.BASE_HOURLY_REVENUE_PER_BRANCH,
        baseHourlyExpense: COFFEE_CHAIN_CONFIG.BASE_HOURLY_EXPENSE_PER_BRANCH,
        reputation: 35,
        marketShare: 0.01,
        debt: ZERO_MONEY,
        valuation: cost,
        strategy: 'balanced',
        coffeeState: {
          branches: 1,
          baristas: COFFEE_CHAIN_CONFIG.BARISTAS_PER_BRANCH,
          unlockedMenuItems: [],
          reputation: 35,
        },
        createdAtMs: nowMs,
      },
    };
  },
  getUpgradeCost: (business) =>
    business.coffeeState ? getCoffeeChainMetrics(business.coffeeState).nextBranchCost : null,
  simulateNextUpgrade: (business) => {
    if (!business.coffeeState) return business;
    const nextBranches = business.coffeeState.branches + 1;
    const nextRep = Math.min(
      100,
      business.coffeeState.reputation + COFFEE_CHAIN_CONFIG.BRANCH_REP_GAIN,
    );
    return {
      ...business,
      level: nextBranches,
      reputation: nextRep,
      coffeeState: {
        ...business.coffeeState,
        branches: nextBranches,
        reputation: nextRep,
      },
    };
  },
  applyUpgrade: (business, upgradeCost) => {
    if (!business.coffeeState) return business;
    const valBoost = toMoneyString(toDecimal(upgradeCost).times('0.85'));
    const next = coffeeSectorAdapter.simulateNextUpgrade(business);
    return {
      ...next,
      valuation: addMoney(business.valuation, valBoost),
    };
  },
  resolveRawBaseline: (business) => {
    if (!business.coffeeState) {
      return {
        rawRevenue: toDecimal(business.baseHourlyRevenue),
        rawExpense: toDecimal(business.baseHourlyExpense),
      };
    }
    const metrics = getCoffeeChainMetrics(business.coffeeState);
    return {
      rawRevenue: toDecimal(metrics.hourlyRevenue),
      rawExpense: toDecimal(metrics.hourlyExpense),
    };
  },
};

export function hireCoffeeBarista(
  state: GameState,
  businessId: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly transaction: TransactionRecord }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'coffee_chain' || !current.coffeeState) {
    return { ok: false, reason: 'business_not_found', state };
  }

  const cost = COFFEE_CHAIN_CONFIG.BARISTA_HIRE_COST;
  if (!gteMoney(state.profile.balance, cost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const updated: BusinessEntity = {
    ...current,
    employees: current.employees + 1,
    valuation: addMoney(current.valuation, toMoneyString(toDecimal(cost).times('0.50'))),
    coffeeState: {
      ...current.coffeeState,
      baristas: current.coffeeState.baristas + 1,
    },
  };

  const nextBalance = subMoney(state.profile.balance, cost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'coffee_action',
    subMoney(ZERO_MONEY, cost),
    nextBalance,
    nowMs,
    businessId,
  );

  return {
    ok: true,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      businesses: state.businesses.map((b) => (b.id === businessId ? updated : b)),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function fireCoffeeBarista(
  state: GameState,
  businessId: string,
): EngineResult<{ readonly business: BusinessEntity }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'coffee_chain' || !current.coffeeState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  if (current.coffeeState.baristas <= 0) {
    return { ok: false, reason: 'invalid_action', state };
  }

  const updated: BusinessEntity = {
    ...current,
    employees: Math.max(0, current.employees - 1),
    coffeeState: {
      ...current.coffeeState,
      baristas: current.coffeeState.baristas - 1,
    },
  };

  return {
    ok: true,
    business: updated,
    state: {
      ...state,
      businesses: state.businesses.map((b) => (b.id === businessId ? updated : b)),
    },
  };
}

export function unlockCoffeeMenuItem(
  state: GameState,
  businessId: string,
  itemId: CoffeeMenuItemId,
  nowMs: TimestampMs,
): EngineResult<{ readonly transaction: TransactionRecord }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'coffee_chain' || !current.coffeeState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  if (current.coffeeState.unlockedMenuItems.includes(itemId)) {
    return { ok: false, reason: 'already_owned', state };
  }
  const spec = COFFEE_CHAIN_CONFIG.MENU_ITEMS.find((m) => m.id === itemId);
  if (!spec) {
    return { ok: false, reason: 'invalid_action', state };
  }
  if (!gteMoney(state.profile.balance, spec.unlockCost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const nextRep = Math.min(
    100,
    current.coffeeState.reputation + COFFEE_CHAIN_CONFIG.MENU_REP_GAIN,
  );
  const updated: BusinessEntity = {
    ...current,
    reputation: nextRep,
    valuation: addMoney(current.valuation, spec.unlockCost),
    coffeeState: {
      ...current.coffeeState,
      reputation: nextRep,
      unlockedMenuItems: [...current.coffeeState.unlockedMenuItems, itemId],
    },
  };

  const nextBalance = subMoney(state.profile.balance, spec.unlockCost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'coffee_action',
    subMoney(ZERO_MONEY, spec.unlockCost),
    nextBalance,
    nowMs,
    `${businessId}-${itemId}`,
  );

  return {
    ok: true,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      businesses: state.businesses.map((b) => (b.id === businessId ? updated : b)),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function upgradeCoffeeFranchise(
  state: GameState,
  businessId: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly transaction: TransactionRecord }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'coffee_chain' || !current.coffeeState) {
    return { ok: false, reason: 'business_not_found', state };
  }

  const coffee = current.coffeeState;
  if (coffee.branches < COFFEE_CHAIN_CONFIG.FRANCHISE_UNLOCK_BRANCHES) {
    return { ok: false, reason: 'requirement_not_met', state };
  }

  const metrics = getCoffeeChainMetrics(coffee);
  if (metrics.nextFranchiseCost === null) {
    return { ok: false, reason: 'max_level_reached', state };
  }
  if (!gteMoney(state.profile.balance, metrics.nextFranchiseCost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const nextFranchiseLevel = metrics.franchiseLevel + 1;
  const valGain = toMoneyString(toDecimal(metrics.nextFranchiseCost).times('0.85'));
  const updated: BusinessEntity = {
    ...current,
    valuation: addMoney(current.valuation, valGain),
    coffeeState: {
      ...coffee,
      franchiseLevel: nextFranchiseLevel,
    },
  };

  const nextBalance = subMoney(state.profile.balance, metrics.nextFranchiseCost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'coffee_action',
    subMoney(ZERO_MONEY, metrics.nextFranchiseCost),
    nextBalance,
    nowMs,
    `${businessId}-franchise-${nextFranchiseLevel}`,
  );

  return {
    ok: true,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      businesses: state.businesses.map((b) => (b.id === businessId ? updated : b)),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}
