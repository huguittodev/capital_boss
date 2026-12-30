/**
 * Centralized Google AdMob environment resolution, Test IDs, validation, and rewarded boost config.
 * Production credentials must only be supplied via build-time EAS/CI environment variables
 * (EXPO_PUBLIC_ADMOB_*); never commit production IDs into source control.
 */

export const GOOGLE_TEST_PUBLISHER_ID = 'ca-app-pub-3940256099942544' as const;

export const ADMOB_TEST_APP_IDS = {
  ANDROID: 'ca-app-pub-3940256099942544~3347511713',
  IOS: 'ca-app-pub-3940256099942544~1458002511',
} as const;

export const ADMOB_TEST_IDS = {
  ANDROID_BANNER: 'ca-app-pub-3940256099942544/6300978111',
  IOS_BANNER: 'ca-app-pub-3940256099942544/2934735716',
  ANDROID_REWARDED: 'ca-app-pub-3940256099942544/5224354917',
  IOS_REWARDED: 'ca-app-pub-3940256099942544/1712485313',
} as const;

export const AD_BOOST_CONFIG = {
  /** 6x click payout during active 30-second tap boost (non-stackable). */
  TAP_BOOST_MULTIPLIER: 6,
  TAP_BOOST_DURATION_MS: 30_000,
  /** Cooldown (90 seconds) after tap boost ends during which the tap ad button stays hidden. */
  TAP_BOOST_COOLDOWN_MS: 90_000,
  /** +40% business revenue boost for 4 hours. */
  INCOME_BOOST_BONUS_RATIO: 0.4,
  INCOME_BOOST_DURATION_MS: 4 * 3_600_000,
  /** Cuts remaining business upgrade wait time by 50% (minimum 30 minutes reduction). */
  UPGRADE_SPEEDUP_RATIO: 0.5,
  UPGRADE_SPEEDUP_MIN_MS: 30 * 60_000,
  /** +100% extra offline earnings when doubled via rewarded ad. */
  OFFLINE_DOUBLE_BONUS_RATIO: 1.0,
} as const;

export const AD_MONETIZATION_CONFIG = {
  /** One-time onboarding grace period (15 minutes of accumulated active foreground play). */
  NEW_PLAYER_GRACE_PERIOD_MS: 15 * 60_000,
  /** Flush accumulated active play into GameState periodically without per-frame writes. */
  ACTIVE_PLAYTIME_PERSIST_BATCH_MS: 15_000,
  /** Clamp single foreground tick delta so stalls/clock jumps cannot skip the grace period. */
  MAX_ACTIVE_PLAY_TICK_DELTA_MS: 5_000,
  /** Reuse existing 6x 30s tap boost for the daily free claim (economically minimal). */
  DAILY_FREE_BOOST_KIND: 'tap_boost_30s',
} as const;

/**
 * Resolves the effective new-player ad-free grace period duration in milliseconds.
 * In production (or non-dev runtimes), ALWAYS returns 15 minutes (`900_000 ms`).
 * In non-production `__DEV__` builds only, `EXPO_PUBLIC_ADMOB_GRACE_PERIOD_SECONDS` (1..3600)
 * may override the threshold to accelerate manual QA.
 */
export function resolveAdGracePeriodMs(
  env: { readonly appEnv?: string; readonly gracePeriodSeconds?: string } = {
    appEnv: process.env.EXPO_PUBLIC_APP_ENV,
    gracePeriodSeconds: process.env.EXPO_PUBLIC_ADMOB_GRACE_PERIOD_SECONDS,
  },
  isDev: boolean = typeof __DEV__ !== 'undefined' && __DEV__,
): number {
  const appEnv = parseAppEnvironment(env.appEnv);
  if (!isDev || appEnv === 'production') {
    return AD_MONETIZATION_CONFIG.NEW_PLAYER_GRACE_PERIOD_MS;
  }
  const raw = env.gracePeriodSeconds?.trim();
  if (!raw || !/^\d+$/.test(raw)) {
    return AD_MONETIZATION_CONFIG.NEW_PLAYER_GRACE_PERIOD_MS;
  }
  const seconds = Number(raw);
  if (!Number.isFinite(seconds) || seconds < 1 || seconds > 3600) {
    return AD_MONETIZATION_CONFIG.NEW_PLAYER_GRACE_PERIOD_MS;
  }
  return seconds * 1000;
}

export type AppEnvironment = 'development' | 'preview' | 'production';
export type AdPlatform = 'android' | 'ios';
export type UmpDebugGeographyName = 'DISABLED' | 'EEA' | 'REGULATED_US_STATE' | 'OTHER';

export interface AdMobEnvInput {
  readonly appEnv?: string;
  readonly testMode?: string;
  readonly androidAppId?: string;
  readonly iosAppId?: string;
  readonly androidBanner?: string;
  readonly androidRewarded?: string;
  readonly iosBanner?: string;
  readonly iosRewarded?: string;
  readonly umpDebugGeography?: string;
  readonly testDeviceIdentifiers?: string;
}

export interface ResolvedRuntimeAdConfig {
  readonly appEnv: AppEnvironment;
  readonly isTestMode: boolean;
  readonly bannerUnitId: string;
  readonly rewardedUnitId: string;
  readonly isMisconfiguredProduction: boolean;
  readonly misconfigurationReason: string | null;
  readonly umpDebugGeography: UmpDebugGeographyName;
  readonly testDeviceIdentifiers: readonly string[];
}

const APP_ID_REGEX = /^ca-app-pub-(\d{16})~(\d{10})$/;
const UNIT_ID_REGEX = /^ca-app-pub-(\d{16})\/(\d{10})$/;

function parseAppEnvironment(raw?: string): AppEnvironment {
  const normalized = raw?.trim().toLowerCase();
  if (normalized === 'production') {
    return 'production';
  }
  if (normalized === 'preview') {
    return 'preview';
  }
  return 'development';
}

function parseOptionalBoolean(raw?: string): boolean | undefined {
  if (raw === undefined || raw.trim() === '') {
    return undefined;
  }
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'true' || normalized === '1') {
    return true;
  }
  if (normalized === 'false' || normalized === '0') {
    return false;
  }
  return undefined;
}

function parseDebugGeography(raw?: string): UmpDebugGeographyName {
  const normalized = raw?.trim().toUpperCase();
  if (normalized === 'EEA' || normalized === 'REGULATED_US_STATE' || normalized === 'OTHER') {
    return normalized;
  }
  return 'DISABLED';
}

function parseTestDeviceIdentifiers(raw?: string): readonly string[] {
  if (!raw?.trim()) {
    return [];
  }
  return raw
    .split(',')
    .map((id) => id.trim())
    .filter((id) => id.length > 0);
}

/**
 * Reads compile-time inlined Expo public env vars using static property access
 * (required by Metro bundler dead-code / env replacement).
 */
export function readRuntimeAdEnv(): AdMobEnvInput {
  return {
    appEnv: process.env.EXPO_PUBLIC_APP_ENV,
    testMode: process.env.EXPO_PUBLIC_ADMOB_TEST_MODE,
    androidAppId: process.env.EXPO_PUBLIC_ADMOB_ANDROID_APP_ID,
    iosAppId: process.env.EXPO_PUBLIC_ADMOB_IOS_APP_ID,
    androidBanner: process.env.EXPO_PUBLIC_ADMOB_ANDROID_BANNER,
    androidRewarded: process.env.EXPO_PUBLIC_ADMOB_ANDROID_REWARDED,
    iosBanner: process.env.EXPO_PUBLIC_ADMOB_IOS_BANNER,
    iosRewarded: process.env.EXPO_PUBLIC_ADMOB_IOS_REWARDED,
    umpDebugGeography: process.env.EXPO_PUBLIC_ADMOB_UMP_DEBUG_GEOGRAPHY,
    testDeviceIdentifiers: process.env.EXPO_PUBLIC_ADMOB_TEST_DEVICE_IDS,
  };
}

/**
 * Resolves the effective runtime AdMob unit IDs and test/production guardrails.
 * - `development` and `preview` ALWAYS resolve to Google official test IDs.
 * - `production` requires explicit `EXPO_PUBLIC_ADMOB_TEST_MODE=false` and valid non-test unit IDs;
 *   if invalid or incomplete, fails closed (`isMisconfiguredProduction: true`) instead of crashing or
 *   silently leaking test IDs.
 */
export function resolveRuntimeAdConfig(
  env: AdMobEnvInput = readRuntimeAdEnv(),
  platform: AdPlatform = 'android',
): ResolvedRuntimeAdConfig {
  const appEnv = parseAppEnvironment(env.appEnv);
  const explicitTestMode = parseOptionalBoolean(env.testMode);
  const testBanner = platform === 'ios' ? ADMOB_TEST_IDS.IOS_BANNER : ADMOB_TEST_IDS.ANDROID_BANNER;
  const testRewarded =
    platform === 'ios' ? ADMOB_TEST_IDS.IOS_REWARDED : ADMOB_TEST_IDS.ANDROID_REWARDED;

  if (appEnv === 'development' || appEnv === 'preview') {
    return {
      appEnv,
      isTestMode: true,
      bannerUnitId: testBanner,
      rewardedUnitId: testRewarded,
      isMisconfiguredProduction: false,
      misconfigurationReason: null,
      umpDebugGeography: parseDebugGeography(env.umpDebugGeography),
      testDeviceIdentifiers: parseTestDeviceIdentifiers(env.testDeviceIdentifiers),
    };
  }

  // Production environment checks (fail-closed, never fall back to test units).
  if (explicitTestMode !== false) {
    return {
      appEnv: 'production',
      isTestMode: false,
      bannerUnitId: '',
      rewardedUnitId: '',
      isMisconfiguredProduction: true,
      misconfigurationReason:
        explicitTestMode === true
          ? 'EXPO_PUBLIC_ADMOB_TEST_MODE=true is invalid in production.'
          : 'EXPO_PUBLIC_ADMOB_TEST_MODE must be explicitly set to false in production.',
      umpDebugGeography: 'DISABLED',
      testDeviceIdentifiers: [],
    };
  }

  const rawAppId = (platform === 'ios' ? env.iosAppId : env.androidAppId)?.trim() || '';
  const rawBanner = (platform === 'ios' ? env.iosBanner : env.androidBanner)?.trim() || '';
  const rawRewarded = (platform === 'ios' ? env.iosRewarded : env.androidRewarded)?.trim() || '';

  const bannerMatch = UNIT_ID_REGEX.exec(rawBanner);
  const rewardedMatch = UNIT_ID_REGEX.exec(rawRewarded);
  const appMatch = rawAppId ? APP_ID_REGEX.exec(rawAppId) : null;

  const reasons: string[] = [];

  if (rawAppId) {
    if (!appMatch) {
      reasons.push('Invalid production AdMob App ID format.');
    } else if (rawAppId.startsWith(GOOGLE_TEST_PUBLISHER_ID)) {
      reasons.push('Production build cannot use Google test App ID.');
    }
  }

  if (!rawBanner || !bannerMatch) {
    reasons.push('Missing or invalid production banner unit ID.');
  } else if (rawBanner.startsWith(GOOGLE_TEST_PUBLISHER_ID)) {
    reasons.push('Production build cannot use Google test banner unit ID.');
  }

  if (!rawRewarded || !rewardedMatch) {
    reasons.push('Missing or invalid production rewarded unit ID.');
  } else if (rawRewarded.startsWith(GOOGLE_TEST_PUBLISHER_ID)) {
    reasons.push('Production build cannot use Google test rewarded unit ID.');
  }

  if (rawBanner && rawRewarded && rawBanner === rawRewarded) {
    reasons.push('Banner and rewarded ad unit IDs must be distinct.');
  }

  if (appMatch) {
    const pub = appMatch[1];
    if (bannerMatch && bannerMatch[1] !== pub) {
      reasons.push('Banner unit ID publisher does not match App ID publisher.');
    }
    if (rewardedMatch && rewardedMatch[1] !== pub) {
      reasons.push('Rewarded unit ID publisher does not match App ID publisher.');
    }
  }

  if (reasons.length > 0) {
    return {
      appEnv: 'production',
      isTestMode: false,
      bannerUnitId: '',
      rewardedUnitId: '',
      isMisconfiguredProduction: true,
      misconfigurationReason: reasons.join(' '),
      umpDebugGeography: 'DISABLED',
      testDeviceIdentifiers: [],
    };
  }

  return {
    appEnv: 'production',
    isTestMode: false,
    bannerUnitId: rawBanner,
    rewardedUnitId: rawRewarded,
    isMisconfiguredProduction: false,
    misconfigurationReason: null,
    umpDebugGeography: 'DISABLED',
    testDeviceIdentifiers: [],
  };
}
