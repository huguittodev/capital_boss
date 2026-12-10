import { findAchievementSpec } from '@/config/achievements';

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
  getSignInStatus(): Promise<PlayGamesAccountState>;
  signIn(): Promise<PlayGamesAccountState>;
  unlockAchievement(playGamesAchievementId: string): Promise<boolean>;
  showAchievementsUI(): Promise<boolean>;
  saveCloudSnapshot(
    payloadJson: string,
    description: string,
    playedTimeMs: number,
  ): Promise<CloudSaveResult>;
  loadCloudSnapshot(): Promise<CloudLoadResult>;
}

/**
 * Resolves the external Google Play Console achievement ID (e.g. `CgkI...`)
 * from environment config once Play Console is connected in Phase 2.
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
  return raw && raw.length > 0 ? raw : null;
}

/**
 * Safe Phase 1 offline/fallback boundary: preserves identical TypeScript contracts
 * across Expo Go, Android preview builds, iOS, web, and Jest tests until native GPGS v2
 * is attached in Phase 2.
 */
export class NoopPlayGamesService implements PlayGamesService {
  isAvailable(): boolean {
    return false;
  }

  async getSignInStatus(): Promise<PlayGamesAccountState> {
    return {
      available: false,
      signedIn: false,
      playerId: null,
      displayName: null,
    };
  }

  async signIn(): Promise<PlayGamesAccountState> {
    return this.getSignInStatus();
  }

  async unlockAchievement(_playGamesAchievementId: string): Promise<boolean> {
    return false;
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

export const playGamesService: PlayGamesService = new NoopPlayGamesService();
