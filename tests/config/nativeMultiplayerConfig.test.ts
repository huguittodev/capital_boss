interface FsModule {
  readFileSync: (filePath: string, encoding: 'utf8') => string;
}
interface PathModule {
  resolve: (...segments: string[]) => string;
  join: (...segments: string[]) => string;
}
// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as FsModule;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as PathModule;
declare const __dirname: string;

describe('Native multiplayer Expo configuration (app.config.js)', () => {
  const ROOT = path.resolve(__dirname, '..', '..');
  const baseAppJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'app.json'), 'utf8')) as {
    expo: Record<string, unknown>;
  };
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const appConfigFn = require(path.join(ROOT, 'app.config.js')) as (args: {
    config: Record<string, unknown>;
  }) => Record<string, unknown>;

  const savedEnv: Record<string, string | undefined> = {};
  const KEYS = [
    'EXPO_PUBLIC_APP_ENV',
    'EXPO_PUBLIC_ADMOB_TEST_MODE',
    'EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME',
  ];

  beforeEach(() => {
    for (const k of KEYS) {
      savedEnv[k] = process.env[k];
    }
    process.env.EXPO_PUBLIC_APP_ENV = 'development';
    process.env.EXPO_PUBLIC_ADMOB_TEST_MODE = 'true';
    delete process.env.EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME;
  });

  afterEach(() => {
    for (const k of KEYS) {
      if (savedEnv[k] === undefined) delete process.env[k];
      else process.env[k] = savedEnv[k];
    }
  });

  it('enables expo-secure-store Android backup exclusion while preserving com.capitalboss.app', () => {
    const resolved = appConfigFn({ config: JSON.parse(JSON.stringify(baseAppJson.expo)) });
    const plugins = resolved.plugins as unknown[];
    const securePlugin = plugins.find(
      (entry) => Array.isArray(entry) && entry[0] === 'expo-secure-store',
    ) as [string, { configureAndroidBackup: boolean }] | undefined;

    expect(securePlugin).toEqual(['expo-secure-store', { configureAndroidBackup: true }]);
    expect((resolved.android as { package: string }).package).toBe('com.capitalboss.app');

    const googlePlugin = plugins.find(
      (entry) =>
        entry === '@react-native-google-signin/google-signin' ||
        (Array.isArray(entry) && entry[0] === '@react-native-google-signin/google-signin'),
    );
    expect(googlePlugin).toBeUndefined();
    expect((resolved.extra as { multiplayer: { googleIosUrlSchemeConfigured: boolean } }).multiplayer).toEqual({
      googleIosUrlSchemeConfigured: false,
    });
  });

  it('adds @react-native-google-signin/google-signin plugin without Firebase when valid iosUrlScheme is supplied', () => {
    process.env.EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME = 'com.googleusercontent.apps.123456-abc';
    const resolved = appConfigFn({ config: JSON.parse(JSON.stringify(baseAppJson.expo)) });
    const plugins = resolved.plugins as unknown[];
    const googlePlugin = plugins.find(
      (entry) => Array.isArray(entry) && entry[0] === '@react-native-google-signin/google-signin',
    );
    expect(googlePlugin).toEqual([
      '@react-native-google-signin/google-signin',
      { iosUrlScheme: 'com.googleusercontent.apps.123456-abc' },
    ]);
    expect((resolved.extra as { multiplayer: { googleIosUrlSchemeConfigured: boolean } }).multiplayer).toEqual({
      googleIosUrlSchemeConfigured: true,
    });
  });
});
