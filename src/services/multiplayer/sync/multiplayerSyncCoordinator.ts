/**
 * Centralized Multiplayer Synchronization Coordinator (Phase 2.3.5.1 — Option D: Hybrid Event-Driven).
 *
 * Design & security invariants:
 *   - ZERO authoritative state carried in broadcast events — broadcasts are pure invalidation hints.
 *   - Private channels ONLY (`cb:user:<uuid>`, `cb:company:<uuid>`) with server-verified RLS.
 *   - Single managed subscription per topic (no duplicates on remount or navigation).
 *   - Strict session-generation + userId isolation; stops and clears timers on sign-out/background/account switch.
 *   - Bounded debounce (200ms) + single-flight refresh lock + scope coalescing + stale/duplicate ts suppression.
 *   - Bounded exponential backoff (1s -> 2s -> 4s -> 8s -> 16s -> 30s) + bounded foreground-only fallback polling
 *     when Realtime is unavailable (12s on company view, 25s on hub/social; ZERO background polling).
 *   - Pure TypeScript with dependency injection for deterministic Jest testing.
 */

import type { MultiplayerSyncStatus } from '../contracts/types';

export type SyncScope = 'account' | 'social' | 'hub' | 'company' | 'business' | 'contracts';

export interface RealtimeChannelLike {
  on(
    type: 'broadcast',
    filter: { event: string },
    callback: (msg: { payload?: unknown }) => void,
  ): RealtimeChannelLike;
  subscribe(callback: (status: string, err?: unknown) => void): RealtimeChannelLike;
}

export interface RealtimeClientLike {
  realtime?: {
    setAuth?: (token?: string) => Promise<void> | void;
  };
  auth?: {
    getSession?: () => Promise<{ data?: { session?: { access_token?: string } | null } }>;
  };
  channel(topic: string, opts: { config: { private: boolean } }): RealtimeChannelLike;
  removeChannel(channel: RealtimeChannelLike): Promise<unknown> | unknown;
}

export interface SyncCoordinatorConfig {
  readonly enabled: boolean;
  readonly userId: string | null;
  readonly sessionGeneration: number;
  readonly activeCompanyId: string | null;
  readonly activeTab: 'home' | 'friends' | 'match';
  readonly isForeground: boolean;
}

export interface SyncCoordinatorDeps {
  readonly getClient: () => RealtimeClientLike | null;
  readonly onRefreshScopes: (scopes: readonly SyncScope[], activeCompanyId: string | null, seq: number) => Promise<void>;
  readonly onStatusChange: (status: MultiplayerSyncStatus) => void;
  readonly isOnline?: () => boolean;
  readonly now?: () => number;
  readonly debounceMs?: number;
  readonly companyFallbackPollMs?: number;
  readonly hubFallbackPollMs?: number;
  readonly foregroundCooldownMs?: number;
  readonly backoffScheduleMs?: readonly number[];
  readonly maxJitterMs?: number;
}

const DEFAULT_DEBOUNCE_MS = 200;
const DEFAULT_COMPANY_FALLBACK_POLL_MS = 12_000;
const DEFAULT_HUB_FALLBACK_POLL_MS = 25_000;
const DEFAULT_FOREGROUND_COOLDOWN_MS = 2_000;
const DEFAULT_BACKOFF_SCHEDULE_MS = [1_000, 2_000, 4_000, 8_000, 16_000, 30_000] as const;
const DEFAULT_MAX_JITTER_MS = 250;
const VALID_SCOPES = new Set<SyncScope>(['account', 'social', 'hub', 'company', 'business', 'contracts']);

interface ManagedChannel {
  readonly topic: string;
  readonly channel: RealtimeChannelLike;
  status: 'subscribing' | 'subscribed' | 'error' | 'closed';
  hadError: boolean;
}

function maybeUnrefTimer(timer: ReturnType<typeof setTimeout> | ReturnType<typeof setInterval>): void {
  const maybe = timer as unknown as { unref?: () => void };
  if (typeof maybe.unref === 'function') {
    maybe.unref();
  }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

export class MultiplayerSyncCoordinator {
  private readonly deps: SyncCoordinatorDeps;
  private readonly debounceMs: number;
  private readonly companyFallbackPollMs: number;
  private readonly hubFallbackPollMs: number;
  private readonly foregroundCooldownMs: number;
  private readonly backoffScheduleMs: readonly number[];
  private readonly maxJitterMs: number;

  private config: SyncCoordinatorConfig = {
    enabled: false,
    userId: null,
    sessionGeneration: 0,
    activeCompanyId: null,
    activeTab: 'home',
    isForeground: true,
  };

  private epoch = 0;
  private syncSeq = 0;
  private channels = new Map<string, ManagedChannel>();
  private lastEventTs = new Map<string, number>();
  private pendingScopes = new Set<SyncScope>();
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private fallbackTimer: ReturnType<typeof setInterval> | null = null;
  private refreshInFlight = false;
  private backoffAttempt = 0;
  private lastForegroundSyncAtMs = 0;
  private currentStatus: MultiplayerSyncStatus = 'idle';
  private hadPriorDisconnect = false;
  private activeClient: RealtimeClientLike | null = null;

  constructor(deps: SyncCoordinatorDeps) {
    this.deps = deps;
    this.debounceMs = deps.debounceMs ?? DEFAULT_DEBOUNCE_MS;
    this.companyFallbackPollMs = deps.companyFallbackPollMs ?? DEFAULT_COMPANY_FALLBACK_POLL_MS;
    this.hubFallbackPollMs = deps.hubFallbackPollMs ?? DEFAULT_HUB_FALLBACK_POLL_MS;
    this.foregroundCooldownMs = deps.foregroundCooldownMs ?? DEFAULT_FOREGROUND_COOLDOWN_MS;
    this.backoffScheduleMs = deps.backoffScheduleMs ?? DEFAULT_BACKOFF_SCHEDULE_MS;
    this.maxJitterMs = deps.maxJitterMs ?? DEFAULT_MAX_JITTER_MS;
  }

  getStatus(): MultiplayerSyncStatus {
    return this.currentStatus;
  }

  getActiveTopics(): readonly string[] {
    return Array.from(this.channels.keys()).sort();
  }

  private now(): number {
    return this.deps.now ? this.deps.now() : Date.now();
  }

  private setStatus(next: MultiplayerSyncStatus): void {
    if (this.currentStatus === next) return;
    this.currentStatus = next;
    this.deps.onStatusChange(next);
  }

  private clearTimers(): void {
    if (this.debounceTimer !== null) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.fallbackTimer !== null) {
      clearInterval(this.fallbackTimer);
      this.fallbackTimer = null;
    }
  }

  private teardownChannels(): void {
    const client = this.activeClient ?? this.deps.getClient();
    const existing = Array.from(this.channels.values());
    this.channels.clear();
    if (client) {
      for (const entry of existing) {
        try {
          void client.removeChannel(entry.channel);
        } catch {
          // Ignore teardown errors during disconnect/sign-out.
        }
      }
    }
  }

  private removeTopic(topic: string): void {
    const entry = this.channels.get(topic);
    if (!entry) return;
    this.channels.delete(topic);
    const client = this.activeClient ?? this.deps.getClient();
    if (client) {
      try {
        void client.removeChannel(entry.channel);
      } catch {
        // Ignore teardown errors.
      }
    }
  }

  private computeDesiredTopics(cfg: SyncCoordinatorConfig): string[] {
    if (!cfg.enabled || !cfg.userId || !cfg.isForeground) return [];
    const topics = [`cb:user:${cfg.userId}`];
    if (cfg.activeCompanyId) {
      topics.push(`cb:company:${cfg.activeCompanyId}`);
    }
    return topics;
  }

  private computeVisibleScopes(): SyncScope[] {
    const scopes: SyncScope[] = ['account', 'hub'];
    if (this.config.activeTab === 'friends') {
      scopes.push('social');
    } else if (this.config.activeTab === 'home' && this.config.activeCompanyId) {
      scopes.push('company', 'business', 'contracts');
    }
    return scopes;
  }

  private updateFallbackPolling(): void {
    if (this.fallbackTimer !== null) {
      clearInterval(this.fallbackTimer);
      this.fallbackTimer = null;
    }
    if (!this.config.enabled || !this.config.userId || !this.config.isForeground) return;
    if (!this.activeClient) return;
    if (this.deps.isOnline && !this.deps.isOnline()) return;

    const allSubscribed =
      this.channels.size > 0 &&
      Array.from(this.channels.values()).every((ch) => ch.status === 'subscribed');
    if (allSubscribed) return;

    const intervalMs = this.config.activeCompanyId
      ? this.companyFallbackPollMs
      : this.hubFallbackPollMs;
    const capturedEpoch = this.epoch;
    this.fallbackTimer = setInterval(() => {
      if (capturedEpoch !== this.epoch || !this.config.isForeground) return;
      if (this.deps.isOnline && !this.deps.isOnline()) {
        this.setStatus('offline');
        return;
      }
      this.enqueueScopes(this.computeVisibleScopes());
    }, intervalMs);
    maybeUnrefTimer(this.fallbackTimer);
  }

  private refreshAggregateStatus(): void {
    if (!this.config.enabled || !this.config.userId) {
      this.setStatus('idle');
      return;
    }
    if (this.deps.isOnline && !this.deps.isOnline()) {
      this.setStatus('offline');
      return;
    }
    if (!this.config.isForeground) {
      this.setStatus('idle');
      return;
    }
    if (this.refreshInFlight) {
      this.setStatus('syncing');
      return;
    }
    const entries = Array.from(this.channels.values());
    if (entries.length === 0) {
      this.setStatus('fallback');
      return;
    }
    if (entries.every((e) => e.status === 'subscribed')) {
      this.setStatus('live');
      return;
    }
    if (entries.some((e) => e.status === 'error' || e.status === 'closed')) {
      this.setStatus(this.backoffAttempt >= 2 ? 'fallback' : 'reconnecting');
      return;
    }
    this.setStatus('connecting');
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer !== null) return;
    if (!this.config.enabled || !this.config.userId || !this.config.isForeground) return;
    if (this.deps.isOnline && !this.deps.isOnline()) {
      this.setStatus('offline');
      return;
    }
    const idx = Math.min(this.backoffAttempt, this.backoffScheduleMs.length - 1);
    const base = this.backoffScheduleMs[idx] ?? 30_000;
    const jitter = this.maxJitterMs > 0 ? Math.floor((this.now() % 1000) / 1000 * this.maxJitterMs) : 0;
    this.backoffAttempt += 1;
    const capturedEpoch = this.epoch;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (capturedEpoch !== this.epoch || !this.config.isForeground || !this.config.enabled) return;
      void this.reconcileSubscriptions(true);
    }, base + jitter);
    maybeUnrefTimer(this.reconnectTimer);
  }

  private async ensureAuthToken(client: RealtimeClientLike): Promise<void> {
    if (typeof client.realtime?.setAuth !== 'function') return;
    if (typeof client.auth?.getSession !== 'function') return;
    try {
      const res = await client.auth.getSession();
      const token = res?.data?.session?.access_token;
      if (token) {
        await client.realtime.setAuth(token);
      }
    } catch {
      // Fall back to existing client auth state; server RLS remains authoritative.
    }
  }

  async updateAccessToken(token: string | null | undefined): Promise<void> {
    if (!token) return;
    const client = this.activeClient ?? this.deps.getClient();
    if (typeof client?.realtime?.setAuth !== 'function') return;
    try {
      await client.realtime.setAuth(token);
    } catch {
      // Non-fatal; reconnect path will refresh auth.
    }
  }

  private subscribeTopic(client: RealtimeClientLike, topic: string, capturedEpoch: number): void {
    if (this.channels.has(topic)) return;
    const channel = client.channel(topic, { config: { private: true } });
    const entry: ManagedChannel = {
      topic,
      channel,
      status: 'subscribing',
      hadError: false,
    };
    this.channels.set(topic, entry);

    channel
      .on('broadcast', { event: 'invalidate' }, (msg) => {
        if (capturedEpoch !== this.epoch) return;
        this.handleBroadcastPayload(topic, msg?.payload);
      })
      .subscribe((status) => {
        if (capturedEpoch !== this.epoch) return;
        const current = this.channels.get(topic);
        if (!current || current.channel !== channel) return;

        if (status === 'SUBSCRIBED') {
          const recovering = current.hadError || this.hadPriorDisconnect;
          current.status = 'subscribed';
          current.hadError = false;
          this.backoffAttempt = 0;
          if (this.reconnectTimer !== null) {
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = null;
          }
          const allReady = Array.from(this.channels.values()).every((c) => c.status === 'subscribed');
          if (allReady) {
            this.hadPriorDisconnect = false;
          }
          this.updateFallbackPolling();
          this.refreshAggregateStatus();
          if (recovering) {
            this.enqueueScopes(this.computeVisibleScopes());
          }
          return;
        }

        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          current.status = status === 'CLOSED' ? 'closed' : 'error';
          current.hadError = true;
          this.hadPriorDisconnect = true;
          this.updateFallbackPolling();
          this.refreshAggregateStatus();
          this.scheduleReconnect();
        }
      });
  }

  private async reconcileSubscriptions(forceRetryErrored = false): Promise<void> {
    const capturedEpoch = this.epoch;
    const desired = this.computeDesiredTopics(this.config);
    if (desired.length === 0) {
      this.teardownChannels();
      this.updateFallbackPolling();
      this.refreshAggregateStatus();
      return;
    }

    const client = this.deps.getClient();
    if (!client) {
      this.teardownChannels();
      this.updateFallbackPolling();
      this.refreshAggregateStatus();
      return;
    }
    this.activeClient = client;

    // Remove topics no longer desired or errored topics being retried
    const desiredSet = new Set(desired);
    for (const [topic, entry] of Array.from(this.channels.entries())) {
      if (!desiredSet.has(topic) || (forceRetryErrored && entry.status !== 'subscribed')) {
        this.removeTopic(topic);
      }
    }

    await this.ensureAuthToken(client);
    if (capturedEpoch !== this.epoch) return;

    for (const topic of desired) {
      if (!this.channels.has(topic)) {
        this.subscribeTopic(client, topic, capturedEpoch);
      }
    }

    this.updateFallbackPolling();
    this.refreshAggregateStatus();
  }

  handleBroadcastPayload(topic: string, rawPayload: unknown): boolean {
    if (!isRecord(rawPayload)) return false;
    const scope = rawPayload.scope;
    if (typeof scope !== 'string' || !VALID_SCOPES.has(scope as SyncScope)) return false;
    const typedScope = scope as SyncScope;

    // Ignore events for companies that are no longer active in this view
    const payloadCompanyId = typeof rawPayload.company_id === 'string' ? rawPayload.company_id : null;
    if (
      topic.startsWith('cb:company:') &&
      this.config.activeCompanyId &&
      payloadCompanyId &&
      payloadCompanyId !== this.config.activeCompanyId
    ) {
      return false;
    }

    const ts = typeof rawPayload.ts === 'number' && Number.isFinite(rawPayload.ts) ? rawPayload.ts : null;
    if (ts !== null) {
      const dedupKey = `${topic}|${typedScope}`;
      const prevTs = this.lastEventTs.get(dedupKey);
      if (prevTs !== undefined && ts <= prevTs) {
        return false;
      }
      this.lastEventTs.set(dedupKey, ts);
    }

    // Also pull business/contracts when company status transitions affect dashboard views
    const scopesToRefresh: SyncScope[] = [typedScope];
    if (typedScope === 'company' && rawPayload.event === 'activation_consent') {
      scopesToRefresh.push('business');
    } else if (typedScope === 'company' && rawPayload.event === 'company_updated') {
      scopesToRefresh.push('business');
    }
    this.enqueueScopes(scopesToRefresh);
    return true;
  }

  enqueueScopes(scopes: readonly SyncScope[]): void {
    if (!this.config.enabled || !this.config.userId || !this.config.isForeground) return;
    for (const s of scopes) this.pendingScopes.add(s);
    if (this.pendingScopes.size === 0) return;

    if (this.debounceTimer !== null) {
      clearTimeout(this.debounceTimer);
    }
    const capturedEpoch = this.epoch;
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      if (capturedEpoch !== this.epoch) return;
      void this.flushPendingScopes();
    }, this.debounceMs);
  }

  private async flushPendingScopes(): Promise<void> {
    if (this.refreshInFlight || this.pendingScopes.size === 0) return;
    if (!this.config.enabled || !this.config.userId || !this.config.isForeground) {
      this.pendingScopes.clear();
      return;
    }

    const batch = Array.from(this.pendingScopes);
    this.pendingScopes.clear();
    const capturedEpoch = this.epoch;
    const seq = ++this.syncSeq;
    const companyId = this.config.activeCompanyId;
    this.refreshInFlight = true;
    this.setStatus('syncing');

    try {
      await this.deps.onRefreshScopes(batch, companyId, seq);
    } catch {
      // Errors are handled by store actions; coordinator must never throw unhandled rejections.
    } finally {
      if (capturedEpoch === this.epoch) {
        this.refreshInFlight = false;
        this.refreshAggregateStatus();
        if (this.pendingScopes.size > 0) {
          this.enqueueScopes([]);
        }
      }
    }
  }

  configure(next: SyncCoordinatorConfig): void {
    const accountChanged =
      next.userId !== this.config.userId ||
      next.sessionGeneration !== this.config.sessionGeneration ||
      next.enabled !== this.config.enabled;

    if (accountChanged) {
      this.stop();
      this.config = { ...next };
      if (next.enabled && next.userId && next.isForeground) {
        void this.reconcileSubscriptions(false);
      }
      return;
    }

    const wasForeground = this.config.isForeground;
    const prevCompanyId = this.config.activeCompanyId;
    this.config = { ...next };

    if (!next.isForeground) {
      this.clearTimers();
      this.teardownChannels();
      this.pendingScopes.clear();
      this.setStatus('idle');
      return;
    }

    if (!wasForeground && next.isForeground) {
      this.handleForegroundReturn();
      return;
    }

    if (prevCompanyId !== next.activeCompanyId) {
      void this.reconcileSubscriptions(false);
    } else {
      this.updateFallbackPolling();
    }
  }

  handleForegroundReturn(): void {
    if (!this.config.enabled || !this.config.userId || !this.config.isForeground) return;
    void this.reconcileSubscriptions(true);
    const now = this.now();
    if (now - this.lastForegroundSyncAtMs >= this.foregroundCooldownMs) {
      this.lastForegroundSyncAtMs = now;
      this.enqueueScopes(this.computeVisibleScopes());
    }
  }

  forceResync(): void {
    if (!this.config.enabled || !this.config.userId || !this.config.isForeground) return;
    void this.reconcileSubscriptions(true);
    this.enqueueScopes(this.computeVisibleScopes());
  }

  notifyLocalMutation(_scopes: readonly SyncScope[]): void {
    // Keep `lastEventTs` strictly in the server clock domain to avoid client/server clock skew drops.
    this.lastForegroundSyncAtMs = Math.max(this.lastForegroundSyncAtMs, this.now());
  }

  stop(): void {
    this.epoch += 1;
    this.clearTimers();
    this.teardownChannels();
    this.pendingScopes.clear();
    this.lastEventTs.clear();
    this.refreshInFlight = false;
    this.backoffAttempt = 0;
    this.hadPriorDisconnect = false;
    this.activeClient = null;
    this.lastForegroundSyncAtMs = 0;
    this.setStatus('idle');
  }
}
