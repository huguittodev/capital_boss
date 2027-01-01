import {
  FASHION_HOUSE_CONFIG,
  findFashionDropSpec,
  findFashionPositioningSpec,
} from '@/config/block3dSectors';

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
  EngineResult,
  FashionDropId,
  FashionHouseState,
  FashionPositioningId,
  GameState,
  TimestampMs,
  TransactionRecord,
} from '../types';
import type { SectorEngineAdapter } from './types';

export interface FashionHouseMetrics {
  readonly hypeBonusPct: number;
  readonly isHypeActive: boolean;
  readonly isDropCooldownActive: boolean;
  readonly dropCooldownRemainingMs: number;
  readonly hourlyRevenue: MoneyString;
  readonly hourlyExpense: MoneyString;
  readonly hourlyNetProfit: MoneyString;
  readonly nextBoutiqueCost: MoneyString | null;
}

export function getFashionDropCooldownEndsAtMs(fashion: FashionHouseState): TimestampMs {
  const activeEndsAt = fashion.activeDropId !== null ? fashion.activeDropEndsAtMs : 0;
  return Math.max(activeEndsAt, fashion.dropCooldownEndsAtMs ?? 0);
}

export function getFashionHouseMetrics(
  fashion: FashionHouseState,
  atMs: TimestampMs = 0,
): FashionHouseMetrics {
  const lvStep = Math.max(0, fashion.boutiquesLevel - 1);
  const posSpec = findFashionPositioningSpec(fashion.positioning);
  const prestigeMult = toDecimal(1).plus(toDecimal(fashion.prestige).dividedBy(200));

  const isHypeActive =
    fashion.activeDropId !== null && atMs > 0 && atMs < fashion.activeDropEndsAtMs;
  const activeDropSpec = isHypeActive && fashion.activeDropId
    ? findFashionDropSpec(fashion.activeDropId)
    : null;
  const hypeBonusRatio = activeDropSpec ? activeDropSpec.hypeBonusRatio : 0;

  const cooldownEndsAt = getFashionDropCooldownEndsAtMs(fashion);
  const dropCooldownRemainingMs = atMs > 0 ? Math.max(0, cooldownEndsAt - atMs) : 0;
  const isDropCooldownActive = dropCooldownRemainingMs > 0;

  const revDec = toDecimal(FASHION_HOUSE_CONFIG.BASE_HOURLY_REVENUE)
    .times(toDecimal(FASHION_HOUSE_CONFIG.LEVEL_REVENUE_RATE).pow(lvStep))
    .times(toDecimal(posSpec.revMult))
    .times(prestigeMult)
    .times(toDecimal(1 + hypeBonusRatio));

  const expDec = toDecimal(FASHION_HOUSE_CONFIG.BASE_HOURLY_EXPENSE)
    .times(toDecimal(FASHION_HOUSE_CONFIG.LEVEL_EXPENSE_RATE).pow(lvStep))
    .times(toDecimal(posSpec.expMult));

  const nextBoutiqueCost =
    fashion.boutiquesLevel >= FASHION_HOUSE_CONFIG.MAX_LEVEL
      ? null
      : toMoneyString(
          toDecimal(FASHION_HOUSE_CONFIG.UPGRADE_BASE_COST).times(
            toDecimal(FASHION_HOUSE_CONFIG.UPGRADE_COST_RATE).pow(lvStep),
          ),
        );

  return {
    hypeBonusPct: Math.round(hypeBonusRatio * 100),
    isHypeActive,
    isDropCooldownActive,
    dropCooldownRemainingMs,
    hourlyRevenue: toMoneyString(revDec),
    hourlyExpense: toMoneyString(expDec),
    hourlyNetProfit: toMoneyString(revDec.minus(expDec)),
    nextBoutiqueCost,
  };
}

export function getNextFashionBoundaryMs(
  fashion: FashionHouseState,
  curMs: TimestampMs,
  endMs: TimestampMs,
): TimestampMs | null {
  if (
    fashion.activeDropId !== null &&
    fashion.activeDropEndsAtMs > curMs &&
    fashion.activeDropEndsAtMs <= endMs
  ) {
    return fashion.activeDropEndsAtMs;
  }
  return null;
}

export const fashionHouseSectorAdapter: SectorEngineAdapter = {
  buildInitialEntityBase: (businessName, nowMs) => {
    const cost = FASHION_HOUSE_CONFIG.OPENING_COST;
    const initial: FashionHouseState = {
      boutiquesLevel: 1,
      positioning: 'pret_a_porter',
      prestige: 42,
      collectionsLaunched: 0,
      activeDropId: null,
      activeDropEndsAtMs: 0,
      dropCooldownEndsAtMs: 0,
    };
    const metrics = getFashionHouseMetrics(initial, nowMs);
    return {
      cost,
      base: {
        name: businessName,
        sectorId: 'fashion_house',
        level: 1,
        employees: 20,
        initialCapital: cost,
        baseHourlyRevenue: metrics.hourlyRevenue,
        baseHourlyExpense: metrics.hourlyExpense,
        reputation: 42,
        marketShare: 0.015,
        debt: ZERO_MONEY,
        valuation: cost,
        strategy: 'balanced',
        fashionState: initial,
        createdAtMs: nowMs,
      },
    };
  },
  getUpgradeCost: (business) =>
    business.fashionState ? getFashionHouseMetrics(business.fashionState).nextBoutiqueCost : null,
  simulateNextUpgrade: (business) => {
    if (!business.fashionState) return business;
    const nextLv = Math.min(
      FASHION_HOUSE_CONFIG.MAX_LEVEL,
      business.fashionState.boutiquesLevel + 1,
    );
    const nextPrestige = Math.min(100, business.fashionState.prestige + 4);
    return {
      ...business,
      level: nextLv,
      employees: business.employees + 12,
      reputation: nextPrestige,
      fashionState: {
        ...business.fashionState,
        boutiquesLevel: nextLv,
        prestige: nextPrestige,
      },
    };
  },
  applyUpgrade: (business, upgradeCost) => {
    if (!business.fashionState) return business;
    const valBoost = toMoneyString(toDecimal(upgradeCost).times('0.85'));
    const next = fashionHouseSectorAdapter.simulateNextUpgrade(business);
    return {
      ...next,
      valuation: addMoney(business.valuation, valBoost),
    };
  },
  resolveRawBaseline: (business, atMs = 0) => {
    if (!business.fashionState) {
      return {
        rawRevenue: toDecimal(business.baseHourlyRevenue),
        rawExpense: toDecimal(business.baseHourlyExpense),
      };
    }
    const metrics = getFashionHouseMetrics(business.fashionState, atMs);
    return {
      rawRevenue: toDecimal(metrics.hourlyRevenue),
      rawExpense: toDecimal(metrics.hourlyExpense),
    };
  },
};

export function setFashionPositioning(
  state: GameState,
  businessId: string,
  positioning: FashionPositioningId,
): EngineResult<{ readonly fashionState: FashionHouseState }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'fashion_house' || !current.fashionState) {
    return { ok: false, reason: 'business_not_found', state };
  }

  const nextFashion: FashionHouseState = {
    ...current.fashionState,
    positioning,
  };

  return {
    ok: true,
    fashionState: nextFashion,
    state: {
      ...state,
      businesses: state.businesses.map((b) =>
        b.id === businessId ? { ...b, fashionState: nextFashion } : b,
      ),
    },
  };
}

export function launchFashionCollection(
  state: GameState,
  businessId: string,
  dropId: FashionDropId,
  nowMs: TimestampMs,
): EngineResult<{ readonly transaction: TransactionRecord }> {
  if (!Number.isFinite(nowMs)) {
    return { ok: false, reason: 'invalid_input', state };
  }
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'fashion_house' || !current.fashionState) {
    return { ok: false, reason: 'business_not_found', state };
  }

  const fashion = current.fashionState;
  const cooldownEndsAt = getFashionDropCooldownEndsAtMs(fashion);
  if (nowMs < cooldownEndsAt) {
    return { ok: false, reason: 'project_already_active', state };
  }

  const spec = findFashionDropSpec(dropId);
  if (fashion.boutiquesLevel < spec.minLevel) {
    return { ok: false, reason: 'requirement_not_met', state };
  }
  if (!gteMoney(state.profile.balance, spec.launchCost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  // Compute net drop cash delta: instant ticket/runway sales minus production launch cost
  const afterCost = subMoney(state.profile.balance, spec.launchCost);
  const nextBalance = addMoney(afterCost, spec.instantPayout);
  const netDelta = subMoney(spec.instantPayout, spec.launchCost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'fashion_action',
    netDelta,
    nextBalance,
    nowMs,
    `${businessId}-drop-${dropId}`,
  );

  const nextPrestige = Math.min(100, fashion.prestige + spec.prestigeGain);
  const hypeDurationMs = spec.durationSeconds * 1000;
  const cooldownDurationMs = Math.max(spec.durationSeconds, spec.cooldownSeconds) * 1000;
  const updated: BusinessEntity = {
    ...current,
    reputation: nextPrestige,
    fashionState: {
      ...fashion,
      prestige: nextPrestige,
      collectionsLaunched: fashion.collectionsLaunched + 1,
      activeDropId: dropId,
      activeDropEndsAtMs: nowMs + hypeDurationMs,
      dropCooldownEndsAtMs: nowMs + cooldownDurationMs,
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
        totalEarnedLifetime: addMoney(state.profile.totalEarnedLifetime, spec.instantPayout),
        nextTxSeq,
      },
      businesses: state.businesses.map((b) => (b.id === businessId ? updated : b)),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}
