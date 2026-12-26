import { PLAY_GAMES_ACHIEVEMENT_MAP } from '@/config/playGamesAchievementMap';
import {
  applyPlayGamesSyncOutcome,
  computePendingPlayGamesSyncOps,
  reconcileRemotePlayGamesAchievements,
  resolvePlayGamesOwnershipStatus,
  type GameState,
  type PlayGamesRemoteMappingLite,
} from '@/engine';
import {
  playGamesService,
  type PlayGamesErrorCode,
  type PlayGamesService,
} from '@/services/playGames';
import {
  getPlayGamesAuthSessionGeneration,
  usePlayGamesAuthStore,
} from '@/stores/usePlayGamesAuthStore';
import { useGameStore } from '@/stores/useGameStore';
import {
  registerPlayGamesSyncTrigger,
  usePlayGamesSyncStore,
  type PlayGamesSyncTriggerReason,
  type PlayGamesSyncUiState,
} from '@/stores/usePlayGamesSyncStore';

export const SYNC_MAX_OPS_PER_BATCH = 10;
export const SYNC_BATCH_CONTINUATION_MS = 1_500;
export const SYNC_UNLOCK_DEBOUNCE_MS = 800;
export const SYNC_INCREMENTAL_DEBOUNCE_MS = 15_000;
export const SYNC_RECONCILE_MIN_INTERVAL_MS = 10 * 60 * 1000;
export const SYNC_BASE_BACKOFF_MS = 5_000;
export const SYNC_MAX_BACKOFF_MS = 300_000;

export type PlayGamesErrorClass = 'auth' | 'permanent' | 'transient';

export function classifyPlayGamesSyncError(code: PlayGamesErrorCode): PlayGamesErrorClass {
  if (code === 'not_signed_in' || code === 'cancelled' || code === 'account_mismatch') {
    return 'auth';
  }
  if (
    code === 'invalid_achievement_id' ||
    code === 'not_configured' ||
    code === 'unsupported_platform' ||
    code === 'native_module_missing'
  ) {
    return 'permanent';
  }
  return 'transient';
}

export function computeRetryBackoffMs(
  retryCount: number,
  jitterFn: (attempt: number) => number = (attempt) => ((attempt * 37) % 21) / 100,
): number {
  const safeAttempt = Math.max(0, Math.floor(retryCount));
  const exp = Math.min(SYNC_MAX_BACKOFF_MS, SYNC_BASE_BACKOFF_MS * Math.pow(2, safeAttempt));
  const rawJitter = jitterFn(safeAttempt);
  const boundedJitter = Number.isFinite(rawJitter) ? Math.min(0.2, Math.max(0, rawJitter)) : 0;
  return Math.min(SYNC_MAX_BACKOFF_MS, Math.round(exp * (1 + boundedJitter)));
}

export interface SyncAuthSnapshot {
  readonly available: boolean;
  readonly signedIn: boolean;
  readonly playerId: string | null;
  readonly sessionGeneration: number;
}

export interface PlayGamesSyncCoordinatorDeps {
  readonly getService: () => PlayGamesService;
  readonly getMappings: () => Readonly<Record<string, PlayGamesRemoteMappingLite>>;
  readonly getGameState: () => GameState;
  readonly getStateGeneration: () => number;
  readonly getAuthSnapshot: () => SyncAuthSnapshot;
  readonly applyGameStateUpdate: (updater: (state: GameState) => GameState) => Promise<void>;
  readonly bindSaveOwner: (
    playerId: string,
  ) => Promise<{ readonly ok: boolean; readonly reason?: string }>;
  readonly flushSave: () => Promise<void>;
  readonly setSyncUi: (
    partial: Partial<{
      readonly syncState: PlayGamesSyncUiState;
      readonly pendingCount: number;
      readonly lastErrorCode: PlayGamesErrorCode | null;
      readonly nextRetryAtMs: number | null;
      readonly bindingInProgress: boolean;
      readonly openingUi: boolean;
      readonly userDeclinedBindThisSession: boolean;
    }>,
  ) => void;
  readonly getSyncUi: () => {
    readonly nextRetryAtMs: number | null;
    readonly syncState: PlayGamesSyncUiState;
  };
  readonly nowMs: () => number;
  readonly onAccountMismatch?: () => void;
  readonly jitterFn?: (attempt: number) => number;
  readonly scheduleTimer?: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  readonly clearScheduledTimer?: (handle: ReturnType<typeof setTimeout>) => void;
}

export interface SyncRunSummary {
  readonly executed: boolean;
  readonly reason: PlayGamesSyncTriggerReason;
  readonly state: PlayGamesSyncUiState;
  readonly attempted: number;
  readonly succeeded: number;
  readonly failedTransient: number;
  readonly failedPermanent: number;
  readonly pendingRemaining: number;
}

export class PlayGamesSyncCoordinator {
  private readonly deps: PlayGamesSyncCoordinatorDeps;
  private inFlight: Promise<SyncRunSummary> | null = null;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private continuationTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingScheduledReason: PlayGamesSyncTriggerReason | null = null;
  private pendingFollowUpReason: PlayGamesSyncTriggerReason | null = null;
  private consecutiveTransientFailures = 0;

  constructor(deps: PlayGamesSyncCoordinatorDeps) {
    this.deps = deps;
  }

  private schedule(fn: () => void, ms: number): ReturnType<typeof setTimeout> {
    return this.deps.scheduleTimer ? this.deps.scheduleTimer(fn, ms) : setTimeout(fn, ms);
  }

  private clearTimer(handle: ReturnType<typeof setTimeout>): void {
    if (this.deps.clearScheduledTimer) {
      this.deps.clearScheduledTimer(handle);
    } else {
      clearTimeout(handle);
    }
  }

  private clearRetryTimer(): void {
    if (this.retryTimer !== null) {
      this.clearTimer(this.retryTimer);
      this.retryTimer = null;
    }
  }

  private clearContinuationTimer(): void {
    if (this.continuationTimer !== null) {
      this.clearTimer(this.continuationTimer);
      this.continuationTimer = null;
    }
  }

  dispose(): void {
    if (this.debounceTimer !== null) {
      this.clearTimer(this.debounceTimer);
      this.debounceTimer = null;
    }
    this.clearRetryTimer();
    this.clearContinuationTimer();
    this.pendingScheduledReason = null;
    this.pendingFollowUpReason = null;
  }

  requestSync(reason: PlayGamesSyncTriggerReason): void {
    if (reason === 'progress' || reason === 'unlock') {
      const delayMs =
        reason === 'unlock' ? SYNC_UNLOCK_DEBOUNCE_MS : SYNC_INCREMENTAL_DEBOUNCE_MS;

      // Upgrade a pending 'progress' debounce to faster 'unlock' if an unlock arrives
      if (this.debounceTimer !== null) {
        if (this.pendingScheduledReason === 'progress' && reason === 'unlock') {
          this.clearTimer(this.debounceTimer);
          this.debounceTimer = null;
        } else {
          return;
        }
      }

      this.pendingScheduledReason = reason;
      this.debounceTimer = this.schedule(() => {
        const firedReason = this.pendingScheduledReason ?? reason;
        this.debounceTimer = null;
        this.pendingScheduledReason = null;
        void this.runSyncNow(firedReason);
      }, delayMs);
      return;
    }

    if (this.debounceTimer !== null) {
      this.clearTimer(this.debounceTimer);
      this.debounceTimer = null;
      this.pendingScheduledReason = null;
    }

    void this.runSyncNow(reason);
  }

  async handleAuthOrResume(reason: 'auth' | 'resume' = 'resume'): Promise<SyncRunSummary> {
    return this.runSyncNow(reason);
  }

  async confirmBindCurrentAccount(): Promise<{ readonly ok: boolean; readonly reason?: string }> {
    const auth = this.deps.getAuthSnapshot();
    if (!auth.available || !auth.signedIn || !auth.playerId) {
      return { ok: false, reason: 'not_signed_in' };
    }

    this.deps.setSyncUi({ bindingInProgress: true, lastErrorCode: null });
    try {
      const bindResult = await this.deps.bindSaveOwner(auth.playerId);
      if (!bindResult.ok) {
        this.deps.setSyncUi({
          bindingInProgress: false,
          syncState:
            bindResult.reason === 'already_bound_to_other_owner'
              ? 'paused_mismatch'
              : 'idle',
        });
        return bindResult;
      }

      this.deps.setSyncUi({
        bindingInProgress: false,
        userDeclinedBindThisSession: false,
        nextRetryAtMs: null,
      });
      this.consecutiveTransientFailures = 0;
      await this.runSyncNow('bind');
      return { ok: true };
    } catch {
      this.deps.setSyncUi({ bindingInProgress: false, lastErrorCode: 'unknown_error' });
      return { ok: false, reason: 'unknown_error' };
    }
  }

  declineBindForSession(): void {
    this.deps.setSyncUi({
      userDeclinedBindThisSession: true,
      syncState: 'paused_unbound',
    });
  }

  async openNativeAchievementsUI(): Promise<{
    readonly ok: boolean;
    readonly code?: PlayGamesErrorCode;
  }> {
    const auth = this.deps.getAuthSnapshot();
    if (!auth.available) {
      return { ok: false, code: 'not_configured' };
    }
    if (!auth.signedIn) {
      return { ok: false, code: 'not_signed_in' };
    }

    this.deps.setSyncUi({ openingUi: true });
    try {
      const res = await this.deps.getService().showAchievementsUIDetailed();
      if (!res.ok) {
        if (res.code === 'cancelled') {
          return { ok: true };
        }
        return { ok: false, code: res.code };
      }
      return { ok: true };
    } finally {
      this.deps.setSyncUi({ openingUi: false });
    }
  }

  refreshUiStatusOnly(): void {
    const auth = this.deps.getAuthSnapshot();
    const state = this.deps.getGameState();
    const mappings = this.deps.getMappings();
    const pendingOps = computePendingPlayGamesSyncOps(state, mappings, {
      forceAllProgress: true,
    });

    if (!auth.available) {
      this.deps.setSyncUi({ syncState: 'unavailable', pendingCount: pendingOps.length });
      return;
    }
    if (!auth.signedIn || !auth.playerId) {
      this.deps.setSyncUi({ syncState: 'idle', pendingCount: pendingOps.length });
      return;
    }

    const ownership = resolvePlayGamesOwnershipStatus(state, auth.playerId);
    if (ownership === 'unbound') {
      this.deps.setSyncUi({ syncState: 'paused_unbound', pendingCount: pendingOps.length });
      return;
    }
    if (ownership === 'owner_mismatch') {
      this.deps.setSyncUi({ syncState: 'paused_mismatch', pendingCount: pendingOps.length });
      return;
    }

    const hasPermanentError = Object.values(state.playGamesSync?.records ?? {}).some(
      (r) => r.status === 'failed_permanent',
    );
    const nextUiState: PlayGamesSyncUiState =
      pendingOps.length > 0
        ? 'pending'
        : hasPermanentError
          ? 'error_permanent'
          : 'synced';
    this.deps.setSyncUi({ syncState: nextUiState, pendingCount: pendingOps.length });
  }

  async runSyncNow(reason: PlayGamesSyncTriggerReason): Promise<SyncRunSummary> {
    if (reason === 'manual' || reason === 'bind' || reason === 'resume') {
      this.clearRetryTimer();
      this.clearContinuationTimer();
    }

    if (this.inFlight) {
      if (reason === 'manual' || reason === 'bind' || reason === 'unlock') {
        this.pendingFollowUpReason = reason;
      }
      return this.inFlight;
    }

    const execution = this.executeSinglePass(reason).finally(() => {
      if (this.inFlight === execution) {
        this.inFlight = null;
      }
      const followUp = this.pendingFollowUpReason;
      this.pendingFollowUpReason = null;
      if (followUp) {
        void this.runSyncNow(followUp);
      }
    });

    this.inFlight = execution;
    return execution;
  }

  private async executeSinglePass(reason: PlayGamesSyncTriggerReason): Promise<SyncRunSummary> {
    const nowMs = this.deps.nowMs();
    const mappings = this.deps.getMappings();
    const initialAuth = this.deps.getAuthSnapshot();
    const initialState = this.deps.getGameState();

    const makeSkipped = (state: PlayGamesSyncUiState, pendingRemaining: number): SyncRunSummary => ({
      executed: false,
      reason,
      state,
      attempted: 0,
      succeeded: 0,
      failedTransient: 0,
      failedPermanent: 0,
      pendingRemaining,
    });

    const initialPending = computePendingPlayGamesSyncOps(initialState, mappings, {
      forceAllProgress: true,
    });

    if (!initialAuth.available) {
      this.deps.setSyncUi({ syncState: 'unavailable', pendingCount: initialPending.length });
      return makeSkipped('unavailable', initialPending.length);
    }

    if (!initialAuth.signedIn || !initialAuth.playerId) {
      this.deps.setSyncUi({ syncState: 'idle', pendingCount: initialPending.length });
      return makeSkipped('idle', initialPending.length);
    }

    const expectedPlayerId = initialAuth.playerId;
    const expectedAuthGen = initialAuth.sessionGeneration;
    const expectedStateGen = this.deps.getStateGeneration();

    const ownership = resolvePlayGamesOwnershipStatus(initialState, expectedPlayerId);
    if (ownership === 'unbound') {
      this.deps.setSyncUi({
        syncState: 'paused_unbound',
        pendingCount: initialPending.length,
        lastErrorCode: null,
      });
      return makeSkipped('paused_unbound', initialPending.length);
    }

    if (ownership === 'owner_mismatch') {
      this.deps.setSyncUi({
        syncState: 'paused_mismatch',
        pendingCount: initialPending.length,
        lastErrorCode: null,
      });
      return makeSkipped('paused_mismatch', initialPending.length);
    }

    const uiBefore = this.deps.getSyncUi();
    if (
      reason !== 'manual' &&
      reason !== 'bind' &&
      uiBefore.nextRetryAtMs !== null &&
      nowMs < uiBefore.nextRetryAtMs
    ) {
      this.deps.setSyncUi({
        syncState: uiBefore.syncState === 'error_transient' ? 'error_transient' : 'pending',
        pendingCount: initialPending.length,
      });
      return makeSkipped(
        uiBefore.syncState === 'error_transient' ? 'error_transient' : 'pending',
        initialPending.length,
      );
    }

    const isStillAuthorized = (): boolean => {
      const currentAuth = this.deps.getAuthSnapshot();
      if (
        !currentAuth.available ||
        !currentAuth.signedIn ||
        currentAuth.playerId !== expectedPlayerId ||
        currentAuth.sessionGeneration !== expectedAuthGen
      ) {
        return false;
      }
      if (this.deps.getStateGeneration() !== expectedStateGen) {
        return false;
      }
      const currentOwnership = resolvePlayGamesOwnershipStatus(
        this.deps.getGameState(),
        currentAuth.playerId,
      );
      return currentOwnership === 'owner_match';
    };

    const service = this.deps.getService();
    this.deps.setSyncUi({
      syncState: 'syncing',
      pendingCount: initialPending.length,
      lastErrorCode: null,
    });

    // Optional bounded remote reconciliation (at most once per 10 min unless manual/bind)
    const lastReconciledAtMs = initialState.playGamesSync?.lastReconciledAtMs ?? null;
    const shouldReconcile =
      reason === 'manual' ||
      reason === 'bind' ||
      lastReconciledAtMs === null ||
      nowMs - lastReconciledAtMs >= SYNC_RECONCILE_MIN_INTERVAL_MS;

    if (shouldReconcile && isStillAuthorized()) {
      const loadRes = await service.loadAchievementsDetailed(
        reason === 'manual',
        expectedPlayerId,
      );
      if (!isStillAuthorized()) {
        return makeSkipped('paused_mismatch', initialPending.length);
      }
      if (loadRes.ok) {
        const reconcileTs = this.deps.nowMs();
        await this.deps.applyGameStateUpdate((s) =>
          reconcileRemotePlayGamesAchievements(s, loadRes.data.items, mappings, reconcileTs, {
            isStale: loadRes.data.isStale,
          }),
        );
      } else if (loadRes.code === 'account_mismatch') {
        this.deps.onAccountMismatch?.();
        return makeSkipped('paused_mismatch', initialPending.length);
      }
    }

    if (!isStillAuthorized()) {
      return makeSkipped('paused_mismatch', initialPending.length);
    }

    const forceAllProgress = reason === 'manual' || reason === 'bind' || reason === 'resume';
    const ops = computePendingPlayGamesSyncOps(this.deps.getGameState(), mappings, {
      includePermanentFailures: reason === 'manual',
      forceAllProgress,
    });

    if (ops.length === 0) {
      this.consecutiveTransientFailures = 0;
      const hasPermanent = Object.values(this.deps.getGameState().playGamesSync?.records ?? {}).some(
        (r) => r.status === 'failed_permanent',
      );
      const finalState: PlayGamesSyncUiState = hasPermanent ? 'error_permanent' : 'synced';
      this.deps.setSyncUi({
        syncState: finalState,
        pendingCount: 0,
        nextRetryAtMs: null,
      });
      return {
        executed: true,
        reason,
        state: finalState,
        attempted: 0,
        succeeded: 0,
        failedTransient: 0,
        failedPermanent: 0,
        pendingRemaining: 0,
      };
    }

    const batch = ops.slice(0, SYNC_MAX_OPS_PER_BATCH);
    let attempted = 0;
    let succeeded = 0;
    let failedTransient = 0;
    let failedPermanent = 0;
    let lastErrorCode: PlayGamesErrorCode | null = null;
    let stoppedByAuthOrMismatch = false;
    let stoppedByTransient = false;

    for (const op of batch) {
      if (!isStillAuthorized()) {
        stoppedByAuthOrMismatch = true;
        break;
      }

      attempted += 1;
      if (op.type === 'standard') {
        const res = await service.unlockAchievementDetailed(op.remoteId, expectedPlayerId);
        if (!isStillAuthorized()) {
          stoppedByAuthOrMismatch = true;
          break;
        }

        const ts = this.deps.nowMs();
        if (res.ok) {
          succeeded += 1;
          await this.deps.applyGameStateUpdate((s) =>
            applyPlayGamesSyncOutcome(
              s,
              op.localId,
              {
                status: res.data.deliveryState,
                syncedSteps: 1,
                unlocked: true,
              },
              ts,
            ),
          );
          continue;
        }

        const errClass = classifyPlayGamesSyncError(res.code);
        lastErrorCode = res.code;
        if (errClass === 'auth') {
          stoppedByAuthOrMismatch = true;
          break;
        }
        if (errClass === 'permanent') {
          failedPermanent += 1;
          await this.deps.applyGameStateUpdate((s) =>
            applyPlayGamesSyncOutcome(
              s,
              op.localId,
              { status: 'failed_permanent', errorCode: res.code },
              ts,
            ),
          );
          continue;
        }

        failedTransient += 1;
        await this.deps.applyGameStateUpdate((s) =>
          applyPlayGamesSyncOutcome(
            s,
            op.localId,
            { status: 'failed_transient', errorCode: res.code },
            ts,
          ),
        );
        stoppedByTransient = true;
        break;
      }

      // Incremental achievement: absolute steps submission
      const res = await service.setAchievementStepsDetailed(
        op.remoteId,
        op.targetSteps,
        expectedPlayerId,
      );
      if (!isStillAuthorized()) {
        stoppedByAuthOrMismatch = true;
        break;
      }

      const ts = this.deps.nowMs();
      if (res.ok) {
        succeeded += 1;
        await this.deps.applyGameStateUpdate((s) =>
          applyPlayGamesSyncOutcome(
            s,
            op.localId,
            {
              status: res.data.deliveryState,
              syncedSteps: res.data.steps,
              unlocked: res.data.unlocked || op.isUnlockedLocally,
            },
            ts,
          ),
        );
        continue;
      }

      const errClass = classifyPlayGamesSyncError(res.code);
      lastErrorCode = res.code;
      if (errClass === 'auth') {
        stoppedByAuthOrMismatch = true;
        break;
      }
      if (errClass === 'permanent') {
        failedPermanent += 1;
        await this.deps.applyGameStateUpdate((s) =>
          applyPlayGamesSyncOutcome(
            s,
            op.localId,
            { status: 'failed_permanent', errorCode: res.code },
            ts,
          ),
        );
        continue;
      }

      failedTransient += 1;
      await this.deps.applyGameStateUpdate((s) =>
        applyPlayGamesSyncOutcome(
          s,
          op.localId,
          { status: 'failed_transient', errorCode: res.code },
          ts,
        ),
      );
      stoppedByTransient = true;
      break;
    }

    if (attempted > 0) {
      await this.deps.flushSave();
    }

    const remainingOps = computePendingPlayGamesSyncOps(this.deps.getGameState(), mappings, {
      forceAllProgress: true,
    });

    if (stoppedByAuthOrMismatch) {
      this.clearContinuationTimer();
      this.clearRetryTimer();
      if (lastErrorCode === 'account_mismatch') {
        this.deps.onAccountMismatch?.();
      }
      const currentAuth = this.deps.getAuthSnapshot();
      const postOwnership = resolvePlayGamesOwnershipStatus(
        this.deps.getGameState(),
        currentAuth.playerId,
      );
      const nextState: PlayGamesSyncUiState =
        postOwnership === 'owner_mismatch' || lastErrorCode === 'account_mismatch'
          ? 'paused_mismatch'
          : postOwnership === 'unbound'
            ? 'paused_unbound'
            : 'idle';
      this.deps.setSyncUi({
        syncState: nextState,
        pendingCount: remainingOps.length,
        lastErrorCode,
      });
      return {
        executed: true,
        reason,
        state: nextState,
        attempted,
        succeeded,
        failedTransient,
        failedPermanent,
        pendingRemaining: remainingOps.length,
      };
    }

    if (stoppedByTransient) {
      this.clearContinuationTimer();
      const backoffMs = computeRetryBackoffMs(
        this.consecutiveTransientFailures,
        this.deps.jitterFn,
      );
      this.consecutiveTransientFailures += 1;
      const retryAt = this.deps.nowMs() + backoffMs;
      this.deps.setSyncUi({
        syncState: 'error_transient',
        pendingCount: remainingOps.length,
        lastErrorCode,
        nextRetryAtMs: retryAt,
      });
      this.clearRetryTimer();
      this.retryTimer = this.schedule(() => {
        this.retryTimer = null;
        void this.runSyncNow('resume');
      }, backoffMs);
      return {
        executed: true,
        reason,
        state: 'error_transient',
        attempted,
        succeeded,
        failedTransient,
        failedPermanent,
        pendingRemaining: remainingOps.length,
      };
    }

    this.consecutiveTransientFailures = 0;
    this.clearRetryTimer();
    const hasPermanent =
      failedPermanent > 0 ||
      Object.values(this.deps.getGameState().playGamesSync?.records ?? {}).some(
        (r) => r.status === 'failed_permanent',
      );
    const finalState: PlayGamesSyncUiState =
      remainingOps.length > 0
        ? 'pending'
        : hasPermanent
          ? 'error_permanent'
          : 'synced';

    this.deps.setSyncUi({
      syncState: finalState,
      pendingCount: remainingOps.length,
      lastErrorCode: hasPermanent ? lastErrorCode : null,
      nextRetryAtMs: null,
    });

    if (remainingOps.length > 0 && succeeded > 0) {
      this.clearContinuationTimer();
      this.continuationTimer = this.schedule(() => {
        this.continuationTimer = null;
        void this.runSyncNow('resume');
      }, SYNC_BATCH_CONTINUATION_MS);
    }

    return {
      executed: true,
      reason,
      state: finalState,
      attempted,
      succeeded,
      failedTransient,
      failedPermanent,
      pendingRemaining: remainingOps.length,
    };
  }
}

export const playGamesSyncCoordinator = new PlayGamesSyncCoordinator({
  getService: () => playGamesService,
  getMappings: () => PLAY_GAMES_ACHIEVEMENT_MAP,
  getGameState: () => useGameStore.getState().gameState,
  getStateGeneration: () => useGameStore.getState().getStateGeneration(),
  getAuthSnapshot: () => {
    const auth = usePlayGamesAuthStore.getState();
    return {
      available: auth.available,
      signedIn: auth.signedIn,
      playerId: auth.playerId,
      sessionGeneration: getPlayGamesAuthSessionGeneration(),
    };
  },
  applyGameStateUpdate: (updater) => useGameStore.getState().applyPlayGamesSyncUpdate(updater),
  bindSaveOwner: (playerId) => useGameStore.getState().bindPlayGamesOwner(playerId),
  flushSave: () => useGameStore.getState().flushSave(true),
  setSyncUi: (partial) => usePlayGamesSyncStore.getState().setSnapshot(partial),
  getSyncUi: () => {
    const s = usePlayGamesSyncStore.getState();
    return { nextRetryAtMs: s.nextRetryAtMs, syncState: s.syncState };
  },
  nowMs: () => Date.now(),
  onAccountMismatch: () => {
    void usePlayGamesAuthStore.getState().checkSignInStatus();
  },
});

registerPlayGamesSyncTrigger((reason) => {
  playGamesSyncCoordinator.requestSync(reason);
});
