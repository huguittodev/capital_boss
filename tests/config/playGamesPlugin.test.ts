import type { ExpoConfig } from 'expo/config';

const {
  PLAY_GAMES_APP_ID_ENV_KEY,
  PLAY_GAMES_META_DATA_NAME,
  PLAY_GAMES_STRING_RESOURCE_NAME,
  resolvePlayGamesPluginConfig,
  withPlayGames,
} = require('../../plugins/withPlayGames') as {
  PLAY_GAMES_APP_ID_ENV_KEY: string;
  PLAY_GAMES_META_DATA_NAME: string;
  PLAY_GAMES_STRING_RESOURCE_NAME: string;
  resolvePlayGamesPluginConfig: (
    env?: Record<string, string | undefined>,
    explicitAppId?: string,
  ) => { readonly enabled: boolean; readonly appId: string | null };
  withPlayGames: (
    config: ExpoConfig,
    props?: { readonly appId?: string },
  ) => ExpoConfig & {
    readonly mods?: {
      readonly android?: {
        readonly manifest?: unknown;
        readonly strings?: unknown;
      };
    };
  };
};

describe('plugins/withPlayGames (Phase 1.1 Config Plugin)', () => {
  it('stays disabled (no-op) when EXPO_PUBLIC_PLAY_GAMES_APP_ID is unset or empty', () => {
    expect(resolvePlayGamesPluginConfig({})).toEqual({ enabled: false, appId: null });
    expect(resolvePlayGamesPluginConfig({ [PLAY_GAMES_APP_ID_ENV_KEY]: '   ' })).toEqual({
      enabled: false,
      appId: null,
    });

    const baseConfig: ExpoConfig = { name: 'Capital Boss', slug: 'capital-boss' };
    expect(withPlayGames(baseConfig, {})).toBe(baseConfig);
  });

  it('accepts valid numeric Google Play Games Project IDs and rejects placeholders', () => {
    expect(
      resolvePlayGamesPluginConfig({ [PLAY_GAMES_APP_ID_ENV_KEY]: '123456789012' }),
    ).toEqual({ enabled: true, appId: '123456789012' });
    expect(resolvePlayGamesPluginConfig({}, '987654321098')).toEqual({
      enabled: true,
      appId: '987654321098',
    });

    expect(() =>
      resolvePlayGamesPluginConfig({ [PLAY_GAMES_APP_ID_ENV_KEY]: 'YOUR_APP_ID' }),
    ).toThrow(/numeric/i);
    expect(() =>
      resolvePlayGamesPluginConfig({ [PLAY_GAMES_APP_ID_ENV_KEY]: '12345' }),
    ).toThrow(/numeric/i);
    expect(() =>
      resolvePlayGamesPluginConfig({ [PLAY_GAMES_APP_ID_ENV_KEY]: '123456abc789' }),
    ).toThrow(/numeric/i);
  });

  it('registers Android manifest & strings.xml mods cleanly when a valid ID is supplied', () => {
    expect(PLAY_GAMES_META_DATA_NAME).toBe('com.google.android.gms.games.APP_ID');
    expect(PLAY_GAMES_STRING_RESOURCE_NAME).toBe('game_services_project_id');

    const baseConfig: ExpoConfig = { name: 'Capital Boss', slug: 'capital-boss' };
    const modified = withPlayGames(baseConfig, { appId: '123456789012' });
    expect(typeof modified.mods?.android?.manifest).toBe('function');
    expect(typeof modified.mods?.android?.strings).toBe('function');
  });
});
