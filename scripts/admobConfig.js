// @ts-check
'use strict';

/**
 * Shared build-time AdMob environment resolution and strict production validation.
 * Imported by app.config.js and verification scripts.
 */

const GOOGLE_TEST_PUBLISHER_ID = 'ca-app-pub-3940256099942544';

const ADMOB_TEST_APP_IDS = Object.freeze({
  android: 'ca-app-pub-3940256099942544~3347511713',
  ios: 'ca-app-pub-3940256099942544~1458002511',
});

const ADMOB_TEST_UNIT_IDS = Object.freeze({
  androidBanner: 'ca-app-pub-3940256099942544/6300978111',
  androidRewarded: 'ca-app-pub-3940256099942544/5224354917',
  iosBanner: 'ca-app-pub-3940256099942544/2934735716',
  iosRewarded: 'ca-app-pub-3940256099942544/1712485313',
});

const VALID_APP_ENVS = Object.freeze(['development', 'preview', 'production']);

const APP_ID_REGEX = /^ca-app-pub-(\d{16})~(\d{10})$/;
const UNIT_ID_REGEX = /^ca-app-pub-(\d{16})\/(\d{10})$/;

/**
 * Resolves the active build environment from EXPO_PUBLIC_APP_ENV or EAS_BUILD_PROFILE.
 * @param {Record<string, string | undefined>} env
 * @returns {'development' | 'preview' | 'production'}
 */
function resolveAppEnvironment(env = process.env) {
  const explicitEnv = env.EXPO_PUBLIC_APP_ENV?.trim();
  if (explicitEnv) {
    if (!VALID_APP_ENVS.includes(explicitEnv)) {
      throw new Error(
        `[AdMob Config] Invalid EXPO_PUBLIC_APP_ENV="${explicitEnv}". Expected one of: ${VALID_APP_ENVS.join(', ')}.`,
      );
    }
    return /** @type {'development' | 'preview' | 'production'} */ (explicitEnv);
  }

  const easProfile = env.EAS_BUILD_PROFILE?.trim();
  if (easProfile && VALID_APP_ENVS.includes(easProfile)) {
    return /** @type {'development' | 'preview' | 'production'} */ (easProfile);
  }

  return 'development';
}

/**
 * Parses a boolean environment flag strictly when provided.
 * @param {string | undefined} value
 * @param {string} name
 * @returns {boolean | undefined}
 */
function parseBooleanFlag(value, name) {
  if (value === undefined || value.trim() === '') {
    return undefined;
  }
  const normalized = value.trim().toLowerCase();
  if (normalized === 'true' || normalized === '1') {
    return true;
  }
  if (normalized === 'false' || normalized === '0') {
    return false;
  }
  throw new Error(
    `[AdMob Config] Invalid ${name}="${value}". Expected "true", "false", "1", or "0".`,
  );
}

/**
 * Validates all production AdMob IDs for a single platform and returns normalized IDs or errors.
 * @param {{
 *   platformLabel: string;
 *   appIdVar: string;
 *   bannerVar: string;
 *   rewardedVar: string;
 *   appId: string | undefined;
 *   bannerId: string | undefined;
 *   rewardedId: string | undefined;
 * }} input
 */
function validatePlatformProductionIds(input) {
  /** @type {string[]} */
  const errors = [];
  const appId = input.appId?.trim() || '';
  const bannerId = input.bannerId?.trim() || '';
  const rewardedId = input.rewardedId?.trim() || '';

  const appMatch = APP_ID_REGEX.exec(appId);
  if (!appId) {
    errors.push(`Missing ${input.appIdVar}.`);
  } else if (!appMatch) {
    errors.push(
      `Invalid ${input.appIdVar}="${appId}" (expected ca-app-pub-XXXXXXXXXXXXXXXX~YYYYYYYYYY).`,
    );
  } else if (appId.startsWith(GOOGLE_TEST_PUBLISHER_ID)) {
    errors.push(
      `${input.appIdVar}="${appId}" uses Google's test publisher ID and is forbidden in production.`,
    );
  }

  const bannerMatch = UNIT_ID_REGEX.exec(bannerId);
  if (!bannerId) {
    errors.push(`Missing ${input.bannerVar}.`);
  } else if (!bannerMatch) {
    errors.push(
      `Invalid ${input.bannerVar}="${bannerId}" (expected ca-app-pub-XXXXXXXXXXXXXXXX/YYYYYYYYYY).`,
    );
  } else if (bannerId.startsWith(GOOGLE_TEST_PUBLISHER_ID)) {
    errors.push(
      `${input.bannerVar}="${bannerId}" uses Google's test publisher ID and is forbidden in production.`,
    );
  }

  const rewardedMatch = UNIT_ID_REGEX.exec(rewardedId);
  if (!rewardedId) {
    errors.push(`Missing ${input.rewardedVar}.`);
  } else if (!rewardedMatch) {
    errors.push(
      `Invalid ${input.rewardedVar}="${rewardedId}" (expected ca-app-pub-XXXXXXXXXXXXXXXX/YYYYYYYYYY).`,
    );
  } else if (rewardedId.startsWith(GOOGLE_TEST_PUBLISHER_ID)) {
    errors.push(
      `${input.rewardedVar}="${rewardedId}" uses Google's test publisher ID and is forbidden in production.`,
    );
  }

  if (appMatch) {
    const publisher = appMatch[1];
    if (bannerMatch && bannerMatch[1] !== publisher) {
      errors.push(
        `${input.bannerVar} publisher (${bannerMatch[1]}) does not match ${input.appIdVar} publisher (${publisher}).`,
      );
    }
    if (rewardedMatch && rewardedMatch[1] !== publisher) {
      errors.push(
        `${input.rewardedVar} publisher (${rewardedMatch[1]}) does not match ${input.appIdVar} publisher (${publisher}).`,
      );
    }
  }

  if (bannerId && rewardedId && bannerId === rewardedId) {
    errors.push(`${input.bannerVar} and ${input.rewardedVar} must not reference the same ad unit ID.`);
  }

  return { appId, bannerId, rewardedId, errors };
}

/**
 * Resolves the effective build-time AdMob configuration and fails fast on misconfigured production builds.
 * @param {Record<string, string | undefined>} env
 */
function resolveBuildAdMobConfig(env = process.env) {
  const appEnv = resolveAppEnvironment(env);
  const explicitTestMode = parseBooleanFlag(
    env.EXPO_PUBLIC_ADMOB_TEST_MODE,
    'EXPO_PUBLIC_ADMOB_TEST_MODE',
  );

  if (appEnv === 'development' || appEnv === 'preview') {
    if (explicitTestMode === false) {
      throw new Error(
        `[AdMob Config] EXPO_PUBLIC_ADMOB_TEST_MODE=false is forbidden when environment is "${appEnv}". Development and preview builds must strictly use Google test ads.`,
      );
    }

    return {
      appEnv,
      testMode: true,
      androidAppId: ADMOB_TEST_APP_IDS.android,
      iosAppId: ADMOB_TEST_APP_IDS.ios,
      androidBannerId: ADMOB_TEST_UNIT_IDS.androidBanner,
      androidRewardedId: ADMOB_TEST_UNIT_IDS.androidRewarded,
      iosBannerId: ADMOB_TEST_UNIT_IDS.iosBanner,
      iosRewardedId: ADMOB_TEST_UNIT_IDS.iosRewarded,
    };
  }

  // Production policy: fail fast unless test mode is explicitly disabled and IDs are valid.
  if (explicitTestMode === true) {
    throw new Error(
      '[AdMob Config] Production build aborted: EXPO_PUBLIC_ADMOB_TEST_MODE=true is forbidden in production.',
    );
  }
  if (explicitTestMode === undefined) {
    throw new Error(
      '[AdMob Config] Production build aborted: EXPO_PUBLIC_ADMOB_TEST_MODE must be explicitly set to "false" for production.',
    );
  }

  const targetPlatform = (
    env.EAS_BUILD_PLATFORM ||
    env.ADMOB_VALIDATE_PLATFORM ||
    'android'
  )
    .trim()
    .toLowerCase();

  /** @type {string[]} */
  const allErrors = [];
  let androidAppId = env.EXPO_PUBLIC_ADMOB_ANDROID_APP_ID?.trim() || ADMOB_TEST_APP_IDS.android;
  let androidBannerId =
    env.EXPO_PUBLIC_ADMOB_ANDROID_BANNER?.trim() || ADMOB_TEST_UNIT_IDS.androidBanner;
  let androidRewardedId =
    env.EXPO_PUBLIC_ADMOB_ANDROID_REWARDED?.trim() || ADMOB_TEST_UNIT_IDS.androidRewarded;

  let iosAppId = env.EXPO_PUBLIC_ADMOB_IOS_APP_ID?.trim() || ADMOB_TEST_APP_IDS.ios;
  let iosBannerId = env.EXPO_PUBLIC_ADMOB_IOS_BANNER?.trim() || ADMOB_TEST_UNIT_IDS.iosBanner;
  let iosRewardedId = env.EXPO_PUBLIC_ADMOB_IOS_REWARDED?.trim() || ADMOB_TEST_UNIT_IDS.iosRewarded;

  if (targetPlatform === 'android' || targetPlatform === 'all') {
    const androidResult = validatePlatformProductionIds({
      platformLabel: 'Android',
      appIdVar: 'EXPO_PUBLIC_ADMOB_ANDROID_APP_ID',
      bannerVar: 'EXPO_PUBLIC_ADMOB_ANDROID_BANNER',
      rewardedVar: 'EXPO_PUBLIC_ADMOB_ANDROID_REWARDED',
      appId: env.EXPO_PUBLIC_ADMOB_ANDROID_APP_ID,
      bannerId: env.EXPO_PUBLIC_ADMOB_ANDROID_BANNER,
      rewardedId: env.EXPO_PUBLIC_ADMOB_ANDROID_REWARDED,
    });
    allErrors.push(...androidResult.errors);
    androidAppId = androidResult.appId;
    androidBannerId = androidResult.bannerId;
    androidRewardedId = androidResult.rewardedId;
  }

  if (targetPlatform === 'ios' || targetPlatform === 'all') {
    const iosResult = validatePlatformProductionIds({
      platformLabel: 'iOS',
      appIdVar: 'EXPO_PUBLIC_ADMOB_IOS_APP_ID',
      bannerVar: 'EXPO_PUBLIC_ADMOB_IOS_BANNER',
      rewardedVar: 'EXPO_PUBLIC_ADMOB_IOS_REWARDED',
      appId: env.EXPO_PUBLIC_ADMOB_IOS_APP_ID,
      bannerId: env.EXPO_PUBLIC_ADMOB_IOS_BANNER,
      rewardedId: env.EXPO_PUBLIC_ADMOB_IOS_REWARDED,
    });
    allErrors.push(...iosResult.errors);
    iosAppId = iosResult.appId;
    iosBannerId = iosResult.bannerId;
    iosRewardedId = iosResult.rewardedId;
  }

  if (allErrors.length > 0) {
    throw new Error(
      `[AdMob Config] Production build validation failed for platform "${targetPlatform}":\n- ${allErrors.join('\n- ')}`,
    );
  }

  return {
    appEnv,
    testMode: false,
    androidAppId,
    iosAppId,
    androidBannerId,
    androidRewardedId,
    iosBannerId,
    iosRewardedId,
  };
}

module.exports = {
  GOOGLE_TEST_PUBLISHER_ID,
  ADMOB_TEST_APP_IDS,
  ADMOB_TEST_UNIT_IDS,
  VALID_APP_ENVS,
  APP_ID_REGEX,
  UNIT_ID_REGEX,
  resolveAppEnvironment,
  parseBooleanFlag,
  resolveBuildAdMobConfig,
};
