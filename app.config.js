const { resolveBuildAdMobConfig } = require('./scripts/admobConfig');
const { resolvePlayGamesPluginConfig } = require('./plugins/withPlayGames');
const { resolveLocalDevCleartextConfig } = require('./plugins/withLocalDevCleartext');

module.exports = ({ config }) => {
  const admob = resolveBuildAdMobConfig(process.env);
  const playGames = resolvePlayGamesPluginConfig(process.env);
  const localCleartext = resolveLocalDevCleartextConfig(process.env);
  const iosGoogleScheme = (process.env.EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME || '').trim();
  const hasIosGoogleScheme = iosGoogleScheme.startsWith('com.googleusercontent.apps.');
  const requestedDevPkg = (process.env.EXPO_PUBLIC_ANDROID_DEV_PACKAGE || '').trim();
  const useSideBySideDevPkg =
    admob.appEnv === 'development' && requestedDevPkg === 'com.capitalboss.app.dev';

  const plugins = (config.plugins || []).map((entry) => {
    if (Array.isArray(entry) && entry[0] === 'react-native-google-mobile-ads') {
      return [
        'react-native-google-mobile-ads',
        {
          ...entry[1],
          androidAppId: admob.androidAppId,
          iosAppId: admob.iosAppId,
          delayAppMeasurementInit: true,
          optimizeInitialization: true,
          optimizeAdLoading: true,
        },
      ];
    }
    return entry;
  });

  if (!plugins.some((entry) => entry === './plugins/withPlayGames' || (Array.isArray(entry) && entry[0] === './plugins/withPlayGames'))) {
    plugins.push('./plugins/withPlayGames');
  }

  // Phase 2.1.1: SecureStore Android Auto Backup exclusion rules (app.json stays untouched).
  if (!plugins.some((entry) => entry === 'expo-secure-store' || (Array.isArray(entry) && entry[0] === 'expo-secure-store'))) {
    plugins.push(['expo-secure-store', { configureAndroidBackup: true }]);
  }

  // Phase 2.1.1: Google Sign-In without Firebase only requires plugin configuration when iOS reversed URL scheme is supplied.
  // Android autolinks natively using android.package (`com.capitalboss.app`) and Google Cloud Android OAuth client SHA-1.
  if (
    hasIosGoogleScheme &&
    !plugins.some(
      (entry) =>
        entry === '@react-native-google-signin/google-signin' ||
        (Array.isArray(entry) && entry[0] === '@react-native-google-signin/google-signin'),
    )
  ) {
    plugins.push(['@react-native-google-signin/google-signin', { iosUrlScheme: iosGoogleScheme }]);
  }

  // Phase 2.3.1: Development-only narrowly scoped cleartext HTTP exception for local Supabase.
  if (
    localCleartext.enabled &&
    !plugins.some(
      (entry) =>
        entry === './plugins/withLocalDevCleartext' ||
        (Array.isArray(entry) && entry[0] === './plugins/withLocalDevCleartext'),
    )
  ) {
    plugins.push('./plugins/withLocalDevCleartext');
  }

  const baseBlocked = Array.isArray(config.android?.blockedPermissions)
    ? [...config.android.blockedPermissions]
    : [];
  if (
    admob.appEnv !== 'development' &&
    !baseBlocked.includes('android.permission.SYSTEM_ALERT_WINDOW')
  ) {
    baseBlocked.push('android.permission.SYSTEM_ALERT_WINDOW');
  }

  return {
    ...config,
    name: useSideBySideDevPkg ? 'Capital Boss Dev' : config.name,
    android: {
      ...(config.android || {}),
      ...(useSideBySideDevPkg ? { package: 'com.capitalboss.app.dev' } : {}),
      blockedPermissions: baseBlocked,
    },
    plugins,
    extra: {
      ...(config.extra || {}),
      admob: {
        appEnv: admob.appEnv,
        testMode: admob.testMode,
      },
      playGames: {
        configured: playGames.enabled,
      },
      multiplayer: {
        googleIosUrlSchemeConfigured: hasIosGoogleScheme,
        devSideBySidePackage: useSideBySideDevPkg,
        localCleartextEnabled: localCleartext.enabled,
      },
    },
  };
};
