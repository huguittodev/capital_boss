import { resolveMultiplayerConfig } from '@/config/multiplayer';

describe('Multiplayer config & fail-closed feature flag', () => {
  it('always disables multiplayer in production regardless of env toggle', () => {
    const cfg = resolveMultiplayerConfig({
      appEnv: 'production',
      enabled: 'true',
      supabaseUrl: 'https://example.supabase.co',
      supabasePublishableKey: 'sb_publishable_123',
      googleWebClientId: '123.apps.googleusercontent.com',
    });
    expect(cfg.enabled).toBe(false);
    expect(cfg.isConfigured).toBe(false);
    expect(cfg.supabaseUrl).toBe('');
  });

  it('stays disabled when flag is false or missing in development', () => {
    const cfg = resolveMultiplayerConfig({
      appEnv: 'development',
      enabled: 'false',
      supabaseUrl: 'http://127.0.0.1:54321',
      supabasePublishableKey: 'sb_publishable_123',
    });
    expect(cfg.enabled).toBe(false);
    expect(cfg.isConfigured).toBe(false);
  });

  it('fails closed when URL or key is missing and rejects privileged keys', () => {
    const missing = resolveMultiplayerConfig({ appEnv: 'development', enabled: 'true' });
    expect(missing.enabled).toBe(true);
    expect(missing.isConfigured).toBe(false);

    const secret = resolveMultiplayerConfig({
      appEnv: 'development',
      enabled: 'true',
      supabaseUrl: 'http://127.0.0.1:54321',
      supabasePublishableKey: 'sb_secret_super_dangerous',
    });
    expect(secret.isConfigured).toBe(false);
    expect(secret.reason).toBe('privileged_key_rejected');

    const serviceJwtPayload = btoa(JSON.stringify({ role: 'service_role' }))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    const fakeServiceJwt = `eyJhbGciOiJIUzI1NiJ9.${serviceJwtPayload}.sig`;
    const jwtRejected = resolveMultiplayerConfig({
      appEnv: 'development',
      enabled: 'true',
      supabaseUrl: 'http://127.0.0.1:54321',
      supabasePublishableKey: fakeServiceJwt,
    });
    expect(jwtRejected.isConfigured).toBe(false);
    expect(jwtRejected.reason).toBe('privileged_key_rejected');
  });

  it('enables cleanly in development with valid local config and publishable key', () => {
    const ok = resolveMultiplayerConfig({
      appEnv: 'development',
      enabled: 'true',
      supabaseUrl: 'http://127.0.0.1:54321',
      supabasePublishableKey: 'sb_publishable_local_dev',
      googleWebClientId: 'dev.apps.googleusercontent.com',
    });
    expect(ok.enabled).toBe(true);
    expect(ok.isConfigured).toBe(true);
    expect(ok.multiplayerEnv).toBe('local');
    expect(ok.storageNamespace).toMatch(/^local_[a-f0-9]{8}$/);
    expect(ok.reason).toBeNull();
  });

  it('enforces strict HTTPS, non-local host, project ref, and isolated session namespaces in staging', () => {
    const badHttp = resolveMultiplayerConfig({
      appEnv: 'development',
      multiplayerEnv: 'staging',
      enabled: 'true',
      supabaseUrl: 'http://hflwlsbqehbvjwfzzesu.supabase.co',
      supabasePublishableKey: 'sb_publishable_stg',
    });
    expect(badHttp.isConfigured).toBe(false);
    expect(badHttp.reason).toBe('staging_requires_https');

    const badLan = resolveMultiplayerConfig({
      appEnv: 'development',
      multiplayerEnv: 'staging',
      enabled: 'true',
      supabaseUrl: 'https://192.168.0.17:54321',
      supabasePublishableKey: 'sb_publishable_stg',
    });
    expect(badLan.isConfigured).toBe(false);
    expect(badLan.reason).toBe('staging_refuses_local_host');

    const badRef = resolveMultiplayerConfig({
      appEnv: 'development',
      multiplayerEnv: 'staging',
      enabled: 'true',
      supabaseUrl: 'https://unrelatedproject.supabase.co',
      expectedStagingProjectRef: 'hflwlsbqehbvjwfzzesu',
      supabasePublishableKey: 'sb_publishable_stg',
    });
    expect(badRef.isConfigured).toBe(false);
    expect(badRef.reason).toBe('staging_project_ref_mismatch');

    const localRejectsRemote = resolveMultiplayerConfig({
      appEnv: 'development',
      multiplayerEnv: 'local',
      enabled: 'true',
      supabaseUrl: 'https://hflwlsbqehbvjwfzzesu.supabase.co',
      supabasePublishableKey: 'sb_publishable_stg',
    });
    expect(localRejectsRemote.isConfigured).toBe(false);
    expect(localRejectsRemote.reason).toBe('local_refuses_remote_supabase');

    const goodStaging = resolveMultiplayerConfig({
      appEnv: 'development',
      multiplayerEnv: 'staging',
      enabled: 'true',
      supabaseUrl: 'https://hflwlsbqehbvjwfzzesu.supabase.co',
      expectedStagingProjectRef: 'hflwlsbqehbvjwfzzesu',
      supabasePublishableKey: 'sb_publishable_stg',
    });
    const goodLocal = resolveMultiplayerConfig({
      appEnv: 'development',
      multiplayerEnv: 'local',
      enabled: 'true',
      supabaseUrl: 'http://192.168.0.17:54321',
      supabasePublishableKey: 'sb_publishable_local',
    });
    expect(goodStaging.isConfigured).toBe(true);
    expect(goodStaging.storageNamespace).toMatch(/^staging_[a-f0-9]{8}$/);
    expect(goodStaging.storageNamespace).not.toBe(goodLocal.storageNamespace);
  });
});
