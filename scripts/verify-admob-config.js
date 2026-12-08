// @ts-check
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { XML } = require('@expo/config-plugins');
const adMobPluginExport = require('react-native-google-mobile-ads/app.plugin');
const withAdMobPlugin = adMobPluginExport.default || adMobPluginExport;

const {
  ADMOB_TEST_APP_IDS,
  resolveBuildAdMobConfig,
} = require('./admobConfig');

const ROOT = path.resolve(__dirname, '..');
const baseAppJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'app.json'), 'utf8'));
const appConfigFn = require(path.join(ROOT, 'app.config.js'));

const SYNTHETIC_PROD_ENV = {
  EXPO_PUBLIC_APP_ENV: 'production',
  EXPO_PUBLIC_ADMOB_TEST_MODE: 'false',
  EAS_BUILD_PLATFORM: 'android',
  EXPO_PUBLIC_ADMOB_ANDROID_APP_ID: 'ca-app-pub-1111111111111111~2222222222',
  EXPO_PUBLIC_ADMOB_ANDROID_BANNER: 'ca-app-pub-1111111111111111/3333333333',
  EXPO_PUBLIC_ADMOB_ANDROID_REWARDED: 'ca-app-pub-1111111111111111/4444444444',
};

const ADMOB_ENV_KEYS = [
  'EXPO_PUBLIC_APP_ENV',
  'EXPO_PUBLIC_ADMOB_TEST_MODE',
  'EAS_BUILD_PROFILE',
  'EAS_BUILD_PLATFORM',
  'ADMOB_VALIDATE_PLATFORM',
  'EXPO_PUBLIC_ADMOB_ANDROID_APP_ID',
  'EXPO_PUBLIC_ADMOB_IOS_APP_ID',
  'EXPO_PUBLIC_ADMOB_ANDROID_BANNER',
  'EXPO_PUBLIC_ADMOB_ANDROID_REWARDED',
  'EXPO_PUBLIC_ADMOB_IOS_BANNER',
  'EXPO_PUBLIC_ADMOB_IOS_REWARDED',
];

function cloneBaseConfig() {
  return JSON.parse(JSON.stringify(baseAppJson.expo));
}

function withTemporaryEnv(overrides, fn) {
  const backup = {};
  for (const key of ADMOB_ENV_KEYS) {
    backup[key] = process.env[key];
    delete process.env[key];
  }
  for (const [k, v] of Object.entries(overrides)) {
    if (v !== undefined) {
      process.env[k] = v;
    }
  }
  try {
    return fn();
  } finally {
    for (const key of ADMOB_ENV_KEYS) {
      if (backup[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = backup[key];
      }
    }
  }
}

async function compileAndroidManifestMeta(resolvedConfig) {
  const admobPluginEntry = resolvedConfig.plugins.find(
    (entry) => Array.isArray(entry) && entry[0] === 'react-native-google-mobile-ads',
  );
  assert.ok(admobPluginEntry, 'Missing react-native-google-mobile-ads plugin in resolved config');

  const baseForPlugin = {
    ...cloneBaseConfig(),
    _internal: { projectRoot: ROOT },
  };
  const pluginApplied = withAdMobPlugin(baseForPlugin, admobPluginEntry[1]);
  const manifestMod = pluginApplied.mods?.android?.manifest;
  assert.equal(typeof manifestMod, 'function', 'Expected Android manifest mod on AdMob plugin');

  const baseManifest = await XML.parseXMLAsync(
    '<manifest xmlns:android="http://schemas.android.com/apk/res/android"><application android:name=".MainApplication" /></manifest>',
  );
  const modResult = await manifestMod({
    ...pluginApplied,
    modRequest: {
      platform: 'android',
      modName: 'manifest',
      projectRoot: ROOT,
      platformProjectRoot: path.join(ROOT, 'android'),
      introspect: true,
    },
    modResults: baseManifest,
    modRawConfig: pluginApplied,
  });

  const metaItems = modResult.modResults.manifest.application[0]['meta-data'] || [];
  const metaMap = {};
  for (const item of metaItems) {
    metaMap[item.$['android:name']] = item.$['android:value'];
  }
  return metaMap;
}

async function main() {
  const summaryRows = [];

  // 1. Development profile ignores prod IDs if present and forces Google test IDs.
  const devResolved = withTemporaryEnv(
    {
      ...SYNTHETIC_PROD_ENV,
      EXPO_PUBLIC_APP_ENV: 'development',
      EXPO_PUBLIC_ADMOB_TEST_MODE: 'true',
    },
    () => appConfigFn({ config: cloneBaseConfig() }),
  );
  const devMeta = await compileAndroidManifestMeta(devResolved);
  assert.equal(devMeta['com.google.android.gms.ads.APPLICATION_ID'], ADMOB_TEST_APP_IDS.android);
  assert.equal(devMeta['com.google.android.gms.ads.DELAY_APP_MEASUREMENT_INIT'], 'true');
  assert.equal(devMeta['com.google.android.gms.ads.flag.OPTIMIZE_INITIALIZATION'], 'true');
  assert.equal(devMeta['com.google.android.gms.ads.flag.OPTIMIZE_AD_LOADING'], 'true');
  assert.equal(devResolved.extra.admob.testMode, true);
  summaryRows.push({
    profile: 'development',
    appEnv: devResolved.extra.admob.appEnv,
    testMode: devResolved.extra.admob.testMode,
    manifestAppId: devMeta['com.google.android.gms.ads.APPLICATION_ID'],
  });

  // 2. Preview profile ignores prod IDs if present and forces Google test IDs.
  const previewResolved = withTemporaryEnv(
    {
      ...SYNTHETIC_PROD_ENV,
      EXPO_PUBLIC_APP_ENV: 'preview',
      EXPO_PUBLIC_ADMOB_TEST_MODE: 'true',
    },
    () => appConfigFn({ config: cloneBaseConfig() }),
  );
  const previewMeta = await compileAndroidManifestMeta(previewResolved);
  assert.equal(
    previewMeta['com.google.android.gms.ads.APPLICATION_ID'],
    ADMOB_TEST_APP_IDS.android,
  );
  assert.equal(previewMeta['com.google.android.gms.ads.DELAY_APP_MEASUREMENT_INIT'], 'true');
  assert.equal(previewResolved.extra.admob.testMode, true);
  summaryRows.push({
    profile: 'preview',
    appEnv: previewResolved.extra.admob.appEnv,
    testMode: previewResolved.extra.admob.testMode,
    manifestAppId: previewMeta['com.google.android.gms.ads.APPLICATION_ID'],
  });

  // 3. Production profile accepts valid real IDs + EXPO_PUBLIC_ADMOB_TEST_MODE=false.
  const prodResolved = withTemporaryEnv(SYNTHETIC_PROD_ENV, () =>
    appConfigFn({ config: cloneBaseConfig() }),
  );
  const prodMeta = await compileAndroidManifestMeta(prodResolved);
  assert.equal(
    prodMeta['com.google.android.gms.ads.APPLICATION_ID'],
    SYNTHETIC_PROD_ENV.EXPO_PUBLIC_ADMOB_ANDROID_APP_ID,
  );
  assert.equal(prodMeta['com.google.android.gms.ads.DELAY_APP_MEASUREMENT_INIT'], 'true');
  assert.equal(prodResolved.extra.admob.testMode, false);
  summaryRows.push({
    profile: 'production (valid)',
    appEnv: prodResolved.extra.admob.appEnv,
    testMode: prodResolved.extra.admob.testMode,
    manifestAppId: prodMeta['com.google.android.gms.ads.APPLICATION_ID'],
  });

  // 4. Verify ProGuard rules and release minification setting.
  const buildProps = prodResolved.plugins.find(
    (entry) => Array.isArray(entry) && entry[0] === 'expo-build-properties',
  );
  assert.ok(buildProps, 'Missing expo-build-properties plugin');
  assert.equal(buildProps[1].android.enableMinifyInReleaseBuilds, false);
  assert.ok(
    buildProps[1].android.extraProguardRules.includes('com.google.android.ump.**'),
    'Missing UMP ProGuard keep rule',
  );

  // 5. Negative guardrail tests — must fail fast with explicit Errors.
  const negativeCases = [
    [
      'production missing IDs',
      { EXPO_PUBLIC_APP_ENV: 'production', EXPO_PUBLIC_ADMOB_TEST_MODE: 'false' },
    ],
    [
      'production with test IDs',
      {
        EXPO_PUBLIC_APP_ENV: 'production',
        EXPO_PUBLIC_ADMOB_TEST_MODE: 'false',
        EXPO_PUBLIC_ADMOB_ANDROID_APP_ID: ADMOB_TEST_APP_IDS.android,
        EXPO_PUBLIC_ADMOB_ANDROID_BANNER: 'ca-app-pub-3940256099942544/6300978111',
        EXPO_PUBLIC_ADMOB_ANDROID_REWARDED: 'ca-app-pub-3940256099942544/5224354917',
      },
    ],
    [
      'production with TEST_MODE=true',
      { ...SYNTHETIC_PROD_ENV, EXPO_PUBLIC_ADMOB_TEST_MODE: 'true' },
    ],
    [
      'production with mismatched publisher ID',
      {
        ...SYNTHETIC_PROD_ENV,
        EXPO_PUBLIC_ADMOB_ANDROID_BANNER: 'ca-app-pub-9999999999999999/3333333333',
      },
    ],
    [
      'production with duplicate banner and rewarded unit IDs',
      {
        ...SYNTHETIC_PROD_ENV,
        EXPO_PUBLIC_ADMOB_ANDROID_REWARDED: SYNTHETIC_PROD_ENV.EXPO_PUBLIC_ADMOB_ANDROID_BANNER,
      },
    ],
    [
      'preview with TEST_MODE=false',
      { EXPO_PUBLIC_APP_ENV: 'preview', EXPO_PUBLIC_ADMOB_TEST_MODE: 'false' },
    ],
  ];

  for (const [label, env] of negativeCases) {
    assert.throws(
      () => resolveBuildAdMobConfig(env),
      Error,
      `Expected validation failure for "${label}"`,
    );
  }

  console.log('AdMob configuration & AndroidManifest verification passed:');
  console.table(summaryRows);
  console.log(`Negative guardrail assertions passed: ${negativeCases.length}/${negativeCases.length}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
