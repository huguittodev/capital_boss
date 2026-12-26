import type { ExpoConfig } from 'expo/config';

type ModFn = (config: Record<string, unknown>) => Promise<Record<string, unknown>>;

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
        readonly manifest?: ModFn;
        readonly strings?: ModFn;
      };
    };
  };
};

describe('plugins/withPlayGames (Phase 1.1/1.2 Config Plugin)', () => {
  it('stays disabled (no-op) when EXPO_PUBLIC_PLAY_GAMES_APP_ID is unset or empty', () => {
    expect(resolvePlayGamesPluginConfig({})).toEqual({ enabled: false, appId: null });
    expect(resolvePlayGamesPluginConfig({ [PLAY_GAMES_APP_ID_ENV_KEY]: '   ' })).toEqual({
      enabled: false,
      appId: null,
    });

    const baseConfig: ExpoConfig = { name: 'Capital Boss', slug: 'capital-boss' };
    const orig = process.env[PLAY_GAMES_APP_ID_ENV_KEY];
    delete process.env[PLAY_GAMES_APP_ID_ENV_KEY];
    try {
      expect(withPlayGames(baseConfig, {})).toBe(baseConfig);
    } finally {
      if (orig !== undefined) {
        process.env[PLAY_GAMES_APP_ID_ENV_KEY] = orig;
      }
    }
  });

  it('accepts valid numeric Google Play Games Project IDs and rejects placeholders', () => {
    expect(
      resolvePlayGamesPluginConfig({ [PLAY_GAMES_APP_ID_ENV_KEY]: '145149838632' }),
    ).toEqual({ enabled: true, appId: '145149838632' });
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

  it('idempotently injects exact strings.xml and AndroidManifest.xml metadata for 145149838632', async () => {
    expect(PLAY_GAMES_META_DATA_NAME).toBe('com.google.android.gms.games.APP_ID');
    expect(PLAY_GAMES_STRING_RESOURCE_NAME).toBe('game_services_project_id');

    const baseConfig: ExpoConfig = { name: 'Capital Boss', slug: 'capital-boss' };
    const stringsRes = { resources: { string: [] as Array<{ $: Record<string, string>; _: string }> } };
    const manifestRes = {
      manifest: {
        application: [
          {
            $: { 'android:name': '.MainApplication' },
            'meta-data': [] as Array<{ $: Record<string, string> }>,
          },
        ],
      },
    };

    // Run plugin twice to verify idempotency (no duplicate entries)
    const once = withPlayGames(baseConfig, { appId: '145149838632' });
    expect(typeof once.mods?.android?.strings).toBe('function');
    expect(typeof once.mods?.android?.manifest).toBe('function');

    await once.mods!.android!.strings!({
      modRequest: { modName: 'strings', platform: 'android', projectRoot: '/tmp', platformProjectRoot: '/tmp' },
      modResults: stringsRes,
    });
    await once.mods!.android!.manifest!({
      modRequest: { modName: 'manifest', platform: 'android', projectRoot: '/tmp', platformProjectRoot: '/tmp' },
      modResults: manifestRes,
    });

    const twice = withPlayGames(
      { name: 'Capital Boss', slug: 'capital-boss' },
      { appId: '145149838632' },
    );
    await twice.mods!.android!.strings!({
      modRequest: { modName: 'strings', platform: 'android', projectRoot: '/tmp', platformProjectRoot: '/tmp' },
      modResults: stringsRes,
    });
    await twice.mods!.android!.manifest!({
      modRequest: { modName: 'manifest', platform: 'android', projectRoot: '/tmp', platformProjectRoot: '/tmp' },
      modResults: manifestRes,
    });

    const pgStrings = stringsRes.resources.string.filter(
      (item) => item.$.name === 'game_services_project_id',
    );
    expect(pgStrings).toHaveLength(1);
    expect(pgStrings[0]).toEqual({
      $: { name: 'game_services_project_id', translatable: 'false' },
      _: '145149838632',
    });

    const pgMeta = manifestRes.manifest.application[0]!['meta-data'].filter(
      (item) => item.$['android:name'] === 'com.google.android.gms.games.APP_ID',
    );
    expect(pgMeta).toHaveLength(1);
    expect(pgMeta[0]).toEqual({
      $: {
        'android:name': 'com.google.android.gms.games.APP_ID',
        'android:value': '@string/game_services_project_id',
      },
    });
  });
});
