import en from '@/locales/en.json';
import es from '@/locales/es.json';

describe('ui/playGamesProfileLocalization (Phase 1.4)', () => {
  it('maintains 100% EN/ES parity for all profile.playGames* keys without leaking raw IDs or internal codes', () => {
    const enKeys = Object.keys(en.profile).filter((k) => k.startsWith('playGames')).sort();
    const esKeys = Object.keys(es.profile).filter((k) => k.startsWith('playGames')).sort();
    expect(enKeys).toEqual(esKeys);
    expect(enKeys.length).toBeGreaterThanOrEqual(25);

    const forbidden = [/CgkI[A-Za-z0-9_-]{6,}/, /invalid_achievement_id/, /service_unavailable/, /not_configured/, /Stack/];
    for (const key of enKeys) {
      const enVal = en.profile[key as keyof typeof en.profile];
      const esVal = es.profile[key as keyof typeof es.profile];
      expect(typeof enVal).toBe('string');
      expect(typeof esVal).toBe('string');
      if (typeof enVal !== 'string' || typeof esVal !== 'string') {
        throw new Error(`Expected string localization for profile.${key}`);
      }
      expect(enVal.trim().length).toBeGreaterThan(0);
      expect(esVal.trim().length).toBeGreaterThan(0);
      for (const re of forbidden) {
        expect(enVal).not.toMatch(re);
        expect(esVal).not.toMatch(re);
      }
    }
  });
});
