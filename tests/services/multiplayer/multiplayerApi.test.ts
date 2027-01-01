import {
  formatOwnershipPercent,
  parseCompanyDashboardResponse,
  parseMatchmakingResponse,
  parseSocialOverviewResponse,
  validateCompanyNameInput,
  validateInviteCodeInput,
} from '@/services/multiplayer/contracts/validation';
import { mapRpcError, withReadRetry } from '@/services/multiplayer/api/multiplayerApi';

describe('Phase 2.2 multiplayer contracts, validation & error taxonomy', () => {
  it('validates company names and invite codes strictly', () => {
    expect(validateCompanyNameInput('Horizon Ventures')).toEqual({ ok: true, cleaned: 'Horizon Ventures' });
    expect(validateCompanyNameInput('Admin')).toEqual({ ok: false, reason: 'reserved_company_name' });
    expect(validateCompanyNameInput('<script>')).toEqual({ ok: false, reason: 'invalid_company_name' });
    expect(validateCompanyNameInput('ab')).toEqual({ ok: false, reason: 'invalid_company_name' });

    expect(validateInviteCodeInput('cb-ab12-cd34-ef56')).toEqual({ ok: true, normalized: 'CB-AB12-CD34-EF56' });
    expect(validateInviteCodeInput('INVALID')).toEqual({ ok: false });
  });

  it('formats basis points as human-readable localized percentages without jargon', () => {
    expect(formatOwnershipPercent(10000, 'en')).toBe('100%');
    expect(formatOwnershipPercent(3333, 'en')).toBe('33.33%');
    expect(formatOwnershipPercent(3333, 'es')).toBe('33,33%');
    expect(formatOwnershipPercent(2500, 'en')).toBe('25%');
  });

  it('parses valid social, dashboard, and matchmaking payloads and rejects malformed money', () => {
    const social = parseSocialOverviewResponse({
      friends: [{ id: 'f1', handle: 'bob', display_name: 'Bob', email: 'hidden@evil.com' }],
      incoming_requests: [],
      outgoing_requests: [],
      blocked_players: [],
    });
    expect(social?.friends[0]).not.toHaveProperty('email');

    const badDash = parseCompanyDashboardResponse({
      company: { id: 'c1', name: 'Bad', sector_id: 'tech_studio', status: 'recruiting', operating_balance: 500 },
      members: [],
      activity: [],
      messages: [],
    });
    expect(badDash).toBeNull();

    const mm = parseMatchmakingResponse({
      active: true,
      request_id: 'r1',
      status: 'proposal_available',
      proposal: {
        company_id: 'c1',
        company_name: 'Match Co',
        sector_id: 'artisan_roastery',
        member_count: 1,
        max_members: 4,
        offered_ownership_bps: 5000,
        compatibility_score: 90,
      },
    });
    expect(mm?.proposal?.compatibilityScore).toBe(90);
  });

  it('maps RPC errors to structured localized error codes without leaking raw SQL', () => {
    expect(mapRpcError({ message: 'rate_limit_exceeded' })).toEqual({ code: 'rate_limit_exceeded', retryable: true });
    expect(mapRpcError({ message: 'stale_offer' })).toEqual({ code: 'stale_offer', retryable: false });
    expect(mapRpcError({ message: 'company_full' })).toEqual({ code: 'company_full', retryable: false });
    expect(mapRpcError({ message: 'invite_code_expired' })).toEqual({ code: 'invite_code_expired', retryable: false });
    expect(mapRpcError({ code: '42501', message: 'permission denied for table profiles' }, 403)).toEqual({
      code: 'forbidden',
      retryable: false,
      httpStatus: 403,
      sqlState: '42501',
    });
    expect(mapRpcError({ message: 'staging_access_denied' })).toEqual({ code: 'staging_access_denied', retryable: false });
    expect(mapRpcError({ message: 'postgres fatal syntax secret' })).toEqual({ code: 'backend_unavailable', retryable: true });
  });

  it('retries only transient read failures with bounded backoff and never retries non-retryable errors', async () => {
    let transientAttempts = 0;
    const okAfterRetry = await withReadRetry(async () => {
      transientAttempts += 1;
      if (transientAttempts < 2) {
        return { ok: false, error: { code: 'network_unavailable', retryable: true } };
      }
      return { ok: true, data: 'recovered' };
    }, [1, 1]);
    expect(okAfterRetry).toEqual({ ok: true, data: 'recovered' });
    expect(transientAttempts).toBe(2);

    let permAttempts = 0;
    const noRetry = await withReadRetry(async () => {
      permAttempts += 1;
      return { ok: false, error: { code: 'forbidden', retryable: false, httpStatus: 403 } };
    }, [1, 1]);
    expect(noRetry.ok).toBe(false);
    expect(permAttempts).toBe(1);
  });
});
