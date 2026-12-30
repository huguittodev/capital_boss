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
const ROOT = path.resolve(__dirname, '..', '..');

describe('Multiplayer isolation & solo save preservation guards', () => {
  const stripComments = (source: string): string =>
    source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

  it('keeps multiplayer strictly isolated from solo store, SQLite save, and Play Games auth', () => {
    const mpStore = stripComments(
      fs.readFileSync(path.join(ROOT, 'src/stores/useMultiplayerStore.ts'), 'utf8'),
    );
    const mpView = stripComments(
      fs.readFileSync(path.join(ROOT, 'src/features/multiplayer/components/MultiplayerFoundationView.tsx'), 'utf8'),
    );
    const biz = fs.readFileSync(path.join(ROOT, 'src/features/businesses/BusinessesScreen.tsx'), 'utf8');
    const tabs = fs.readFileSync(path.join(ROOT, 'src/app/(tabs)/_layout.tsx'), 'utf8');

    // Zero coupling to solo game store / save repository / Play Games playerId
    expect(mpStore).not.toContain('useGameStore');
    expect(mpStore).not.toContain('saveRepository');
    expect(mpStore).not.toContain('usePlayGamesAuthStore');
    expect(mpView).not.toContain('useGameStore');
    expect(mpView).not.toContain('usePlayGamesAuthStore');

    // BusinessesScreen gates Co-op entry behind resolveMultiplayerConfig().enabled
    expect(biz).toContain('resolveMultiplayerConfig().enabled');
    expect(biz).toContain('MultiplayerFoundationView');

    // Primary 5-tab bar remains untouched (no 6th tab added)
    expect(tabs).not.toContain('multiplayer');
  });

  it('keeps exact local PostgreSQL safety guard rejecting remote Supabase hosts', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { assertLocalDisposableTarget } = require('../../scripts/lib/localPgGuard') as {
      assertLocalDisposableTarget: (t: Record<string, unknown>) => unknown;
    };
    expect(() =>
      assertLocalDisposableTarget({ connectionString: 'postgres://u:p@db.hflwlsbqehbvjwfzzesu.supabase.co:5432/postgres' }),
    ).toThrow(/Refusing remote Supabase target/);
    expect(() =>
      assertLocalDisposableTarget({ host: '127.0.0.1', port: 5432, database: 'prod', disposable: true }),
    ).toThrow(/disposable test naming pattern/);
    expect(
      assertLocalDisposableTarget({ host: '127.0.0.1', port: 54339, database: 'cb_mp_local_test', disposable: true }),
    ).toEqual({ host: '127.0.0.1', port: 54339, database: 'cb_mp_local_test' });
  });
});
