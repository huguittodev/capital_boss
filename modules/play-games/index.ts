import { requireOptionalNativeModule } from 'expo-modules-core';

export interface NativePlayGamesCapabilitySnapshot {
  readonly platform: string;
  readonly nativeModuleAvailable: boolean;
  readonly manifestConfigured: boolean;
  readonly sdkInitialized: boolean;
  readonly sdkVersion: string | null;
}

export interface NativePlayGamesAccountPayload {
  readonly signedIn: boolean;
  readonly playerId: string | null;
  readonly displayName: string | null;
}

export interface NativePlayGamesAchievementPayload {
  readonly unlocked: boolean;
  readonly steps?: number;
  readonly deliveryState?: 'sdk_accepted' | 'remotely_confirmed';
}

export interface NativePlayGamesRemoteAchievementItem {
  readonly remoteId: string;
  readonly unlocked: boolean;
  readonly incremental: boolean;
  readonly currentSteps: number | null;
  readonly totalSteps: number | null;
}

export interface NativePlayGamesLoadAchievementsPayload {
  readonly isStale: boolean;
  readonly items: readonly NativePlayGamesRemoteAchievementItem[];
}

export interface NativePlayGamesResult<T = unknown> {
  readonly ok: boolean;
  readonly code?: string;
  readonly message?: string;
  readonly data?: T;
}

export interface CapitalBossPlayGamesNativeModule {
  isAvailable(): boolean;
  getCapabilitySnapshot(): NativePlayGamesCapabilitySnapshot;
  getSignInStatusAsync(): Promise<NativePlayGamesResult<NativePlayGamesAccountPayload>>;
  signInAsync(): Promise<NativePlayGamesResult<NativePlayGamesAccountPayload>>;
  unlockAchievementAsync(
    playGamesAchievementId: string,
    expectedPlayerId: string | null,
  ): Promise<NativePlayGamesResult<NativePlayGamesAchievementPayload>>;
  setAchievementStepsAsync(
    playGamesAchievementId: string,
    steps: number,
    expectedPlayerId: string | null,
  ): Promise<NativePlayGamesResult<NativePlayGamesAchievementPayload>>;
  loadAchievementsAsync?(
    forceReload: boolean,
    expectedPlayerId: string | null,
  ): Promise<NativePlayGamesResult<NativePlayGamesLoadAchievementsPayload>>;
  showAchievementsUIAsync(): Promise<
    NativePlayGamesResult<{ readonly shown?: boolean; readonly resultCode?: number }>
  >;
}

export function getOptionalPlayGamesNativeModule(): CapitalBossPlayGamesNativeModule | null {
  try {
    return (
      requireOptionalNativeModule<CapitalBossPlayGamesNativeModule>('CapitalBossPlayGames') ??
      null
    );
  } catch {
    return null;
  }
}

export function isPlayGamesNativeModuleAvailable(): boolean {
  const mod = getOptionalPlayGamesNativeModule();
  if (!mod) {
    return false;
  }
  try {
    return Boolean(mod.isAvailable());
  } catch {
    return false;
  }
}
