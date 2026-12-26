import { getAchievementProgress, markAchievementsSyncedToPlayGames } from './achievements';
import type {
  GameState,
  PlayGamesAchievementSyncRecord,
  PlayGamesSyncItemStatus,
  PlayGamesSyncMetadata,
  TimestampMs,
} from './types';

export type PlayGamesOwnershipStatus =
  | 'signed_out'
  | 'unbound'
  | 'owner_match'
  | 'owner_mismatch';

export interface PlayGamesRemoteMappingLite {
  readonly localId: string;
  readonly remoteId: string | null;
  readonly type: 'standard' | 'incremental';
  readonly maxSteps: number | null;
}

export interface PlayGamesPendingSyncOp {
  readonly localId: string;
  readonly remoteId: string;
  readonly type: 'standard' | 'incremental';
  readonly targetSteps: number;
  readonly maxSteps: number | null;
  readonly isUnlockedLocally: boolean;
  readonly previousRetryCount: number;
}

export interface PlayGamesSyncOutcomeInput {
  readonly status: 'sdk_accepted' | 'remotely_confirmed' | 'failed_transient' | 'failed_permanent';
  readonly syncedSteps?: number;
  readonly unlocked?: boolean;
  readonly errorCode?: string | null;
}

export interface PlayGamesRemoteAchievementLike {
  readonly remoteId: string;
  readonly unlocked: boolean;
  readonly incremental: boolean;
  readonly currentSteps: number | null;
  readonly totalSteps: number | null;
}

export type BindPlayGamesOwnerResult =
  | {
      readonly ok: true;
      readonly state: GameState;
      readonly alreadyBound: boolean;
    }
  | {
      readonly ok: false;
      readonly reason: 'invalid_player_id' | 'already_bound_to_other_owner';
    };

const VALID_SYNC_STATUSES: ReadonlySet<PlayGamesSyncItemStatus> = new Set([
  'pending',
  'sdk_accepted',
  'remotely_confirmed',
  'failed_transient',
  'failed_permanent',
]);

function clampNonNegativeInt(val: unknown): number {
  if (typeof val !== 'number' || !Number.isFinite(val) || val < 0) {
    return 0;
  }
  return Math.floor(val);
}

function normalizeOptionalTimestamp(val: unknown): TimestampMs | null {
  if (typeof val !== 'number' || !Number.isFinite(val) || val < 0) {
    return null;
  }
  return Math.floor(val);
}

function normalizePlayerId(raw: unknown): string | null {
  if (typeof raw !== 'string') {
    return null;
  }
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function createInitialPlayGamesSyncMetadata(): PlayGamesSyncMetadata {
  return {
    ownerPlayerId: null,
    ownerBoundAtMs: null,
    records: {},
    lastSuccessfulSyncAtMs: null,
    lastReconciledAtMs: null,
  };
}

/**
 * Defensive normalizer used during save migration (v14 -> v15) and import validation.
 * Drops unknown achievement IDs and malformed records without throwing.
 */
export function normalizePlayGamesSyncMetadata(
  raw: unknown,
  validAchievementIds: ReadonlySet<string>,
): PlayGamesSyncMetadata {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return createInitialPlayGamesSyncMetadata();
  }

  const candidate = raw as Partial<PlayGamesSyncMetadata>;
  const rawOwnerPresent =
    candidate.ownerPlayerId !== undefined && candidate.ownerPlayerId !== null;
  const ownerPlayerId = normalizePlayerId(candidate.ownerPlayerId);
  const rawBoundAtMs = normalizeOptionalTimestamp(candidate.ownerBoundAtMs);
  const ownerBoundAtMs = ownerPlayerId ? rawBoundAtMs : null;

  const records: Record<string, PlayGamesAchievementSyncRecord> = {};
  let hasSyncedEvidence = false;
  if (candidate.records && typeof candidate.records === 'object' && !Array.isArray(candidate.records)) {
    for (const [id, entry] of Object.entries(candidate.records)) {
      if (!validAchievementIds.has(id) || !entry || typeof entry !== 'object' || Array.isArray(entry)) {
        continue;
      }
      const item = entry as Partial<PlayGamesAchievementSyncRecord>;
      const status: PlayGamesSyncItemStatus =
        typeof item.status === 'string' && VALID_SYNC_STATUSES.has(item.status as PlayGamesSyncItemStatus)
          ? (item.status as PlayGamesSyncItemStatus)
          : 'pending';

      if (status === 'sdk_accepted' || status === 'remotely_confirmed') {
        hasSyncedEvidence = true;
      }

      records[id] = {
        status,
        syncedSteps: clampNonNegativeInt(item.syncedSteps),
        lastAttemptAtMs: normalizeOptionalTimestamp(item.lastAttemptAtMs),
        lastSyncedAtMs: normalizeOptionalTimestamp(item.lastSyncedAtMs),
        lastErrorCode:
          typeof item.lastErrorCode === 'string' && item.lastErrorCode.trim().length > 0
            ? item.lastErrorCode.trim()
            : null,
        retryCount: clampNonNegativeInt(item.retryCount),
      };
    }
  }

  const lastSuccessfulSyncAtMs = normalizeOptionalTimestamp(candidate.lastSuccessfulSyncAtMs);
  const lastReconciledAtMs = normalizeOptionalTimestamp(candidate.lastReconciledAtMs);
  const ownershipCorrupted =
    ownerPlayerId === null &&
    (candidate.ownershipCorrupted === true ||
      rawOwnerPresent ||
      rawBoundAtMs !== null ||
      hasSyncedEvidence ||
      lastSuccessfulSyncAtMs !== null ||
      lastReconciledAtMs !== null);

  return {
    ownerPlayerId,
    ownerBoundAtMs,
    ...(ownershipCorrupted ? { ownershipCorrupted: true } : {}),
    records,
    lastSuccessfulSyncAtMs,
    lastReconciledAtMs,
  };
}

export function resolvePlayGamesOwnershipStatus(
  state: GameState,
  activePlayerId: string | null,
): PlayGamesOwnershipStatus {
  const normalizedActive = normalizePlayerId(activePlayerId);
  if (!normalizedActive) {
    return 'signed_out';
  }
  const owner = normalizePlayerId(state.playGamesSync?.ownerPlayerId);
  if (!owner) {
    return state.playGamesSync?.ownershipCorrupted ? 'owner_mismatch' : 'unbound';
  }
  return owner === normalizedActive ? 'owner_match' : 'owner_mismatch';
}

/**
 * Pure ownership binding transition.
 * - Rejects empty/invalid player IDs.
 * - Never overwrites an existing different ownerPlayerId.
 * - Refuses binding if ownership metadata is corrupted (prevents silent re-binding bypass).
 * - Starts with an empty `records` map on first bind (legacy `syncedToPlayGames` booleans
 *   are NOT trusted as proof of synchronization to a newly bound account).
 */
export function bindPlayGamesSaveOwner(
  state: GameState,
  playerId: string,
  nowMs: TimestampMs,
): BindPlayGamesOwnerResult {
  const normalizedPlayer = normalizePlayerId(playerId);
  if (!normalizedPlayer) {
    return { ok: false, reason: 'invalid_player_id' };
  }

  const currentMeta = state.playGamesSync ?? createInitialPlayGamesSyncMetadata();
  const currentOwner = normalizePlayerId(currentMeta.ownerPlayerId);

  if (currentMeta.ownershipCorrupted) {
    return { ok: false, reason: 'already_bound_to_other_owner' };
  }

  if (currentOwner === normalizedPlayer) {
    return { ok: true, state, alreadyBound: true };
  }

  if (currentOwner !== null) {
    return { ok: false, reason: 'already_bound_to_other_owner' };
  }

  return {
    ok: true,
    alreadyBound: false,
    state: {
      ...state,
      playGamesSync: {
        ownerPlayerId: normalizedPlayer,
        ownerBoundAtMs: nowMs,
        records: {},
        lastSuccessfulSyncAtMs: null,
        lastReconciledAtMs: null,
      },
    },
  };
}

export function computeIncrementalStepDeltaThreshold(maxSteps: number): number {
  const safeMax = Math.max(1, Math.floor(maxSteps));
  if (safeMax <= 20) return 1;
  if (safeMax <= 100) return 5;
  if (safeMax <= 1000) return 25;
  return 100;
}

export interface ComputePendingSyncOptions {
  readonly includePermanentFailures?: boolean;
  readonly forceAllProgress?: boolean;
}

/**
 * Derives deterministic, replay-safe pending Play Games operations directly from
 * authoritative local achievement state and durable sync metadata.
 */
export function computePendingPlayGamesSyncOps(
  state: GameState,
  mappings: Readonly<Record<string, PlayGamesRemoteMappingLite>>,
  options?: ComputePendingSyncOptions,
): readonly PlayGamesPendingSyncOp[] {
  const includePermanent = Boolean(options?.includePermanentFailures);
  const forceAllProgress = Boolean(options?.forceAllProgress);
  const records = state.playGamesSync?.records ?? {};

  const standardAndCompleted: PlayGamesPendingSyncOp[] = [];
  const partialIncremental: PlayGamesPendingSyncOp[] = [];

  for (const mapping of Object.values(mappings)) {
    const remoteId = normalizePlayerId(mapping.remoteId);
    if (!remoteId) {
      continue;
    }

    const existing = records[mapping.localId];
    if (existing?.status === 'failed_permanent' && !includePermanent) {
      continue;
    }

    const progress = getAchievementProgress(state, mapping.localId);

    if (mapping.type === 'standard') {
      if (!progress.unlocked) {
        continue;
      }
      if (existing && (existing.status === 'sdk_accepted' || existing.status === 'remotely_confirmed')) {
        continue;
      }
      standardAndCompleted.push({
        localId: mapping.localId,
        remoteId,
        type: 'standard',
        targetSteps: 1,
        maxSteps: null,
        isUnlockedLocally: true,
        previousRetryCount: existing?.retryCount ?? 0,
      });
      continue;
    }

    // Incremental achievement (absolute step semantics)
    const maxSteps = mapping.maxSteps !== null && Number.isFinite(mapping.maxSteps) && mapping.maxSteps > 0
      ? Math.floor(mapping.maxSteps)
      : Math.max(1, Math.floor(progress.target));

    const clampedSteps = progress.unlocked
      ? maxSteps
      : Math.min(maxSteps, Math.max(0, Math.floor(progress.current)));

    if (clampedSteps <= 0) {
      continue;
    }

    const syncedSteps = existing?.syncedSteps ?? 0;
    if (existing?.status === 'remotely_confirmed' && clampedSteps <= syncedSteps) {
      continue;
    }
    if (clampedSteps <= syncedSteps) {
      continue;
    }

    const reachedCompletion = progress.unlocked || clampedSteps >= maxSteps;
    const delta = clampedSteps - syncedSteps;
    const threshold = computeIncrementalStepDeltaThreshold(maxSteps);

    if (!reachedCompletion && !forceAllProgress && delta < threshold) {
      continue;
    }

    const op: PlayGamesPendingSyncOp = {
      localId: mapping.localId,
      remoteId,
      type: 'incremental',
      targetSteps: clampedSteps,
      maxSteps,
      isUnlockedLocally: progress.unlocked,
      previousRetryCount: existing?.retryCount ?? 0,
    };

    if (reachedCompletion) {
      standardAndCompleted.push(op);
    } else {
      partialIncremental.push(op);
    }
  }

  standardAndCompleted.sort((a, b) => a.localId.localeCompare(b.localId));
  partialIncremental.sort((a, b) => a.localId.localeCompare(b.localId));
  return [...standardAndCompleted, ...partialIncremental];
}

/**
 * Applies a single synchronization attempt outcome monotonically without modifying
 * local unlocked achievements, counters, or gameplay rewards.
 */
export function applyPlayGamesSyncOutcome(
  state: GameState,
  localId: string,
  outcome: PlayGamesSyncOutcomeInput,
  nowMs: TimestampMs,
): GameState {
  const base = state.playGamesSync ?? createInitialPlayGamesSyncMetadata();
  const prev = base.records[localId];
  const prevSteps = prev?.syncedSteps ?? 0;
  const isSuccess = outcome.status === 'sdk_accepted' || outcome.status === 'remotely_confirmed';

  let nextRecord: PlayGamesAchievementSyncRecord;
  if (isSuccess) {
    const incomingSteps = clampNonNegativeInt(outcome.syncedSteps);
    // Preserve remotely_confirmed if already confirmed and incoming is only sdk_accepted at same/lower steps
    const status: PlayGamesSyncItemStatus =
      prev?.status === 'remotely_confirmed' &&
      outcome.status === 'sdk_accepted' &&
      incomingSteps <= prevSteps
        ? 'remotely_confirmed'
        : outcome.status;

    nextRecord = {
      status,
      syncedSteps: Math.max(prevSteps, incomingSteps),
      lastAttemptAtMs: nowMs,
      lastSyncedAtMs: nowMs,
      lastErrorCode: null,
      retryCount: 0,
    };
  } else {
    nextRecord = {
      status: outcome.status,
      syncedSteps: prevSteps,
      lastAttemptAtMs: nowMs,
      lastSyncedAtMs: prev?.lastSyncedAtMs ?? null,
      lastErrorCode: outcome.errorCode?.trim() || 'unknown_error',
      retryCount: (prev?.retryCount ?? 0) + 1,
    };
  }

  let nextState: GameState = {
    ...state,
    playGamesSync: {
      ...base,
      records: {
        ...base.records,
        [localId]: nextRecord,
      },
      lastSuccessfulSyncAtMs: isSuccess ? nowMs : base.lastSuccessfulSyncAtMs,
    },
  };

  if (isSuccess && outcome.unlocked) {
    nextState = markAchievementsSyncedToPlayGames(nextState, [localId]);
  }

  return nextState;
}

export interface ReconcileRemoteOptions {
  readonly isStale?: boolean;
}

/**
 * Reconciles remote Google Play Games achievement snapshots into local sync metadata.
 * - NEVER mutates local unlocked achievements, counters, balances, or grants rewards.
 * - When `isStale === true` (cached SDK snapshot), never promotes items to `remotely_confirmed`
 *   and never demotes existing `sdk_accepted` items.
 * - When `isStale !== true` (fresh server data), recovers unconfirmed `sdk_accepted` items
 *   that are not yet unlocked / lag behind locally so they retry safely.
 */
export function reconcileRemotePlayGamesAchievements(
  state: GameState,
  remoteItems: readonly PlayGamesRemoteAchievementLike[],
  mappings: Readonly<Record<string, PlayGamesRemoteMappingLite>>,
  nowMs: TimestampMs,
  options?: ReconcileRemoteOptions,
): GameState {
  const isStale = Boolean(options?.isStale);
  const base = state.playGamesSync ?? createInitialPlayGamesSyncMetadata();
  const byRemoteId = new Map<string, PlayGamesRemoteMappingLite>();
  for (const mapping of Object.values(mappings)) {
    const rid = normalizePlayerId(mapping.remoteId);
    if (rid) {
      byRemoteId.set(rid, mapping);
    }
  }

  const nextRecords: Record<string, PlayGamesAchievementSyncRecord> = { ...base.records };
  const unlockedLocallyAndRemotely: string[] = [];
  let recordsChanged = false;

  for (const item of remoteItems) {
    const rid = normalizePlayerId(item.remoteId);
    if (!rid) {
      continue;
    }
    const mapping = byRemoteId.get(rid);
    if (!mapping) {
      continue;
    }

    const prev = nextRecords[mapping.localId];
    const progress = getAchievementProgress(state, mapping.localId);

    if (item.unlocked) {
      const targetMax = mapping.type === 'incremental'
        ? (mapping.maxSteps ?? clampNonNegativeInt(item.totalSteps ?? 1))
        : 1;
      const nextSteps = Math.max(prev?.syncedSteps ?? 0, targetMax);
      const nextStatus: PlayGamesSyncItemStatus = isStale
        ? (prev?.status === 'remotely_confirmed' ? 'remotely_confirmed' : 'sdk_accepted')
        : 'remotely_confirmed';
      const changed =
        !prev || prev.status !== nextStatus || prev.syncedSteps !== nextSteps;

      if (changed) {
        nextRecords[mapping.localId] = {
          status: nextStatus,
          syncedSteps: nextSteps,
          lastAttemptAtMs: prev?.lastAttemptAtMs ?? nowMs,
          lastSyncedAtMs: nowMs,
          lastErrorCode: null,
          retryCount: 0,
        };
        recordsChanged = true;
      }

      if (progress.unlocked && !isStale) {
        unlockedLocallyAndRemotely.push(mapping.localId);
      }
      continue;
    }

    // Standard achievement not unlocked in fresh remote data -> recover unconfirmed sdk_accepted
    if (mapping.type === 'standard') {
      if (!isStale && prev?.status === 'sdk_accepted') {
        nextRecords[mapping.localId] = {
          ...prev,
          status: 'pending',
          syncedSteps: 0,
          lastAttemptAtMs: nowMs,
        };
        recordsChanged = true;
      }
      continue;
    }

    // Incremental achievement
    if (item.incremental && item.currentSteps !== null) {
      const remoteSteps = clampNonNegativeInt(item.currentSteps);
      const localMax = mapping.maxSteps ?? Math.max(1, Math.floor(progress.target));
      const localClamped = progress.unlocked
        ? localMax
        : Math.min(localMax, Math.max(0, Math.floor(progress.current)));

      // Fresh remote data behind an unconfirmed sdk_accepted local claim -> re-queue safely
      if (!isStale && prev?.status === 'sdk_accepted' && remoteSteps < prev.syncedSteps) {
        nextRecords[mapping.localId] = {
          ...prev,
          status: 'pending',
          syncedSteps: remoteSteps,
          lastAttemptAtMs: nowMs,
        };
        recordsChanged = true;
        continue;
      }

      if (remoteSteps <= 0) {
        continue;
      }

      const nextSteps = Math.max(prev?.syncedSteps ?? 0, remoteSteps);
      const meetsLocal = remoteSteps >= localClamped && !progress.unlocked;
      const nextStatus: PlayGamesSyncItemStatus = meetsLocal
        ? (isStale
            ? (prev?.status === 'remotely_confirmed' ? 'remotely_confirmed' : 'sdk_accepted')
            : 'remotely_confirmed')
        : (prev?.status ?? 'pending');

      const changed = !prev || prev.syncedSteps !== nextSteps || prev.status !== nextStatus;
      if (changed) {
        nextRecords[mapping.localId] = {
          status: nextStatus,
          syncedSteps: nextSteps,
          lastAttemptAtMs: prev?.lastAttemptAtMs ?? nowMs,
          lastSyncedAtMs: meetsLocal ? nowMs : (prev?.lastSyncedAtMs ?? null),
          lastErrorCode: meetsLocal ? null : (prev?.lastErrorCode ?? null),
          retryCount: meetsLocal ? 0 : (prev?.retryCount ?? 0),
        };
        recordsChanged = true;
      }
    }
  }

  let nextState: GameState = {
    ...state,
    playGamesSync: {
      ...base,
      records: recordsChanged ? nextRecords : base.records,
      lastReconciledAtMs: isStale ? base.lastReconciledAtMs : nowMs,
    },
  };

  if (unlockedLocallyAndRemotely.length > 0) {
    nextState = markAchievementsSyncedToPlayGames(nextState, unlockedLocallyAndRemotely);
  }

  return nextState;
}
