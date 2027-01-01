interface FsModule {
  readFileSync: (filePath: string, encoding: 'utf8') => string;
  readdirSync: (dirPath: string) => string[];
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

function flattenKeys(obj: Record<string, unknown>, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj)) {
    const nk = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      Object.assign(out, flattenKeys(v as Record<string, unknown>, nk));
    } else if (typeof v === 'string') {
      out[nk] = v;
    }
  }
  return out;
}

describe('Phase 2.2 multiplayer UI, localization & no-free-text guards', () => {
  it('keeps 100% key parity across en.json and es.json multiplayer namespace', () => {
    const en = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/locales/en.json'), 'utf8')) as { multiplayer: Record<string, unknown> };
    const es = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/locales/es.json'), 'utf8')) as { multiplayer: Record<string, unknown> };
    const enKeys = flattenKeys(en.multiplayer);
    const esKeys = flattenKeys(es.multiplayer);
    expect(Object.keys(enKeys).sort()).toEqual(Object.keys(esKeys).sort());

    // Zero database jargon in player-facing copy
    const combined = [...Object.values(enKeys), ...Object.values(esKeys)].join('\n').toLowerCase();
    expect(combined).not.toContain('basis point');
    expect(combined).not.toContain('punto básico');
    expect(combined).not.toContain('idempotenc');
    expect(combined).not.toContain('transaction lock');
    expect(combined).not.toContain('ledger account');
    expect(combined).not.toMatch(/\b(bps|sql|rpc|uuid|security definer|fingerprint)\b/i);

    // All 12 message codes and all 12 executive action codes exist in EN and ES
    const expectedMsgs = [
      'ready_to_start', 'lets_expand', 'need_more_capital', 'focus_production',
      'focus_sales', 'review_finances', 'good_work', 'away_temporarily',
      'check_contract', 'review_proposal', 'reinvest_profits', 'increase_capacity',
    ];
    for (const m of expectedMsgs) {
      expect(enKeys[`messages.codes.${m}`]).toBeTruthy();
      expect(esKeys[`messages.codes.${m}`]).toBeTruthy();
    }
    const expectedActions = [
      'ops_expand_capacity', 'ops_boost_efficiency', 'ops_improve_quality',
      'mkt_local_campaign', 'mkt_brand_campaign', 'mkt_reputation_pr',
      'fin_optimize_overhead', 'fin_cost_restructure',
      'ceo_focus_growth', 'ceo_focus_efficiency', 'ceo_focus_quality', 'ceo_company_expansion',
    ];
    for (const a of expectedActions) {
      expect(enKeys[`executiveActions.${a}.title`]).toBeTruthy();
      expect(enKeys[`executiveActions.${a}.desc`]).toBeTruthy();
      expect(esKeys[`executiveActions.${a}.title`]).toBeTruthy();
      expect(esKeys[`executiveActions.${a}.desc`]).toBeTruthy();
    }
  });

  it('keeps all multiplayer components isolated, free of FINDING-08 camelCase error keys, and free of chat TextInputs', () => {
    const compDir = path.join(ROOT, 'src/features/multiplayer/components');
    const files = fs.readdirSync(compDir).filter((f) => f.endsWith('.tsx') || f.endsWith('.ts'));
    for (const f of files) {
      const src = fs.readFileSync(path.join(compDir, f), 'utf8');
      expect(src).not.toContain('useGameStore');
      expect(src).not.toContain('saveRepository');
      expect(src).not.toContain('usePlayGamesAuthStore');
      expect(src).not.toContain('errors.reservedHandle');
      expect(src).not.toContain('errors.invalidHandle');
      expect(src).not.toContain('errors.invalidDisplayName');
    }

    for (const noFreeTextFile of [
      'CoopCompanyDashboard.tsx',
      'CoopActivationPanel.tsx',
      'CoopDepartmentsPanel.tsx',
      'CoopContractsPanel.tsx',
      'CoopFinanceGovernancePanel.tsx',
    ]) {
      const src = fs.readFileSync(path.join(compDir, noFreeTextFile), 'utf8');
      expect(src).not.toContain('TextInput');
    }
  });

  it('keeps network recovery refresh/reconnect enabled while disabling unsafe mutations when disconnected', () => {
    const hubSrc = fs.readFileSync(
      path.join(ROOT, 'src/features/multiplayer/components/MultiplayerFoundationView.tsx'),
      'utf8',
    );
    const dashSrc = fs.readFileSync(
      path.join(ROOT, 'src/features/multiplayer/components/CoopCompanyDashboard.tsx'),
      'utf8',
    );
    // Both offline and backend_unavailable must show stale banner + active reconnect button
    expect(hubSrc).toContain("const isDisconnected = connectionStatus === 'offline' || connectionStatus === 'backend_unavailable'");
    expect(hubSrc).toContain('testID="coop-stale-banner"');
    expect(hubSrc).toContain('testID="coop-reconnect-btn"');
    expect(hubSrc).toContain('testID="coop-refresh-btn"');
    expect(hubSrc).toContain('staleUnavailableBanner');
    expect(hubSrc).toContain('offlineBanner');
    // Recovery controls must NEVER be disabled by isOffline/isDisconnected
    expect(hubSrc).toMatch(/testID="coop-reconnect-btn"[\s\S]{0,120}disabled=\{isBusy\}/);
    expect(hubSrc).toMatch(/testID="coop-refresh-btn"[\s\S]{0,120}disabled=\{isBusy\}/);
    expect(dashSrc).toMatch(/testID="coop-dashboard-refresh-btn"[\s\S]{0,120}disabled=\{isBusy\}/);
    // Unsafe mutation CTA must stay disabled while disconnected
    expect(hubSrc).toMatch(/testID="coop-create-company-btn"[\s\S]{0,120}disabled=\{isDisconnected\}/);
    // Foreground resume drives centralized sync coordinator
    expect(hubSrc).toContain('getMultiplayerSyncCoordinator()');
    expect(hubSrc).toContain('isForeground');
  });

  it('enforces local loopback HTTP endpoint safety guard against remote hosts and 0.0.0.0', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { assertLocalHttpEndpoint } = require('../../scripts/lib/localPgGuard') as {
      assertLocalHttpEndpoint: (url: string, label?: string) => { origin: string };
    };
    expect(assertLocalHttpEndpoint('http://127.0.0.1:54321/rest/v1').origin).toBe('http://127.0.0.1:54321');
    expect(assertLocalHttpEndpoint('http://[::1]:54321/auth/v1').origin).toBe('http://[::1]:54321');
    expect(() => assertLocalHttpEndpoint('https://hflwlsbqehbvjwfzzesu.supabase.co')).toThrow(/Refusing remote Supabase target/);
    expect(() => assertLocalHttpEndpoint('http://0.0.0.0:54321')).toThrow(/not an explicit loopback/);
    expect(() => assertLocalHttpEndpoint('http://user:pass@127.0.0.1:54321')).toThrow(/Embedded credentials/);
    expect(() => assertLocalHttpEndpoint('not-a-valid-url')).toThrow(/Malformed URL/);
  });
});
