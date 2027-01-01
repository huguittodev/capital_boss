import en from '@/locales/en.json';
import es from '@/locales/es.json';

import { formatRpcErrorDiagnostic, mapRpcError } from '@/services/multiplayer/api/multiplayerApi';
import type { MultiplayerErrorCode } from '@/services/multiplayer/contracts/types';

const ALL_ERROR_CODES: readonly MultiplayerErrorCode[] = [
  'user_cancelled',
  'sign_in_in_progress',
  'no_google_account',
  'staging_access_denied',
  'network_unavailable',
  'invalid_credentials',
  'invalid_id_token',
  'provider_not_configured',
  'play_services_unavailable',
  'session_expired',
  'secure_storage_failure',
  'profile_conflict',
  'account_restricted',
  'backend_unavailable',
  'invalid_handle',
  'reserved_handle',
  'handle_unavailable',
  'invalid_display_name',
  'invalid_avatar_id',
  'invalid_company_name',
  'reserved_company_name',
  'invalid_sector',
  'invalid_capacity',
  'invalid_desk',
  'invalid_target',
  'invalid_reason',
  'invalid_invite_code',
  'invite_code_inactive',
  'invite_code_expired',
  'invite_code_exhausted',
  'invitation_expired',
  'invitation_not_found',
  'invitation_already_pending',
  'company_not_found',
  'company_full',
  'company_private',
  'company_not_joinable',
  'company_limit_reached',
  'already_member',
  'blocked_user',
  'stale_offer',
  'forbidden',
  'rate_limit_exceeded',
  'match_expired',
  'match_not_available',
  'departure_requires_governance',
  'idempotency_payload_mismatch',
  'invalid_message_code',
  'company_not_ready',
  'company_not_active',
  'invalid_operation_id',
  'ownership_invariant_violation',
  'activation_consent_incomplete',
  'unknown_action_code',
  'level_too_low',
  'max_level_reached',
  'campaign_already_active',
  'action_on_cooldown',
  'department_budget_exceeded',
  'insufficient_funds',
  'invalid_amount',
  'contract_cooldown_active',
  'contract_already_active',
  'contract_not_found',
  'contract_not_available',
  'contract_not_active',
  'contract_expired',
  'contract_daily_cap_reached',
  'contract_requirements_not_met',
  'invalid_proposal_type',
  'proposal_not_found',
  'proposal_not_open',
  'proposal_not_executable',
  'proposal_expired',
  'already_voted',
  'insufficient_distributable_earnings',
  'member_not_found',
  'already_processed',
  'concurrent_conflict',
  'internal_error',
  'invalid_response',
  'timeout',
  'unexpected',
];

describe('Phase 2.3.5.1 — Multiplayer error classification & diagnostics', () => {
  it('classifies account_not_found / P0001 as internal_error (NOT backend_unavailable)', () => {
    const err = mapRpcError(
      { message: 'account_not_found', code: 'P0001' },
      400,
      {
        operation: 'activateCompany',
        durationMs: 184,
        correlationId: 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d',
      },
    );
    expect(err.code).toBe('internal_error');
    expect(err.retryable).toBe(false);
    expect(err.httpStatus).toBe(400);
    expect(err.sqlState).toBe('P0001');
    expect(err.operation).toBe('activateCompany');
    expect(err.durationMs).toBe(184);
    expect(err.correlationId).toBe('a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d');
  });

  it('classifies database concurrency conflicts as concurrent_conflict (retryable)', () => {
    for (const code of ['40001', '40P01', '55P03']) {
      const err = mapRpcError({ message: 'conflict', code }, 409);
      expect(err.code).toBe('concurrent_conflict');
      expect(err.retryable).toBe(true);
      expect(err.sqlState).toBe(code);
    }
  });

  it('classifies network, timeout, auth, forbidden, and 5xx outages accurately', () => {
    expect(mapRpcError(new Error('Network request failed')).code).toBe('network_unavailable');
    expect(mapRpcError(new Error('timeout')).code).toBe('timeout');
    expect(mapRpcError({ message: 'jwt expired' }, 401).code).toBe('session_expired');
    expect(mapRpcError({ message: 'permission denied', code: '42501' }, 403).code).toBe('forbidden');
    expect(mapRpcError({ message: 'staging_access_denied', code: 'P0001' }, 400).code).toBe('staging_access_denied');
    expect(mapRpcError({ message: 'bad gateway' }, 502).code).toBe('backend_unavailable');
    expect(mapRpcError({ message: 'service unavailable' }, 503).code).toBe('backend_unavailable');
    expect(mapRpcError({ message: 'unexpected crash', code: 'XX000' }, 500)).toMatchObject({
      code: 'internal_error',
      retryable: true,
    });
  });

  it('preserves explicit domain error codes even when SQLSTATE is P0001', () => {
    expect(mapRpcError({ message: 'activation_consent_incomplete', code: 'P0001' }, 400).code).toBe(
      'activation_consent_incomplete',
    );
    expect(mapRpcError({ message: 'company_not_ready', code: 'P0001' }, 400).code).toBe('company_not_ready');
    expect(mapRpcError({ message: 'insufficient_funds', code: 'P0001' }, 400).code).toBe('insufficient_funds');
    expect(mapRpcError({ message: 'ownership_invariant_violation', code: 'P0001' }, 400).code).toBe(
      'ownership_invariant_violation',
    );
  });

  it('never leaks raw SQL, emails, secrets, or invalid correlation IDs in diagnostics', () => {
    const err = mapRpcError(
      { message: 'SELECT * FROM secret_table WHERE email = "player@example.com"', code: 'not-a-sqlstate' },
      400,
      {
        operation: 'activateCompany',
        durationMs: 42,
        correlationId: 'postgresql://user:supersecret@host/db',
      },
    );
    expect(err.sqlState).toBeUndefined();
    expect(err.correlationId).toBeUndefined();
    const diag = formatRpcErrorDiagnostic(err);
    expect(diag).not.toContain('secret');
    expect(diag).not.toContain('email');
    expect(diag).not.toContain('SELECT');
    expect(diag).toBe('activateCompany · internal_error · HTTP 400 · 42ms');
  });

  it('maintains 100% EN/ES localization parity for all MultiplayerErrorCodes and sync keys', () => {
    const enErrors = en.multiplayer.errors as Record<string, string>;
    const esErrors = es.multiplayer.errors as Record<string, string>;
    for (const code of ALL_ERROR_CODES) {
      expect(typeof enErrors[code]).toBe('string');
      expect((enErrors[code] ?? '').length).toBeGreaterThan(0);
      expect(typeof esErrors[code]).toBe('string');
      expect((esErrors[code] ?? '').length).toBeGreaterThan(0);
    }

    const syncKeys = ['live', 'syncing', 'reconnecting', 'fallback', 'offline', 'connecting', 'stale'] as const;
    const enSync = en.multiplayer.sync as Record<string, string>;
    const esSync = es.multiplayer.sync as Record<string, string>;
    for (const k of syncKeys) {
      expect(typeof enSync[k]).toBe('string');
      expect(typeof esSync[k]).toBe('string');
    }
    expect(typeof en.multiplayer.rpcDiagnostic).toBe('string');
    expect(typeof es.multiplayer.rpcDiagnostic).toBe('string');
  });
});
