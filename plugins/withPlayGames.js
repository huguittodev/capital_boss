const { AndroidConfig, withAndroidManifest, withStringsXml } = require('@expo/config-plugins');

const PLAY_GAMES_APP_ID_ENV_KEY = 'EXPO_PUBLIC_PLAY_GAMES_APP_ID';
const PLAY_GAMES_META_DATA_NAME = 'com.google.android.gms.games.APP_ID';
const PLAY_GAMES_STRING_RESOURCE_NAME = 'game_services_project_id';
const VALID_PLAY_GAMES_APP_ID_REGEX = /^\d{6,20}$/;

/**
 * Resolves and validates the numeric Google Play Games Services Project ID.
 * - Empty / undefined: safe no-op (`enabled: false`) so builds never receive fake placeholders.
 * - Valid numeric ID (6-20 digits): enables manifest + strings.xml injection.
 * - Any non-numeric value: throws immediately to block misconfigured Android builds.
 */
function resolvePlayGamesPluginConfig(env = process.env, explicitAppId = undefined) {
  const rawSource = explicitAppId !== undefined ? explicitAppId : env[PLAY_GAMES_APP_ID_ENV_KEY];
  if (rawSource === undefined || rawSource === null) {
    return { enabled: false, appId: null };
  }

  const trimmed = String(rawSource).trim();
  if (trimmed.length === 0) {
    return { enabled: false, appId: null };
  }

  if (!VALID_PLAY_GAMES_APP_ID_REGEX.test(trimmed)) {
    throw new Error(
      `Invalid ${PLAY_GAMES_APP_ID_ENV_KEY} value. Expected a numeric Google Play Games Project ID (6-20 digits), without placeholders.`,
    );
  }

  return { enabled: true, appId: trimmed };
}

/**
 * Expo Config Plugin for Google Play Games Services v2.
 * Idempotently injects `game_services_project_id` into `strings.xml` and
 * `com.google.android.gms.games.APP_ID` into `AndroidManifest.xml` when configured.
 */
function withPlayGames(config, props = {}) {
  const resolved = resolvePlayGamesPluginConfig(process.env, props && props.appId);
  if (!resolved.enabled || !resolved.appId) {
    return config;
  }

  const nextWithStrings = withStringsXml(config, (modConfig) => {
    modConfig.modResults = AndroidConfig.Strings.setStringItem(
      [
        {
          $: {
            name: PLAY_GAMES_STRING_RESOURCE_NAME,
            translatable: 'false',
          },
          _: resolved.appId,
        },
      ],
      modConfig.modResults,
    );
    return modConfig;
  });

  return withAndroidManifest(nextWithStrings, (modConfig) => {
    const mainApplication = AndroidConfig.Manifest.getMainApplicationOrThrow(modConfig.modResults);
    AndroidConfig.Manifest.addMetaDataItemToMainApplication(
      mainApplication,
      PLAY_GAMES_META_DATA_NAME,
      `@string/${PLAY_GAMES_STRING_RESOURCE_NAME}`,
    );
    return modConfig;
  });
}

module.exports = withPlayGames;
module.exports.PLAY_GAMES_APP_ID_ENV_KEY = PLAY_GAMES_APP_ID_ENV_KEY;
module.exports.PLAY_GAMES_META_DATA_NAME = PLAY_GAMES_META_DATA_NAME;
module.exports.PLAY_GAMES_STRING_RESOURCE_NAME = PLAY_GAMES_STRING_RESOURCE_NAME;
module.exports.resolvePlayGamesPluginConfig = resolvePlayGamesPluginConfig;
module.exports.withPlayGames = withPlayGames;
