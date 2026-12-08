import {
  ADMOB_TEST_APP_IDS,
  ADMOB_TEST_IDS,
  resolveRuntimeAdConfig,
} from '@/config/ads';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const buildAdMob = require('../../scripts/admobConfig') as {
  ADMOB_TEST_APP_IDS: { android: string; ios: string };
  ADMOB_TEST_UNIT_IDS: {
    androidBanner: string;
    androidRewarded: string;
    iosBanner: string;
    iosRewarded: string;
  };
  resolveBuildAdMobConfig: (env?: Record<string, string | undefined>) => {
    appEnv: string;
    testMode: boolean;
    androidAppId: string;
    iosAppId: string;
    androidBannerId: string;
    androidRewardedId: string;
  };
};

const PROD_ANDROID_ENV = {
  EXPO_PUBLIC_APP_ENV: 'production',
  EXPO_PUBLIC_ADMOB_TEST_MODE: 'false',
  EAS_BUILD_PLATFORM: 'android',
  EXPO_PUBLIC_ADMOB_ANDROID_APP_ID: 'ca-app-pub-1111111111111111~2222222222',
  EXPO_PUBLIC_ADMOB_ANDROID_BANNER: 'ca-app-pub-1111111111111111/3333333333',
  EXPO_PUBLIC_ADMOB_ANDROID_REWARDED: 'ca-app-pub-1111111111111111/4444444444',
};

describe('AdMob environment isolation & validation policy', () => {
  it('enforces Google official test IDs in development and preview even when production IDs are set', () => {
    for (const appEnv of ['development', 'preview'] as const) {
      const buildCfg = buildAdMob.resolveBuildAdMobConfig({
        ...PROD_ANDROID_ENV,
        EXPO_PUBLIC_APP_ENV: appEnv,
        EXPO_PUBLIC_ADMOB_TEST_MODE: 'true',
      });
      expect(buildCfg.appEnv).toBe(appEnv);
      expect(buildCfg.testMode).toBe(true);
      expect(buildCfg.androidAppId).toBe(buildAdMob.ADMOB_TEST_APP_IDS.android);
      expect(buildCfg.androidBannerId).toBe(buildAdMob.ADMOB_TEST_UNIT_IDS.androidBanner);
      expect(buildCfg.androidRewardedId).toBe(buildAdMob.ADMOB_TEST_UNIT_IDS.androidRewarded);

      const runtimeCfg = resolveRuntimeAdConfig(
        {
          appEnv,
          testMode: 'true',
          androidAppId: PROD_ANDROID_ENV.EXPO_PUBLIC_ADMOB_ANDROID_APP_ID,
          androidBanner: PROD_ANDROID_ENV.EXPO_PUBLIC_ADMOB_ANDROID_BANNER,
          androidRewarded: PROD_ANDROID_ENV.EXPO_PUBLIC_ADMOB_ANDROID_REWARDED,
        },
        'android',
      );
      expect(runtimeCfg.isTestMode).toBe(true);
      expect(runtimeCfg.isMisconfiguredProduction).toBe(false);
      expect(runtimeCfg.bannerUnitId).toBe(ADMOB_TEST_IDS.ANDROID_BANNER);
      expect(runtimeCfg.rewardedUnitId).toBe(ADMOB_TEST_IDS.ANDROID_REWARDED);
    }
  });

  it('rejects EXPO_PUBLIC_ADMOB_TEST_MODE=false in development and preview builds', () => {
    expect(() =>
      buildAdMob.resolveBuildAdMobConfig({
        EXPO_PUBLIC_APP_ENV: 'development',
        EXPO_PUBLIC_ADMOB_TEST_MODE: 'false',
      }),
    ).toThrow(/forbidden/i);

    expect(() =>
      buildAdMob.resolveBuildAdMobConfig({
        EXPO_PUBLIC_APP_ENV: 'preview',
        EXPO_PUBLIC_ADMOB_TEST_MODE: 'false',
      }),
    ).toThrow(/forbidden/i);
  });

  it('accepts valid non-test AdMob IDs in production with matching publisher IDs', () => {
    const buildCfg = buildAdMob.resolveBuildAdMobConfig(PROD_ANDROID_ENV);
    expect(buildCfg.appEnv).toBe('production');
    expect(buildCfg.testMode).toBe(false);
    expect(buildCfg.androidAppId).toBe(PROD_ANDROID_ENV.EXPO_PUBLIC_ADMOB_ANDROID_APP_ID);
    expect(buildCfg.androidBannerId).toBe(PROD_ANDROID_ENV.EXPO_PUBLIC_ADMOB_ANDROID_BANNER);
    expect(buildCfg.androidRewardedId).toBe(PROD_ANDROID_ENV.EXPO_PUBLIC_ADMOB_ANDROID_REWARDED);

    const runtimeCfg = resolveRuntimeAdConfig(
      {
        appEnv: 'production',
        testMode: 'false',
        androidAppId: PROD_ANDROID_ENV.EXPO_PUBLIC_ADMOB_ANDROID_APP_ID,
        androidBanner: PROD_ANDROID_ENV.EXPO_PUBLIC_ADMOB_ANDROID_BANNER,
        androidRewarded: PROD_ANDROID_ENV.EXPO_PUBLIC_ADMOB_ANDROID_REWARDED,
        umpDebugGeography: 'EEA',
      },
      'android',
    );
    expect(runtimeCfg.isTestMode).toBe(false);
    expect(runtimeCfg.isMisconfiguredProduction).toBe(false);
    expect(runtimeCfg.bannerUnitId).toBe(PROD_ANDROID_ENV.EXPO_PUBLIC_ADMOB_ANDROID_BANNER);
    expect(runtimeCfg.rewardedUnitId).toBe(PROD_ANDROID_ENV.EXPO_PUBLIC_ADMOB_ANDROID_REWARDED);
    // Debug geography is suppressed automatically in production builds.
    expect(runtimeCfg.umpDebugGeography).toBe('DISABLED');
  });

  it('rejects production builds with missing, malformed, test, duplicate, or mismatched IDs', () => {
    const invalidBuildCases: Record<string, string | undefined>[] = [
      { EXPO_PUBLIC_APP_ENV: 'production', EXPO_PUBLIC_ADMOB_TEST_MODE: 'false' },
      { ...PROD_ANDROID_ENV, EXPO_PUBLIC_ADMOB_TEST_MODE: 'true' },
      { ...PROD_ANDROID_ENV, EXPO_PUBLIC_ADMOB_TEST_MODE: undefined },
      {
        ...PROD_ANDROID_ENV,
        EXPO_PUBLIC_ADMOB_ANDROID_APP_ID: ADMOB_TEST_APP_IDS.ANDROID,
        EXPO_PUBLIC_ADMOB_ANDROID_BANNER: ADMOB_TEST_IDS.ANDROID_BANNER,
        EXPO_PUBLIC_ADMOB_ANDROID_REWARDED: ADMOB_TEST_IDS.ANDROID_REWARDED,
      },
      {
        ...PROD_ANDROID_ENV,
        EXPO_PUBLIC_ADMOB_ANDROID_BANNER: 'ca-app-pub-9999999999999999/3333333333',
      },
      {
        ...PROD_ANDROID_ENV,
        EXPO_PUBLIC_ADMOB_ANDROID_REWARDED: PROD_ANDROID_ENV.EXPO_PUBLIC_ADMOB_ANDROID_BANNER,
      },
      {
        ...PROD_ANDROID_ENV,
        EXPO_PUBLIC_ADMOB_ANDROID_BANNER: 'invalid-unit-id',
      },
    ];

    for (const env of invalidBuildCases) {
      expect(() => buildAdMob.resolveBuildAdMobConfig(env)).toThrow();
    }
  });

  it('fails closed at runtime when production configuration is incomplete or invalid', () => {
    const missingUnits = resolveRuntimeAdConfig(
      {
        appEnv: 'production',
        testMode: 'false',
      },
      'android',
    );
    expect(missingUnits.isMisconfiguredProduction).toBe(true);
    expect(missingUnits.isTestMode).toBe(false);
    expect(missingUnits.bannerUnitId).toBe('');
    expect(missingUnits.rewardedUnitId).toBe('');

    const testModeInProd = resolveRuntimeAdConfig(
      {
        appEnv: 'production',
        testMode: 'true',
        androidAppId: PROD_ANDROID_ENV.EXPO_PUBLIC_ADMOB_ANDROID_APP_ID,
        androidBanner: PROD_ANDROID_ENV.EXPO_PUBLIC_ADMOB_ANDROID_BANNER,
        androidRewarded: PROD_ANDROID_ENV.EXPO_PUBLIC_ADMOB_ANDROID_REWARDED,
      },
      'android',
    );
    expect(testModeInProd.isMisconfiguredProduction).toBe(true);
    expect(testModeInProd.rewardedUnitId).toBe('');
  });
});
