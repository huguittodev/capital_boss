import {
  isCanonicalMoneyString,
  parseProfileResponse,
  parseWalletSnapshotResponse,
  validateDisplayNameInput,
  validateHandleInput,
} from '@/services/multiplayer/contracts/validation';

describe('Multiplayer API contract validation', () => {
  it('accepts exact canonical decimal money strings including values beyond Number.MAX_SAFE_INTEGER', () => {
    expect(isCanonicalMoneyString('0.00')).toBe(true);
    expect(isCanonicalMoneyString('1234567890123456.78')).toBe(true);
    expect(isCanonicalMoneyString(1234.56)).toBe(false);
    expect(isCanonicalMoneyString('1e10')).toBe(false);
    expect(isCanonicalMoneyString('12.345')).toBe(false);
    expect(isCanonicalMoneyString('NaN')).toBe(false);

    const parsed = parseWalletSnapshotResponse(
      { account_id: 'acc-1', balance: '1234567890123456.78', updated_at: '2026-12-30T00:00:00Z' },
      1000,
    );
    expect(parsed?.balance).toBe('1234567890123456.78');
    expect(parseWalletSnapshotResponse({ account_id: 'acc-1', balance: 100 })).toBeNull();
  });

  it('validates handles, reserved names, and rejects invisible/control characters in display names', () => {
    expect(validateHandleInput('Alex_CEO')).toEqual({ ok: true, normalized: 'alex_ceo' });
    expect(validateHandleInput('ab')).toEqual({ ok: false, reason: 'invalid_handle' });
    expect(validateHandleInput('admin')).toEqual({ ok: false, reason: 'reserved_handle' });
    expect(validateHandleInput('capital_boss')).toEqual({ ok: false, reason: 'reserved_handle' });
    expect(validateDisplayNameInput('Valid Name')).toBe(true);
    expect(validateDisplayNameInput('Bad\u200BName')).toBe(false);
    expect(validateDisplayNameInput('A')).toBe(false);
  });

  it('parses profile responses safely and strips unknown fields', () => {
    const p = parseProfileResponse({
      id: 'u1',
      handle: 'alex_ceo',
      display_name: 'Alex',
      preferred_lang: 'es',
      lifecycle_status: 'active',
      moderation_status: 'clear',
      email: 'should-never-appear@example.com',
    });
    expect(p).toEqual({
      id: 'u1',
      handle: 'alex_ceo',
      displayName: 'Alex',
      avatarId: 'default_01',
      preferredLang: 'es',
      playStyle: 'balanced',
      preferredDesk: 'any',
      lifecycleStatus: 'active',
      moderationStatus: 'clear',
    });
    expect('email' in (p as unknown as Record<string, unknown>)).toBe(false);
  });
});
