import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import type { AudioPlayer } from 'expo-audio';
import * as Haptics from 'expo-haptics';

export type SfxKey = 'tap_money' | 'upgrade' | 'buy_business' | 'offline_claim' | 'error';

export interface SoundPreferences {
  readonly sfxEnabled: boolean;
  readonly musicEnabled: boolean;
  readonly hapticsEnabled: boolean;
}

const SFX_SOURCES: Readonly<Record<SfxKey, number>> = {
  tap_money: require('../../assets/audio/sfx/tap_money.wav') as number,
  upgrade: require('../../assets/audio/sfx/upgrade.wav') as number,
  buy_business: require('../../assets/audio/sfx/buy_business.wav') as number,
  offline_claim: require('../../assets/audio/sfx/offline_claim.wav') as number,
  error: require('../../assets/audio/sfx/error.wav') as number,
};

const SFX_VOLUMES: Readonly<Record<SfxKey, number>> = {
  tap_money: 0.45,
  upgrade: 0.65,
  buy_business: 0.75,
  offline_claim: 0.8,
  error: 0.55,
};

class SoundServiceImpl {
  private initialized = false;
  private players: Partial<Record<SfxKey, AudioPlayer>> = {};
  private lastTapSfxAtMs = 0;
  private prefs: SoundPreferences = {
    sfxEnabled: true,
    musicEnabled: true,
    hapticsEnabled: true,
  };

  async init(): Promise<void> {
    if (this.initialized) {
      return;
    }
    this.initialized = true;
    try {
      await setAudioModeAsync({
        playsInSilentMode: false,
        shouldPlayInBackground: false,
        interruptionMode: 'mixWithOthers',
      });
    } catch {
      // Ignore on unsupported / headless runtimes.
    }
  }

  setPreferences(prefs: Partial<SoundPreferences>): void {
    this.prefs = { ...this.prefs, ...prefs };
  }

  getPreferences(): SoundPreferences {
    return this.prefs;
  }

  playSfx(key: SfxKey): void {
    this.triggerHapticForSfx(key);

    if (!this.prefs.sfxEnabled) {
      return;
    }

    if (key === 'tap_money') {
      const now = Date.now();
      if (now - this.lastTapSfxAtMs < 45) {
        return;
      }
      this.lastTapSfxAtMs = now;
    }

    try {
      let player = this.players[key];
      if (!player) {
        player = createAudioPlayer(SFX_SOURCES[key]);
        player.volume = SFX_VOLUMES[key];
        this.players[key] = player;
      }
      void player
        .seekTo(0)
        .then(() => {
          try {
            player?.play();
          } catch {
            // Ignore play errors.
          }
        })
        .catch(() => {
          // Ignore seek errors on concurrent taps.
        });
    } catch {
      // Never crash gameplay on audio hardware/web autoplay errors.
    }
  }

  private triggerHapticForSfx(key: SfxKey): void {
    if (!this.prefs.hapticsEnabled) {
      return;
    }
    try {
      switch (key) {
        case 'tap_money':
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
          break;
        case 'upgrade':
        case 'buy_business':
        case 'offline_claim':
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          break;
        case 'error':
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
          break;
      }
    } catch {
      // Haptics unavailable on web/desktop simulators.
    }
  }

  dispose(): void {
    for (const player of Object.values(this.players)) {
      try {
        player?.remove();
      } catch {
        // Ignore cleanup errors.
      }
    }
    this.players = {};
    this.initialized = false;
  }
}

export const soundService = new SoundServiceImpl();
