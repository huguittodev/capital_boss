import { ECONOMY_CONFIG } from '@/config/economy';

import type { ClockMeta, GameState, MarketAssetPriceState, TimestampMs } from './types';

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

  let anyBizChanged = false;
  const mappedBusinesses = state.businesses.map((biz) => {
    let updated = biz;

    // Always shift SaaS LiveOps cadence anchors so capped forward skips never replay backlog ticks.
    if (biz.saasState) {
      anyBizChanged = true;
      const saas = biz.saasState;
      const shiftTimers = Boolean(options?.shiftActiveTimers);
      updated = {
        ...updated,
        saasState: {
          ...saas,
          lastLiveOpsTickAtMs: saas.lastLiveOpsTickAtMs + deltaMs,
          lastSprintSpawnAtMs: saas.lastSprintSpawnAtMs + deltaMs,
          executives: {
            ...saas.executives,
            ceoBudgetWindowStartMs: saas.executives.ceoBudgetWindowStartMs + deltaMs,
          },
          activeSprints: shiftTimers
            ? saas.activeSprints.map((sp) => ({
                ...sp,
                createdAtMs: sp.createdAtMs + deltaMs,
                expiresAtMs: sp.expiresAtMs + deltaMs,
              }))
            : saas.activeSprints,
          b2bContracts: shiftTimers
            ? saas.b2bContracts.map((c) => ({
                ...c,
                startedAtMs: c.startedAtMs + deltaMs,
                endsAtMs: c.endsAtMs + deltaMs,
              }))
            : saas.b2bContracts,
        },
      };
    }

    if (biz.airlineState) {
      anyBizChanged = true;
      updated = {
        ...updated,
        airlineState: {
          ...biz.airlineState,
          lastOpsTickAtMs: biz.airlineState.lastOpsTickAtMs + deltaMs,
        },
      };
    }

    if (biz.neobankState) {
      anyBizChanged = true;
      updated = {
        ...updated,
        neobankState: {
          ...biz.neobankState,
          lastBankTickAtMs: biz.neobankState.lastBankTickAtMs + deltaMs,
        },
      };
    }

    if (options?.shiftActiveTimers) {
      if (biz.pendingUpgrade) {
        anyBizChanged = true;
        updated = {
          ...updated,
          pendingUpgrade: {
            ...biz.pendingUpgrade,
            startedAtMs: biz.pendingUpgrade.startedAtMs + deltaMs,
            completesAtMs: biz.pendingUpgrade.completesAtMs + deltaMs,
          },
        };
      }
      if (biz.gameStudioState) {
        anyBizChanged = true;
        const studio = biz.gameStudioState;
        const proj = studio.activeProject;
        updated = {
          ...updated,
          gameStudioState: {
            ...studio,
            activeProject: proj
              ? {
                  ...proj,
                  startedAtMs: proj.startedAtMs + deltaMs,
                  endsAtMs: proj.endsAtMs + deltaMs,
                }
              : null,
            publishedGames: studio.publishedGames.map((g) => ({
              ...g,
              releasedAtMs: g.releasedAtMs + deltaMs,
              patchedAtMs: g.patchedAtMs !== null ? g.patchedAtMs + deltaMs : null,
              boostStartedAtMs: g.boostStartedAtMs !== null ? g.boostStartedAtMs + deltaMs : null,
              boostEndsAtMs: g.boostEndsAtMs !== null ? g.boostEndsAtMs + deltaMs : null,
              dlcReleasedAtMs: g.dlcReleasedAtMs !== null ? g.dlcReleasedAtMs + deltaMs : null,
              reviews: g.reviews.map((r) => ({
                ...r,
                revealsAtMs: r.revealsAtMs + deltaMs,
              })),
            })),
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
      if (biz.auctionState) {
        anyBizChanged = true;
        const auction = biz.auctionState;
        updated = {
          ...updated,
          auctionState: {
            ...auction,
            lastMarketRefreshAtMs: auction.lastMarketRefreshAtMs + deltaMs,
            inventory: auction.inventory.map((lot) => ({
              ...lot,
              acquiredAtMs: lot.acquiredAtMs + deltaMs,
              listingStartedAtMs:
                lot.listingStartedAtMs !== undefined ? lot.listingStartedAtMs + deltaMs : undefined,
              listingEndsAtMs:
                lot.listingEndsAtMs !== undefined ? lot.listingEndsAtMs + deltaMs : undefined,
            })),
          },
        };
      }
      if (biz.mergerOps?.activeOperation) {
        anyBizChanged = true;
        const op = biz.mergerOps.activeOperation;
        updated = {
          ...updated,
          mergerOps: {
            ...biz.mergerOps,
            activeOperation: {
              ...op,
              startedAtMs: op.startedAtMs + deltaMs,
              endsAtMs: op.endsAtMs + deltaMs,
            },
          },
        };
      }
      if (biz.propertyDeveloperState?.activeProject) {
        anyBizChanged = true;
        const proj = biz.propertyDeveloperState.activeProject;
        updated = {
          ...updated,
          propertyDeveloperState: {
            ...biz.propertyDeveloperState,
            activeProject: {
              ...proj,
              startedAtMs: proj.startedAtMs + deltaMs,
              completesAtMs: proj.completesAtMs + deltaMs,
            },
          },
        };
      }
      if (
        biz.fashionState &&
        (biz.fashionState.activeDropId !== null || (biz.fashionState.dropCooldownEndsAtMs ?? 0) > 0)
      ) {
        anyBizChanged = true;
        updated = {
          ...updated,
          fashionState: {
            ...biz.fashionState,
            activeDropEndsAtMs:
              biz.fashionState.activeDropId !== null && biz.fashionState.activeDropEndsAtMs > 0
                ? biz.fashionState.activeDropEndsAtMs + deltaMs
                : biz.fashionState.activeDropEndsAtMs,
            dropCooldownEndsAtMs:
              (biz.fashionState.dropCooldownEndsAtMs ?? 0) > 0
                ? (biz.fashionState.dropCooldownEndsAtMs ?? 0) + deltaMs
                : 0,
          },
        };
      }
      if (biz.aiLabState?.activeTraining) {
        anyBizChanged = true;
        const training = biz.aiLabState.activeTraining;
        updated = {
          ...updated,
          aiLabState: {
            ...biz.aiLabState,
            activeTraining: {
              ...training,
              startedAtMs: training.startedAtMs + deltaMs,
              completesAtMs: training.completesAtMs + deltaMs,
            },
          },
        };
      }
    }
    return updated;
  });

  const nextBusinesses = anyBizChanged ? mappedBusinesses : state.businesses;

  const shiftAssetMapTimestamps = (
    map: Readonly<Record<string, MarketAssetPriceState>>,
  ): Readonly<Record<string, MarketAssetPriceState>> => {
    let anyChanged = false;
    const out: Record<string, MarketAssetPriceState> = {};
    for (const [assetId, entry] of Object.entries(map)) {
      const nextRuntime = entry.runtime
        ? { ...entry.runtime, regimeStartedAtMs: entry.runtime.regimeStartedAtMs + deltaMs }
        : undefined;
      const nextCandles = entry.candles15m
        ? entry.candles15m.map((c) => ({ ...c, t: c.t + deltaMs }))
        : undefined;
      if (nextRuntime || nextCandles) {
        anyChanged = true;
        out[assetId] = {
          ...entry,
          ...(nextRuntime ? { runtime: nextRuntime } : {}),
          ...(nextCandles ? { candles15m: nextCandles } : {}),
        };
      } else {
        out[assetId] = entry;
      }
    }
    return anyChanged ? out : map;
  };

  const nextStocks = shiftAssetMapTimestamps(state.market.stocks);
  const nextCrypto = shiftAssetMapTimestamps(state.market.crypto);
  const nextMarketEvents = state.market.events
    ? state.market.events.map((ev) => ({ ...ev, createdAtMs: ev.createdAtMs + deltaMs }))
    : undefined;
  const nextLastEventAtByAsset = state.market.lastEventAtByAsset
    ? Object.fromEntries(
        Object.entries(state.market.lastEventAtByAsset).map(([k, ts]) => [k, ts + deltaMs]),
      )
    : undefined;

  return {
    ...state,
    businesses: nextBusinesses,
    market: {
      ...state.market,
      stocks: nextStocks,
      crypto: nextCrypto,
      ...(nextMarketEvents ? { events: nextMarketEvents } : {}),
      ...(nextLastEventAtByAsset ? { lastEventAtByAsset: nextLastEventAtByAsset } : {}),
      lastUpdatedAtMs: nextMarketLastUpdated,
    },
    economy: {
      ...state.economy,
      lastUpdatedAtMs: nextEconomyLastUpdated,
      activeEvents: nextActiveEvents,
    },
    residence: state.residence,
    ...(state.adBoosts
      ? {
          adBoosts: {
            ...state.adBoosts,
            tapBoostEndsAtMs:
              state.adBoosts.tapBoostEndsAtMs > 0
                ? state.adBoosts.tapBoostEndsAtMs + deltaMs
                : 0,
            tapBoostCooldownEndsAtMs:
              (state.adBoosts.tapBoostCooldownEndsAtMs ?? 0) > 0
                ? (state.adBoosts.tapBoostCooldownEndsAtMs ?? 0) + deltaMs
                : 0,
            incomeBoostEndsAtMs:
              state.adBoosts.incomeBoostEndsAtMs > 0
                ? state.adBoosts.incomeBoostEndsAtMs + deltaMs
                : 0,
          },
        }
      : {}),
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
