import type { AudioPlayer, AudioPlayerOptions, AudioSource, AudioStatus } from 'expo-audio';
import type { AppStateStatus } from 'react-native';

import { DEFAULT_AUDIO_PREFERENCES, type AudioPreferences } from '@/config/audio';

export type UiSfxKey =
  | 'ui_tap'
  | 'ui_confirm'
  | 'ui_cancel'
  | 'ui_navigation'
  | 'ui_modal_open'
  | 'ui_error'
  | 'ui_notification'
  | 'ui_toggle';

export type EconomySfxKey =
  | 'tap_money'
  | 'purchase_success'
  | 'sale_success'
  | 'investment_buy'
  | 'investment_sell'
  | 'insufficient_funds'
  | 'offline_income_claim'
  | 'tap_upgrade'
  | 'income_boost'
  | 'rewarded_ad_success';

export type BusinessSfxKey =
  | 'business_open'
  | 'business_upgrade'
  | 'employee_hire'
  | 'employee_fire'
  | 'project_started'
  | 'project_completed'
  | 'product_launch'
  | 'contract_signed'
  | 'holding_created'
  | 'ecosystem_link_created'
  | 'auction_won'
  | 'tournament_win';

export type AssetSfxKey =
  | 'vehicle_purchase'
  | 'luxury_purchase'
  | 'residence_purchase'
  | 'vault_open'
  | 'vault_close'
  | 'metal_purchase'
  | 'collectible_obtained';

export type ProgressionSfxKey =
  | 'rank_up'
  | 'achievement_unlocked'
  | 'milestone_completed'
  | 'news_received'
  | 'crisis_warning'
  | 'crisis_resolved';

/** Semantic SFX keys plus legacy aliases preserved for backward compatibility. */
export type SfxKey =
  | UiSfxKey
  | EconomySfxKey
  | BusinessSfxKey
  | AssetSfxKey
  | ProgressionSfxKey
  | 'upgrade'
  | 'buy_business'
  | 'offline_claim'
  | 'error';

export type MusicTrackId =
  | 'obsidian_horizon'
  | 'midnight_capital'
  | 'glass_tower'
  | 'velvet_boardroom';

export type SfxPriority = 'low' | 'normal' | 'high';

export type SoundPreferences = AudioPreferences;

export const DEFAULT_SOUND_PREFERENCES: SoundPreferences = DEFAULT_AUDIO_PREFERENCES;

export interface AudioDiagnostics {
  readonly initialized: boolean;
  readonly tapPoolCount: number;
  readonly cachedSfxCount: number;
  readonly musicDecksCount: number;
  readonly audioModeInterruption: 'mixWithOthers' | 'duckOthers';
  readonly lastError: string | null;
}

interface ExpoAudioModuleLike {
  readonly createAudioPlayer: (source?: AudioSource, options?: AudioPlayerOptions) => AudioPlayer;
  readonly setAudioModeAsync: (mode: {
    playsInSilentMode?: boolean;
    shouldPlayInBackground?: boolean;
    interruptionMode?: string;
  }) => Promise<void>;
  readonly setIsAudioActiveAsync: (active: boolean) => Promise<void>;
}

interface ExpoAssetItemLike {
  readonly localUri: string | null;
  readonly uri: string;
  readonly downloadAsync: () => Promise<ExpoAssetItemLike>;
}

interface ExpoAssetModuleLike {
  readonly Asset: {
    readonly fromModule: (virtualAssetModule: number) => ExpoAssetItemLike;
  };
}

interface ExpoHapticsModuleLike {
  readonly impactAsync: (style: string) => Promise<void>;
  readonly notificationAsync: (type: string) => Promise<void>;
  readonly ImpactFeedbackStyle: { readonly Light: string };
  readonly NotificationFeedbackType: { readonly Success: string; readonly Warning: string };
}

function logAudioWarn(context: string, err?: unknown): void {
  if (typeof __DEV__ !== 'undefined' && __DEV__ && typeof jest === 'undefined') {
    console.warn(`[ObsidianAudio] ${context}`, err ?? '');
  }
}

function getExpoAudioModule(): ExpoAudioModuleLike | null {
  try {
    // Lazy-loaded so pure unit tests & unsupported headless runtimes never fail at import time.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('expo-audio') as Partial<ExpoAudioModuleLike>;
    if (typeof mod?.createAudioPlayer === 'function') {
      return mod as ExpoAudioModuleLike;
    }
    return null;
  } catch (err) {
    logAudioWarn('Failed to load expo-audio', err);
    return null;
  }
}

function getExpoAssetModule(): ExpoAssetModuleLike | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('expo-asset') as Partial<ExpoAssetModuleLike>;
    if (mod?.Asset && typeof mod.Asset.fromModule === 'function') {
      return mod as ExpoAssetModuleLike;
    }
    return null;
  } catch {
    return null;
  }
}

function getExpoHapticsModule(): ExpoHapticsModuleLike | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('expo-haptics') as Partial<ExpoHapticsModuleLike>;
    if (typeof mod?.impactAsync === 'function' && typeof mod?.notificationAsync === 'function') {
      return mod as ExpoHapticsModuleLike;
    }
    return null;
  } catch {
    return null;
  }
}

const MAX_CACHED_SFX_PLAYERS = 16;
const TAP_SFX_MIN_INTERVAL_MS = 85;
const DEFAULT_SFX_MIN_INTERVAL_MS = 60;
const HIGH_PRIORITY_MIN_INTERVAL_MS = 100;
const HIGH_PRIORITY_MASK_MS = 350;
const MUSIC_FADE_IN_MS = 1200;
const MUSIC_CROSSFADE_MS = 1800;
const MUSIC_FADE_STEP_MS = 100;
const CROSSFADE_LEAD_SECONDS = 2.0;
const MUSIC_RESUME_VERIFY_DELAY_MS = 350;

const BRAND_INTRO_SOURCE = require('../../assets/audio/brand/wildmind_intro.m4a') as number;

const TAP_MONEY_SOURCES: readonly number[] = [
  require('../../assets/audio/sfx/economy/tap_money_1.wav') as number,
  require('../../assets/audio/sfx/economy/tap_money_2.wav') as number,
  require('../../assets/audio/sfx/economy/tap_money_3.wav') as number,
  require('../../assets/audio/sfx/economy/tap_money_4.wav') as number,
  require('../../assets/audio/sfx/economy/tap_money_5.wav') as number,
  require('../../assets/audio/sfx/economy/tap_money_6.wav') as number,
  require('../../assets/audio/sfx/economy/tap_money_7.wav') as number,
];

interface MusicTrackDescriptor {
  readonly id: MusicTrackId;
  readonly title: string;
  readonly bpm: number;
  readonly source: number;
}

export const MUSIC_TRACKS: readonly MusicTrackDescriptor[] = [
  {
    id: 'obsidian_horizon',
    title: 'Obsidian Horizon',
    bpm: 82,
    source: require('../../assets/audio/music/obsidian_horizon.m4a') as number,
  },
  {
    id: 'midnight_capital',
    title: 'Midnight Capital',
    bpm: 86,
    source: require('../../assets/audio/music/midnight_capital.m4a') as number,
  },
  {
    id: 'glass_tower',
    title: 'Glass Tower',
    bpm: 80,
    source: require('../../assets/audio/music/glass_tower.m4a') as number,
  },
  {
    id: 'velvet_boardroom',
    title: 'Velvet Boardroom',
    bpm: 90,
    source: require('../../assets/audio/music/velvet_boardroom.m4a') as number,
  },
];

type CanonicalNonTapSfxKey = Exclude<
  SfxKey,
  | 'tap_money'
  | 'upgrade'
  | 'buy_business'
  | 'offline_claim'
  | 'error'
  | 'ui_tap'
  | 'ui_navigation'
  | 'ui_modal_open'
  | 'ui_notification'
  | 'ui_toggle'
  | 'employee_fire'
  | 'vault_close'
  | 'achievement_unlocked'
  | 'news_received'
>;

const LEGACY_SFX_ALIASES: Readonly<
  Partial<Record<SfxKey, CanonicalNonTapSfxKey>>
> = {
  upgrade: 'business_upgrade',
  buy_business: 'business_open',
  offline_claim: 'offline_income_claim',
  error: 'ui_error',
  ui_tap: 'ui_confirm',
  ui_navigation: 'ui_confirm',
  ui_modal_open: 'ui_confirm',
  ui_notification: 'ui_confirm',
  ui_toggle: 'ui_confirm',
  employee_fire: 'ui_cancel',
  vault_close: 'vault_open',
  achievement_unlocked: 'rank_up',
  news_received: 'ui_confirm',
};

const NON_TAP_SFX_SOURCES: Readonly<Record<CanonicalNonTapSfxKey, readonly number[]>> = {
  ui_confirm: [require('../../assets/audio/sfx/ui/ui_confirm.m4a') as number],
  ui_cancel: [require('../../assets/audio/sfx/ui/ui_cancel.m4a') as number],
  ui_error: [require('../../assets/audio/sfx/ui/ui_error.m4a') as number],

  purchase_success: [
    require('../../assets/audio/sfx/economy/purchase_success_1.m4a') as number,
    require('../../assets/audio/sfx/economy/purchase_success_2.m4a') as number,
    require('../../assets/audio/sfx/economy/purchase_success_3.m4a') as number,
  ],
  sale_success: [
    require('../../assets/audio/sfx/economy/sale_success_1.m4a') as number,
    require('../../assets/audio/sfx/economy/sale_success_2.m4a') as number,
    require('../../assets/audio/sfx/economy/sale_success_3.m4a') as number,
  ],
  investment_buy: [require('../../assets/audio/sfx/economy/investment_buy.m4a') as number],
  investment_sell: [require('../../assets/audio/sfx/economy/investment_sell.m4a') as number],
  insufficient_funds: [require('../../assets/audio/sfx/economy/insufficient_funds.m4a') as number],
  offline_income_claim: [require('../../assets/audio/sfx/economy/offline_income_claim.m4a') as number],
  tap_upgrade: [require('../../assets/audio/sfx/economy/tap_upgrade.m4a') as number],
  income_boost: [require('../../assets/audio/sfx/economy/income_boost.m4a') as number],
  rewarded_ad_success: [
    require('../../assets/audio/sfx/economy/rewarded_ad_success_1.m4a') as number,
    require('../../assets/audio/sfx/economy/rewarded_ad_success_2.m4a') as number,
    require('../../assets/audio/sfx/economy/rewarded_ad_success_3.m4a') as number,
  ],

  business_open: [require('../../assets/audio/sfx/business/business_open.m4a') as number],
  business_upgrade: [
    require('../../assets/audio/sfx/business/business_upgrade_1.m4a') as number,
    require('../../assets/audio/sfx/business/business_upgrade_2.m4a') as number,
    require('../../assets/audio/sfx/business/business_upgrade_3.m4a') as number,
  ],
  employee_hire: [require('../../assets/audio/sfx/business/employee_hire.m4a') as number],
  project_started: [require('../../assets/audio/sfx/business/project_started.m4a') as number],
  project_completed: [require('../../assets/audio/sfx/business/project_completed.m4a') as number],
  product_launch: [require('../../assets/audio/sfx/business/product_launch.m4a') as number],
  contract_signed: [require('../../assets/audio/sfx/business/contract_signed.m4a') as number],
  holding_created: [require('../../assets/audio/sfx/business/holding_created.m4a') as number],
  ecosystem_link_created: [require('../../assets/audio/sfx/business/ecosystem_link_created.m4a') as number],
  auction_won: [require('../../assets/audio/sfx/business/auction_won.m4a') as number],
  tournament_win: [require('../../assets/audio/sfx/business/tournament_win.m4a') as number],

  vehicle_purchase: [require('../../assets/audio/sfx/assets/vehicle_purchase.m4a') as number],
  luxury_purchase: [require('../../assets/audio/sfx/assets/luxury_purchase.m4a') as number],
  residence_purchase: [require('../../assets/audio/sfx/assets/residence_purchase.m4a') as number],
  vault_open: [require('../../assets/audio/sfx/assets/vault_open.m4a') as number],
  metal_purchase: [require('../../assets/audio/sfx/assets/metal_purchase.m4a') as number],
  collectible_obtained: [require('../../assets/audio/sfx/assets/collectible_obtained.m4a') as number],

  rank_up: [require('../../assets/audio/sfx/progression/rank_up.m4a') as number],
  milestone_completed: [require('../../assets/audio/sfx/progression/milestone_completed.m4a') as number],
  crisis_warning: [require('../../assets/audio/sfx/progression/crisis_warning.m4a') as number],
  crisis_resolved: [require('../../assets/audio/sfx/progression/crisis_resolved.m4a') as number],
};

const SFX_BASE_GAINS: Readonly<Record<CanonicalNonTapSfxKey | 'tap_money', number>> = {
  ui_confirm: 0.76,
  ui_cancel: 0.72,
  ui_error: 0.78,

  tap_money: 0.62,
  purchase_success: 0.88,
  sale_success: 0.88,
  investment_buy: 0.84,
  investment_sell: 0.86,
  insufficient_funds: 0.78,
  offline_income_claim: 0.96,
  tap_upgrade: 0.88,
  income_boost: 0.92,
  rewarded_ad_success: 0.94,

  business_open: 0.94,
  business_upgrade: 0.88,
  employee_hire: 0.8,
  project_started: 0.82,
  project_completed: 0.94,
  product_launch: 0.96,
  contract_signed: 0.86,
  holding_created: 0.98,
  ecosystem_link_created: 0.88,
  auction_won: 0.94,
  tournament_win: 0.96,

  vehicle_purchase: 0.9,
  luxury_purchase: 0.9,
  residence_purchase: 0.96,
  vault_open: 0.88,
  metal_purchase: 0.88,
  collectible_obtained: 0.92,

  rank_up: 1.0,
  milestone_completed: 0.92,
  crisis_warning: 0.88,
  crisis_resolved: 0.9,
};

const HIGH_PRIORITY_KEYS = new Set<CanonicalNonTapSfxKey>([
  'rank_up',
  'holding_created',
  'product_launch',
  'offline_income_claim',
  'rewarded_ad_success',
  'crisis_warning',
  'residence_purchase',
  'auction_won',
  'tournament_win',
]);

function pickNonRepeatingIndex(count: number, lastIndex: number | null): number {
  if (count <= 1) {
    return 0;
  }
  if (lastIndex === null || lastIndex < 0 || lastIndex >= count) {
    return Math.floor(Math.random() * count);
  }
  const idx = Math.floor(Math.random() * (count - 1));
  return idx >= lastIndex ? idx + 1 : idx;
}

interface CachedSfxEntry {
  readonly key: CanonicalNonTapSfxKey;
  readonly player: AudioPlayer;
  hasPlayedOnce: boolean;
  statusSub: { remove: () => void } | null;
  lastUsedAtMs: number;
}

interface TapPoolEntry {
  readonly player: AudioPlayer;
  hasPlayedOnce: boolean;
  statusSub: { remove: () => void } | null;
}

interface MusicDeck {
  readonly trackIndex: number;
  readonly player: AudioPlayer;
  subscription: { remove: () => void } | null;
  crossfadeTriggered: boolean;
}

function clampUnitVolume(value: number | undefined, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(1, Math.max(0, value));
}

function canonicalizeSfxKey(key: SfxKey): CanonicalNonTapSfxKey | 'tap_money' {
  if (key === 'tap_money') {
    return 'tap_money';
  }
  return LEGACY_SFX_ALIASES[key] ?? (key as CanonicalNonTapSfxKey);
}

function resolvePriority(key: CanonicalNonTapSfxKey | 'tap_money'): SfxPriority {
  if (key === 'tap_money') {
    return 'low';
  }
  if (HIGH_PRIORITY_KEYS.has(key)) {
    return 'high';
  }
  return 'normal';
}

function safePlayerPlay(player: AudioPlayer): void {
  try {
    player.play();
  } catch (err) {
    logAudioWarn('AudioPlayer.play() threw', err);
  }
}

function safePlayerPause(player: AudioPlayer): void {
  try {
    player.pause();
  } catch {
    // Ignore pause failures.
  }
}

function safePlayerRemove(player: AudioPlayer): void {
  try {
    player.remove();
  } catch {
    // Ignore cleanup failures.
  }
}

class SoundServiceImpl {
  private initialized = false;
  private initInFlight: Promise<void> | null = null;
  private prefs: SoundPreferences = { ...DEFAULT_SOUND_PREFERENCES };
  private lastError: string | null = null;

  // Local file:// URI resolution cache via expo-asset
  private resolvedSourceUris = new Map<number, AudioSource>();

  // Preloaded non-repeating tap pool (never creates/destroys players per tap)
  private tapPool: TapPoolEntry[] = [];
  private lastTapVariantIndex: number | null = null;

  // Bounded LRU cache for non-tap SFX (keyed by `${canonical}:${variantIndex}`)
  private sfxCache = new Map<string, CachedSfxEntry>();
  private lastPlayedAtByKey = new Map<string, number>();
  private lastVariantIndexByKey = new Map<CanonicalNonTapSfxKey, number>();
  private lastHighPriorityAtMs = 0;

  // Brand intro single-shot state
  private introPlayer: AudioPlayer | null = null;
  private introSub: { remove: () => void } | null = null;
  private introSafetyTimer: ReturnType<typeof setTimeout> | null = null;

  // Centralized background music deck state (max 2 decks during crossfade)
  private activeDeck: MusicDeck | null = null;
  private outgoingDeck: MusicDeck | null = null;
  private fadeTimer: ReturnType<typeof setInterval> | null = null;
  private musicRequested = false;
  private lastTrackIndex: number | null = null;

  // Lifecycle & AdMob isolation flags
  private appBackgrounded = false;
  private adSuspensionDepth = 0;
  private sessionTransitionSeq = 0;
  private musicResumeRetryTimer: ReturnType<typeof setTimeout> | null = null;

  async init(): Promise<void> {
    if (this.initialized) {
      return;
    }
    if (this.initInFlight) {
      return this.initInFlight;
    }

    this.initInFlight = (async () => {
      try {
        await this.configureAudioMode();
        if (!this.appBackgrounded && this.adSuspensionDepth === 0) {
          await this.setSessionAudioActive(true);
        }
        await Promise.all([
          this.resolveLocalAudioSource(BRAND_INTRO_SOURCE),
          ...TAP_MONEY_SOURCES.map((src) => this.resolveLocalAudioSource(src)),
        ]);
      } finally {
        this.preloadTapPool();
        this.initialized = true;
        this.initInFlight = null;
      }
    })();

    return this.initInFlight;
  }

  private getDesiredInterruptionMode(): 'mixWithOthers' | 'duckOthers' {
    return this.prefs.audioEnabled && this.prefs.musicEnabled ? 'duckOthers' : 'mixWithOthers';
  }

  private async configureAudioMode(): Promise<void> {
    const expoAudio = getExpoAudioModule();
    if (!expoAudio?.setAudioModeAsync) {
      return;
    }
    try {
      await expoAudio.setAudioModeAsync({
        // Must be true on Android so game SFX/music obey Media Volume even in Vibrate/Silent ringer mode.
        playsInSilentMode: true,
        shouldPlayInBackground: false,
        interruptionMode: this.getDesiredInterruptionMode(),
      });
    } catch (err) {
      this.recordError('setAudioModeAsync failed', err);
    }
  }

  private async setSessionAudioActive(active: boolean): Promise<void> {
    const expoAudio = getExpoAudioModule();
    if (!expoAudio?.setIsAudioActiveAsync) {
      return;
    }
    try {
      await expoAudio.setIsAudioActiveAsync(active);
    } catch (err) {
      this.recordError('setIsAudioActiveAsync failed', err);
    }
  }

  private recordError(context: string, err?: unknown): void {
    const msg = err instanceof Error ? err.message : String(err ?? context);
    this.lastError = `${context}: ${msg}`;
    logAudioWarn(context, err);
  }

  private async resolveLocalAudioSource(moduleId: number): Promise<AudioSource> {
    const cached = this.resolvedSourceUris.get(moduleId);
    if (cached !== undefined) {
      return cached;
    }
    const expoAsset = getExpoAssetModule();
    if (!expoAsset) {
      return moduleId;
    }
    try {
      const asset = expoAsset.Asset.fromModule(moduleId);
      if (asset.localUri) {
        const resolved = { uri: asset.localUri };
        this.resolvedSourceUris.set(moduleId, resolved);
        return resolved;
      }
      const downloaded = await asset.downloadAsync();
      const finalUri = downloaded.localUri ?? downloaded.uri;
      if (finalUri) {
        const resolved = { uri: finalUri };
        this.resolvedSourceUris.set(moduleId, resolved);
        return resolved;
      }
    } catch (err) {
      logAudioWarn('Asset.downloadAsync fallback to moduleId', err);
    }
    return moduleId;
  }

  private getImmediateAudioSource(moduleId: number): AudioSource {
    const cached = this.resolvedSourceUris.get(moduleId);
    if (cached !== undefined) {
      return cached;
    }
    const expoAsset = getExpoAssetModule();
    if (expoAsset) {
      try {
        const asset = expoAsset.Asset.fromModule(moduleId);
        if (asset.localUri) {
          const resolved = { uri: asset.localUri };
          this.resolvedSourceUris.set(moduleId, resolved);
          return resolved;
        }
      } catch {
        // Ignore and fall back to moduleId.
      }
    }
    return moduleId;
  }

  private attachErrorMonitor(player: AudioPlayer, label: string): { remove: () => void } | null {
    try {
      return player.addListener('playbackStatusUpdate', (status: AudioStatus) => {
        const nativeError = (status as AudioStatus & { readonly error?: unknown }).error;
        if (nativeError) {
          this.recordError(`Player error (${label})`, nativeError);
        }
      });
    } catch {
      return null;
    }
  }

  private preloadTapPool(): void {
    if (this.tapPool.length > 0) {
      return;
    }
    const expoAudio = getExpoAudioModule();
    if (!expoAudio) {
      return;
    }
    for (let i = 0; i < TAP_MONEY_SOURCES.length; i += 1) {
      const moduleId = TAP_MONEY_SOURCES[i]!;
      try {
        const source = this.getImmediateAudioSource(moduleId);
        const player = expoAudio.createAudioPlayer(source);
        player.volume = this.computeEffectiveSfxVolume('tap_money');
        const statusSub = this.attachErrorMonitor(player, `tap_money_${i + 1}`);
        this.tapPool.push({ player, hasPlayedOnce: false, statusSub });
      } catch (err) {
        this.recordError(`preloadTapPool[${i}] failed`, err);
      }
    }
  }

  setPreferences(partial: Partial<SoundPreferences>): void {
    const prevCanPlayMusic = this.canPlayMusic();
    const prevAudioEnabled = this.prefs.audioEnabled;
    const prevMusicEnabled = this.prefs.musicEnabled;

    this.prefs = {
      audioEnabled: partial.audioEnabled ?? this.prefs.audioEnabled,
      musicEnabled: partial.musicEnabled ?? this.prefs.musicEnabled,
      sfxEnabled: partial.sfxEnabled ?? this.prefs.sfxEnabled,
      introSoundEnabled: partial.introSoundEnabled ?? this.prefs.introSoundEnabled,
      hapticsEnabled: partial.hapticsEnabled ?? this.prefs.hapticsEnabled,
      masterVolume: clampUnitVolume(partial.masterVolume, this.prefs.masterVolume),
      musicVolume: clampUnitVolume(partial.musicVolume, this.prefs.musicVolume),
      sfxVolume: clampUnitVolume(partial.sfxVolume, this.prefs.sfxVolume),
    };

    if (
      prevAudioEnabled !== this.prefs.audioEnabled ||
      prevMusicEnabled !== this.prefs.musicEnabled
    ) {
      void this.configureAudioMode();
    }

    this.applyActiveVolumes();

    const nextCanPlayMusic = this.canPlayMusic();
    if (prevCanPlayMusic && !nextCanPlayMusic) {
      this.pauseMusicInternal();
    } else if (!prevCanPlayMusic && nextCanPlayMusic && this.musicRequested) {
      this.resumeOrStartMusicInternal();
    }
  }

  getPreferences(): SoundPreferences {
    return this.prefs;
  }

  getDiagnostics(): AudioDiagnostics {
    return {
      initialized: this.initialized,
      tapPoolCount: this.tapPool.length,
      cachedSfxCount: this.sfxCache.size,
      musicDecksCount: this.getActiveMusicDeckCount(),
      audioModeInterruption: this.getDesiredInterruptionMode(),
      lastError: this.lastError,
    };
  }

  getEffectiveMusicVolume(): number {
    if (!this.canPlayMusic()) {
      return 0;
    }
    return clampUnitVolume(this.prefs.masterVolume * this.prefs.musicVolume, 0);
  }

  computeEffectiveSfxVolume(key: SfxKey): number {
    if (!this.canPlaySfx()) {
      return 0;
    }
    const canonical = canonicalizeSfxKey(key);
    const gain = SFX_BASE_GAINS[canonical] ?? 0.8;
    return clampUnitVolume(this.prefs.masterVolume * this.prefs.sfxVolume * gain, 0);
  }

  isMusicPlaying(): boolean {
    return Boolean(this.activeDeck?.player.playing);
  }

  getCurrentMusicTrackId(): MusicTrackId | null {
    if (!this.activeDeck) {
      return null;
    }
    return MUSIC_TRACKS[this.activeDeck.trackIndex]?.id ?? null;
  }

  getActiveMusicDeckCount(): number {
    return (this.activeDeck ? 1 : 0) + (this.outgoingDeck ? 1 : 0);
  }

  private canPlayMusic(): boolean {
    return (
      this.prefs.audioEnabled &&
      this.prefs.musicEnabled &&
      !this.appBackgrounded &&
      this.adSuspensionDepth === 0
    );
  }

  private canPlaySfx(): boolean {
    return (
      this.prefs.audioEnabled &&
      this.prefs.sfxEnabled &&
      !this.appBackgrounded &&
      this.adSuspensionDepth === 0
    );
  }

  private applyActiveVolumes(): void {
    const musicVol = this.getEffectiveMusicVolume();
    if (this.activeDeck && !this.fadeTimer) {
      try {
        this.activeDeck.player.volume = musicVol;
      } catch {
        // Ignore volume assignment failure.
      }
    }

    const tapVol = this.computeEffectiveSfxVolume('tap_money');
    for (const entry of this.tapPool) {
      try {
        entry.player.volume = tapVol;
      } catch {
        // Ignore.
      }
    }

    for (const entry of this.sfxCache.values()) {
      try {
        entry.player.volume = this.computeEffectiveSfxVolume(entry.key);
      } catch {
        // Ignore.
      }
    }

    if (this.introPlayer) {
      try {
        this.introPlayer.volume =
          this.prefs.audioEnabled && this.prefs.introSoundEnabled && this.adSuspensionDepth === 0
            ? clampUnitVolume(this.prefs.masterVolume * 0.85, 0)
            : 0;
      } catch {
        // Ignore.
      }
    }
  }

  playBrandIntro(): void {
    if (
      !this.prefs.audioEnabled ||
      !this.prefs.introSoundEnabled ||
      this.appBackgrounded ||
      this.adSuspensionDepth > 0 ||
      this.prefs.masterVolume <= 0
    ) {
      return;
    }

    this.releaseIntroPlayer();

    const expoAudio = getExpoAudioModule();
    if (!expoAudio) {
      return;
    }

    try {
      const source = this.getImmediateAudioSource(BRAND_INTRO_SOURCE);
      const player = expoAudio.createAudioPlayer(source, { updateInterval: 250 });
      player.volume = clampUnitVolume(this.prefs.masterVolume * 0.85, 0);
      this.introPlayer = player;
      this.introSub = player.addListener('playbackStatusUpdate', (status: AudioStatus) => {
        const nativeError = (status as AudioStatus & { readonly error?: unknown }).error;
        if (nativeError) {
          this.recordError('Brand intro playback error', nativeError);
        }
        if (status.didJustFinish || nativeError) {
          this.releaseIntroPlayer();
        }
      });
      this.introSafetyTimer = setTimeout(() => {
        this.releaseIntroPlayer();
      }, 3000);
      safePlayerPlay(player);
    } catch (err) {
      this.recordError('playBrandIntro failed', err);
      this.releaseIntroPlayer();
    }
  }

  private releaseIntroPlayer(): void {
    if (this.introSafetyTimer !== null) {
      clearTimeout(this.introSafetyTimer);
      this.introSafetyTimer = null;
    }
    if (this.introSub) {
      try {
        this.introSub.remove();
      } catch {
        // Ignore.
      }
      this.introSub = null;
    }
    if (this.introPlayer) {
      safePlayerRemove(this.introPlayer);
      this.introPlayer = null;
    }
  }

  startMusic(): void {
    this.musicRequested = true;
    if (!this.canPlayMusic()) {
      return;
    }
    this.resumeOrStartMusicInternal();
  }

  stopMusic(): void {
    this.musicRequested = false;
    this.sessionTransitionSeq += 1;
    this.clearMusicResumeRetryTimer();
    this.clearFadeTimer();
    this.disposeDeck(this.outgoingDeck);
    this.outgoingDeck = null;
    this.disposeDeck(this.activeDeck);
    this.activeDeck = null;
  }

  private clearMusicResumeRetryTimer(): void {
    if (this.musicResumeRetryTimer !== null) {
      clearTimeout(this.musicResumeRetryTimer);
      this.musicResumeRetryTimer = null;
    }
  }

  private async restoreAudioSessionAndResumeMusic(): Promise<void> {
    const seq = ++this.sessionTransitionSeq;
    this.clearMusicResumeRetryTimer();

    await this.configureAudioMode();
    if (seq !== this.sessionTransitionSeq || this.appBackgrounded || this.adSuspensionDepth > 0) {
      return;
    }

    await this.setSessionAudioActive(true);
    if (seq !== this.sessionTransitionSeq || this.appBackgrounded || this.adSuspensionDepth > 0) {
      return;
    }

    if (this.musicRequested && this.canPlayMusic()) {
      this.resumeOrStartMusicInternal();
      this.scheduleMusicResumeVerification(seq);
    }
  }

  private scheduleMusicResumeVerification(seq: number): void {
    this.clearMusicResumeRetryTimer();
    this.musicResumeRetryTimer = setTimeout(() => {
      this.musicResumeRetryTimer = null;
      void this.verifyMusicResumed(seq);
    }, MUSIC_RESUME_VERIFY_DELAY_MS);
  }

  private async verifyMusicResumed(seq: number): Promise<void> {
    if (seq !== this.sessionTransitionSeq || !this.musicRequested || !this.canPlayMusic()) {
      return;
    }
    if (this.activeDeck?.player.playing) {
      return;
    }

    await this.configureAudioMode();
    if (seq !== this.sessionTransitionSeq || !this.musicRequested || !this.canPlayMusic()) {
      return;
    }
    await this.setSessionAudioActive(true);
    if (seq !== this.sessionTransitionSeq || !this.musicRequested || !this.canPlayMusic()) {
      return;
    }
    if (this.activeDeck?.player.playing) {
      return;
    }

    // Recycle a paused/stalled native player (e.g. if Android AdMob released AudioFocus slightly after CLOSED).
    if (this.activeDeck) {
      this.disposeDeck(this.activeDeck);
      this.activeDeck = null;
    }
    this.resumeOrStartMusicInternal();
  }

  private resumeOrStartMusicInternal(): void {
    if (this.activeDeck) {
      if (this.activeDeck.crossfadeTriggered) {
        this.disposeDeck(this.activeDeck);
        this.activeDeck = null;
      } else if (!this.activeDeck.player.playing) {
        try {
          this.activeDeck.player.volume = 0;
        } catch {
          // Ignore.
        }
        safePlayerPlay(this.activeDeck.player);
        this.fadeSingleDeckIn(this.activeDeck, MUSIC_FADE_IN_MS * 0.6);
        return;
      } else {
        return;
      }
    }

    const nextIdx = this.pickNextTrackIndex();
    const deck = this.createMusicDeck(nextIdx);
    if (!deck) {
      return;
    }
    this.activeDeck = deck;
    this.lastTrackIndex = nextIdx;
    try {
      deck.player.volume = 0;
    } catch {
      // Ignore.
    }
    safePlayerPlay(deck.player);
    this.fadeSingleDeckIn(deck, MUSIC_FADE_IN_MS);
  }

  private pauseMusicInternal(): void {
    this.clearMusicResumeRetryTimer();
    this.clearFadeTimer();
    if (this.outgoingDeck) {
      this.disposeDeck(this.outgoingDeck);
      this.outgoingDeck = null;
    }
    if (this.activeDeck) {
      safePlayerPause(this.activeDeck.player);
    }
  }

  private pickNextTrackIndex(): number {
    const count = MUSIC_TRACKS.length;
    if (count <= 1) {
      return 0;
    }
    const candidates: number[] = [];
    for (let i = 0; i < count; i += 1) {
      if (i !== this.lastTrackIndex) {
        candidates.push(i);
      }
    }
    const choice = candidates[Math.floor(Math.random() * candidates.length)];
    return choice ?? 0;
  }

  private createMusicDeck(trackIndex: number): MusicDeck | null {
    const descriptor = MUSIC_TRACKS[trackIndex] ?? MUSIC_TRACKS[0];
    const expoAudio = getExpoAudioModule();
    if (!descriptor || !expoAudio) {
      return null;
    }

    try {
      const source = this.getImmediateAudioSource(descriptor.source);
      const player = expoAudio.createAudioPlayer(source, { updateInterval: 400 });
      player.loop = false;
      const deck: MusicDeck = {
        trackIndex,
        player,
        subscription: null,
        crossfadeTriggered: false,
      };
      const sub = player.addListener('playbackStatusUpdate', (status: AudioStatus) => {
        this.onMusicStatusUpdate(deck, status);
      });
      deck.subscription = sub;
      return deck;
    } catch (err) {
      this.recordError(`createMusicDeck(${descriptor.id}) failed`, err);
      return null;
    }
  }

  private onMusicStatusUpdate(deck: MusicDeck, status: AudioStatus): void {
    const nativeError = (status as AudioStatus & { readonly error?: unknown }).error;
    if (nativeError) {
      this.recordError(`Music deck error (${MUSIC_TRACKS[deck.trackIndex]?.id ?? deck.trackIndex})`, nativeError);
    }
    if (deck !== this.activeDeck || !this.musicRequested || !this.canPlayMusic()) {
      return;
    }

    const nearEnd =
      Number.isFinite(status.duration) &&
      status.duration > CROSSFADE_LEAD_SECONDS * 1.5 &&
      Number.isFinite(status.currentTime) &&
      status.currentTime >= status.duration - CROSSFADE_LEAD_SECONDS;

    if ((nearEnd || status.didJustFinish) && !deck.crossfadeTriggered) {
      deck.crossfadeTriggered = true;
      this.crossfadeToNextTrack();
    }
  }

  private crossfadeToNextTrack(): void {
    if (!this.canPlayMusic() || !this.musicRequested) {
      return;
    }

    const nextIdx = this.pickNextTrackIndex();
    const nextDeck = this.createMusicDeck(nextIdx);
    if (!nextDeck) {
      return;
    }

    // Ensure at most 2 decks exist simultaneously during crossfade.
    if (this.outgoingDeck) {
      this.disposeDeck(this.outgoingDeck);
      this.outgoingDeck = null;
    }

    this.outgoingDeck = this.activeDeck;
    this.activeDeck = nextDeck;
    this.lastTrackIndex = nextIdx;

    try {
      nextDeck.player.volume = 0;
    } catch {
      // Ignore.
    }
    safePlayerPlay(nextDeck.player);
    this.runCrossfade(this.outgoingDeck, nextDeck, MUSIC_CROSSFADE_MS);
  }

  private fadeSingleDeckIn(deck: MusicDeck, durationMs: number): void {
    this.clearFadeTimer();
    const target = this.getEffectiveMusicVolume();
    if (target <= 0 || durationMs <= 0) {
      try {
        deck.player.volume = target;
      } catch {
        // Ignore.
      }
      return;
    }

    const totalSteps = Math.max(1, Math.round(durationMs / MUSIC_FADE_STEP_MS));
    let step = 0;
    this.fadeTimer = setInterval(() => {
      step += 1;
      const ratio = Math.min(1, step / totalSteps);
      if (this.activeDeck !== deck || !this.canPlayMusic()) {
        this.clearFadeTimer();
        return;
      }
      try {
        deck.player.volume = this.getEffectiveMusicVolume() * ratio;
      } catch {
        // Ignore.
      }
      if (ratio >= 1) {
        this.clearFadeTimer();
      }
    }, MUSIC_FADE_STEP_MS);
  }

  private runCrossfade(outgoing: MusicDeck | null, incoming: MusicDeck, durationMs: number): void {
    this.clearFadeTimer();
    const startOutgoingVol = outgoing ? this.getSafePlayerVolume(outgoing.player) : 0;
    const totalSteps = Math.max(1, Math.round(durationMs / MUSIC_FADE_STEP_MS));
    let step = 0;

    this.fadeTimer = setInterval(() => {
      step += 1;
      const ratio = Math.min(1, step / totalSteps);
      const targetVol = this.getEffectiveMusicVolume();

      if (this.activeDeck !== incoming || !this.canPlayMusic()) {
        this.clearFadeTimer();
        if (outgoing && outgoing !== this.activeDeck) {
          this.disposeDeck(outgoing);
          if (this.outgoingDeck === outgoing) {
            this.outgoingDeck = null;
          }
        }
        return;
      }

      try {
        incoming.player.volume = targetVol * ratio;
      } catch {
        // Ignore.
      }

      if (outgoing) {
        try {
          outgoing.player.volume = startOutgoingVol * (1 - ratio);
        } catch {
          // Ignore.
        }
      }

      if (ratio >= 1) {
        this.clearFadeTimer();
        if (outgoing) {
          this.disposeDeck(outgoing);
          if (this.outgoingDeck === outgoing) {
            this.outgoingDeck = null;
          }
        }
      }
    }, MUSIC_FADE_STEP_MS);
  }

  private getSafePlayerVolume(player: AudioPlayer): number {
    try {
      return typeof player.volume === 'number' && Number.isFinite(player.volume)
        ? player.volume
        : this.getEffectiveMusicVolume();
    } catch {
      return this.getEffectiveMusicVolume();
    }
  }

  private clearFadeTimer(): void {
    if (this.fadeTimer !== null) {
      clearInterval(this.fadeTimer);
      this.fadeTimer = null;
    }
  }

  private disposeDeck(deck: MusicDeck | null): void {
    if (!deck) {
      return;
    }
    if (deck.subscription) {
      try {
        deck.subscription.remove();
      } catch {
        // Ignore.
      }
    }
    safePlayerPause(deck.player);
    safePlayerRemove(deck.player);
  }

  playSfx(key: SfxKey): void {
    const canonical = canonicalizeSfxKey(key);
    this.triggerHapticForSfx(canonical);

    if (!this.canPlaySfx()) {
      return;
    }

    const nowMs = Date.now();
    const priority = resolvePriority(canonical);
    if (priority === 'low' && nowMs - this.lastHighPriorityAtMs < HIGH_PRIORITY_MASK_MS) {
      return;
    }

    const minIntervalMs =
      canonical === 'tap_money'
        ? TAP_SFX_MIN_INTERVAL_MS
        : priority === 'high'
          ? HIGH_PRIORITY_MIN_INTERVAL_MS
          : DEFAULT_SFX_MIN_INTERVAL_MS;

    const lastAt = this.lastPlayedAtByKey.get(canonical) ?? 0;
    if (nowMs - lastAt < minIntervalMs) {
      return;
    }
    this.lastPlayedAtByKey.set(canonical, nowMs);
    if (priority === 'high') {
      this.lastHighPriorityAtMs = nowMs;
    }

    if (canonical === 'tap_money') {
      this.playTapMoneyVariant();
      return;
    }

    const variantCount = NON_TAP_SFX_SOURCES[canonical].length;
    const prevIdx = this.lastVariantIndexByKey.get(canonical) ?? null;
    const variantIndex = pickNonRepeatingIndex(variantCount, prevIdx);
    this.playCachedNonTapSfx(canonical, variantIndex, nowMs);
  }

  getSfxVariantCount(key: SfxKey): number {
    const canonical = canonicalizeSfxKey(key);
    if (canonical === 'tap_money') {
      return TAP_MONEY_SOURCES.length;
    }
    return NON_TAP_SFX_SOURCES[canonical].length;
  }

  getLastPlayedVariantIndex(key: SfxKey): number | null {
    const canonical = canonicalizeSfxKey(key);
    if (canonical === 'tap_money') {
      return this.lastTapVariantIndex;
    }
    return this.lastVariantIndexByKey.get(canonical) ?? null;
  }

  private playTapMoneyVariant(): void {
    this.preloadTapPool();
    if (this.tapPool.length === 0) {
      return;
    }
    const nextIdx = pickNonRepeatingIndex(this.tapPool.length, this.lastTapVariantIndex);
    const entry = this.tapPool[nextIdx];
    if (!entry) {
      return;
    }
    this.lastTapVariantIndex = nextIdx;
    this.replayEntry(entry, this.computeEffectiveSfxVolume('tap_money'));
  }

  private playCachedNonTapSfx(
    key: CanonicalNonTapSfxKey,
    variantIndex: number,
    nowMs: number,
  ): void {
    const sources = NON_TAP_SFX_SOURCES[key];
    const safeIdx = Math.max(0, Math.min(sources.length - 1, variantIndex));
    this.lastVariantIndexByKey.set(key, safeIdx);
    const cacheKey = `${key}:${safeIdx}`;

    let entry = this.sfxCache.get(cacheKey);
    if (!entry) {
      if (this.sfxCache.size >= MAX_CACHED_SFX_PLAYERS) {
        this.evictOldestSfxEntry();
      }
      const expoAudio = getExpoAudioModule();
      if (!expoAudio) {
        return;
      }
      try {
        const source = this.getImmediateAudioSource(sources[safeIdx]!);
        const player = expoAudio.createAudioPlayer(source);
        const statusSub = this.attachErrorMonitor(player, cacheKey);
        entry = { key, player, hasPlayedOnce: false, statusSub, lastUsedAtMs: nowMs };
        this.sfxCache.set(cacheKey, entry);
      } catch (err) {
        this.recordError(`playCachedNonTapSfx(${cacheKey}) failed`, err);
        return;
      }
    } else {
      entry.lastUsedAtMs = nowMs;
    }

    this.replayEntry(entry, this.computeEffectiveSfxVolume(key));
  }

  private evictOldestSfxEntry(): void {
    let oldestKey: string | null = null;
    let oldestTime = Infinity;
    for (const [k, v] of this.sfxCache.entries()) {
      if (v.lastUsedAtMs < oldestTime) {
        oldestTime = v.lastUsedAtMs;
        oldestKey = k;
      }
    }
    if (oldestKey) {
      const removed = this.sfxCache.get(oldestKey);
      this.sfxCache.delete(oldestKey);
      if (removed) {
        if (removed.statusSub) {
          try {
            removed.statusSub.remove();
          } catch {
            // Ignore.
          }
        }
        safePlayerRemove(removed.player);
      }
    }
  }

  private replayEntry(
    entry: { readonly player: AudioPlayer; hasPlayedOnce: boolean },
    volume: number,
  ): void {
    if (volume <= 0) {
      return;
    }
    try {
      entry.player.volume = volume;
      if (!entry.hasPlayedOnce) {
        entry.hasPlayedOnce = true;
        safePlayerPlay(entry.player);
        return;
      }

      const seekResult = entry.player.seekTo(0);
      if (seekResult && typeof seekResult.then === 'function') {
        void seekResult
          .then(() => {
            if (this.canPlaySfx()) {
              safePlayerPlay(entry.player);
            }
          })
          .catch(() => {
            if (this.canPlaySfx()) {
              safePlayerPlay(entry.player);
            }
          });
      } else {
        safePlayerPlay(entry.player);
      }
    } catch (err) {
      this.recordError('replayEntry failed', err);
    }
  }

  handleAppStateChange(nextState: AppStateStatus): void {
    if (nextState === 'background') {
      if (this.appBackgrounded) {
        return;
      }
      this.appBackgrounded = true;
      this.sessionTransitionSeq += 1;
      this.pauseMusicInternal();
      this.releaseIntroPlayer();
      void this.setSessionAudioActive(false);
      return;
    }

    if (nextState === 'inactive') {
      this.sessionTransitionSeq += 1;
      this.pauseMusicInternal();
      this.releaseIntroPlayer();
      return;
    }

    if (nextState === 'active') {
      this.appBackgrounded = false;
      if (this.adSuspensionDepth === 0) {
        void this.restoreAudioSessionAndResumeMusic();
      }
    }
  }

  suspendForAd(): void {
    this.adSuspensionDepth += 1;
    if (this.adSuspensionDepth === 1) {
      this.sessionTransitionSeq += 1;
      this.pauseMusicInternal();
      this.releaseIntroPlayer();
      if (this.initialized || this.musicRequested || this.activeDeck !== null) {
        void this.setSessionAudioActive(false);
      }
    }
  }

  resumeAfterAd(): void {
    if (this.adSuspensionDepth > 0) {
      this.adSuspensionDepth -= 1;
    }
    if (
      this.adSuspensionDepth === 0 &&
      !this.appBackgrounded &&
      (this.initialized || this.musicRequested || this.activeDeck !== null)
    ) {
      void this.restoreAudioSessionAndResumeMusic();
    }
  }

  private triggerHapticForSfx(key: CanonicalNonTapSfxKey | 'tap_money'): void {
    if (!this.prefs.hapticsEnabled || this.appBackgrounded || this.adSuspensionDepth > 0) {
      return;
    }
    const haptics = getExpoHapticsModule();
    if (!haptics) {
      return;
    }
    try {
      switch (key) {
        case 'tap_money':
          void haptics.impactAsync(haptics.ImpactFeedbackStyle.Light).catch(() => {});
          break;
        case 'insufficient_funds':
        case 'ui_error':
        case 'crisis_warning':
          void haptics.notificationAsync(haptics.NotificationFeedbackType.Warning).catch(() => {});
          break;
        case 'business_open':
        case 'business_upgrade':
        case 'offline_income_claim':
        case 'purchase_success':
        case 'sale_success':
        case 'investment_buy':
        case 'investment_sell':
        case 'tap_upgrade':
        case 'income_boost':
        case 'rewarded_ad_success':
        case 'project_completed':
        case 'product_launch':
        case 'contract_signed':
        case 'holding_created':
        case 'ecosystem_link_created':
        case 'auction_won':
        case 'tournament_win':
        case 'vehicle_purchase':
        case 'luxury_purchase':
        case 'residence_purchase':
        case 'collectible_obtained':
        case 'rank_up':
        case 'milestone_completed':
        case 'crisis_resolved':
          void haptics.notificationAsync(haptics.NotificationFeedbackType.Success).catch(() => {});
          break;
        default:
          break;
      }
    } catch {
      // Haptics unavailable on unsupported runtimes.
    }
  }

  dispose(): void {
    this.stopMusic();
    this.releaseIntroPlayer();

    for (const entry of this.tapPool) {
      if (entry.statusSub) {
        try {
          entry.statusSub.remove();
        } catch {
          // Ignore.
        }
      }
      safePlayerRemove(entry.player);
    }
    this.tapPool = [];

    for (const entry of this.sfxCache.values()) {
      if (entry.statusSub) {
        try {
          entry.statusSub.remove();
        } catch {
          // Ignore.
        }
      }
      safePlayerRemove(entry.player);
    }
    this.sfxCache.clear();
    this.lastPlayedAtByKey.clear();
    this.lastVariantIndexByKey.clear();

    this.lastTapVariantIndex = null;
    this.lastHighPriorityAtMs = 0;
    this.lastTrackIndex = null;
    this.appBackgrounded = false;
    this.adSuspensionDepth = 0;
    this.sessionTransitionSeq += 1;
    this.clearMusicResumeRetryTimer();
    this.lastError = null;
    this.initialized = false;
    this.initInFlight = null;
  }
}

export const soundService = new SoundServiceImpl();
