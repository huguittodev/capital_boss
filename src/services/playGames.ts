import { Platform } from 'react-native';

import { findAchievementSpec } from '@/config/achievements';
import { PLAY_GAMES_ACHIEVEMENT_MAP } from '@/config/playGamesAchievementMap';

import {
  getOptionalPlayGamesNativeModule,
  type CapitalBossPlayGamesNativeModule,
  type NativePlayGamesResult,
} from '../../modules/play-games';

export type PlayGamesErrorCode =
  | 'unsupported_platform'
  | 'native_module_missing'
  | 'not_configured'
  | 'not_signed_in'
  | 'cancelled'
  | 'network_error'
  | 'service_unavailable'
  | 'invalid_achievement_id'
  | 'not_implemented'
  | 'unknown_error';

export type PlayGamesOperationResult<T = void> =
  | {
      readonly ok: true;
      readonly data: T;
    }
  | {
      readonly ok: false;
      readonly code: PlayGamesErrorCode;
      readonly message: string;
    };

export interface PlayGamesCapabilityStatus {
  readonly platform: string;
  readonly supportedPlatform: boolean;
  readonly nativeModuleAvailable: boolean;
  readonly manifestConfigured: boolean;
  readonly sdkInitialized: boolean;
  readonly available: boolean;
  readonly fallbackMode: 'noop' | 'native';
  readonly reason?: PlayGamesErrorCode;
}

export interface PlayGamesAccountState {
  readonly available: boolean;
  readonly signedIn: boolean;
  readonly playerId: string | null;
  readonly displayName: string | null;
}

export interface CloudSaveResult {
  readonly ok: boolean;
  readonly savedAtMs?: number;
  readonly reason?: 'not_available' | 'not_signed_in' | 'network_error';
}

export interface CloudLoadResult {
  readonly ok: boolean;
  readonly payloadJson?: string;
  readonly modifiedAtMs?: number;
  readonly reason?: 'not_available' | 'not_signed_in' | 'not_found' | 'network_error';
}

export interface PlayGamesService {
  isAvailable(): boolean;
  getCapabilities(): Promise<PlayGamesCapabilityStatus>;
  getSignInStatus(): Promise<PlayGamesAccountState>;
  getSignInStatusDetailed(): Promise<PlayGamesOperationResult<PlayGamesAccountState>>;
  signIn(): Promise<PlayGamesAccountState>;
  signInDetailed(): Promise<PlayGamesOperationResult<PlayGamesAccountState>>;
  unlockAchievement(playGamesAchievementId: string): Promise<boolean>;
  unlockAchievementDetailed(
    playGamesAchievementId: string,
  ): Promise<PlayGamesOperationResult<{ readonly unlocked: boolean }>>;
  setAchievementSteps(playGamesAchievementId: string, steps: number): Promise<boolean>;
  setAchievementStepsDetailed(
    playGamesAchievementId: string,
    steps: number,
  ): Promise<PlayGamesOperationResult<{ readonly unlocked: boolean }>>;
  showAchievementsUI(): Promise<boolean>;
  saveCloudSnapshot(
    payloadJson: string,
    description: string,
    playedTimeMs: number,
  ): Promise<CloudSaveResult>;
  loadCloudSnapshot(): Promise<CloudLoadResult>;
}

export interface PlayGamesAdapterOptions {
  readonly platformOS?: string;
  readonly nativeModule?: CapitalBossPlayGamesNativeModule | null;
}

const KNOWN_ERROR_CODES: ReadonlySet<PlayGamesErrorCode> = new Set([
  'unsupported_platform',
  'native_module_missing',
  'not_configured',
  'not_signed_in',
  'cancelled',
  'network_error',
  'service_unavailable',
  'invalid_achievement_id',
  'not_implemented',
  'unknown_error',
]);

function normalizeErrorCode(raw?: string): PlayGamesErrorCode {
  if (raw && KNOWN_ERROR_CODES.has(raw as PlayGamesErrorCode)) {
    return raw as PlayGamesErrorCode;
  }
  return 'unknown_error';
}

function normalizeNativeFailure(
  result: NativePlayGamesResult<unknown>,
  fallbackMessage: string,
): PlayGamesOperationResult<never> {
  return {
    ok: false,
    code: normalizeErrorCode(result.code),
    message: result.message?.trim() || fallbackMessage,
  };
}

function normalizeThrownError(err: unknown): PlayGamesOperationResult<never> {
  return {
    ok: false,
    code: 'unknown_error',
    message: err instanceof Error ? err.message : 'Unexpected Google Play Games native error.',
  };
}

function isValidRemoteAchievementId(raw: string): boolean {
  return typeof raw === 'string' && raw.trim().length > 0;
}

/**
 * Resolves the external Google Play Console achievement ID (e.g. `CgkI...`)
 * from environment config first, then from the generated public mapping file
 * populated via Google Play Console export (`importPlayGamesResources.js`).
 */
export function resolvePlayGamesAchievementId(
  achievementId: string,
  env: Record<string, string | undefined> = process.env as Record<string, string | undefined>,
): string | null {
  const spec = findAchievementSpec(achievementId);
  if (!spec) {
    return null;
  }
  const raw = env[spec.playGamesEnvKey]?.trim();
  if (raw && raw.length > 0) {
    return raw;
  }
  const mapped = PLAY_GAMES_ACHIEVEMENT_MAP[achievementId]?.remoteId?.trim();
  return mapped && mapped.length > 0 ? mapped : null;
}

/**
 * Safe offline/fallback boundary: preserves identical TypeScript contracts
 * across Expo Go, unconfigured Android builds, iOS, web, and Jest tests.
 */
export class NoopPlayGamesService implements PlayGamesService {
  private readonly platformOS: string;
  private readonly reason: PlayGamesErrorCode;

  constructor(
    platformOS: string = Platform.OS,
    reason: PlayGamesErrorCode = platformOS === 'android'
      ? 'native_module_missing'
      : 'unsupported_platform',
  ) {
    this.platformOS = platformOS;
    this.reason = reason;
  }

  isAvailable(): boolean {
    return false;
  }

  async getCapabilities(): Promise<PlayGamesCapabilityStatus> {
    return {
      platform: this.platformOS,
      supportedPlatform: this.platformOS === 'android',
      nativeModuleAvailable: false,
      manifestConfigured: false,
      sdkInitialized: false,
      available: false,
      fallbackMode: 'noop',
      reason: this.reason,
    };
  }

  async getSignInStatus(): Promise<PlayGamesAccountState> {
    return {
      available: false,
      signedIn: false,
      playerId: null,
      displayName: null,
    };
  }

  async getSignInStatusDetailed(): Promise<PlayGamesOperationResult<PlayGamesAccountState>> {
    return {
      ok: false,
      code: this.reason,
      message: 'Google Play Games Services is not available on this runtime.',
    };
  }

  async signIn(): Promise<PlayGamesAccountState> {
    return this.getSignInStatus();
  }

  async signInDetailed(): Promise<PlayGamesOperationResult<PlayGamesAccountState>> {
    return {
      ok: false,
      code: this.reason,
      message: 'Google Play Games Services is not available on this runtime.',
    };
  }

  async unlockAchievement(_playGamesAchievementId: string): Promise<boolean> {
    return false;
  }

  async unlockAchievementDetailed(
    playGamesAchievementId: string,
  ): Promise<PlayGamesOperationResult<{ readonly unlocked: boolean }>> {
    if (!isValidRemoteAchievementId(playGamesAchievementId)) {
      return {
        ok: false,
        code: 'invalid_achievement_id',
        message: 'Google Play Games achievement ID must be a non-empty string.',
      };
    }
    return {
      ok: false,
      code: this.reason,
      message: 'Google Play Games Services is not available on this runtime.',
    };
  }

  async setAchievementSteps(_playGamesAchievementId: string, _steps: number): Promise<boolean> {
    return false;
  }

  async setAchievementStepsDetailed(
    playGamesAchievementId: string,
    steps: number,
  ): Promise<PlayGamesOperationResult<{ readonly unlocked: boolean }>> {
    if (!isValidRemoteAchievementId(playGamesAchievementId)) {
      return {
        ok: false,
        code: 'invalid_achievement_id',
        message: 'Google Play Games achievement ID must be a non-empty string.',
      };
    }
    if (!Number.isInteger(steps) || steps <= 0) {
      return {
        ok: false,
        code: 'invalid_achievement_id',
        message: 'Incremental achievement steps must be a positive integer.',
      };
    }
    return {
      ok: false,
      code: this.reason,
      message: 'Google Play Games Services is not available on this runtime.',
    };
  }

  async showAchievementsUI(): Promise<boolean> {
    return false;
  }

  async saveCloudSnapshot(
    _payloadJson: string,
    _description: string,
    _playedTimeMs: number,
  ): Promise<CloudSaveResult> {
    return { ok: false, reason: 'not_available' };
  }

  async loadCloudSnapshot(): Promise<CloudLoadResult> {
    return { ok: false, reason: 'not_available' };
  }
}

/**
 * Android native adapter backed by the repository-local `modules/play-games` Expo module.
 * All native calls are guarded so offline gameplay and startup are never blocked or crashed.
 */
export class NativePlayGamesAdapter implements PlayGamesService {
  private readonly nativeModule: CapitalBossPlayGamesNativeModule;
  private readonly noopFallback: NoopPlayGamesService;

  constructor(nativeModule: CapitalBossPlayGamesNativeModule) {
    this.nativeModule = nativeModule;
    this.noopFallback = new NoopPlayGamesService('android', 'not_configured');
  }

  isAvailable(): boolean {
    try {
      return Boolean(this.nativeModule.isAvailable());
    } catch {
      return false;
    }
  }

  async getCapabilities(): Promise<PlayGamesCapabilityStatus> {
    try {
      const snap = this.nativeModule.getCapabilitySnapshot();
      const manifestConfigured = Boolean(snap.manifestConfigured);
      const sdkInitialized = Boolean(snap.sdkInitialized);
      const available = manifestConfigured && sdkInitialized;
      return {
        platform: snap.platform || 'android',
        supportedPlatform: true,
        nativeModuleAvailable: Boolean(snap.nativeModuleAvailable),
        manifestConfigured,
        sdkInitialized,
        available,
        fallbackMode: available ? 'native' : 'noop',
        reason: available ? undefined : 'not_configured',
      };
    } catch {
      return this.noopFallback.getCapabilities();
    }
  }

  async getSignInStatus(): Promise<PlayGamesAccountState> {
    const detailed = await this.getSignInStatusDetailed();
    if (!detailed.ok) {
      if (detailed.code === 'not_configured') {
        return this.noopFallback.getSignInStatus();
      }
      return {
        available: true,
        signedIn: false,
        playerId: null,
        displayName: null,
      };
    }
    return detailed.data;
  }

  async getSignInStatusDetailed(): Promise<PlayGamesOperationResult<PlayGamesAccountState>> {
    if (!this.isAvailable()) {
      return {
        ok: false,
        code: 'not_configured',
        message: 'Google Play Games Services is not configured on this build.',
      };
    }
    try {
      const res = await this.nativeModule.getSignInStatusAsync();
      if (!res.ok) {
        return normalizeNativeFailure(res, 'Failed to check Google Play Games sign-in status.');
      }
      if (!res.data) {
        return {
          ok: false,
          code: 'unknown_error',
          message: 'Google Play Games returned an empty authentication payload.',
        };
      }
      return {
        ok: true,
        data: {
          available: true,
          signedIn: Boolean(res.data.signedIn),
          playerId: res.data.playerId ?? null,
          displayName: res.data.displayName ?? null,
        },
      };
    } catch (err) {
      return normalizeThrownError(err);
    }
  }

  async signIn(): Promise<PlayGamesAccountState> {
    const detailed = await this.signInDetailed();
    if (!detailed.ok) {
      if (detailed.code === 'not_configured') {
        return this.noopFallback.signIn();
      }
      return {
        available: true,
        signedIn: false,
        playerId: null,
        displayName: null,
      };
    }
    return detailed.data;
  }

  async signInDetailed(): Promise<PlayGamesOperationResult<PlayGamesAccountState>> {
    if (!this.isAvailable()) {
      return {
        ok: false,
        code: 'not_configured',
        message: 'Google Play Games Services is not configured on this build.',
      };
    }
    try {
      const res = await this.nativeModule.signInAsync();
      if (!res.ok) {
        return normalizeNativeFailure(res, 'Failed to sign in to Google Play Games.');
      }
      if (!res.data) {
        return {
          ok: false,
          code: 'unknown_error',
          message: 'Google Play Games returned an empty sign-in payload.',
        };
      }
      return {
        ok: true,
        data: {
          available: true,
          signedIn: Boolean(res.data.signedIn),
          playerId: res.data.playerId ?? null,
          displayName: res.data.displayName ?? null,
        },
      };
    } catch (err) {
      return normalizeThrownError(err);
    }
  }

  async unlockAchievement(playGamesAchievementId: string): Promise<boolean> {
    const detailed = await this.unlockAchievementDetailed(playGamesAchievementId);
    return detailed.ok && detailed.data.unlocked;
  }

  async unlockAchievementDetailed(
    playGamesAchievementId: string,
  ): Promise<PlayGamesOperationResult<{ readonly unlocked: boolean }>> {
    if (!isValidRemoteAchievementId(playGamesAchievementId)) {
      return {
        ok: false,
        code: 'invalid_achievement_id',
        message: 'Google Play Games achievement ID must be a non-empty string.',
      };
    }
    try {
      const res = await this.nativeModule.unlockAchievementAsync(playGamesAchievementId.trim());
      if (!res.ok) {
        return normalizeNativeFailure(res, 'Failed to unlock Google Play Games achievement.');
      }
      return {
        ok: true,
        data: { unlocked: Boolean(res.data?.unlocked ?? true) },
      };
    } catch (err) {
      return normalizeThrownError(err);
    }
  }

  async setAchievementSteps(playGamesAchievementId: string, steps: number): Promise<boolean> {
    const detailed = await this.setAchievementStepsDetailed(playGamesAchievementId, steps);
    return detailed.ok;
  }

  async setAchievementStepsDetailed(
    playGamesAchievementId: string,
    steps: number,
  ): Promise<PlayGamesOperationResult<{ readonly unlocked: boolean }>> {
    if (!isValidRemoteAchievementId(playGamesAchievementId)) {
      return {
        ok: false,
        code: 'invalid_achievement_id',
        message: 'Google Play Games achievement ID must be a non-empty string.',
      };
    }
    if (!Number.isInteger(steps) || steps <= 0) {
      return {
        ok: false,
        code: 'invalid_achievement_id',
        message: 'Incremental achievement steps must be a positive integer.',
      };
    }
    try {
      const res = await this.nativeModule.setAchievementStepsAsync(
        playGamesAchievementId.trim(),
        steps,
      );
      if (!res.ok) {
        return normalizeNativeFailure(res, 'Failed to update incremental achievement steps.');
      }
      return {
        ok: true,
        data: { unlocked: Boolean(res.data?.unlocked ?? false) },
      };
    } catch (err) {
      return normalizeThrownError(err);
    }
  }

  async showAchievementsUI(): Promise<boolean> {
    if (!this.isAvailable()) {
      return false;
    }
    try {
      const res = await this.nativeModule.showAchievementsUIAsync();
      return Boolean(res.ok && (res.data?.shown ?? true));
    } catch {
      return false;
    }
  }

  async saveCloudSnapshot(
    _payloadJson: string,
    _description: string,
    _playedTimeMs: number,
  ): Promise<CloudSaveResult> {
    return { ok: false, reason: 'not_available' };
  }

  async loadCloudSnapshot(): Promise<CloudLoadResult> {
    return { ok: false, reason: 'not_available' };
  }
}

export function createPlayGamesService(options?: PlayGamesAdapterOptions): PlayGamesService {
  const platformOS = options?.platformOS ?? Platform.OS;
  if (platformOS !== 'android') {
    return new NoopPlayGamesService(platformOS, 'unsupported_platform');
  }

  const nativeModule =
    options && 'nativeModule' in options
      ? options.nativeModule
      : getOptionalPlayGamesNativeModule();

  if (!nativeModule) {
    return new NoopPlayGamesService('android', 'native_module_missing');
  }

  return new NativePlayGamesAdapter(nativeModule);
}

export const playGamesService: PlayGamesService = createPlayGamesService();
