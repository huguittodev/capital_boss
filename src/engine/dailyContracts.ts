import { BUSINESS_CATEGORIES } from '@/config/businesses';
import {
  DAILY_CONTRACTS_CONFIG,
  DAILY_CONTRACT_TEMPLATES,
  type DailyContractTemplateSpec,
} from '@/config/dailyContracts';
import { CRYPTO_CATALOG } from '@/config/markets';

import {
  addMoney,
  gtMoney,
  gteMoney,
  maxMoney,
  minMoney,
  mulMoney,
  toDecimal,
  toMoneyString,
  ZERO_MONEY,
  type MoneyString,
} from './money';
import { createRngState, nextInt, type SeededRngState } from './prng';
import {
  getBusinessUpgradeCost,
  getEffectiveTapReward,
  getMaxBusinessSlots,
  getNetWorth,
  getTotalHourlyNetProfit,
} from './selectors';
import { createSequencedTransaction } from './txHelpers';
import type {
  DailyContractDifficulty,
  DailyContractItem,
  DailyContractMetricId,
  DailyContractsState,
  EngineResult,
  GameState,
  TimestampMs,
  TransactionRecord,
} from './types';

const MS_PER_UTC_DAY = 86_400_000;

function hashDayString32(dayKey: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < dayKey.length; i += 1) {
    hash ^= dayKey.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

export function toUtcDayKey(timestampMs: TimestampMs): string {
  const safeMs = Number.isFinite(timestampMs) && timestampMs >= 0 ? Math.floor(timestampMs) : 0;
  const date = new Date(safeMs);
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseUtcDayIndex(dayKey: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dayKey)) {
    return null;
  }
  const [yStr, mStr, dStr] = dayKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) {
    return null;
  }
  const ms = Date.UTC(y, m - 1, d);
  if (!Number.isFinite(ms)) {
    return null;
  }
  return Math.floor(ms / MS_PER_UTC_DAY);
}

export function isConsecutiveUtcDay(prevDayKey: string, nextDayKey: string): boolean {
  const prevIdx = parseUtcDayIndex(prevDayKey);
  const nextIdx = parseUtcDayIndex(nextDayKey);
  if (prevIdx === null || nextIdx === null) {
    return false;
  }
  return nextIdx - prevIdx === 1;
}

export function getEffectiveNowForDailyContracts(
  state: Pick<GameState, 'clockMeta'>,
  nowMs: TimestampMs,
): TimestampMs {
  const safeNow = Number.isFinite(nowMs) ? nowMs : 0;
  const maxObserved = Number.isFinite(state.clockMeta?.maxObservedWallClockMs)
    ? state.clockMeta.maxObservedWallClockMs
    : 0;
  return Math.max(safeNow, maxObserved);
}

export function getEffectiveUtcDayKey(
  state: Pick<GameState, 'clockMeta'>,
  nowMs: TimestampMs,
): string {
  return toUtcDayKey(getEffectiveNowForDailyContracts(state, nowMs));
}

export function getMsUntilNextUtcReset(nowMs: TimestampMs): number {
  const safeMs = Number.isFinite(nowMs) && nowMs >= 0 ? Math.floor(nowMs) : 0;
  const nextMidnight = (Math.floor(safeMs / MS_PER_UTC_DAY) + 1) * MS_PER_UTC_DAY;
  return Math.max(1000, nextMidnight - safeMs);
}

/**
 * Computes exact dynamic reward using pure MoneyDecimal math:
 * reward = max(minimumReward[difficulty], clampZero(referenceNetWorth) * multiplier[difficulty])
 */
export function computeDynamicContractReward(
  referenceNetWorth: MoneyString,
  difficulty: DailyContractDifficulty,
): MoneyString {
  const safeNetWorth = maxMoney(ZERO_MONEY, referenceNetWorth);
  const mult = DAILY_CONTRACTS_CONFIG.DIFFICULTY_NET_WORTH_MULTIPLIERS[difficulty];
  const minFloor = DAILY_CONTRACTS_CONFIG.DIFFICULTY_MIN_REWARDS[difficulty];
  const scaled = toMoneyString(toDecimal(safeNetWorth).times(toDecimal(mult)));
  return maxMoney(minFloor, scaled);
}

export function getStreakBonusRatio(completedStreakDaysBeforeToday: number): string {
  const safeStreak = Number.isFinite(completedStreakDaysBeforeToday)
    ? Math.max(0, Math.floor(completedStreakDaysBeforeToday))
    : 0;
  const nextDay = Math.min(DAILY_CONTRACTS_CONFIG.STREAK_CAP_DAYS, safeStreak + 1);
  return (
    DAILY_CONTRACTS_CONFIG.STREAK_BONUS_RATIOS[nextDay - 1] ??
    DAILY_CONTRACTS_CONFIG.STREAK_BONUS_RATIOS[0]!
  );
}

export function computeDynamicStreakBonus(
  contracts: readonly Pick<DailyContractItem, 'rewardCash'>[],
  completedStreakDaysBeforeToday: number,
): { readonly reward: MoneyString; readonly ratio: string } {
  const ratio = getStreakBonusRatio(completedStreakDaysBeforeToday);
  let totalContractsReward = ZERO_MONEY;
  for (const item of contracts) {
    totalContractsReward = addMoney(totalContractsReward, item.rewardCash);
  }
  const bonus = toMoneyString(toDecimal(totalContractsReward).times(toDecimal(ratio)));
  return {
    reward: bonus,
    ratio,
  };
}

function countAvailableBusinessActions(
  state: GameState,
  referenceHourlyNet: MoneyString,
): number {
  const reachableCash = addMoney(
    maxMoney(ZERO_MONEY, state.profile.balance),
    mulMoney(maxMoney(ZERO_MONEY, referenceHourlyNet), '4'),
  );
  let count = 0;

  const openSlots = Math.max(0, getMaxBusinessSlots(state) - state.businesses.length);
  if (openSlots > 0) {
    const canAffordAnyOpening = BUSINESS_CATEGORIES.some((cat) =>
      gteMoney(reachableCash, cat.fromCost),
    );
    if (canAffordAnyOpening) {
      count += openSlots;
    }
  }

  for (const biz of state.businesses) {
    if (biz.pendingUpgrade) {
      continue;
    }
    const upgradeCost = getBusinessUpgradeCost(biz);
    if (upgradeCost !== null && gteMoney(reachableCash, upgradeCost)) {
      count += 1;
    }
  }

  return count;
}

function canMakeQualifyingInvestment(
  state: GameState,
  referenceNetWorth: MoneyString,
): boolean {
  if (
    !gteMoney(referenceNetWorth, DAILY_CONTRACTS_CONFIG.MIN_NET_WORTH_FOR_INVESTMENT_CONTRACT) ||
    !gteMoney(state.profile.balance, DAILY_CONTRACTS_CONFIG.MIN_LIQUIDITY_FOR_INVESTMENT_CONTRACT)
  ) {
    return false;
  }
  if (
    CRYPTO_CATALOG.length > 0 &&
    gteMoney(state.profile.balance, DAILY_CONTRACTS_CONFIG.MIN_INVESTMENT_TRADE_USD)
  ) {
    return true;
  }
  return Object.values(state.market.stocks).some((priceState) =>
    gteMoney(state.profile.balance, priceState.currentPrice),
  );
}

function hasAvailableSectorProject(state: GameState, effectiveNowMs: TimestampMs): boolean {
  return state.businesses.some((b) => {
    switch (b.sectorId) {
      case 'game_studio':
        return !b.gameStudioState?.activeProject;
      case 'property_developer':
        return !b.propertyDeveloperState?.activeProject;
      case 'ai_lab':
        return (
          !b.aiLabState?.activeTraining &&
          (b.aiLabState?.unlockedModels.length ?? 0) < 4
        );
      case 'fashion_house': {
        const cooldownEndsAt = Math.max(
          b.fashionState?.activeDropId ? b.fashionState.activeDropEndsAtMs : 0,
          b.fashionState?.dropCooldownEndsAtMs ?? 0,
        );
        return cooldownEndsAt <= effectiveNowMs;
      }
      case 'saas_startup':
        return (b.saasState?.unlockedModules.length ?? 0) < 6;
      case 'ev_automaker':
        return (b.evState?.unlockedModels.length ?? 0) < 4;
      case 'global_airline':
        return (b.airlineState?.activeRoutes.length ?? 0) < 18;
      default:
        return false;
    }
  });
}

function hasActionableAuctionHouse(
  state: GameState,
  referenceHourlyNet: MoneyString,
): boolean {
  const auctionBiz = state.businesses.find((b) => b.sectorId === 'auction_house');
  if (!auctionBiz) {
    return false;
  }
  if ((auctionBiz.auctionState?.inventory.length ?? 0) > 0) {
    return true;
  }
  const reachableCash = addMoney(
    maxMoney(ZERO_MONEY, state.profile.balance),
    mulMoney(maxMoney(ZERO_MONEY, referenceHourlyNet), '4'),
  );
  return gteMoney(reachableCash, '1500.00');
}

function hasActionablePendingCrisis(
  state: GameState,
  referenceHourlyNet: MoneyString,
): boolean {
  if (!state.pendingCrisis) {
    return false;
  }
  const minCost = minMoney(state.pendingCrisis.optionACost, state.pendingCrisis.optionBCost);
  const reachableCash = addMoney(
    maxMoney(ZERO_MONEY, state.profile.balance),
    mulMoney(maxMoney(ZERO_MONEY, referenceHourlyNet), '2'),
  );
  return gteMoney(reachableCash, minCost);
}

function isTemplateEligible(
  template: DailyContractTemplateSpec,
  state: GameState | null,
  referenceNetWorth: MoneyString,
  referenceHourlyNet: MoneyString,
  effectiveNowMs: TimestampMs,
): boolean {
  if (template.minStageNetWorth && !gteMoney(referenceNetWorth, template.minStageNetWorth)) {
    return false;
  }

  switch (template.eligibility) {
    case 'always':
      return true;
    case 'can_open_or_upgrade_business':
      return Boolean(
        state &&
          countAvailableBusinessActions(state, referenceHourlyNet) >= template.targetValue,
      );
    case 'can_invest':
      return Boolean(state && canMakeQualifyingInvestment(state, referenceNetWorth));
    case 'has_available_sector_project':
      return Boolean(state && hasAvailableSectorProject(state, effectiveNowMs));
    case 'has_active_auction_house':
      return Boolean(state && hasActionableAuctionHouse(state, referenceHourlyNet));
    case 'has_pending_crisis':
      return Boolean(state && hasActionablePendingCrisis(state, referenceHourlyNet));
  }
}

function computeCashEarnedTargetMoney(
  difficulty: DailyContractDifficulty,
  referenceHourlyNet: MoneyString,
  effectiveTapReward: MoneyString,
): MoneyString {
  const minDollars = DAILY_CONTRACTS_CONFIG.CASH_TARGET_MIN_DOLLARS[difficulty];
  if (gtMoney(referenceHourlyNet, ZERO_MONEY)) {
    const hourlyMult = DAILY_CONTRACTS_CONFIG.CASH_TARGET_HOURLY_MULTIPLIERS[difficulty];
    const scaled = toMoneyString(toDecimal(referenceHourlyNet).times(toDecimal(hourlyMult)).ceil());
    return maxMoney(minDollars, scaled);
  }
  const tapCount = DAILY_CONTRACTS_CONFIG.CASH_TARGET_TAP_MULTIPLIERS[difficulty];
  const fromTaps = toMoneyString(toDecimal(effectiveTapReward).times(tapCount).ceil());
  return maxMoney(minDollars, fromTaps);
}

function toSafeProgressInteger(money: MoneyString): number {
  const dec = toDecimal(money).floor();
  if (dec.lessThanOrEqualTo(0)) {
    return 0;
  }
  if (dec.greaterThan(Number.MAX_SAFE_INTEGER)) {
    return Number.MAX_SAFE_INTEGER;
  }
  return dec.toNumber();
}

function pickTemplateForDifficulty(
  difficulty: DailyContractDifficulty,
  dayRng: SeededRngState,
  usedMetrics: ReadonlySet<DailyContractMetricId>,
  state: GameState | null,
  referenceNetWorth: MoneyString,
  referenceHourlyNet: MoneyString,
  effectiveNowMs: TimestampMs,
): readonly [DailyContractTemplateSpec, SeededRngState] {
  const tierTemplates = DAILY_CONTRACT_TEMPLATES.filter((t) => t.difficulty === difficulty);
  const eligible = tierTemplates.filter((t) =>
    isTemplateEligible(t, state, referenceNetWorth, referenceHourlyNet, effectiveNowMs),
  );

  // Prefer non-repeated metrics and avoid late-game tap grinding unless needed as fallback.
  const nonFallback = eligible.filter(
    (t) =>
      !t.fallbackOnlyAtOrAboveNetWorth ||
      !gteMoney(referenceNetWorth, t.fallbackOnlyAtOrAboveNetWorth),
  );
  const basePool = nonFallback.length > 0 ? nonFallback : eligible;
  const distinctMetricPool = basePool.filter((t) => !usedMetrics.has(t.metric));
  const candidates =
    distinctMetricPool.length > 0
      ? distinctMetricPool
      : eligible.filter((t) => !usedMetrics.has(t.metric));
  const finalPool = candidates.length > 0 ? candidates : basePool.length > 0 ? basePool : tierTemplates;

  const [idx, nextRng] = nextInt(dayRng, 0, finalPool.length - 1);
  return [finalPool[idx]!, nextRng] as const;
}

function generateContractsForDay(
  utcDayKey: string,
  baseSeed: number,
  state: GameState | null,
  referenceNetWorth: MoneyString,
  referenceHourlyNet: MoneyString,
  effectiveTapReward: MoneyString,
  effectiveNowMs: TimestampMs,
): readonly DailyContractItem[] {
  // Derive an isolated deterministic RNG from seed + UTC day so gameplay/market streams never shift.
  let dayRng: SeededRngState = createRngState((baseSeed ^ hashDayString32(utcDayKey)) >>> 0);
  const usedMetrics = new Set<DailyContractMetricId>();
  const items: DailyContractItem[] = [];

  for (const difficulty of DAILY_CONTRACTS_CONFIG.DIFFICULTY_ORDER) {
    const [tpl, nextRng] = pickTemplateForDifficulty(
      difficulty,
      dayRng,
      usedMetrics,
      state,
      referenceNetWorth,
      referenceHourlyNet,
      effectiveNowMs,
    );
    dayRng = nextRng;
    usedMetrics.add(tpl.metric);

    const rewardCash = computeDynamicContractReward(referenceNetWorth, difficulty);
    if (tpl.metric === 'cash_earned') {
      const targetMoney = computeCashEarnedTargetMoney(
        difficulty,
        referenceHourlyNet,
        effectiveTapReward,
      );
      items.push({
        id: `dc-${utcDayKey}-${tpl.id}`,
        templateId: tpl.id,
        difficulty,
        metric: tpl.metric,
        titleKey: tpl.titleKey,
        descriptionKey: tpl.descriptionKey,
        targetValue: toSafeProgressInteger(targetMoney),
        progressValue: 0,
        targetMoney,
        progressMoney: ZERO_MONEY,
        referenceNetWorth,
        rewardCash,
        claimed: false,
      });
    } else {
      items.push({
        id: `dc-${utcDayKey}-${tpl.id}`,
        templateId: tpl.id,
        difficulty,
        metric: tpl.metric,
        titleKey: tpl.titleKey,
        descriptionKey: tpl.descriptionKey,
        targetValue: tpl.targetValue,
        progressValue: 0,
        referenceNetWorth,
        rewardCash,
        claimed: false,
      });
    }
  }

  return items;
}

export function isDailyContractComplete(item: DailyContractItem): boolean {
  if (item.metric === 'cash_earned' && item.targetMoney) {
    const currentMoney = item.progressMoney ?? ZERO_MONEY;
    return gteMoney(currentMoney, item.targetMoney);
  }
  return item.progressValue >= item.targetValue;
}

export function getDailyContractProgressRatio(item: DailyContractItem): number {
  if (item.metric === 'cash_earned' && item.targetMoney) {
    const targetDec = toDecimal(item.targetMoney);
    if (targetDec.lessThanOrEqualTo(0)) {
      return 1;
    }
    const progressDec = toDecimal(item.progressMoney ?? ZERO_MONEY);
    const ratio = progressDec.dividedBy(targetDec).toNumber();
    if (!Number.isFinite(ratio)) {
      return 0;
    }
    return Math.min(1, Math.max(0, ratio));
  }
  if (item.targetValue <= 0) {
    return 1;
  }
  return Math.min(1, Math.max(0, item.progressValue / item.targetValue));
}

export function createInitialDailyContractsState(
  nowMs: TimestampMs,
  baseSeed: number,
): DailyContractsState {
  const utcDayKey = toUtcDayKey(nowMs);
  const referenceNetWorth = ZERO_MONEY;
  const referenceHourlyNet = ZERO_MONEY;
  const contracts = generateContractsForDay(
    utcDayKey,
    baseSeed,
    null,
    referenceNetWorth,
    referenceHourlyNet,
    '1.00',
    nowMs,
  );
  const streak = computeDynamicStreakBonus(contracts, 0);

  return {
    utcDayKey,
    contracts,
    allCompletedClaimed: false,
    streakBonusCash: streak.reward,
    streakBonusRatio: streak.ratio,
    referenceNetWorth,
    referenceHourlyNet,
    streakDays: 0,
    bestStreakDays: 0,
    lastCompletedDayKey: null,
    totalContractsClaimed: 0,
  };
}

export function ensureDailyContractsCurrent(
  state: GameState,
  nowMs: TimestampMs,
): GameState {
  const effectiveNowMs = getEffectiveNowForDailyContracts(state, nowMs);
  const effectiveDayKey = toUtcDayKey(effectiveNowMs);
  const current = state.dailyContracts;
  const seed = state.rngStreams?.gameplay.seed ?? state.rng.seed;

  if (
    current &&
    current.utcDayKey === effectiveDayKey &&
    current.contracts.length > 0
  ) {
    return state;
  }

  // Prevent backward day regression if stored day key is somehow ahead.
  if (current && parseUtcDayIndex(current.utcDayKey) !== null) {
    const currentIdx = parseUtcDayIndex(current.utcDayKey)!;
    const effectiveIdx = parseUtcDayIndex(effectiveDayKey)!;
    if (effectiveIdx < currentIdx) {
      return state;
    }
  }

  const referenceHourlyNet = maxMoney(
    ZERO_MONEY,
    getTotalHourlyNetProfit(state, effectiveNowMs),
  );
  const referenceNetWorth = maxMoney(ZERO_MONEY, getNetWorth(state));
  const effectiveTapReward = getEffectiveTapReward(state, effectiveNowMs);

  const prevLastCompleted = current?.lastCompletedDayKey ?? null;
  const preservedStreak =
    prevLastCompleted &&
    (prevLastCompleted === effectiveDayKey || isConsecutiveUtcDay(prevLastCompleted, effectiveDayKey))
      ? current?.streakDays ?? 0
      : 0;

  const bestStreakDays = Math.max(current?.bestStreakDays ?? 0, preservedStreak);
  const contracts = generateContractsForDay(
    effectiveDayKey,
    seed,
    state,
    referenceNetWorth,
    referenceHourlyNet,
    effectiveTapReward,
    effectiveNowMs,
  );
  const streak = computeDynamicStreakBonus(contracts, preservedStreak);

  return {
    ...state,
    dailyContracts: {
      utcDayKey: effectiveDayKey,
      contracts,
      allCompletedClaimed: false,
      streakBonusCash: streak.reward,
      streakBonusRatio: streak.ratio,
      referenceNetWorth,
      referenceHourlyNet,
      streakDays: preservedStreak,
      bestStreakDays,
      lastCompletedDayKey: prevLastCompleted,
      totalContractsClaimed: current?.totalContractsClaimed ?? 0,
    },
  };
}

export function recordDailyContractMoneyProgress(
  state: GameState,
  earnedDelta: MoneyString,
  nowMs: TimestampMs,
): GameState {
  if (!gtMoney(earnedDelta, ZERO_MONEY)) {
    return ensureDailyContractsCurrent(state, nowMs);
  }

  const synced = ensureDailyContractsCurrent(state, nowMs);
  const dc = synced.dailyContracts;
  if (!dc) {
    return synced;
  }

  let changed = false;
  const nextContracts = dc.contracts.map((item) => {
    if (item.metric !== 'cash_earned' || item.claimed || isDailyContractComplete(item)) {
      return item;
    }

    if (item.targetMoney) {
      const prevMoney = item.progressMoney ?? ZERO_MONEY;
      const nextMoney = minMoney(item.targetMoney, addMoney(prevMoney, earnedDelta));
      if (nextMoney === prevMoney) {
        return item;
      }
      changed = true;
      return {
        ...item,
        progressMoney: nextMoney,
        progressValue: toSafeProgressInteger(nextMoney),
      };
    }

    // Legacy active contract without targetMoney
    const wholeDelta = Math.floor(toDecimal(earnedDelta).toNumber());
    if (wholeDelta <= 0) {
      return item;
    }
    const nextProgress = Math.min(item.targetValue, item.progressValue + wholeDelta);
    if (nextProgress === item.progressValue) {
      return item;
    }
    changed = true;
    return {
      ...item,
      progressValue: nextProgress,
    };
  });

  if (!changed) {
    return synced;
  }

  return {
    ...synced,
    dailyContracts: {
      ...dc,
      contracts: nextContracts,
    },
  };
}

export function recordDailyContractProgress(
  state: GameState,
  metric: DailyContractMetricId,
  delta: number,
  nowMs: TimestampMs,
): GameState {
  if (metric === 'cash_earned') {
    if (!Number.isFinite(delta) || delta <= 0) {
      return ensureDailyContractsCurrent(state, nowMs);
    }
    return recordDailyContractMoneyProgress(state, toMoneyString(toDecimal(delta)), nowMs);
  }

  if (!Number.isFinite(delta) || delta <= 0) {
    return ensureDailyContractsCurrent(state, nowMs);
  }

  const synced = ensureDailyContractsCurrent(state, nowMs);
  const dc = synced.dailyContracts;
  if (!dc) {
    return synced;
  }

  const wholeDelta = Math.floor(delta);
  if (wholeDelta <= 0) {
    return synced;
  }

  let changed = false;
  const nextContracts = dc.contracts.map((item) => {
    if (item.metric !== metric || item.claimed || isDailyContractComplete(item)) {
      return item;
    }
    const nextProgress = Math.min(item.targetValue, item.progressValue + wholeDelta);
    if (nextProgress === item.progressValue) {
      return item;
    }
    changed = true;
    return {
      ...item,
      progressValue: nextProgress,
    };
  });

  if (!changed) {
    return synced;
  }

  return {
    ...synced,
    dailyContracts: {
      ...dc,
      contracts: nextContracts,
    },
  };
}

export function claimDailyContractReward(
  state: GameState,
  contractId: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly reward: MoneyString; readonly transaction: TransactionRecord }> {
  const synced = ensureDailyContractsCurrent(state, nowMs);
  const dc = synced.dailyContracts;
  if (!dc) {
    return { ok: false, reason: 'invalid_action', state: synced };
  }

  const target = dc.contracts.find((c) => c.id === contractId);
  if (!target) {
    return { ok: false, reason: 'item_not_found', state: synced };
  }
  if (!isDailyContractComplete(target)) {
    return { ok: false, reason: 'requirements_not_met', state: synced };
  }

  const rewardClaimKey = `daily_contract:${target.id}`;
  if (target.claimed || synced.profile.claimedRewardIds.includes(rewardClaimKey)) {
    return { ok: false, reason: 'already_owned', state: synced };
  }

  const nextBalance = addMoney(synced.profile.balance, target.rewardCash);
  const nextLifetime = addMoney(synced.profile.totalEarnedLifetime, target.rewardCash);
  const [tx, nextTxSeq] = createSequencedTransaction(
    synced.profile.nextTxSeq,
    'daily_contract_reward',
    target.rewardCash,
    nextBalance,
    nowMs,
    target.id,
  );

  const nextContracts = dc.contracts.map((item) =>
    item.id === target.id ? { ...item, claimed: true } : item,
  );

  return {
    ok: true,
    reward: target.rewardCash,
    transaction: tx,
    state: {
      ...synced,
      profile: {
        ...synced.profile,
        balance: nextBalance,
        totalEarnedLifetime: nextLifetime,
        claimedRewardIds: [...synced.profile.claimedRewardIds, rewardClaimKey],
        nextTxSeq,
      },
      dailyContracts: {
        ...dc,
        contracts: nextContracts,
        totalContractsClaimed: dc.totalContractsClaimed + 1,
      },
      lastTickAtMs: Math.max(synced.lastTickAtMs, nowMs),
    },
  };
}

export function claimDailyStreakBonus(
  state: GameState,
  nowMs: TimestampMs,
): EngineResult<{
  readonly reward: MoneyString;
  readonly streakDays: number;
  readonly transaction: TransactionRecord;
}> {
  const synced = ensureDailyContractsCurrent(state, nowMs);
  const dc = synced.dailyContracts;
  if (!dc) {
    return { ok: false, reason: 'invalid_action', state: synced };
  }

  const allClaimed =
    dc.contracts.length >= DAILY_CONTRACTS_CONFIG.CONTRACTS_PER_DAY &&
    dc.contracts.every((c) => c.claimed);
  if (!allClaimed) {
    return { ok: false, reason: 'requirements_not_met', state: synced };
  }

  const streakClaimKey = `daily_streak:${dc.utcDayKey}`;
  if (dc.allCompletedClaimed || synced.profile.claimedRewardIds.includes(streakClaimKey)) {
    return { ok: false, reason: 'already_owned', state: synced };
  }

  const nextStreakDays =
    dc.lastCompletedDayKey && isConsecutiveUtcDay(dc.lastCompletedDayKey, dc.utcDayKey)
      ? dc.streakDays + 1
      : 1;
  const nextBestStreak = Math.max(dc.bestStreakDays, nextStreakDays);

  const nextBalance = addMoney(synced.profile.balance, dc.streakBonusCash);
  const nextLifetime = addMoney(synced.profile.totalEarnedLifetime, dc.streakBonusCash);
  const [tx, nextTxSeq] = createSequencedTransaction(
    synced.profile.nextTxSeq,
    'daily_streak_reward',
    dc.streakBonusCash,
    nextBalance,
    nowMs,
    dc.utcDayKey,
  );

  return {
    ok: true,
    reward: dc.streakBonusCash,
    streakDays: nextStreakDays,
    transaction: tx,
    state: {
      ...synced,
      profile: {
        ...synced.profile,
        balance: nextBalance,
        totalEarnedLifetime: nextLifetime,
        claimedRewardIds: [...synced.profile.claimedRewardIds, streakClaimKey],
        nextTxSeq,
      },
      dailyContracts: {
        ...dc,
        allCompletedClaimed: true,
        streakDays: nextStreakDays,
        bestStreakDays: nextBestStreak,
        lastCompletedDayKey: dc.utcDayKey,
      },
      lastTickAtMs: Math.max(synced.lastTickAtMs, nowMs),
    },
  };
}

export function getDailyContractsActionableCount(state: GameState): number {
  const dc = state.dailyContracts;
  if (!dc) {
    return 0;
  }
  let count = 0;
  for (const c of dc.contracts) {
    if (!c.claimed && isDailyContractComplete(c)) {
      count += 1;
    }
  }
  const allClaimed =
    dc.contracts.length >= DAILY_CONTRACTS_CONFIG.CONTRACTS_PER_DAY &&
    dc.contracts.every((c) => c.claimed);
  if (allClaimed && !dc.allCompletedClaimed) {
    count += 1;
  }
  return count;
}

export type DailyContractsSummaryStatus =
  | 'loading'
  | 'pending'
  | 'partial'
  | 'claimable'
  | 'completed';

export interface DailyContractsSummarySnapshot {
  readonly hasContracts: boolean;
  readonly status: DailyContractsSummaryStatus;
  readonly completedCount: number;
  readonly claimedCount: number;
  readonly totalCount: number;
  readonly claimableContractCount: number;
  readonly streakBonusReady: boolean;
  readonly availableRewardCash: MoneyString;
  readonly allClaimedAndDone: boolean;
  readonly streakDays: number;
  readonly progressRatio: number;
}

/**
 * Pure selector driving the compact Daily Contracts card on EarningsScreen
 * without duplicating reward calculation or mutating state.
 */
export function getDailyContractsSummary(
  dc: DailyContractsState | undefined,
): DailyContractsSummarySnapshot {
  if (!dc || dc.contracts.length === 0) {
    return {
      hasContracts: false,
      status: 'loading',
      completedCount: 0,
      claimedCount: 0,
      totalCount: DAILY_CONTRACTS_CONFIG.CONTRACTS_PER_DAY,
      claimableContractCount: 0,
      streakBonusReady: false,
      availableRewardCash: ZERO_MONEY,
      allClaimedAndDone: false,
      streakDays: dc?.streakDays ?? 0,
      progressRatio: 0,
    };
  }

  let completedCount = 0;
  let claimedCount = 0;
  let claimableContractCount = 0;
  let availableRewardCash = ZERO_MONEY;

  for (const item of dc.contracts) {
    const complete = isDailyContractComplete(item);
    if (item.claimed) {
      claimedCount += 1;
      completedCount += 1;
    } else if (complete) {
      completedCount += 1;
      claimableContractCount += 1;
      availableRewardCash = addMoney(availableRewardCash, item.rewardCash);
    }
  }

  const totalCount = Math.max(DAILY_CONTRACTS_CONFIG.CONTRACTS_PER_DAY, dc.contracts.length);
  const allClaimed = claimedCount >= dc.contracts.length && dc.contracts.length >= DAILY_CONTRACTS_CONFIG.CONTRACTS_PER_DAY;
  const streakBonusReady = allClaimed && !dc.allCompletedClaimed;
  if (streakBonusReady) {
    availableRewardCash = addMoney(availableRewardCash, dc.streakBonusCash);
  }

  const allClaimedAndDone = allClaimed && dc.allCompletedClaimed;
  const hasAnyPartialRatio = dc.contracts.some((item) => getDailyContractProgressRatio(item) > 0);
  const status: DailyContractsSummaryStatus = allClaimedAndDone
    ? 'completed'
    : claimableContractCount > 0 || streakBonusReady
      ? 'claimable'
      : completedCount > 0 || hasAnyPartialRatio
        ? 'partial'
        : 'pending';

  return {
    hasContracts: true,
    status,
    completedCount,
    claimedCount,
    totalCount,
    claimableContractCount,
    streakBonusReady,
    availableRewardCash,
    allClaimedAndDone,
    streakDays: dc.streakDays,
    progressRatio: totalCount > 0 ? Math.min(1, Math.max(0, completedCount / totalCount)) : 0,
  };
}
