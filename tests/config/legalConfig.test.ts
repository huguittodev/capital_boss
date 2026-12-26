describe('LEGAL_CONFIG store compliance URLs', () => {
  const origWebsite = process.env.EXPO_PUBLIC_DEVELOPER_WEBSITE_URL;
  const origPrivacy = process.env.EXPO_PUBLIC_PRIVACY_POLICY_URL;

  afterEach(() => {
    jest.resetModules();
    if (origWebsite === undefined) {
      delete process.env.EXPO_PUBLIC_DEVELOPER_WEBSITE_URL;
    } else {
      process.env.EXPO_PUBLIC_DEVELOPER_WEBSITE_URL = origWebsite;
    }
    if (origPrivacy === undefined) {
      delete process.env.EXPO_PUBLIC_PRIVACY_POLICY_URL;
    } else {
      process.env.EXPO_PUBLIC_PRIVACY_POLICY_URL = origPrivacy;
    }
  });

  it('defaults to the live wildmindgames.com website and Capital Boss privacy policy URLs', () => {
    delete process.env.EXPO_PUBLIC_DEVELOPER_WEBSITE_URL;
    delete process.env.EXPO_PUBLIC_PRIVACY_POLICY_URL;
    jest.resetModules();

    const { LEGAL_CONFIG } = require('@/config/legal') as typeof import('@/config/legal');
    expect(LEGAL_CONFIG.DEVELOPER_WEBSITE_URL).toBe('https://wildmindgames.com');
    expect(LEGAL_CONFIG.PRIVACY_POLICY_URL).toBe('https://wildmindgames.com/games/capital-boss/privacy');
    expect(LEGAL_CONFIG.DEVELOPER_WEBSITE_URL).not.toContain('github.io');
    expect(LEGAL_CONFIG.PRIVACY_POLICY_URL).not.toContain('github.io');
  });

  it('rejects insecure or empty URL overrides and accepts valid https overrides', () => {
    process.env.EXPO_PUBLIC_DEVELOPER_WEBSITE_URL = 'http://insecure.example.com';
    process.env.EXPO_PUBLIC_PRIVACY_POLICY_URL = 'https://wildmindgames.com/es/games/capital-boss/privacy';
    jest.resetModules();

    const { LEGAL_CONFIG } = require('@/config/legal') as typeof import('@/config/legal');
    expect(LEGAL_CONFIG.DEVELOPER_WEBSITE_URL).toBe('https://wildmindgames.com');
    expect(LEGAL_CONFIG.PRIVACY_POLICY_URL).toBe(
      'https://wildmindgames.com/es/games/capital-boss/privacy',
    );
  });
});
