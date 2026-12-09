export interface AudioPreferences {
  readonly audioEnabled: boolean;
  readonly musicEnabled: boolean;
  readonly sfxEnabled: boolean;
  readonly introSoundEnabled: boolean;
  readonly hapticsEnabled: boolean;
  readonly masterVolume: number;
  readonly musicVolume: number;
  readonly sfxVolume: number;
}

export const DEFAULT_AUDIO_PREFERENCES: AudioPreferences = {
  audioEnabled: true,
  musicEnabled: false,
  sfxEnabled: true,
  introSoundEnabled: true,
  hapticsEnabled: true,
  masterVolume: 0.8,
  musicVolume: 0.2,
  sfxVolume: 0.4,
};
