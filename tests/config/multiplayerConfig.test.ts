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
    expect(ok.reason).toBeNull();
  });
});
