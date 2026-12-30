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
    'EXPO_PUBLIC_ANDROID_DEV_PACKAGE',
    'EXPO_PUBLIC_ALLOW_LOCAL_CLEARTEXT',
    'EXPO_PUBLIC_LOCAL_CLEARTEXT_HOST',
  ];

  beforeEach(() => {
    for (const k of KEYS) {
      savedEnv[k] = process.env[k];
    }
    process.env.EXPO_PUBLIC_APP_ENV = 'development';
    process.env.EXPO_PUBLIC_ADMOB_TEST_MODE = 'true';
    delete process.env.EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME;
    delete process.env.EXPO_PUBLIC_ANDROID_DEV_PACKAGE;
    delete process.env.EXPO_PUBLIC_ALLOW_LOCAL_CLEARTEXT;
    delete process.env.EXPO_PUBLIC_LOCAL_CLEARTEXT_HOST;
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
      devSideBySidePackage: false,
      localCleartextEnabled: false,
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
      devSideBySidePackage: false,
      localCleartextEnabled: false,
    });
  });

  it('enables side-by-side com.capitalboss.app.dev and scoped cleartext ONLY in development', () => {
    process.env.EXPO_PUBLIC_ANDROID_DEV_PACKAGE = 'com.capitalboss.app.dev';
    process.env.EXPO_PUBLIC_ALLOW_LOCAL_CLEARTEXT = 'true';
    process.env.EXPO_PUBLIC_LOCAL_CLEARTEXT_HOST = '192.168.0.17';
    const devResolved = appConfigFn({ config: JSON.parse(JSON.stringify(baseAppJson.expo)) });
    expect((devResolved.android as { package: string }).package).toBe('com.capitalboss.app.dev');
    expect(devResolved.name).toBe('Capital Boss Dev');
    expect((devResolved.plugins as unknown[]).includes('./plugins/withLocalDevCleartext')).toBe(true);
    expect((devResolved.extra as { multiplayer: Record<string, boolean> }).multiplayer).toEqual({
      googleIosUrlSchemeConfigured: false,
      devSideBySidePackage: true,
      localCleartextEnabled: true,
    });

    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { buildNetworkSecurityConfigXml, resolveLocalDevCleartextConfig } = require(
      path.join(ROOT, 'plugins/withLocalDevCleartext.js'),
    ) as {
      resolveLocalDevCleartextConfig: (env: Record<string, string>) => { enabled: boolean; hosts: string[] };
      buildNetworkSecurityConfigXml: (hosts: string[]) => string;
    };
    const xml = buildNetworkSecurityConfigXml(resolveLocalDevCleartextConfig({
      EXPO_PUBLIC_APP_ENV: 'development',
      EXPO_PUBLIC_ALLOW_LOCAL_CLEARTEXT: 'true',
      EXPO_PUBLIC_LOCAL_CLEARTEXT_HOST: '192.168.0.17',
    }).hosts);
    expect(xml).toContain('cleartextTrafficPermitted="false"');
    expect(xml).toContain('<domain includeSubdomains="false">192.168.0.17</domain>');

    // Production MUST ignore dev package & cleartext opt-in
    process.env.EXPO_PUBLIC_APP_ENV = 'production';
    process.env.EXPO_PUBLIC_ADMOB_TEST_MODE = 'false';
    process.env.EXPO_PUBLIC_ADMOB_ANDROID_APP_ID = 'ca-app-pub-1234567890123456~1234567890';
    process.env.EXPO_PUBLIC_ADMOB_ANDROID_BANNER = 'ca-app-pub-1234567890123456/1111111111';
    process.env.EXPO_PUBLIC_ADMOB_ANDROID_REWARDED = 'ca-app-pub-1234567890123456/2222222222';
    const prodResolved = appConfigFn({ config: JSON.parse(JSON.stringify(baseAppJson.expo)) });
    expect((prodResolved.android as { package: string }).package).toBe('com.capitalboss.app');
    expect(prodResolved.name).toBe('Capital Boss');
    expect((prodResolved.plugins as unknown[]).includes('./plugins/withLocalDevCleartext')).toBe(false);
    expect((prodResolved.extra as { multiplayer: Record<string, boolean> }).multiplayer.localCleartextEnabled).toBe(false);
    delete process.env.EXPO_PUBLIC_ADMOB_ANDROID_APP_ID;
    delete process.env.EXPO_PUBLIC_ADMOB_ANDROID_BANNER;
    delete process.env.EXPO_PUBLIC_ADMOB_ANDROID_REWARDED;
  });
});
