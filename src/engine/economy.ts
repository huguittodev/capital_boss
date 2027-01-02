import { AD_BOOST_CONFIG } from '@/config/ads';
import { type ActiveBusinessSectorId } from '@/config/businesses';
import { findBankCardSpec, type BankCardSpec } from '@/config/cards';
import { ECONOMY_CONFIG } from '@/config/economy';
import {
  FACILITIES_CATALOG,
  findCollectionItemSpec,
  findVehicleSpec,
} from '@/config/items';
import { getBusinessUpgradeDurationSeconds } from '@/config/upgradeTimers';

import { createInitialAchievementsState, isAchievementUnlocked } from './achievements';
import {
  createInitialAdMonetizationState,
  getDailyFreeTapBoostRewardId,
  hasClaimedDailyFreeBoostToday,
} from './adMonetization';
import { createInitialPlayGamesSyncMetadata } from './playGamesSync';
import { createInitialClockMeta } from './clockGuard';
import { detachBusinessFromCorporateStructures } from './corporateGroup';
import { createInitialDailyContractsState, toUtcDayKey } from './dailyContracts';
import { createInitialResidenceState } from './livingEconomy';
import { createInitialMarketState } from './markets';
import { appendUniqueSectorHistory } from './ownershipHistory';
import {
  ZERO_MONEY,
  addMoney,
  gteMoney,
  subMoney,
  toDecimal,
  toMoneyString,
  type MoneyString,
} from './money';
import { createDomainRngStreams } from './prng';
import { createInitialEmpireProgression } from './progression';
import { resolveSectorAdapter, SECTOR_ENGINE_REGISTRY } from './sectors';
import {
  getBusinessResaleValue,
  getBusinessUpgradeCost,
  getMaxBusinessSlots,
  getNetWorth,
  getTapReward,
  getTapUpgradeCost,
  syncEmpireProgression,
} from './selectors';
import { advanceSimulationTo } from './simulation';
import {
  consumeTapToken,
  type TapRateLimiterConfig,
  type TapRateLimiterState,
} from './tapRateLimiter';
import {
  createSequencedTransaction,
  generateDeterministicId,
  getDomainRng,
  withDomainRng,
} from './txHelpers';
import {
  SAVE_SCHEMA_VERSION,
  type BankCardId,
  type BusinessEntity,
  type CoopDividendBridgeReceipt,
  type CoopDividendBridgeState,
  type EngineResult,
  type FacilityId,
  type GameState,
  type OfflineSettlementSummary,
  type OwnedItemRecord,
  type TimestampMs,
  type TransactionRecord,
} from './types';

export function createInitialGameState(
  seed: number,
  nowMs: TimestampMs,
  bossName: string = 'Boss',
): GameState {
  const cleanName = bossName.trim() || 'Boss';
  const tapLevel = 1;
  const baseStreams = createDomainRngStreams(seed);
  const [initialMarket, nextMarketRng] = createInitialMarketState(baseStreams.market, nowMs);
  const rngStreams = {
    ...baseStreams,
    market: nextMarketRng,
  };

  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    profile: {
      id: 'player-1',
      bossName: cleanName,
      balance: ECONOMY_CONFIG.STARTING_BALANCE,
      totalEarnedLifetime: ECONOMY_CONFIG.STARTING_BALANCE,
      totalTaps: 0,
      tapLevel,
      baseTapReward: getTapReward(tapLevel),
      accruedFraction: '0',
      claimedRewardIds: [],
      nextTxSeq: 1,
    },
    businesses: [],
    holdings: [],
    ecosystemLinks: [],
    empireProgression: createInitialEmpireProgression(nowMs),
    ownedFacilities: [],
    ownedItems: [],
    ownedCollectionIds: [],
    selectedCardId: 'base',
    market: initialMarket,
    stockHoldings: [],
    ownedProperties: [],
    ownedSectorHistory: [],
    ownedPropertyHistory: [],
    realEstateSeed: seed >>> 0,
    cryptoHoldings: [],
    economy: {
      cyclePhase: 'recovery',
      inflationRateAnnual: 0.02,
      interestRateAnnual: 0.04,
      laborCostIndex: 1.0,
      sectorMultipliers: {},
      activeEvents: [],
      trendingGameGenre: 'rpg',
      lastUpdatedAtMs: nowMs,
    },
    newsFeed: [],
    pendingCrisis: null,
    lastEventSpawnAtMs: nowMs,
    lastCrisisAtMs: nowMs,
    residence: createInitialResidenceState(),
    adMonetization: createInitialAdMonetizationState(),
    dailyContracts: createInitialDailyContractsState(nowMs, rngStreams.gameplay.seed),
    achievements: createInitialAchievementsState(),
    playGamesSync: createInitialPlayGamesSyncMetadata(),
    rng: rngStreams.gameplay,
    rngStreams,
    clockMeta: createInitialClockMeta(nowMs),
    lastTickAtMs: nowMs,
    lastSavedAtMs: nowMs,
  };
}

export interface PerformTapOptions {
  readonly rateLimiter?: TapRateLimiterState;
  readonly monotonicNowMs?: number;
  readonly rateLimitConfig?: TapRateLimiterConfig;
}

export interface PerformTapResult {
  readonly accepted: boolean;
  readonly state: GameState;
  readonly earned: MoneyString;
  readonly rateLimiter?: TapRateLimiterState;
}

export function performTap(
  state: GameState,
  nowMs: TimestampMs,
  options?: PerformTapOptions,
): PerformTapResult {
  let nextRateLimiter: TapRateLimiterState | undefined;
  if (options?.rateLimiter) {
    const consumed = consumeTapToken(
      options.rateLimiter,
      options.monotonicNowMs ?? nowMs,
      options.rateLimitConfig,
    );
    nextRateLimiter = consumed.state;
    if (!consumed.accepted) {
      return {
        accepted: false,
        earned: ZERO_MONEY,
        state,
        rateLimiter: nextRateLimiter,
      };
    }
  }

  const baseReward = getTapReward(state.profile.tapLevel);
  const boostActive = Boolean(state.adBoosts && nowMs < state.adBoosts.tapBoostEndsAtMs);
  const earned = boostActive && state.adBoosts
    ? toMoneyString(toDecimal(baseReward).times(state.adBoosts.tapBoostMultiplier))
    : baseReward;
  const nextBalance = addMoney(state.profile.balance, earned);
  const nextLifetime = addMoney(state.profile.totalEarnedLifetime, earned);

  const nextState: GameState = {
    ...state,
    profile: {
      ...state.profile,
      balance: nextBalance,
      totalEarnedLifetime: nextLifetime,
      totalTaps: state.profile.totalTaps + 1,
      baseTapReward: baseReward,
    },
  };

  if (nextRateLimiter) {
    return {
      accepted: true,
      earned,
      state: nextState,
      rateLimiter: nextRateLimiter,
    };
  }

  return {
    accepted: true,
    earned,
    state: nextState,
  };
}

export function upgradeTapLevel(
  state: GameState,
  nowMs: TimestampMs,
): EngineResult<{
  readonly transaction: TransactionRecord;
  readonly cost: MoneyString;
  readonly newLevel: number;
  readonly newTapReward: MoneyString;
}> {
  if (state.profile.tapLevel >= ECONOMY_CONFIG.MAX_TAP_LEVEL) {
    return { ok: false, reason: 'max_level_reached', state };
  }

  const cost = getTapUpgradeCost(state.profile.tapLevel);
  if (!gteMoney(state.profile.balance, cost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const newLevel = state.profile.tapLevel + 1;
  const newTapReward = getTapReward(newLevel);
  const nextBalance = subMoney(state.profile.balance, cost);
  const negativeAmount = subMoney(ZERO_MONEY, cost);

  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'tap_upgrade',
    negativeAmount,
    nextBalance,
    nowMs,
    `tap-lv-${newLevel}`,
  );

  return {
    ok: true,
    cost,
    newLevel,
    newTapReward,
    transaction,
    state: {
      ...state,
      profile: {
        ...state.profile,
        balance: nextBalance,
        tapLevel: newLevel,
        baseTapReward: newTapReward,
        nextTxSeq,
      },
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function buyBusiness(
  state: GameState,
  sectorId: ActiveBusinessSectorId,
  customName: string | undefined,
  nowMs: TimestampMs,
): EngineResult<{
  readonly business: BusinessEntity;
  readonly transaction: TransactionRecord;
  readonly cost: MoneyString;
}> {
  const syncedState = syncEmpireProgression(state, nowMs);
  if (syncedState.businesses.length >= getMaxBusinessSlots(syncedState)) {
    return { ok: false, reason: 'max_slots_reached', state };
  }

  const adapter = SECTOR_ENGINE_REGISTRY[sectorId];
  const trimmedName = customName?.trim();
  const businessName = trimmedName && trimmedName.length > 0 ? trimmedName : sectorId;
  const { cost, base: businessBase } = adapter.buildInitialEntityBase(businessName, nowMs);

  if (!gteMoney(syncedState.profile.balance, cost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const [bizId, rngAfterId] = generateDeterministicId(
    getDomainRng(syncedState, 'gameplay'),
    'biz',
    nowMs,
  );
  const newBusiness: BusinessEntity = { id: bizId, ...businessBase };

  const nextBalance = subMoney(syncedState.profile.balance, cost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    syncedState.profile.nextTxSeq,
    'business_purchase',
    subMoney(ZERO_MONEY, cost),
    nextBalance,
    nowMs,
    newBusiness.id,
  );

  const purchasedState = syncEmpireProgression(
    {
      ...syncedState,
      profile: {
        ...syncedState.profile,
        balance: nextBalance,
        nextTxSeq,
      },
      businesses: [...syncedState.businesses, newBusiness],
      ownedSectorHistory: appendUniqueSectorHistory(syncedState.ownedSectorHistory, sectorId),
      ...withDomainRng(syncedState, 'gameplay', rngAfterId),
      lastTickAtMs: Math.max(syncedState.lastTickAtMs, nowMs),
    },
    nowMs,
  );

  return {
    ok: true,
    business: newBusiness,
    transaction,
    cost,
    state: purchasedState,
  };
}

export function upgradeBusiness(
  state: GameState,
  businessId: string,
  nowMs: TimestampMs,
): EngineResult<{
  readonly business: BusinessEntity;
  readonly transaction: TransactionRecord;
  readonly cost: MoneyString;
}> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current) {
    return { ok: false, reason: 'business_not_found', state };
  }

  const cost = getBusinessUpgradeCost(current);
  if (cost === null) {
    return { ok: false, reason: 'max_level_reached', state };
  }

  if (!gteMoney(state.profile.balance, cost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const updated = resolveSectorAdapter(current).applyUpgrade(current, cost);

  const nextBalance = subMoney(state.profile.balance, cost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'business_upgrade',
    subMoney(ZERO_MONEY, cost),
    nextBalance,
    nowMs,
    current.id,
  );

  return {
    ok: true,
    business: updated,
    cost,
    transaction,
    state: {
      ...state,
      profile: {
        ...state.profile,
        balance: nextBalance,
        nextTxSeq,
      },
      businesses: state.businesses.map((b) => (b.id === businessId ? updated : b)),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function startBusinessUpgrade(
  state: GameState,
  businessId: string,
  nowMs: TimestampMs,
): EngineResult<{
  readonly business: BusinessEntity;
  readonly transaction: TransactionRecord;
  readonly cost: MoneyString;
}> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current) {
    return { ok: false, reason: 'business_not_found', state };
  }
  if (current.pendingUpgrade) {
    return { ok: false, reason: 'project_already_active', state };
  }

  const cost = getBusinessUpgradeCost(current);
  if (cost === null) {
    return { ok: false, reason: 'max_level_reached', state };
  }
  if (!gteMoney(state.profile.balance, cost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const durationSeconds = getBusinessUpgradeDurationSeconds(current.sectorId, current.level);
  const updated: BusinessEntity = {
    ...current,
    pendingUpgrade: {
      targetLevel: current.level + 1,
      costPaid: cost,
      startedAtMs: nowMs,
      completesAtMs: nowMs + durationSeconds * 1000,
    },
  };

  const nextBalance = subMoney(state.profile.balance, cost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'business_upgrade',
    subMoney(ZERO_MONEY, cost),
    nextBalance,
    nowMs,
    current.id,
  );

  return {
    ok: true,
    business: updated,
    cost,
    transaction,
    state: {
      ...state,
      profile: {
        ...state.profile,
        balance: nextBalance,
        nextTxSeq,
      },
      businesses: state.businesses.map((b) => (b.id === businessId ? updated : b)),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

function appendClaimedRewardId(existing: readonly string[], rewardId: string): readonly string[] {
  const trimmed = existing.length >= 100 ? existing.slice(existing.length - 99) : existing;
  return [...trimmed, rewardId];
}

export function speedUpBusinessUpgrade(
  state: GameState,
  businessId: string,
  rewardId: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly completed: boolean; readonly transaction: TransactionRecord }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const pending = current.pendingUpgrade;
  if (!pending) {
    return { ok: false, reason: 'project_not_ready', state };
  }
  if (state.profile.claimedRewardIds.includes(rewardId)) {
    return { ok: false, reason: 'already_owned', state };
  }

  const remainingMs = Math.max(0, pending.completesAtMs - nowMs);
  const cutMs = Math.max(
    Math.round(remainingMs * AD_BOOST_CONFIG.UPGRADE_SPEEDUP_RATIO),
    AD_BOOST_CONFIG.UPGRADE_SPEEDUP_MIN_MS,
  );
  const nextCompletesAtMs = Math.max(nowMs, pending.completesAtMs - cutMs);
  const completed = nextCompletesAtMs <= nowMs;

  const updatedBusiness: BusinessEntity = completed
    ? resolveSectorAdapter(current).applyUpgrade(
        { ...current, pendingUpgrade: null },
        pending.costPaid,
      )
    : {
        ...current,
        pendingUpgrade: {
          ...pending,
          completesAtMs: nextCompletesAtMs,
        },
      };

  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'ad_reward',
    ZERO_MONEY,
    state.profile.balance,
    nowMs,
    `speedup-${businessId}`,
  );

  return {
    ok: true,
    completed,
    transaction,
    state: {
      ...state,
      profile: {
        ...state.profile,
        claimedRewardIds: appendClaimedRewardId(state.profile.claimedRewardIds, rewardId),
        nextTxSeq,
      },
      businesses: state.businesses.map((b) => (b.id === businessId ? updatedBusiness : b)),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function activateTapAdBoost(
  state: GameState,
  rewardId: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly transaction: TransactionRecord }> {
  if (state.profile.claimedRewardIds.includes(rewardId)) {
    return { ok: false, reason: 'already_owned', state };
  }

  const prevBoost = state.adBoosts;
  // Strictly non-stackable: reject while active or inside post-boost cooldown window.
  if (
    prevBoost &&
    (nowMs < prevBoost.tapBoostEndsAtMs || nowMs < (prevBoost.tapBoostCooldownEndsAtMs ?? 0))
  ) {
    return { ok: false, reason: 'project_already_active', state };
  }

  const endsAtMs = nowMs + AD_BOOST_CONFIG.TAP_BOOST_DURATION_MS;
  const cooldownEndsAtMs = endsAtMs + AD_BOOST_CONFIG.TAP_BOOST_COOLDOWN_MS;
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'ad_reward',
    ZERO_MONEY,
    state.profile.balance,
    nowMs,
    'tap-boost-30s',
  );

  return {
    ok: true,
    transaction,
    state: {
      ...state,
      profile: {
        ...state.profile,
        claimedRewardIds: appendClaimedRewardId(state.profile.claimedRewardIds, rewardId),
        nextTxSeq,
      },
      adBoosts: {
        tapBoostEndsAtMs: endsAtMs,
        tapBoostCooldownEndsAtMs: cooldownEndsAtMs,
        tapBoostMultiplier: AD_BOOST_CONFIG.TAP_BOOST_MULTIPLIER,
        incomeBoostEndsAtMs: prevBoost?.incomeBoostEndsAtMs ?? 0,
        incomeBoostBonusRatio: prevBoost?.incomeBoostBonusRatio ?? AD_BOOST_CONFIG.INCOME_BOOST_BONUS_RATIO,
      },
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

/**
 * Claims the once-per-UTC-day free tap boost using the existing tap boost engine fields.
 * Strictly separated from rewarded ads (uses transaction type `daily_reward` and its own rewardId prefix).
 */
export function claimDailyFreeTapBoost(
  state: GameState,
  nowMs: TimestampMs,
): EngineResult<{ readonly transaction: TransactionRecord; readonly utcDayKey: string }> {
  if (hasClaimedDailyFreeBoostToday(state, nowMs)) {
    return { ok: false, reason: 'already_owned', state };
  }

  const prevBoost = state.adBoosts;
  // Respect existing non-stackable tap boost & cooldown rules.
  if (
    prevBoost &&
    (nowMs < prevBoost.tapBoostEndsAtMs || nowMs < (prevBoost.tapBoostCooldownEndsAtMs ?? 0))
  ) {
    return { ok: false, reason: 'project_already_active', state };
  }

  const utcDayKey = toUtcDayKey(nowMs);
  const rewardId = getDailyFreeTapBoostRewardId(utcDayKey);
  const endsAtMs = nowMs + AD_BOOST_CONFIG.TAP_BOOST_DURATION_MS;
  const cooldownEndsAtMs = endsAtMs + AD_BOOST_CONFIG.TAP_BOOST_COOLDOWN_MS;
  const currentAdMeta = state.adMonetization ?? createInitialAdMonetizationState();
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'daily_reward',
    ZERO_MONEY,
    state.profile.balance,
    nowMs,
    `daily-free-tap-boost-${utcDayKey}`,
  );

  return {
    ok: true,
    utcDayKey,
    transaction,
    state: {
      ...state,
      profile: {
        ...state.profile,
        claimedRewardIds: appendClaimedRewardId(state.profile.claimedRewardIds, rewardId),
        nextTxSeq,
      },
      adBoosts: {
        tapBoostEndsAtMs: endsAtMs,
        tapBoostCooldownEndsAtMs: cooldownEndsAtMs,
        tapBoostMultiplier: AD_BOOST_CONFIG.TAP_BOOST_MULTIPLIER,
        incomeBoostEndsAtMs: prevBoost?.incomeBoostEndsAtMs ?? 0,
        incomeBoostBonusRatio:
          prevBoost?.incomeBoostBonusRatio ?? AD_BOOST_CONFIG.INCOME_BOOST_BONUS_RATIO,
      },
      adMonetization: {
        ...currentAdMeta,
        dailyFreeBoost: {
          lastClaimedUtcDayKey: utcDayKey,
          lastClaimedAtMs: Math.floor(nowMs),
          totalFreeClaims: currentAdMeta.dailyFreeBoost.totalFreeClaims + 1,
        },
      },
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function activateBusinessIncomeAdBoost(
  state: GameState,
  rewardId: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly transaction: TransactionRecord }> {
  if (state.profile.claimedRewardIds.includes(rewardId)) {
    return { ok: false, reason: 'already_owned', state };
  }

  const prevBoost = state.adBoosts;
  const incomeBaseMs =
    prevBoost && prevBoost.incomeBoostEndsAtMs > nowMs ? prevBoost.incomeBoostEndsAtMs : nowMs;
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'ad_reward',
    ZERO_MONEY,
    state.profile.balance,
    nowMs,
    'income-boost-4h',
  );

  return {
    ok: true,
    transaction,
    state: {
      ...state,
      profile: {
        ...state.profile,
        claimedRewardIds: appendClaimedRewardId(state.profile.claimedRewardIds, rewardId),
        nextTxSeq,
      },
      adBoosts: {
        tapBoostEndsAtMs: prevBoost?.tapBoostEndsAtMs ?? 0,
        tapBoostCooldownEndsAtMs: prevBoost?.tapBoostCooldownEndsAtMs ?? 0,
        tapBoostMultiplier: prevBoost?.tapBoostMultiplier ?? AD_BOOST_CONFIG.TAP_BOOST_MULTIPLIER,
        incomeBoostEndsAtMs: incomeBaseMs + AD_BOOST_CONFIG.INCOME_BOOST_DURATION_MS,
        incomeBoostBonusRatio: AD_BOOST_CONFIG.INCOME_BOOST_BONUS_RATIO,
      },
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function claimOfflineAdDouble(
  state: GameState,
  bonusAmount: MoneyString,
  rewardId: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly transaction: TransactionRecord }> {
  if (state.profile.claimedRewardIds.includes(rewardId)) {
    return { ok: false, reason: 'already_owned', state };
  }
  const bonusDec = toDecimal(bonusAmount);
  if (!bonusDec.isFinite() || bonusDec.lte(0)) {
    return { ok: false, reason: 'invalid_input', state };
  }

  const cleanBonus = toMoneyString(bonusDec);
  const nextBalance = addMoney(state.profile.balance, cleanBonus);
  const nextLifetime = addMoney(state.profile.totalEarnedLifetime, cleanBonus);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'ad_reward',
    cleanBonus,
    nextBalance,
    nowMs,
    'offline-double',
  );

  const synced = syncEmpireProgression(
    {
      ...state,
      profile: {
        ...state.profile,
        balance: nextBalance,
        totalEarnedLifetime: nextLifetime,
        claimedRewardIds: appendClaimedRewardId(state.profile.claimedRewardIds, rewardId),
        nextTxSeq,
      },
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
    nowMs,
  );

  return {
    ok: true,
    transaction,
    state: synced,
  };
}

export function sellBusiness(
  state: GameState,
  businessId: string,
  nowMs: TimestampMs,
): EngineResult<{
  readonly resaleValue: MoneyString;
  readonly transaction: TransactionRecord;
}> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current) {
    return { ok: false, reason: 'business_not_found', state };
  }

  const resaleValue = getBusinessResaleValue(current);
  const nextBalance = addMoney(state.profile.balance, resaleValue);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'business_sale',
    resaleValue,
    nextBalance,
    nowMs,
    businessId,
  );
  const detached = detachBusinessFromCorporateStructures(
    state.holdings,
    state.ecosystemLinks,
    businessId,
  );

  const soldState = syncEmpireProgression(
    {
      ...state,
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      businesses: state.businesses.filter((b) => b.id !== businessId),
      ownedSectorHistory: appendUniqueSectorHistory(state.ownedSectorHistory, current.sectorId),
      holdings: detached.holdings,
      ecosystemLinks: detached.ecosystemLinks,
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
    nowMs,
  );

  return {
    ok: true,
    resaleValue,
    transaction,
    state: soldState,
  };
}

export function buyFacility(
  state: GameState,
  facilityId: FacilityId,
  nowMs: TimestampMs,
): EngineResult<{ readonly transaction: TransactionRecord }> {
  if (state.ownedFacilities.includes(facilityId)) {
    return { ok: false, reason: 'already_owned', state };
  }
  const spec = FACILITIES_CATALOG[facilityId];
  if (!gteMoney(state.profile.balance, spec.cost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const nextBalance = subMoney(state.profile.balance, spec.cost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'facility_purchase',
    subMoney(ZERO_MONEY, spec.cost),
    nextBalance,
    nowMs,
    facilityId,
  );

  return {
    ok: true,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      ownedFacilities: [...state.ownedFacilities, facilityId],
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function buyVehicleItem(
  state: GameState,
  itemId: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly item: OwnedItemRecord; readonly transaction: TransactionRecord }> {
  const spec = findVehicleSpec(itemId);
  if (!spec) {
    return { ok: false, reason: 'item_not_found', state };
  }
  if (state.ownedItems.some((item) => item.itemId === spec.id)) {
    return { ok: false, reason: 'already_owned', state };
  }
  const requiredFacility: FacilityId =
    spec.category === 'car' ? 'garage' : spec.category === 'aircraft' ? 'hangar' : 'harbor';
  if (!state.ownedFacilities.includes(requiredFacility)) {
    return { ok: false, reason: 'facility_required', state };
  }
  if (!gteMoney(state.profile.balance, spec.price)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const [ownedId, rngAfterItem] = generateDeterministicId(
    getDomainRng(state, 'gameplay'),
    'item',
    nowMs,
  );
  const owned: OwnedItemRecord = {
    id: ownedId,
    itemId: spec.id,
    category: spec.category,
    purchasePrice: spec.price,
    purchasedAtMs: nowMs,
  };

  const nextBalance = subMoney(state.profile.balance, spec.price);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'item_purchase',
    subMoney(ZERO_MONEY, spec.price),
    nextBalance,
    nowMs,
    spec.id,
  );

  return {
    ok: true,
    item: owned,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      ownedItems: [...state.ownedItems, owned],
      ...withDomainRng(state, 'gameplay', rngAfterItem),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function sellVehicleItem(
  state: GameState,
  ownedItemId: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly resalePrice: MoneyString; readonly transaction: TransactionRecord }> {
  const owned = state.ownedItems.find((i) => i.id === ownedItemId);
  if (!owned) {
    return { ok: false, reason: 'item_not_found', state };
  }

  const resalePrice = toMoneyString(
    toDecimal(owned.purchasePrice).times(toDecimal(ECONOMY_CONFIG.ITEM_RESALE_FACTOR)),
  );
  const nextBalance = addMoney(state.profile.balance, resalePrice);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'item_sale',
    resalePrice,
    nextBalance,
    nowMs,
    owned.itemId,
  );

  return {
    ok: true,
    resalePrice,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      ownedItems: state.ownedItems.filter((i) => i.id !== ownedItemId),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function buyCollectionItem(
  state: GameState,
  collectionItemId: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly transaction: TransactionRecord }> {
  if (state.ownedCollectionIds.includes(collectionItemId)) {
    return { ok: false, reason: 'already_owned', state };
  }
  const spec = findCollectionItemSpec(collectionItemId);
  if (!spec) {
    return { ok: false, reason: 'item_not_found', state };
  }
  if (!gteMoney(state.profile.balance, spec.price)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const nextBalance = subMoney(state.profile.balance, spec.price);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'collection_purchase',
    subMoney(ZERO_MONEY, spec.price),
    nextBalance,
    nowMs,
    spec.id,
  );

  return {
    ok: true,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      ownedCollectionIds: [...state.ownedCollectionIds, spec.id],
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function isBankCardUnlockedForState(state: GameState, card: BankCardSpec): boolean {
  if (card.unlockType === 'achievement' && card.requiredAchievementId) {
    return isAchievementUnlocked(state, card.requiredAchievementId);
  }
  return gteMoney(getNetWorth(state), card.requiredFortune);
}

export function selectBankCard(
  state: GameState,
  cardId: BankCardId,
): EngineResult<{ readonly selectedCardId: BankCardId }> {
  const card = findBankCardSpec(cardId);
  if (!isBankCardUnlockedForState(state, card)) {
    return { ok: false, reason: 'requirements_not_met', state };
  }
  return {
    ok: true,
    selectedCardId: card.id,
    state: {
      ...state,
      selectedCardId: card.id,
    },
  };
}

/**
 * Safe, strictly one-way Co-op -> Solo dividend bridge.
 *
 * Security invariants:
 * - Only accepts positive server-issued `auto_dividend_payout` or `dividend_distribution` credits.
 * - Rejects QA seeds, starter orders, debits, and non-positive or malformed amounts.
 * - Double-locked idempotency via per-user monotonic `entryId` watermark + bounded `recentTxIds`
 *   (plus `claimedRewardIds`), surviving >100 ad/contract claims and app restarts.
 * - NEVER moves money from Solo to Co-op.
 */
const COOP_DIVIDEND_BRIDGE_MAX_RECENT_TX_IDS = 200;

export function claimCoopDividendBridge(
  state: GameState,
  coopUserId: string,
  receipts: readonly CoopDividendBridgeReceipt[],
  nowMs: TimestampMs,
): EngineResult<{
  readonly creditedTotal: MoneyString;
  readonly newlyClaimedCount: number;
  readonly transaction?: TransactionRecord;
}> {
  const userId = typeof coopUserId === 'string' ? coopUserId.trim() : '';
  if (!userId) {
    return { ok: false, reason: 'requirements_not_met', state };
  }

  const prevBridge: CoopDividendBridgeState = state.profile.coopDividendBridge ?? {
    watermarksByUserId: {},
    totalBridgedToSolo: ZERO_MONEY,
    recentTxIds: [],
  };
  const prevWatermark = prevBridge.watermarksByUserId[userId] ?? 0;
  const seenTxIds = new Set<string>(prevBridge.recentTxIds);
  const claimedSet = new Set<string>(state.profile.claimedRewardIds);

  const sorted = [...receipts].sort((a, b) => a.entryId - b.entryId);
  const accepted: { readonly entryId: number; readonly txId: string; readonly amount: MoneyString }[] = [];
  const batchEntryIds = new Set<number>();

  for (const r of sorted) {
    if (!r || typeof r !== 'object') continue;
    if (!Number.isSafeInteger(r.entryId) || r.entryId <= 0 || r.entryId <= prevWatermark) continue;
    if (batchEntryIds.has(r.entryId)) continue;
    if (
      r.category !== 'auto_dividend_payout' &&
      r.category !== 'dividend_distribution' &&
      r.category !== 'coop_to_solo_withdrawal'
    ) {
      continue;
    }
    const txId = typeof r.txId === 'string' ? r.txId.trim() : '';
    if (!txId || seenTxIds.has(txId) || claimedSet.has(`coop_div_bridge:${txId}`)) continue;
    let dec;
    try {
      dec = toDecimal(r.amount);
    } catch {
      continue;
    }
    if (!dec.isFinite() || dec.lte(0)) continue;
    const canonical = toMoneyString(dec);
    if (toDecimal(canonical).lte(0)) continue;

    batchEntryIds.add(r.entryId);
    seenTxIds.add(txId);
    accepted.push({ entryId: r.entryId, txId, amount: canonical });
  }

  if (accepted.length === 0) {
    return {
      ok: true,
      creditedTotal: ZERO_MONEY,
      newlyClaimedCount: 0,
      state,
    };
  }

  let creditedTotal = ZERO_MONEY;
  let maxEntryId = prevWatermark;
  let nextClaimedRewardIds = state.profile.claimedRewardIds;
  const nextRecentTxIds = [...prevBridge.recentTxIds];

  for (const item of accepted) {
    creditedTotal = addMoney(creditedTotal, item.amount);
    if (item.entryId > maxEntryId) maxEntryId = item.entryId;
    nextRecentTxIds.push(item.txId);
    nextClaimedRewardIds = appendClaimedRewardId(
      nextClaimedRewardIds,
      `coop_div_bridge:${item.txId}`,
    );
  }

  const trimmedRecentTxIds =
    nextRecentTxIds.length > COOP_DIVIDEND_BRIDGE_MAX_RECENT_TX_IDS
      ? nextRecentTxIds.slice(nextRecentTxIds.length - COOP_DIVIDEND_BRIDGE_MAX_RECENT_TX_IDS)
      : nextRecentTxIds;

  const nextBalance = addMoney(state.profile.balance, creditedTotal);
  const nextLifetime = addMoney(state.profile.totalEarnedLifetime, creditedTotal);
  const nextTotalBridged = addMoney(prevBridge.totalBridgedToSolo, creditedTotal);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'coop_dividend_bridge',
    creditedTotal,
    nextBalance,
    nowMs,
    `coop-div-${maxEntryId}`,
  );

  return {
    ok: true,
    creditedTotal,
    newlyClaimedCount: accepted.length,
    transaction,
    state: {
      ...state,
      profile: {
        ...state.profile,
        balance: nextBalance,
        totalEarnedLifetime: nextLifetime,
        claimedRewardIds: nextClaimedRewardIds,
        nextTxSeq,
        coopDividendBridge: {
          watermarksByUserId: {
            ...prevBridge.watermarksByUserId,
            [userId]: maxEntryId,
          },
          totalBridgedToSolo: nextTotalBridged,
          ...(prevBridge.totalContributedToCoop !== undefined
            ? { totalContributedToCoop: prevBridge.totalContributedToCoop }
            : {}),
          recentTxIds: trimmedRecentTxIds,
        },
      },
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

/**
 * Pure Solo -> Co-op capital contribution debit after server authorization.
 * - Uses exact MoneyDecimal arithmetic; rejects malformed, non-positive, or insufficient balance amounts.
 * - Idempotent per `operationId` via `claimedRewardIds` (`solo_contrib:<operationId>`).
 */
export function applySoloToCoopContribution(
  state: GameState,
  operationId: string,
  amount: MoneyString,
  nowMs: TimestampMs,
): EngineResult<{
  readonly debitedAmount: MoneyString;
  readonly alreadyApplied: boolean;
  readonly transaction?: TransactionRecord;
}> {
  const opId = typeof operationId === 'string' ? operationId.trim() : '';
  if (!opId) {
    return { ok: false, reason: 'requirements_not_met', state };
  }
  const claimKey = `solo_contrib:${opId}`;
  if (state.profile.claimedRewardIds.includes(claimKey)) {
    return {
      ok: true,
      debitedAmount: ZERO_MONEY,
      alreadyApplied: true,
      state,
    };
  }

  let dec;
  try {
    dec = toDecimal(amount);
  } catch {
    return { ok: false, reason: 'requirements_not_met', state };
  }
  if (!dec.isFinite() || dec.lte(0)) {
    return { ok: false, reason: 'requirements_not_met', state };
  }
  const canonical = toMoneyString(dec);
  if (toDecimal(canonical).lte(0)) {
    return { ok: false, reason: 'requirements_not_met', state };
  }
  if (!gteMoney(state.profile.balance, canonical)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const nextBalance = subMoney(state.profile.balance, canonical);
  const prevBridge: CoopDividendBridgeState = state.profile.coopDividendBridge ?? {
    watermarksByUserId: {},
    totalBridgedToSolo: ZERO_MONEY,
    totalContributedToCoop: ZERO_MONEY,
    recentTxIds: [],
  };
  const nextTotalContributed = addMoney(
    prevBridge.totalContributedToCoop ?? ZERO_MONEY,
    canonical,
  );
  const nextClaimedRewardIds = appendClaimedRewardId(
    state.profile.claimedRewardIds,
    claimKey,
  );
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'coop_solo_contribution',
    `-${canonical}`,
    nextBalance,
    nowMs,
    `coop-contrib-${opId}`,
  );

  return {
    ok: true,
    debitedAmount: canonical,
    alreadyApplied: false,
    transaction,
    state: {
      ...state,
      profile: {
        ...state.profile,
        balance: nextBalance,
        claimedRewardIds: nextClaimedRewardIds,
        nextTxSeq,
        coopDividendBridge: {
          ...prevBridge,
          totalContributedToCoop: nextTotalContributed,
        },
      },
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

/**
 * Pure deterministic Co-op Alliance passive bonus ratio for Solo progression (future-ready).
 * Bounded strictly in [0, 0.15] (+0% to +15%).
 */
export function computeCoopAllianceBonusRatio(
  partnerLevel: number,
  activeCompanyCount: number,
): number {
  const safeCompanies = Number.isFinite(activeCompanyCount)
    ? Math.max(0, Math.floor(activeCompanyCount))
    : 0;
  if (safeCompanies <= 0) {
    return 0;
  }
  const safeLevel = Number.isFinite(partnerLevel)
    ? Math.max(1, Math.min(20, Math.floor(partnerLevel)))
    : 1;
  const levelBonus = (safeLevel - 1) * 0.006;
  const companyBonus = Math.min(3, safeCompanies) * 0.015;
  return Math.min(0.15, Math.round((levelBonus + companyBonus) * 10000) / 10000);
}

/**
 * Advances unified chronological simulation (income settlement, market ticks,
 * macro cycles, market events, and executive crises) across [lastTickAtMs, nowMs].
 */
export function settleTimeElapsed(
  state: GameState,
  nowMs: TimestampMs,
): {
  readonly state: GameState;
  readonly summary: OfflineSettlementSummary;
  readonly transaction?: TransactionRecord;
} {
  return advanceSimulationTo(state, nowMs);
}
