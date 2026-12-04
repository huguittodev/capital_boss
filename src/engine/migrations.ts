import { isSupportedBusinessSectorId } from '@/config/businesses';

import { createInitialClockMeta } from './clockGuard';
import { createInitialResidenceState } from './livingEconomy';
import { createInitialMarketState, ensureCatalogMarketEntries } from './markets';
import { addMoney, toDecimal } from './money';
import {
  deriveDomainRngStreamsFromLegacy,
  type DomainRngStreams,
  type SeededRngState,
} from './prng';
import { getTapReward } from './selectors';
import {
  SAVE_SCHEMA_VERSION,
  type BusinessEntity,
  type EconomicCyclePhase,
  type GameState,
  type MarketState,
  type TimestampMs,
} from './types';

export type RawMigrationFailureReason =
  | 'corrupted'
  | 'incompatible_version'
  | 'migration_error';

export type RawMigrationResult =
  | {
      readonly ok: true;
      readonly state: GameState;
      readonly fromVersion: number;
      readonly migrated: boolean;
    }
  | {
      readonly ok: false;
      readonly reason: RawMigrationFailureReason;
      readonly detectedVersion?: number;
      readonly message: string;
    };

const VALID_CYCLE_PHASES = new Set<EconomicCyclePhase>([
  'expansion',
  'peak',
  'contraction',
  'recovery',
]);

function isFiniteDecimalString(value: unknown): value is string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    return false;
  }
  try {
    return toDecimal(value).isFinite();
  } catch {
    return false;
  }
}

function isValidRngState(candidate: unknown): candidate is SeededRngState {
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    return false;
  }
  const obj = candidate as Partial<SeededRngState>;
  return (
    typeof obj.seed === 'number' &&
    Number.isFinite(obj.seed) &&
    typeof obj.calls === 'number' &&
    Number.isFinite(obj.calls) &&
    obj.calls >= 0
  );
}

function normalizeRngState(candidate: unknown): SeededRngState | null {
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    return null;
  }
  const obj = candidate as Partial<SeededRngState>;
  if (typeof obj.seed !== 'number' || !Number.isFinite(obj.seed)) {
    return null;
  }
  const calls =
    typeof obj.calls === 'number' && Number.isFinite(obj.calls) && obj.calls >= 0
      ? Math.floor(obj.calls)
      : 0;
  return {
    seed: obj.seed >>> 0,
    calls,
  };
}

function isValidDomainStreams(candidate: unknown): candidate is DomainRngStreams {
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    return false;
  }
  const obj = candidate as Partial<DomainRngStreams>;
  return (
    isValidRngState(obj.market) &&
    isValidRngState(obj.economy) &&
    isValidRngState(obj.gameplay)
  );
}

/**
 * Pure incremental save migrator handling v1 -> v2 -> v3 -> v4 normalization.
 * Rejects future schema versions and malformed payloads explicitly instead of dropping data.
 */
export function migrateRawGameState(
  raw: unknown,
  nowMs: TimestampMs = Date.now(),
): RawMigrationResult {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ok: false,
      reason: 'corrupted',
      message: 'Save payload is not a JSON object.',
    };
  }

  const record = raw as Record<string, unknown>;
  const rawVersion = record.schemaVersion;
  let fromVersion = 1;

  if (rawVersion !== undefined) {
    if (typeof rawVersion !== 'number' || !Number.isInteger(rawVersion) || rawVersion < 1) {
      return {
        ok: false,
        reason: 'corrupted',
        message: 'Save payload contains invalid schemaVersion.',
      };
    }
    fromVersion = rawVersion;
  }

  if (fromVersion > SAVE_SCHEMA_VERSION) {
    return {
      ok: false,
      reason: 'incompatible_version',
      detectedVersion: fromVersion,
      message: `Save schemaVersion ${fromVersion} is newer than supported version ${SAVE_SCHEMA_VERSION}.`,
    };
  }

  const candidate = raw as Partial<GameState>;
  if (
    !candidate.profile ||
    typeof candidate.profile !== 'object' ||
    !isFiniteDecimalString(candidate.profile.balance) ||
    !Array.isArray(candidate.businesses) ||
    !candidate.economy ||
    typeof candidate.economy !== 'object'
  ) {
    return {
      ok: false,
      reason: 'corrupted',
      detectedVersion: fromVersion,
      message: 'Save payload is missing required profile, businesses, or economy structures.',
    };
  }

  const legacyRng = normalizeRngState(candidate.rng);
  if (!legacyRng) {
    return {
      ok: false,
      reason: 'corrupted',
      detectedVersion: fromVersion,
      message: 'Save payload contains invalid RNG state.',
    };
  }

  const cyclePhase = candidate.economy.cyclePhase;
  if (typeof cyclePhase !== 'string' || !VALID_CYCLE_PHASES.has(cyclePhase)) {
    return {
      ok: false,
      reason: 'corrupted',
      detectedVersion: fromVersion,
      message: 'Save payload contains invalid economy cyclePhase.',
    };
  }

  try {
    const safeNowMs = typeof nowMs === 'number' && Number.isFinite(nowMs) ? nowMs : 0;

    // Step v1 -> v2 base normalization
    const tapLevel =
      typeof candidate.profile.tapLevel === 'number' &&
      Number.isFinite(candidate.profile.tapLevel) &&
      candidate.profile.tapLevel >= 1
        ? Math.floor(candidate.profile.tapLevel)
        : 1;

    const totalTaps =
      typeof candidate.profile.totalTaps === 'number' &&
      Number.isFinite(candidate.profile.totalTaps) &&
      candidate.profile.totalTaps >= 0
        ? Math.floor(candidate.profile.totalTaps)
        : 0;

    const totalEarnedLifetime = isFiniteDecimalString(candidate.profile.totalEarnedLifetime)
      ? candidate.profile.totalEarnedLifetime
      : candidate.profile.balance;

    const accruedFraction = isFiniteDecimalString(candidate.profile.accruedFraction)
      ? candidate.profile.accruedFraction
      : '0';

    // Refund unsupported legacy sector valuations into cash balance cleanly
    let migratedBalance = candidate.profile.balance;
    const supportedBusinesses: BusinessEntity[] = [];
    for (const biz of candidate.businesses) {
      if (biz && typeof biz.sectorId === 'string' && isSupportedBusinessSectorId(biz.sectorId)) {
        supportedBusinesses.push(biz);
      } else if (biz && isFiniteDecimalString(biz.valuation)) {
        migratedBalance = addMoney(migratedBalance, biz.valuation);
      }
    }

    // Step v3 -> v4: domain-isolated PRNG streams & monotonic transaction sequence
    let rngStreams: DomainRngStreams = isValidDomainStreams(candidate.rngStreams)
      ? candidate.rngStreams
      : deriveDomainRngStreamsFromLegacy(legacyRng);

    let market: MarketState | undefined = candidate.market;
    if (!market || !market.stocks || !market.crypto) {
      const [initMarket, updatedMarketRng] = createInitialMarketState(rngStreams.market, safeNowMs);
      market = initMarket;
      rngStreams = { ...rngStreams, market: updatedMarketRng };
    } else {
      const [patchedMarket, updatedMarketRng] = ensureCatalogMarketEntries(
        market,
        rngStreams.market,
        safeNowMs,
      );
      market = patchedMarket;
      rngStreams = { ...rngStreams, market: updatedMarketRng };
    }

    // Step v2 -> v3 living economy + residence defaults
    const residence =
      candidate.residence && typeof candidate.residence === 'object'
        ? {
            estateId: candidate.residence.estateId ?? null,
            securityLevel:
              typeof candidate.residence.securityLevel === 'number' &&
              Number.isFinite(candidate.residence.securityLevel)
                ? candidate.residence.securityLevel
                : 0,
            vaultAssets: {
              gold_bar: candidate.residence.vaultAssets?.gold_bar ?? 0,
              platinum_ingot: candidate.residence.vaultAssets?.platinum_ingot ?? 0,
              diamond_case: candidate.residence.vaultAssets?.diamond_case ?? 0,
            },
          }
        : createInitialResidenceState();

    const nextTxSeq =
      typeof candidate.profile.nextTxSeq === 'number' &&
      Number.isInteger(candidate.profile.nextTxSeq) &&
      candidate.profile.nextTxSeq >= 1
        ? candidate.profile.nextTxSeq
        : 1;

    const lastTickAtMs =
      typeof candidate.lastTickAtMs === 'number' && Number.isFinite(candidate.lastTickAtMs)
        ? candidate.lastTickAtMs
        : safeNowMs;

    const lastSavedAtMs =
      typeof candidate.lastSavedAtMs === 'number' && Number.isFinite(candidate.lastSavedAtMs)
        ? candidate.lastSavedAtMs
        : safeNowMs;

    const defaultClockMeta = createInitialClockMeta(Math.max(lastTickAtMs, lastSavedAtMs));
    const rawClockMeta = candidate.clockMeta;
    const clockMeta =
      rawClockMeta && typeof rawClockMeta === 'object'
        ? {
            maxObservedWallClockMs:
              typeof rawClockMeta.maxObservedWallClockMs === 'number' &&
              Number.isFinite(rawClockMeta.maxObservedWallClockMs)
                ? Math.max(rawClockMeta.maxObservedWallClockMs, lastTickAtMs)
                : defaultClockMeta.maxObservedWallClockMs,
            totalClockRollbacks:
              typeof rawClockMeta.totalClockRollbacks === 'number' &&
              Number.isFinite(rawClockMeta.totalClockRollbacks) &&
              rawClockMeta.totalClockRollbacks >= 0
                ? Math.floor(rawClockMeta.totalClockRollbacks)
                : 0,
            lastRollbackAtMs:
              typeof rawClockMeta.lastRollbackAtMs === 'number' &&
              Number.isFinite(rawClockMeta.lastRollbackAtMs)
                ? rawClockMeta.lastRollbackAtMs
                : null,
            lastRollbackDeltaMs:
              typeof rawClockMeta.lastRollbackDeltaMs === 'number' &&
              Number.isFinite(rawClockMeta.lastRollbackDeltaMs) &&
              rawClockMeta.lastRollbackDeltaMs >= 0
                ? rawClockMeta.lastRollbackDeltaMs
                : 0,
          }
        : defaultClockMeta;

    const normalized: GameState = {
      schemaVersion: SAVE_SCHEMA_VERSION,
      profile: {
        id: typeof candidate.profile.id === 'string' ? candidate.profile.id : 'player-1',
        bossName: typeof candidate.profile.bossName === 'string' ? candidate.profile.bossName : 'Boss',
        balance: migratedBalance,
        totalEarnedLifetime,
        totalTaps,
        tapLevel,
        baseTapReward: isFiniteDecimalString(candidate.profile.baseTapReward)
          ? candidate.profile.baseTapReward
          : getTapReward(tapLevel),
        accruedFraction,
        claimedRewardIds: Array.isArray(candidate.profile.claimedRewardIds)
          ? candidate.profile.claimedRewardIds.filter((id): id is string => typeof id === 'string')
          : [],
        nextTxSeq,
      },
      businesses: supportedBusinesses,
      ownedFacilities: Array.isArray(candidate.ownedFacilities) ? candidate.ownedFacilities : [],
      ownedItems: Array.isArray(candidate.ownedItems) ? candidate.ownedItems : [],
      ownedCollectionIds: Array.isArray(candidate.ownedCollectionIds)
        ? candidate.ownedCollectionIds
        : [],
      selectedCardId: candidate.selectedCardId ?? 'base',
      market,
      stockHoldings: Array.isArray(candidate.stockHoldings) ? candidate.stockHoldings : [],
      ownedProperties: Array.isArray(candidate.ownedProperties) ? candidate.ownedProperties : [],
      cryptoHoldings: Array.isArray(candidate.cryptoHoldings) ? candidate.cryptoHoldings : [],
      economy: {
        ...candidate.economy,
        activeEvents: Array.isArray(candidate.economy.activeEvents)
          ? candidate.economy.activeEvents
          : [],
        lastUpdatedAtMs:
          typeof candidate.economy.lastUpdatedAtMs === 'number' &&
          Number.isFinite(candidate.economy.lastUpdatedAtMs)
            ? candidate.economy.lastUpdatedAtMs
            : safeNowMs,
      },
      newsFeed: Array.isArray(candidate.newsFeed) ? candidate.newsFeed : [],
      pendingCrisis: candidate.pendingCrisis ?? null,
      lastEventSpawnAtMs:
        typeof candidate.lastEventSpawnAtMs === 'number' &&
        Number.isFinite(candidate.lastEventSpawnAtMs)
          ? candidate.lastEventSpawnAtMs
          : safeNowMs,
      lastCrisisAtMs:
        typeof candidate.lastCrisisAtMs === 'number' &&
        Number.isFinite(candidate.lastCrisisAtMs)
          ? candidate.lastCrisisAtMs
          : safeNowMs,
      residence,
      rng: rngStreams.gameplay,
      rngStreams,
      clockMeta,
      lastTickAtMs,
      lastSavedAtMs,
    };

    return {
      ok: true,
      state: normalized,
      fromVersion,
      migrated: fromVersion < SAVE_SCHEMA_VERSION || !candidate.rngStreams || !candidate.profile.nextTxSeq,
    };
  } catch (err) {
    return {
      ok: false,
      reason: 'migration_error',
      detectedVersion: fromVersion,
      message: err instanceof Error ? err.message : 'Unexpected save migration failure.',
    };
  }
}
