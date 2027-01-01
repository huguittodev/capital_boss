import { setMultiplayerApiForTests, useMultiplayerStore } from '@/stores/useMultiplayerStore';

import type { MultiplayerApi } from '@/services/multiplayer/api/multiplayerApi';
import type { MultiplayerSyncStatus } from '@/services/multiplayer/contracts/types';
import {
  MultiplayerSyncCoordinator,
  type RealtimeChannelLike,
  type RealtimeClientLike,
  type SyncScope,
} from '@/services/multiplayer/sync/multiplayerSyncCoordinator';

interface FakeChannel extends RealtimeChannelLike {
  readonly topic: string;
  readonly isPrivate: boolean;
  emitBroadcast: (payload: unknown) => void;
  emitStatus: (status: string) => void;
}

function createFakeRealtimeClient() {
  const channels: FakeChannel[] = [];
  const removedTopics: string[] = [];
  const setAuthCalls: string[] = [];

  const client: RealtimeClientLike = {
    realtime: {
      setAuth: async (token?: string) => {
        if (token) setAuthCalls.push(token);
      },
    },
    auth: {
      getSession: async () => ({ data: { session: { access_token: 'tok-valid-1' } } }),
    },
    channel(topic: string, opts: { config: { private: boolean } }) {
      let broadcastCb: ((msg: { payload?: unknown }) => void) | null = null;
      let statusCb: ((status: string) => void) | null = null;
      const ch: FakeChannel = {
        topic,
        isPrivate: opts.config.private,
        on(_type, _filter, cb) {
          broadcastCb = cb;
          return ch;
        },
        subscribe(cb) {
          statusCb = cb;
          return ch;
        },
        emitBroadcast(payload: unknown) {
          broadcastCb?.({ payload });
        },
        emitStatus(status: string) {
          statusCb?.(status);
        },
      };
      channels.push(ch);
      return ch;
    },
    removeChannel(channel: RealtimeChannelLike) {
      const fc = channel as FakeChannel;
      removedTopics.push(fc.topic);
      return Promise.resolve('ok');
    },
  };

  return { client, channels, removedTopics, setAuthCalls };
}

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

describe('Phase 2.3.5.1 — MultiplayerSyncCoordinator', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2027-01-01T12:00:00Z'));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('subscribes to private user + active company channels without duplicates on remount', async () => {
    const fake = createFakeRealtimeClient();
    const statuses: MultiplayerSyncStatus[] = [];
    const refreshes: Array<{ scopes: readonly SyncScope[]; cid: string | null }> = [];

    const coord = new MultiplayerSyncCoordinator({
      getClient: () => fake.client,
      onStatusChange: (s) => statuses.push(s),
      onRefreshScopes: async (scopes, cid) => {
        refreshes.push({ scopes, cid });
      },
    });

    const cfg = {
      enabled: true,
      userId: '11111111-1111-4111-8111-111111111111',
      sessionGeneration: 1,
      activeCompanyId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      activeTab: 'home' as const,
      isForeground: true,
    };

    coord.configure(cfg);
    await flushMicrotasks();
    expect(coord.getActiveTopics()).toEqual([
      'cb:company:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      'cb:user:11111111-1111-4111-8111-111111111111',
    ]);
    expect(fake.channels.every((c) => c.isPrivate)).toBe(true);
    expect(fake.setAuthCalls).toEqual(['tok-valid-1']);

    // Re-configuring identically must NOT create duplicate subscriptions
    coord.configure({ ...cfg });
    await flushMicrotasks();
    expect(fake.channels).toHaveLength(2);

    fake.channels.forEach((c) => c.emitStatus('SUBSCRIBED'));
    expect(coord.getStatus()).toBe('live');
    expect(statuses).toContain('live');
    expect(refreshes).toHaveLength(0);
    coord.stop();
  });

  it('coalesces event bursts, suppresses duplicate/stale ts, and runs single-flight refreshes', async () => {
    const fake = createFakeRealtimeClient();
    const calls: Array<{ scopes: readonly SyncScope[]; seq: number }> = [];
    let releaseFirst: (() => void) | null = null;

    const coord = new MultiplayerSyncCoordinator({
      getClient: () => fake.client,
      debounceMs: 150,
      onStatusChange: () => {},
      onRefreshScopes: (scopes, _cid, seq) => {
        calls.push({ scopes, seq });
        if (calls.length === 1) {
          return new Promise<void>((res) => {
            releaseFirst = res;
          });
        }
        return Promise.resolve();
      },
    });

    coord.configure({
      enabled: true,
      userId: '11111111-1111-4111-8111-111111111111',
      sessionGeneration: 1,
      activeCompanyId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      activeTab: 'home',
      isForeground: true,
    });
    await flushMicrotasks();
    fake.channels.forEach((c) => c.emitStatus('SUBSCRIBED'));

    const userCh = fake.channels.find((c) => c.topic.startsWith('cb:user:'))!;
    const compCh = fake.channels.find((c) => c.topic.startsWith('cb:company:'))!;

    // Burst across social + company + activation_consent (expands to business)
    userCh.emitBroadcast({ scope: 'social', event: 'friend_request', company_id: null, ts: 1000 });
    userCh.emitBroadcast({ scope: 'social', event: 'friend_request', company_id: null, ts: 1000 }); // duplicate
    userCh.emitBroadcast({ scope: 'social', event: 'friend_request', company_id: null, ts: 900 }); // stale
    compCh.emitBroadcast({
      scope: 'company',
      event: 'activation_consent',
      company_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      ts: 1001,
    });

    jest.advanceTimersByTime(160);
    await flushMicrotasks();

    expect(calls).toHaveLength(1);
    expect([...(calls[0]?.scopes ?? [])].sort()).toEqual(['business', 'company', 'social']);

    // While first refresh is in flight, queue a contracts invalidation — must NOT overlap!
    compCh.emitBroadcast({
      scope: 'contracts',
      event: 'contract_updated',
      company_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      ts: 1002,
    });
    jest.advanceTimersByTime(200);
    await flushMicrotasks();
    expect(calls).toHaveLength(1);

    // Release first refresh -> queued contracts refresh fires cleanly
    releaseFirst!();
    await flushMicrotasks();
    jest.advanceTimersByTime(200);
    await flushMicrotasks();
    expect(calls).toHaveLength(2);
    expect(calls[1]?.scopes).toEqual(['contracts']);
    coord.stop();
  });

  it('ignores cross-company payloads and stops cleanly on account switch or sign-out', async () => {
    const fake = createFakeRealtimeClient();
    const refreshes: SyncScope[][] = [];
    const coord = new MultiplayerSyncCoordinator({
      getClient: () => fake.client,
      debounceMs: 50,
      onStatusChange: () => {},
      onRefreshScopes: async (scopes) => {
        refreshes.push([...scopes]);
      },
    });

    coord.configure({
      enabled: true,
      userId: '11111111-1111-4111-8111-111111111111',
      sessionGeneration: 1,
      activeCompanyId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      activeTab: 'home',
      isForeground: true,
    });
    await flushMicrotasks();
    const compCh = fake.channels.find((c) => c.topic.startsWith('cb:company:'))!;
    // Wrong company id must be rejected
    expect(
      coord.handleBroadcastPayload(compCh.topic, {
        scope: 'business',
        event: 'economy_updated',
        company_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        ts: 2000,
      }),
    ).toBe(false);

    // Switch account -> old topics torn down and new user topic subscribed
    coord.configure({
      enabled: true,
      userId: '22222222-2222-4222-8222-222222222222',
      sessionGeneration: 2,
      activeCompanyId: null,
      activeTab: 'home',
      isForeground: true,
    });
    await flushMicrotasks();

    expect(fake.removedTopics).toContain('cb:user:11111111-1111-4111-8111-111111111111');
    expect(fake.removedTopics).toContain('cb:company:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
    expect(coord.getActiveTopics()).toEqual(['cb:user:22222222-2222-4222-8222-222222222222']);

    // Stale callback from previous channel must be ignored
    compCh.emitBroadcast({
      scope: 'business',
      event: 'economy_updated',
      company_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      ts: 3000,
    });
    jest.advanceTimersByTime(100);
    await flushMicrotasks();
    expect(refreshes).toHaveLength(0);

    // Sign out tears everything down
    coord.stop();
    expect(coord.getActiveTopics()).toHaveLength(0);
    expect(coord.getStatus()).toBe('idle');
  });

  it('recovers with bounded backoff, fallback polling, and catch-up refresh after reconnect', async () => {
    const fake = createFakeRealtimeClient();
    const refreshes: SyncScope[][] = [];
    const coord = new MultiplayerSyncCoordinator({
      getClient: () => fake.client,
      debounceMs: 50,
      companyFallbackPollMs: 5000,
      backoffScheduleMs: [1000, 2000],
      maxJitterMs: 0,
      onStatusChange: () => {},
      onRefreshScopes: async (scopes) => {
        refreshes.push([...scopes]);
      },
    });

    coord.configure({
      enabled: true,
      userId: '11111111-1111-4111-8111-111111111111',
      sessionGeneration: 1,
      activeCompanyId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      activeTab: 'home',
      isForeground: true,
    });
    await flushMicrotasks();
    const userCh = fake.channels.find((c) => c.topic.startsWith('cb:user:'))!;
    userCh.emitStatus('CHANNEL_ERROR');
    expect(coord.getStatus()).toBe('reconnecting');

    // Fallback polling kicks in while disconnected
    jest.advanceTimersByTime(5100);
    await flushMicrotasks();
    expect(refreshes.length).toBeGreaterThanOrEqual(1);

    // Reconnect attempt re-subscribes and recovery triggers catch-up refresh
    const before = refreshes.length;
    const latestChannels = fake.channels.slice(-2);
    latestChannels.forEach((c) => c.emitStatus('SUBSCRIBED'));
    jest.advanceTimersByTime(100);
    await flushMicrotasks();
    expect(coord.getStatus()).toBe('live');
    expect(refreshes.length).toBeGreaterThan(before);
    coord.stop();
  });

  it('pauses subscriptions in background and catches up on foreground return', async () => {
    const fake = createFakeRealtimeClient();
    const refreshes: SyncScope[][] = [];
    const coord = new MultiplayerSyncCoordinator({
      getClient: () => fake.client,
      debounceMs: 50,
      foregroundCooldownMs: 1000,
      onStatusChange: () => {},
      onRefreshScopes: async (scopes) => {
        refreshes.push([...scopes]);
      },
    });

    const base = {
      enabled: true,
      userId: '11111111-1111-4111-8111-111111111111',
      sessionGeneration: 1,
      activeCompanyId: null,
      activeTab: 'friends' as const,
      isForeground: true,
    };

    coord.configure(base);
    await flushMicrotasks();
    expect(coord.getActiveTopics()).toHaveLength(1);

    coord.configure({ ...base, isForeground: false });
    expect(coord.getActiveTopics()).toHaveLength(0);
    expect(coord.getStatus()).toBe('idle');

    // Background elapsed — NO polling fires
    jest.advanceTimersByTime(60_000);
    await flushMicrotasks();
    expect(refreshes).toHaveLength(0);

    // Returning to foreground re-subscribes and refreshes visible social scope
    coord.configure({ ...base, isForeground: true });
    await flushMicrotasks();
    jest.advanceTimersByTime(100);
    await flushMicrotasks();
    expect(coord.getActiveTopics()).toHaveLength(1);
    expect(refreshes).toHaveLength(1);
    expect(refreshes[0]).toContain('social');
    coord.stop();
  });

  it('keeps store isBusy=false and preserves authUiPhase during silent refresh', async () => {
    const store = useMultiplayerStore.getState();
    store.resetForTests();

    const mockApi = {
      getOwnProfile: async () => ({
        ok: true as const,
        data: {
          id: 'u1',
          handle: 'founder',
          displayName: 'Founder',
          avatarId: 'default_01',
          preferredLang: 'en' as const,
          playStyle: 'balanced' as const,
          preferredDesk: 'any' as const,
          lifecycleStatus: 'active' as const,
          moderationStatus: 'clear' as const,
        },
      }),
      getOwnWallet: async () => ({
        ok: true as const,
        data: { accountId: 'acc1', balance: '250.00', updatedAt: '2027-01-01T00:00:00Z', syncedAtMs: 1234 },
      }),
      getMyCompanies: async () => ({ ok: true as const, data: [] }),
      getMyInvitations: async () => ({ ok: true as const, data: { incoming: [], outgoing: [] } }),
      getMatchmakingStatus: async () => ({ ok: true as const, data: { active: false, proposal: null } }),
    } as unknown as MultiplayerApi;

    setMultiplayerApiForTests(mockApi);
    useMultiplayerStore.setState({
      session: { status: 'signed_in', userId: 'u1', sessionGeneration: 1, errorCode: null },
      authUiPhase: 'authenticated_ready',
      isBusy: false,
    });

    const p = useMultiplayerStore.getState().refreshCooperativeHub({ silent: true });
    expect(useMultiplayerStore.getState().isBusy).toBe(false);
    expect(useMultiplayerStore.getState().isSyncing).toBe(true);
    await p;
    expect(useMultiplayerStore.getState().isBusy).toBe(false);
    expect(useMultiplayerStore.getState().isSyncing).toBe(false);
    expect(useMultiplayerStore.getState().authUiPhase).toBe('authenticated_ready');
    useMultiplayerStore.getState().resetForTests();
  });
});
