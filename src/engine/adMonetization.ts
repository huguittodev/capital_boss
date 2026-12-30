import { AD_MONETIZATION_CONFIG } from '@/config/ads';

import { parseUtcDayIndex, toUtcDayKey } from './dailyContracts';
import { isTapAdBoostAvailable } from './selectors';
import { SAVE_SCHEMA_VERSION, type AdMonetizationState, type DailyFreeBoostState, type GameState, type TimestampMs } from './types';

export const DAILY_FREE_TAP_BOOST_REWARD_PREFIX = 'daily_free_tap_boost:' as const;

export function getDailyFreeTapBoostRewardId(utcDayKey: string): string {
  return `${DAILY_FREE_TAP_BOOST_REWARD_PREFIX}${utcDayKey}`;
}

export function createInitialDailyFreeBoostState(): DailyFreeBoostState {
  return {
    lastClaimedUtcDayKey: null,
    lastClaimedAtMs: null,
    totalFreeClaims: 0,
  };
}

export function createInitialAdMonetizationState(): AdMonetizationState {
  return {
    activePlayMs: 0,
    adsUnlocked: false,
    adsUnlockedAtMs: null,
    dailyFreeBoost: createInitialDailyFreeBoostState(),
  };
}

/**
 * Grandfathers established pre-grace-period saves without fabricating historical playtime.
 */
export function createGrandfatheredAdMonetizationState(): AdMonetizationState {
  return {
    activePlayMs: 0,
    adsUnlocked: true,
    adsUnlockedAtMs: null,
    dailyFreeBoost: createInitialDailyFreeBoostState(),
  };
}

/**
 * Deterministically identifies an established legacy save using structural progression signals
 * (never wealth alone).
 */
export function isEstablishedLegacySave(
  candidate: Partial<GameState> & { readonly profile?: Partial<GameState['profile']> },
  fromVersion: number,
): boolean {
  if (fromVersion < SAVE_SCHEMA_VERSION) {
    return true;
  }
  if ((candidate.businesses?.length ?? 0) > 0) {
    return true;
  }
  if ((candidate.profile?.totalTaps ?? 0) > 0) {
    return true;
  }
  if ((candidate.profile?.claimedRewardIds?.length ?? 0) > 0) {
    return true;
  }
  if ((candidate.stockHoldings?.length ?? 0) > 0) {
    return true;
  }
  if ((candidate.cryptoHoldings?.length ?? 0) > 0) {
    return true;
  }
  if ((candidate.ownedProperties?.length ?? 0) > 0) {
    return true;
  }
  if ((candidate.achievements?.unlocked?.length ?? 0) > 0) {
    return true;
  }
  if (Boolean(candidate.playGamesSync?.ownerPlayerId)) {
    return true;
  }
  return false;
}

function normalizeDailyFreeBoostState(raw: unknown): DailyFreeBoostState {
  if (!raw || typeof raw !== 'object') {
    return createInitialDailyFreeBoostState();
  }
  const obj = raw as Record<string, unknown>;
  const lastClaimedUtcDayKey =
    typeof obj.lastClaimedUtcDayKey === 'string' && parseUtcDayIndex(obj.lastClaimedUtcDayKey) !== null
      ? obj.lastClaimedUtcDayKey
      : null;
  const lastClaimedAtMs =
    typeof obj.lastClaimedAtMs === 'number' && Number.isFinite(obj.lastClaimedAtMs) && obj.lastClaimedAtMs >= 0
      ? Math.floor(obj.lastClaimedAtMs)
      : null;
  const totalFreeClaims =
    typeof obj.totalFreeClaims === 'number' && Number.isFinite(obj.totalFreeClaims) && obj.totalFreeClaims >= 0
      ? Math.floor(obj.totalFreeClaims)
      : 0;
  return {
    lastClaimedUtcDayKey,
    lastClaimedAtMs,
    totalFreeClaims,
  };
}

/**
 * Sanitizes persisted `adMonetization` metadata and grandfathers established legacy saves
 * that predate the 15-minute onboarding grace period.
 */
export function normalizeAdMonetizationState(
  raw: unknown,
  isEstablishedLegacy: boolean,
): AdMonetizationState {
  if (!raw || typeof raw !== 'object') {
    return isEstablishedLegacy
      ? createGrandfatheredAdMonetizationState()
      : createInitialAdMonetizationState();
  }
  const obj = raw as Record<string, unknown>;
  const activePlayMs =
    typeof obj.activePlayMs === 'number' && Number.isFinite(obj.activePlayMs) && obj.activePlayMs >= 0
      ? Math.floor(obj.activePlayMs)
      : 0;
  const adsUnlocked = Boolean(obj.adsUnlocked) || activePlayMs >= AD_MONETIZATION_CONFIG.NEW_PLAYER_GRACE_PERIOD_MS;
  const adsUnlockedAtMs =
    typeof obj.adsUnlockedAtMs === 'number' && Number.isFinite(obj.adsUnlockedAtMs) && obj.adsUnlockedAtMs >= 0
      ? Math.floor(obj.adsUnlockedAtMs)
      : null;
  return {
    activePlayMs,
    adsUnlocked,
    adsUnlockedAtMs,
    dailyFreeBoost: normalizeDailyFreeBoostState(obj.dailyFreeBoost),
  };
}

export function isAdsUnlockedForPlayer(
  state: Pick<GameState, 'adMonetization'>,
  thresholdMs: number = AD_MONETIZATION_CONFIG.NEW_PLAYER_GRACE_PERIOD_MS,
): boolean {
  const safeThreshold =
    Number.isFinite(thresholdMs) && thresholdMs > 0
      ? thresholdMs
      : AD_MONETIZATION_CONFIG.NEW_PLAYER_GRACE_PERIOD_MS;
  const meta = state.adMonetization;
  if (!meta) {
    // Missing metadata on an in-memory legacy save defaults to unlocked; fresh saves always initialize adMonetization.
    return false;
  }
  return meta.adsUnlocked || meta.activePlayMs >= safeThreshold;
}

export function getRemainingAdGraceMs(
  state: Pick<GameState, 'adMonetization'>,
  thresholdMs: number = AD_MONETIZATION_CONFIG.NEW_PLAYER_GRACE_PERIOD_MS,
): number {
  if (isAdsUnlockedForPlayer(state, thresholdMs)) {
    return 0;
  }
  const safeThreshold =
    Number.isFinite(thresholdMs) && thresholdMs > 0
      ? thresholdMs
      : AD_MONETIZATION_CONFIG.NEW_PLAYER_GRACE_PERIOD_MS;
  return Math.max(0, safeThreshold - (state.adMonetization?.activePlayMs ?? 0));
}

/**
 * Pure monotonic active-playtime accumulator.
 * Ignores non-finite or non-positive deltas, clamps single delta spikes, and unlocks ads
 * permanently once the configured threshold is reached.
 */
export function accumulateActivePlaytime(
  state: GameState,
  deltaMs: number,
  nowMs: TimestampMs,
  thresholdMs: number = AD_MONETIZATION_CONFIG.NEW_PLAYER_GRACE_PERIOD_MS,
  maxDeltaMs: number = AD_MONETIZATION_CONFIG.MAX_ACTIVE_PLAY_TICK_DELTA_MS,
): { readonly state: GameState; readonly justUnlocked: boolean } {
  const current = state.adMonetization ?? createInitialAdMonetizationState();
  if (current.adsUnlocked) {
    return { state, justUnlocked: false };
  }
  if (!Number.isFinite(deltaMs) || deltaMs <= 0) {
    return { state, justUnlocked: false };
  }
  const safeMaxDelta = Number.isFinite(maxDeltaMs) && maxDeltaMs > 0 ? maxDeltaMs : AD_MONETIZATION_CONFIG.MAX_ACTIVE_PLAY_TICK_DELTA_MS;
  const clampedDelta = Math.min(Math.floor(deltaMs), Math.floor(safeMaxDelta));
  if (clampedDelta <= 0) {
    return { state, justUnlocked: false };
  }
  const safeThreshold =
    Number.isFinite(thresholdMs) && thresholdMs > 0
      ? thresholdMs
      : AD_MONETIZATION_CONFIG.NEW_PLAYER_GRACE_PERIOD_MS;
  const nextActivePlayMs = Math.min(safeThreshold, current.activePlayMs + clampedDelta);
  const justUnlocked = nextActivePlayMs >= safeThreshold;
  const nextMeta: AdMonetizationState = {
    ...current,
    activePlayMs: nextActivePlayMs,
    adsUnlocked: justUnlocked,
    adsUnlockedAtMs: justUnlocked ? Math.floor(nowMs) : null,
  };
  return {
    state: {
      ...state,
      adMonetization: nextMeta,
    },
    justUnlocked,
  };
}

/**
 * Checks whether the player has already claimed today's free boost (or if device clock rolled back
 * prior to the last claimed UTC day, which is handled conservatively by staying claimed).
 */
export function hasClaimedDailyFreeBoostToday(
  state: {
    readonly adMonetization?: AdMonetizationState;
    readonly profile: Pick<GameState['profile'], 'claimedRewardIds'>;
  },
  nowMs: TimestampMs,
): boolean {
  const currentDayKey = toUtcDayKey(nowMs);
  const currentDayIdx = parseUtcDayIndex(currentDayKey);
  if (currentDayIdx === null) {
    return true;
  }
  if (state.profile.claimedRewardIds.includes(getDailyFreeTapBoostRewardId(currentDayKey))) {
    return true;
  }
  const lastDayKey = state.adMonetization?.dailyFreeBoost.lastClaimedUtcDayKey ?? null;
  if (lastDayKey !== null) {
    const lastDayIdx = parseUtcDayIndex(lastDayKey);
    if (lastDayIdx !== null && currentDayIdx <= lastDayIdx) {
      return true;
    }
  }
  return false;
}

/**
 * Returns true strictly when today's free boost has not been claimed (with conservative rollback guard)
 * and the existing tap boost is neither active nor in cooldown.
 */
export function isDailyFreeBoostAvailable(
  state: {
    readonly adMonetization?: AdMonetizationState;
    readonly adBoosts?: GameState['adBoosts'];
    readonly profile: Pick<GameState['profile'], 'claimedRewardIds'>;
  },
  nowMs: TimestampMs,
): boolean {
  if (hasClaimedDailyFreeBoostToday(state, nowMs)) {
    return false;
  }
  return isTapAdBoostAvailable(state.adBoosts, nowMs);
}
