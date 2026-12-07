const { expo: baseExpo } = require('./app.json');

const ANDROID_TEST_APP_ID = 'ca-app-pub-3940256099942544~3347511713';
const IOS_TEST_APP_ID = 'ca-app-pub-3940256099942544~1458002511';

module.exports = () => {
  const androidAppId =
    process.env.EXPO_PUBLIC_ADMOB_ANDROID_APP_ID || ANDROID_TEST_APP_ID;
  const iosAppId =
    process.env.EXPO_PUBLIC_ADMOB_IOS_APP_ID || IOS_TEST_APP_ID;

  const plugins = (baseExpo.plugins || []).map((entry) => {
    if (Array.isArray(entry) && entry[0] === 'react-native-google-mobile-ads') {
      return [
        'react-native-google-mobile-ads',
        {
          ...entry[1],
          androidAppId,
          iosAppId,
        },
      ];
    }
    return entry;
  });

  return {
    ...baseExpo,
    plugins,
  };
};
