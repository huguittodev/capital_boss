import { ECONOMY_CONFIG } from '@/config/economy';

import type { ClockMeta, GameState, TimestampMs } from './types';

export function createInitialClockMeta(nowMs: TimestampMs): ClockMeta {
  return {
    maxObservedWallClockMs: nowMs,
    totalClockRollbacks: 0,
    lastRollbackAtMs: null,
    lastRollbackDeltaMs: 0,
  };
}

export interface TimelineShiftOptions {
  /**
   * When true (backward clock rollback), shifts active GameStudio projects and Esports tournaments
   * so remaining countdown duration stays exact and already-completed projects stay claimable.
   */
  readonly shiftActiveTimers?: boolean;
}

/**
 * Shifts all simulation timeline anchors by deltaMs while keeping internal cooldown
 * phase offsets intact.
 */
export function shiftLiveTimelineAnchors(
  state: GameState,
  deltaMs: number,
  options?: TimelineShiftOptions,
): GameState {
  if (deltaMs === 0) {
    return state;
  }

  const nextMarketLastUpdated = state.market.lastUpdatedAtMs + deltaMs;
  const nextEconomyLastUpdated = state.economy.lastUpdatedAtMs + deltaMs;
  const nextActiveEvents = state.economy.activeEvents.map((ev) => ({
    ...ev,
    startsAtMs: ev.startsAtMs + deltaMs,
    endsAtMs: ev.endsAtMs + deltaMs,
  }));

  let nextBusinesses = state.businesses;
  if (options?.shiftActiveTimers) {
    let anyBizChanged = false;
    const mapped = state.businesses.map((biz) => {
      let updated = biz;
      if (biz.gameStudioState?.activeProject) {
        anyBizChanged = true;
        const proj = biz.gameStudioState.activeProject;
        updated = {
          ...updated,
          gameStudioState: {
            ...biz.gameStudioState,
            activeProject: {
              ...proj,
              startedAtMs: proj.startedAtMs + deltaMs,
              endsAtMs: proj.endsAtMs + deltaMs,
            },
          },
        };
      }
      if (biz.esportsState?.activeTournament) {
        anyBizChanged = true;
        const tour = biz.esportsState.activeTournament;
        updated = {
          ...updated,
          esportsState: {
            ...biz.esportsState,
            activeTournament: {
              ...tour,
              startedAtMs: tour.startedAtMs + deltaMs,
              endsAtMs: tour.endsAtMs + deltaMs,
            },
          },
        };
      }
      return updated;
    });
    if (anyBizChanged) {
      nextBusinesses = mapped;
    }
  }

  return {
    ...state,
    businesses: nextBusinesses,
    market: {
      ...state.market,
      lastUpdatedAtMs: nextMarketLastUpdated,
    },
    economy: {
      ...state.economy,
      lastUpdatedAtMs: nextEconomyLastUpdated,
      activeEvents: nextActiveEvents,
    },
    lastEventSpawnAtMs: state.lastEventSpawnAtMs + deltaMs,
    lastCrisisAtMs: state.lastCrisisAtMs + deltaMs,
    lastTickAtMs: state.lastTickAtMs + deltaMs,
  };
}

export type ClockGuardResult =
  | { readonly kind: 'noop'; readonly state: GameState }
  | {
      readonly kind: 'rollback';
      readonly state: GameState;
      readonly rollbackDeltaMs: number;
    }
  | {
      readonly kind: 'blocked_overlap';
      readonly state: GameState;
    }
  | {
      readonly kind: 'proceed';
      readonly state: GameState;
    };

/**
 * Protects economic state against backward device clock manipulation and
 * duplicate offline time-window replays without freezing normal foreground recovery.
 */
export function guardClockAdvance(
  state: GameState,
  candidateNowMs: TimestampMs,
): ClockGuardResult {
  if (!Number.isFinite(candidateNowMs)) {
    return { kind: 'noop', state };
  }

  const currentClockMeta = state.clockMeta ?? createInitialClockMeta(state.lastTickAtMs);
  const lastTickAtMs = state.lastTickAtMs;

  if (candidateNowMs === lastTickAtMs) {
    return { kind: 'noop', state };
  }

  if (candidateNowMs < lastTickAtMs) {
    const rollbackDeltaMs = lastTickAtMs - candidateNowMs;
    const shifted = shiftLiveTimelineAnchors(state, -rollbackDeltaMs, {
      shiftActiveTimers: true,
    });
    return {
      kind: 'rollback',
      rollbackDeltaMs,
      state: {
        ...shifted,
        clockMeta: {
          maxObservedWallClockMs: Math.max(currentClockMeta.maxObservedWallClockMs, lastTickAtMs),
          totalClockRollbacks: currentClockMeta.totalClockRollbacks + 1,
          lastRollbackAtMs: candidateNowMs,
          lastRollbackDeltaMs: rollbackDeltaMs,
        },
      },
    };
  }

  const rawElapsedMs = candidateNowMs - lastTickAtMs;
  const maxObserved = currentClockMeta.maxObservedWallClockMs;
  const offlineThresholdMs = ECONOMY_CONFIG.MIN_OFFLINE_MODAL_SECONDS * 1000;

  if (rawElapsedMs > offlineThresholdMs && lastTickAtMs < maxObserved) {
    if (candidateNowMs <= maxObserved) {
      const shifted = shiftLiveTimelineAnchors(state, rawElapsedMs, {
        shiftActiveTimers: false,
      });
      return {
        kind: 'blocked_overlap',
        state: {
          ...shifted,
          clockMeta: currentClockMeta,
        },
      };
    }

    const overlapMs = maxObserved - lastTickAtMs;
    const shiftedToMaxObserved = shiftLiveTimelineAnchors(state, overlapMs, {
      shiftActiveTimers: false,
    });
    return {
      kind: 'proceed',
      state: {
        ...shiftedToMaxObserved,
        clockMeta: currentClockMeta,
      },
    };
  }

  return { kind: 'proceed', state };
}
