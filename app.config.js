const { resolveBuildAdMobConfig } = require('./scripts/admobConfig');

module.exports = ({ config }) => {
  const admob = resolveBuildAdMobConfig(process.env);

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

  return {
    ...config,
    plugins,
    extra: {
      ...(config.extra || {}),
      admob: {
        appEnv: admob.appEnv,
        testMode: admob.testMode,
      },
    },
  };
};
