interface MockPlayer {
  source: unknown;
  options: unknown;
  volume: number;
  loop: boolean;
  playing: boolean;
  muted: boolean;
  play: jest.Mock<void, []>;
  pause: jest.Mock<void, []>;
  seekTo: jest.Mock<Promise<void>, [number]>;
  remove: jest.Mock<void, []>;
  addListener: jest.Mock<{ remove: jest.Mock<void, []> }, [string, (status: unknown) => void]>;
  emitStatus: (status: unknown) => void;
}

const mockCreatedPlayers: MockPlayer[] = [];
let mockThrowOnCreatePlayer = false;
let mockThrowOnPlay = false;

const flushMicrotasks = async (): Promise<void> => {
  for (let i = 0; i < 6; i += 1) {
    await Promise.resolve();
  }
};

jest.mock('expo-asset', () => ({
  Asset: {
    fromModule: jest.fn((moduleId: number) => ({
      localUri: `file:///assets/${moduleId}.wav`,
      uri: `file:///assets/${moduleId}.wav`,
      downloadAsync: jest.fn(async () => ({
        localUri: `file:///assets/${moduleId}.wav`,
        uri: `file:///assets/${moduleId}.wav`,
      })),
    })),
  },
}));

jest.mock('expo-audio', () => ({
  setAudioModeAsync: jest.fn(async () => undefined),
  setIsAudioActiveAsync: jest.fn(async () => undefined),
  createAudioPlayer: jest.fn((source: unknown, options?: unknown) => {
    if (mockThrowOnCreatePlayer) {
      throw new Error('Audio decoder failed');
    }
    const listeners: ((status: unknown) => void)[] = [];
    const player: MockPlayer = {
      source,
      options,
      volume: 1,
      loop: false,
      playing: false,
      muted: false,
      play: jest.fn(() => {
        if (mockThrowOnPlay) {
          throw new Error('Play failed');
        }
        player.playing = true;
      }),
      pause: jest.fn(() => {
        player.playing = false;
      }),
      seekTo: jest.fn(async (_seconds: number) => undefined),
      remove: jest.fn(() => {
        player.playing = false;
      }),
      addListener: jest.fn((_event: string, cb: (status: unknown) => void) => {
        listeners.push(cb);
        return {
          remove: jest.fn(() => {
            const idx = listeners.indexOf(cb);
            if (idx >= 0) listeners.splice(idx, 1);
          }),
        };
      }),
      emitStatus: (status: unknown) => {
        for (const cb of [...listeners]) {
          cb(status);
        }
      },
    };
    mockCreatedPlayers.push(player);
    return player;
  }),
}));

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(async () => undefined),
  notificationAsync: jest.fn(async () => undefined),
  ImpactFeedbackStyle: { Light: 'light' },
  NotificationFeedbackType: { Success: 'success', Warning: 'warning' },
}));

jest.mock('@/database/client', () => ({
  getDatabase: jest.fn(async () => null),
}));

jest.mock('@/locales/i18n', () => ({
  __esModule: true,
  default: {
    language: 'en',
    changeLanguage: jest.fn(async () => undefined),
  },
}));

import * as ExpoAudio from 'expo-audio';

import {
  loadPreferences,
  savePreferences,
  type SqlDatabaseLike,
  type SqlParam,
} from '@/database/saveRepository';
import { createInitialGameState, createTapRateLimiterState, performTap } from '@/engine';
import { sessionClock } from '@/services/sessionClock';
import { DEFAULT_SOUND_PREFERENCES, soundService } from '@/services/sound';
import { useGameStore } from '@/stores/useGameStore';

import { FIXTURE_BASE_MS } from '../fixtures/saves';

class InMemoryPrefsDb implements SqlDatabaseLike {
  private rows = new Map<string, string>();

  async runAsync(
    source: string,
    params?: readonly SqlParam[],
  ): Promise<{ lastInsertRowId: number; changes: number }> {
    const flat = params ?? [];
    if (source.includes('user_preferences')) {
      this.rows.set(String(flat[0]), String(flat[1]));
    }
    return { lastInsertRowId: 1, changes: 1 };
  }

  async getFirstAsync<T>(): Promise<T | null> {
    return null;
  }

  async getAllAsync<T>(): Promise<T[]> {
    return [...this.rows.entries()].map(([key, value]) => ({ key, value })) as unknown as T[];
  }

  async withTransactionAsync(task: () => Promise<void>): Promise<void> {
    await task();
  }
}

describe('services/sound (Capital Boss — Minimalist Obsidian Audio System)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (ExpoAudio.setAudioModeAsync as jest.Mock).mockImplementation(async () => undefined);
    (ExpoAudio.setIsAudioActiveAsync as jest.Mock).mockImplementation(async () => undefined);
    mockCreatedPlayers.length = 0;
    mockThrowOnCreatePlayer = false;
    mockThrowOnPlay = false;
    soundService.dispose();
    soundService.setPreferences(DEFAULT_SOUND_PREFERENCES);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
    soundService.dispose();
  });

  it('initializes with playsInSilentMode=true, mixWithOthers by default, active audio session, and preloads 7 coin tap variants', async () => {
    await soundService.init();
    await soundService.init();

    expect(ExpoAudio.setAudioModeAsync).toHaveBeenCalledTimes(1);
    expect(ExpoAudio.setAudioModeAsync).toHaveBeenCalledWith({
      playsInSilentMode: true,
      shouldPlayInBackground: false,
      interruptionMode: 'mixWithOthers',
    });
    expect(ExpoAudio.setIsAudioActiveAsync).toHaveBeenCalledWith(true);
    expect(mockCreatedPlayers).toHaveLength(7);
    expect(soundService.getSfxVariantCount('tap_money')).toBe(7);
    expect(mockCreatedPlayers[0]!.source).toEqual({ uri: expect.stringMatching(/^file:\/\/\/assets\/\d+\.wav$/) });
  });

  it('uses minimalist defaults (music OFF, SFX ON, 80%/20%/40%) and switches interruptionMode when music toggles', async () => {
    await soundService.init();

    expect(DEFAULT_SOUND_PREFERENCES).toEqual({
      audioEnabled: true,
      musicEnabled: false,
      sfxEnabled: true,
      introSoundEnabled: true,
      hapticsEnabled: true,
      masterVolume: 0.8,
      musicVolume: 0.2,
      sfxVolume: 0.4,
    });

    // Music is OFF by default so music doesn't start and interruptionMode stays mixWithOthers
    soundService.startMusic();
    expect(soundService.isMusicPlaying()).toBe(false);
    expect(soundService.getEffectiveMusicVolume()).toBe(0);
    expect(soundService.computeEffectiveSfxVolume('tap_money')).toBeCloseTo(0.8 * 0.4 * 0.62, 5);

    // Enabling music switches interruptionMode to duckOthers and starts requested music cleanly
    soundService.setPreferences({ musicEnabled: true });
    expect(ExpoAudio.setAudioModeAsync).toHaveBeenLastCalledWith({
      playsInSilentMode: true,
      shouldPlayInBackground: false,
      interruptionMode: 'duckOthers',
    });
    expect(soundService.getEffectiveMusicVolume()).toBeCloseTo(0.8 * 0.2, 5);
    expect(soundService.getActiveMusicDeckCount()).toBe(1);

    // Disabling music switches back to mixWithOthers so other apps are never ducked
    soundService.setPreferences({ musicEnabled: false });
    expect(ExpoAudio.setAudioModeAsync).toHaveBeenLastCalledWith({
      playsInSilentMode: true,
      shouldPlayInBackground: false,
      interruptionMode: 'mixWithOthers',
    });
    expect(soundService.getEffectiveMusicVolume()).toBe(0);

    // Disabling master audio mutes everything
    soundService.setPreferences({ musicEnabled: true, audioEnabled: false });
    expect(soundService.getEffectiveMusicVolume()).toBe(0);
    expect(soundService.computeEffectiveSfxVolume('tap_money')).toBe(0);
  });

  it('persists and reloads player preferences without overwriting explicit user choices', async () => {
    const db = new InMemoryPrefsDb();
    await savePreferences(
      {
        audioEnabled: true,
        musicEnabled: true,
        sfxEnabled: true,
        introSoundEnabled: false,
        hapticsEnabled: false,
        masterVolume: 0.65,
        musicVolume: 0.35,
        sfxVolume: 0.75,
        tutorialCompleted: true,
        language: 'es',
      },
      db,
    );

    const loaded = await loadPreferences(db);
    expect(loaded).toEqual({
      audioEnabled: true,
      musicEnabled: true,
      sfxEnabled: true,
      introSoundEnabled: false,
      hapticsEnabled: false,
      masterVolume: 0.65,
      musicVolume: 0.35,
      sfxVolume: 0.75,
      tutorialCompleted: true,
      language: 'es',
    });

    await savePreferences(
      {
        audioEnabled: true,
        musicEnabled: false,
        sfxEnabled: true,
        introSoundEnabled: true,
        hapticsEnabled: true,
        masterVolume: 2.5,
        musicVolume: -0.4,
        sfxVolume: 0.5,
      },
      db,
    );
    const clamped = await loadPreferences(db);
    expect(clamped.masterVolume).toBe(1);
    expect(clamped.musicVolume).toBe(0);
    expect(clamped.sfxVolume).toBe(0.5);
  });

  it('plays tap_money non-consecutively across 7 preloaded coin players, throttles at 85ms, and skips rejected clicks', async () => {
    await soundService.init();
    const sfxSpy = jest.spyOn(soundService, 'playSfx');
    let nowMs = 1_000_000;
    jest.spyOn(Date, 'now').mockImplementation(() => nowMs);

    // First play picks one of the 7 preloaded coin variants directly without seekTo(0) race
    soundService.playSfx('tap_money');
    const firstIdx = soundService.getLastPlayedVariantIndex('tap_money');
    expect(firstIdx).not.toBeNull();
    expect(mockCreatedPlayers[firstIdx!]!.play).toHaveBeenCalledTimes(1);
    expect(mockCreatedPlayers[firstIdx!]!.seekTo).toHaveBeenCalledTimes(0);

    // Within 85ms throttle -> ignored
    nowMs += 40;
    soundService.playSfx('tap_money');
    expect(soundService.getLastPlayedVariantIndex('tap_money')).toBe(firstIdx);

    // Play 50 consecutive accepted taps and verify zero consecutive variant repeats & <= 7 pool players
    let prevIdx = firstIdx!;
    for (let step = 0; step < 50; step += 1) {
      nowMs += 90;
      soundService.playSfx('tap_money');
      await flushMicrotasks();
      const nextIdx = soundService.getLastPlayedVariantIndex('tap_money')!;
      expect(nextIdx).not.toBe(prevIdx);
      expect(nextIdx).toBeGreaterThanOrEqual(0);
      expect(nextIdx).toBeLessThan(7);
      prevIdx = nextIdx;
    }
    expect(mockCreatedPlayers).toHaveLength(7);

    // Verify store tapBatch triggers 1 sound for accepted batch & 0 on rejected clicks
    let wallMs = FIXTURE_BASE_MS;
    let monoMs = 10_000;
    jest.spyOn(sessionClock, 'nowMs').mockImplementation(() => wallMs);
    jest.spyOn(sessionClock, 'monotonicNowMs').mockImplementation(() => monoMs);

    useGameStore.setState({
      isHydrated: true,
      gameState: createInitialGameState(10, FIXTURE_BASE_MS),
      autosaveBlocked: true,
    });

    const accepted = useGameStore.getState().tapBatch(4);
    expect(accepted).toHaveLength(4);
    const limiter = createTapRateLimiterState();
    let drainedLimiter = limiter;
    for (let i = 0; i < 4; i += 1) {
      drainedLimiter = performTap(createInitialGameState(1, FIXTURE_BASE_MS), FIXTURE_BASE_MS, {
        rateLimiter: drainedLimiter,
        monotonicNowMs: 1000,
      }).rateLimiter!;
    }
    expect(
      performTap(createInitialGameState(1, FIXTURE_BASE_MS), FIXTURE_BASE_MS, {
        rateLimiter: drainedLimiter,
        monotonicNowMs: 1000,
      }).accepted,
    ).toBe(false);

    let safety = 0;
    while (useGameStore.getState().tapBatch(4).length > 0 && safety < 5) {
      safety += 1;
    }
    const callsBeforeRejected = sfxSpy.mock.calls.length;
    expect(useGameStore.getState().tap()).toBeNull();
    expect(useGameStore.getState().tapBatch(4)).toEqual([]);
    expect(sfxSpy.mock.calls.length).toBe(callsBeforeRejected);

    wallMs += 500;
    monoMs += 500;
    expect(useGameStore.getState().tapBatch(2)).toHaveLength(2);
    expect(sfxSpy.mock.calls.length).toBe(callsBeforeRejected + 1);
  });

  it('rotates ambient tracks without immediate repeats and enforces at most 2 decks during crossfades when enabled', () => {
    jest.useFakeTimers();
    soundService.setPreferences({ musicEnabled: true });
    soundService.startMusic();
    const firstId = soundService.getCurrentMusicTrackId();
    expect(firstId).not.toBeNull();
    expect(soundService.getActiveMusicDeckCount()).toBe(1);

    const firstPlayer = mockCreatedPlayers[mockCreatedPlayers.length - 1]!;
    expect(firstPlayer.play).toHaveBeenCalledTimes(1);

    firstPlayer.emitStatus({
      duration: 30,
      currentTime: 28.5,
      didJustFinish: false,
      playing: true,
    });
    const secondId = soundService.getCurrentMusicTrackId();
    expect(secondId).not.toBe(firstId);
    expect(soundService.getActiveMusicDeckCount()).toBe(2);

    jest.advanceTimersByTime(2000);
    expect(firstPlayer.remove).toHaveBeenCalledTimes(1);
    expect(soundService.getActiveMusicDeckCount()).toBe(1);
  });

  it('pauses music and deactivates audio session only on background, awaiting active session restoration before resuming', async () => {
    soundService.setPreferences({ musicEnabled: true });
    await soundService.init();
    soundService.startMusic();
    const musicPlayer = mockCreatedPlayers[mockCreatedPlayers.length - 1]!;
    expect(musicPlayer.playing).toBe(true);

    soundService.handleAppStateChange('background');
    expect(musicPlayer.pause).toHaveBeenCalled();
    expect(musicPlayer.playing).toBe(false);
    expect(ExpoAudio.setIsAudioActiveAsync).toHaveBeenCalledWith(false);

    soundService.playSfx('purchase_success');
    expect(mockCreatedPlayers).toHaveLength(8);

    let resolveActiveSession: (() => void) | null = null;
    (ExpoAudio.setIsAudioActiveAsync as jest.Mock).mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveActiveSession = resolve;
        }),
    );

    soundService.handleAppStateChange('active');
    await flushMicrotasks();
    // play() must NOT be called before setIsAudioActiveAsync(true) resolves on Android.
    expect(musicPlayer.play).toHaveBeenCalledTimes(1);
    expect(musicPlayer.playing).toBe(false);

    resolveActiveSession!();
    await flushMicrotasks();
    expect(ExpoAudio.setIsAudioActiveAsync).toHaveBeenLastCalledWith(true);
    expect(musicPlayer.play).toHaveBeenCalledTimes(2);
    expect(musicPlayer.playing).toBe(true);
  });

  it('suspends music and blocks SFX during AdMob presentation and awaits audio session before resumeAfterAd', async () => {
    soundService.setPreferences({ musicEnabled: true });
    await soundService.init();
    soundService.startMusic();
    const musicPlayer = mockCreatedPlayers[mockCreatedPlayers.length - 1]!;

    soundService.suspendForAd();
    expect(musicPlayer.playing).toBe(false);
    expect(soundService.getEffectiveMusicVolume()).toBe(0);
    expect(soundService.computeEffectiveSfxVolume('rewarded_ad_success')).toBe(0);

    soundService.handleAppStateChange('active');
    await flushMicrotasks();
    expect(musicPlayer.playing).toBe(false);

    let resolveAdSession: (() => void) | null = null;
    (ExpoAudio.setIsAudioActiveAsync as jest.Mock).mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveAdSession = resolve;
        }),
    );

    soundService.resumeAfterAd();
    await flushMicrotasks();
    expect(musicPlayer.playing).toBe(false);

    resolveAdSession!();
    await flushMicrotasks();
    expect(musicPlayer.playing).toBe(true);
    expect(soundService.getEffectiveMusicVolume()).toBeCloseTo(0.8 * 0.2, 5);
  });

  it('handles Android AdMob fullscreen lifecycle races (background order, lingering focus retry, and stale cancellation)', async () => {
    jest.useFakeTimers();
    soundService.setPreferences({ musicEnabled: true });
    await soundService.init();
    soundService.startMusic();
    const musicPlayer = mockCreatedPlayers[mockCreatedPlayers.length - 1]!;
    expect(musicPlayer.playing).toBe(true);

    // Case A: Fullscreen ad backgrounds app; CLOSED triggers resumeAfterAd BEFORE AppState returns to active.
    soundService.suspendForAd();
    soundService.handleAppStateChange('background');
    soundService.resumeAfterAd();
    await flushMicrotasks();
    expect(musicPlayer.playing).toBe(false);

    soundService.handleAppStateChange('active');
    await flushMicrotasks();
    expect(musicPlayer.playing).toBe(true);

    // Case B: Lingering Android AudioFocus drops initial play() on resumeAfterAd -> 350ms safety check recycles deck.
    soundService.suspendForAd();
    expect(musicPlayer.playing).toBe(false);
    musicPlayer.play.mockImplementationOnce(() => {
      // Simulate Android AudioFocus temporarily denying playback without throwing.
      musicPlayer.playing = false;
    });

    soundService.resumeAfterAd();
    await flushMicrotasks();
    expect(musicPlayer.playing).toBe(false);

    const playersBeforeRecovery = mockCreatedPlayers.length;
    jest.advanceTimersByTime(350);
    await flushMicrotasks();

    expect(musicPlayer.remove).toHaveBeenCalled();
    expect(mockCreatedPlayers.length).toBe(playersBeforeRecovery + 1);
    const recoveredPlayer = mockCreatedPlayers[mockCreatedPlayers.length - 1]!;
    expect(recoveredPlayer.playing).toBe(true);

    // Case C: Re-suspending while async restoration is in-flight aborts stale restoration cleanly.
    const pendingStaleResolvers: (() => void)[] = [];
    (ExpoAudio.setIsAudioActiveAsync as jest.Mock).mockImplementation((active: boolean) => {
      if (active) {
        return new Promise<void>((resolve) => {
          pendingStaleResolvers.push(resolve);
        });
      }
      return Promise.resolve();
    });

    soundService.suspendForAd();
    soundService.resumeAfterAd();
    await flushMicrotasks();
    soundService.suspendForAd();

    for (const resolve of pendingStaleResolvers) {
      resolve();
    }
    await flushMicrotasks();
    expect(recoveredPlayer.playing).toBe(false);
  });

  it('avoids consecutive repeats in 3-variant families, masks low-priority taps during celebrations, bounds cache to 16, and supports dev preview helpers', async () => {
    await soundService.init();
    let nowMs = 5_000_000;
    jest.spyOn(Date, 'now').mockImplementation(() => nowMs);

    // 3-variant families never repeat back-to-back
    for (const familyKey of [
      'purchase_success',
      'sale_success',
      'business_upgrade',
      'rewarded_ad_success',
    ] as const) {
      expect(soundService.getSfxVariantCount(familyKey)).toBe(3);
      let prevVar: number | null = null;
      for (let i = 0; i < 15; i += 1) {
        nowMs += 150;
        soundService.playSfx(familyKey);
        await flushMicrotasks();
        const currentVar = soundService.getLastPlayedVariantIndex(familyKey);
        expect(currentVar).not.toBeNull();
        if (prevVar !== null) {
          expect(currentVar).not.toBe(prevVar);
        }
        prevVar = currentVar;
      }
    }

    // Priority gating: high-priority celebrations (rank_up, auction_won, tournament_win) suppress low-priority tap_money within 350ms
    for (const highKey of ['rank_up', 'auction_won', 'tournament_win'] as const) {
      nowMs += 500;
      soundService.playSfx(highKey);
      await flushMicrotasks();
      const totalPlayCallsBeforeMaskedTap = mockCreatedPlayers
        .slice(0, 7)
        .reduce((acc, p) => acc + p.play.mock.calls.length, 0);

      nowMs += 120; // inside 350ms high-priority mask
      soundService.playSfx('tap_money');
      await flushMicrotasks();
      const totalPlayCallsDuringMask = mockCreatedPlayers
        .slice(0, 7)
        .reduce((acc, p) => acc + p.play.mock.calls.length, 0);
      expect(totalPlayCallsDuringMask).toBe(totalPlayCallsBeforeMaskedTap);

      nowMs += 300; // past 350ms mask
      soundService.playSfx('tap_money');
      await flushMicrotasks();
      const totalPlayCallsAfterMask = mockCreatedPlayers
        .slice(0, 7)
        .reduce((acc, p) => acc + p.play.mock.calls.length, 0);
      expect(totalPlayCallsAfterMask).toBe(totalPlayCallsBeforeMaskedTap + 1);
    }

    // Exercise many distinct keys -> cached non-tap players stays bounded at <= 16
    for (const key of [
      'investment_buy',
      'investment_sell',
      'insufficient_funds',
      'offline_income_claim',
      'tap_upgrade',
      'income_boost',
      'business_open',
      'employee_hire',
      'project_completed',
      'product_launch',
      'contract_signed',
      'holding_created',
      'vehicle_purchase',
      'luxury_purchase',
      'residence_purchase',
      'metal_purchase',
      'vault_open',
      'crisis_warning',
      'crisis_resolved',
    ] as const) {
      nowMs += 150;
      soundService.playSfx(key);
    }
    expect(soundService.getDiagnostics().cachedSfxCount).toBeLessThanOrEqual(16);

    // Unused legacy keys route safely without failing or creating dead asset entries
    nowMs += 150;
    expect(() => soundService.playSfx('vault_close')).not.toThrow();
    expect(soundService.getSfxVariantCount('tap_money')).toBe(7);
  });

  it('plays Wildmind brand intro cleanly and respects introSoundEnabled preference', () => {
    soundService.playBrandIntro();
    expect(mockCreatedPlayers).toHaveLength(1);
    expect(mockCreatedPlayers[0]!.play).toHaveBeenCalledTimes(1);
    mockCreatedPlayers[0]!.emitStatus({ didJustFinish: true });
    expect(mockCreatedPlayers[0]!.remove).toHaveBeenCalledTimes(1);

    soundService.setPreferences({ introSoundEnabled: false });
    soundService.playBrandIntro();
    expect(mockCreatedPlayers).toHaveLength(1);
  });

  it('surfaces diagnostics safely and survives audio load/playback failures and dispose()', async () => {
    mockThrowOnCreatePlayer = true;
    await expect(soundService.init()).resolves.toBeUndefined();
    expect(() => soundService.startMusic()).not.toThrow();
    expect(() => soundService.playBrandIntro()).not.toThrow();
    expect(() => soundService.playSfx('rank_up')).not.toThrow();

    mockThrowOnCreatePlayer = false;
    soundService.dispose();
    await soundService.init();
    mockThrowOnPlay = true;
    expect(() => soundService.playSfx('business_open')).not.toThrow();
    expect(soundService.getDiagnostics().initialized).toBe(true);

    const poolAndCacheSnapshot = [...mockCreatedPlayers];
    soundService.dispose();
    for (const p of poolAndCacheSnapshot) {
      expect(p.remove).toHaveBeenCalled();
    }
    expect(soundService.getActiveMusicDeckCount()).toBe(0);
  });
});
