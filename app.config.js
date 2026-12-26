const { resolveBuildAdMobConfig } = require('./scripts/admobConfig');
const { resolvePlayGamesPluginConfig } = require('./plugins/withPlayGames');

module.exports = ({ config }) => {
  const admob = resolveBuildAdMobConfig(process.env);
  const playGames = resolvePlayGamesPluginConfig(process.env);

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
    android: {
      ...(config.android || {}),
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
    },
  };
};
