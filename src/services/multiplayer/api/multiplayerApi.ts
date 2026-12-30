import type { SupabaseClient } from '@supabase/supabase-js';

import type {
  MultiplayerError,
  MultiplayerOperationResult,
  MultiplayerProfile,
  MultiplayerResult,
  MultiplayerWalletSnapshot,
} from '../contracts/types';
import {
  parseProfileResponse,
  parseWalletSnapshotResponse,
  validateDisplayNameInput,
  validateHandleInput,
} from '../contracts/validation';

const DEFAULT_TIMEOUT_MS = 10_000;

export function mapRpcError(err: unknown): MultiplayerError {
  const msg =
    err && typeof err === 'object' && 'message' in err && typeof err.message === 'string'
      ? err.message.toLowerCase()
      : '';

  if (msg.includes('unauthenticated') || msg.includes('jwt')) {
    return { code: 'session_expired', retryable: false };
  }
  if (msg.includes('account_restricted')) {
    return { code: 'account_restricted', retryable: false };
  }
  if (msg.includes('reserved_handle')) {
    return { code: 'reserved_handle', retryable: false };
  }
  if (msg.includes('handle_unavailable') || msg.includes('duplicate')) {
    return { code: 'handle_unavailable', retryable: false };
  }
  if (msg.includes('invalid_handle')) {
    return { code: 'invalid_handle', retryable: false };
  }
  if (msg.includes('invalid_display_name')) {
    return { code: 'invalid_display_name', retryable: false };
  }
  if (msg.includes('timeout') || msg.includes('abort')) {
    return { code: 'timeout', retryable: true };
  }
  if (msg.includes('network') || msg.includes('fetch')) {
    return { code: 'network_unavailable', retryable: true };
  }
  return { code: 'backend_unavailable', retryable: true };
}

async function withTimeout<T>(promise: PromiseLike<T>, timeoutMs: number = DEFAULT_TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      Promise.resolve(promise),
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== null) {
      clearTimeout(timer);
    }
  }
}

export interface MultiplayerApi {
  getOwnProfile(userId: string): Promise<MultiplayerResult<MultiplayerProfile | null>>;
  provisionProfile(handle: string, displayName: string, lang: 'en' | 'es'): Promise<MultiplayerResult<MultiplayerProfile>>;
  updateProfile(displayName: string, avatarId: string, lang: 'en' | 'es'): Promise<MultiplayerResult<MultiplayerProfile>>;
  getOwnWallet(): Promise<MultiplayerResult<MultiplayerWalletSnapshot>>;
  getOperationResult(operationId: string): Promise<MultiplayerResult<MultiplayerOperationResult>>;
  requestAccountDeletion(): Promise<MultiplayerResult<{ lifecycleStatus: string; pendingCompanyDeparture: boolean }>>;
}

export function createMultiplayerApi(client: SupabaseClient): MultiplayerApi {
  return {
    async getOwnProfile(userId: string): Promise<MultiplayerResult<MultiplayerProfile | null>> {
      try {
        const res = await withTimeout(
          client
            .from('profiles')
            .select('id, handle, display_name, avatar_id, preferred_lang, lifecycle_status, moderation_status')
            .eq('id', userId)
            .maybeSingle(),
        );
        if (res.error) return { ok: false, error: mapRpcError(res.error) };
        if (!res.data) return { ok: true, data: null };
        const parsed = parseProfileResponse(res.data);
        if (!parsed) return { ok: false, error: { code: 'invalid_response', retryable: false } };
        return { ok: true, data: parsed };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async provisionProfile(
      handle: string,
      displayName: string,
      lang: 'en' | 'es',
    ): Promise<MultiplayerResult<MultiplayerProfile>> {
      const h = validateHandleInput(handle);
      if (!h.ok) return { ok: false, error: { code: h.reason, retryable: false } };
      if (!validateDisplayNameInput(displayName)) {
        return { ok: false, error: { code: 'invalid_display_name', retryable: false } };
      }
      try {
        const res = await withTimeout(
          client.rpc('rpc_provision_profile', {
            p_handle: h.normalized,
            p_display_name: displayName.trim(),
            p_preferred_lang: lang,
          }),
        );
        if (res.error) return { ok: false, error: mapRpcError(res.error) };
        const parsed = parseProfileResponse(res.data);
        if (!parsed) return { ok: false, error: { code: 'invalid_response', retryable: false } };
        return { ok: true, data: parsed };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async updateProfile(
      displayName: string,
      avatarId: string,
      lang: 'en' | 'es',
    ): Promise<MultiplayerResult<MultiplayerProfile>> {
      if (!validateDisplayNameInput(displayName)) {
        return { ok: false, error: { code: 'invalid_display_name', retryable: false } };
      }
      try {
        const res = await withTimeout(
          client.rpc('rpc_update_profile', {
            p_display_name: displayName.trim(),
            p_avatar_id: avatarId,
            p_preferred_lang: lang,
          }),
        );
        if (res.error) return { ok: false, error: mapRpcError(res.error) };
        const parsed = parseProfileResponse(res.data);
        if (!parsed) return { ok: false, error: { code: 'invalid_response', retryable: false } };
        return { ok: true, data: parsed };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async getOwnWallet(): Promise<MultiplayerResult<MultiplayerWalletSnapshot>> {
      try {
        const res = await withTimeout(client.rpc('rpc_get_my_wallet'));
        if (res.error) return { ok: false, error: mapRpcError(res.error) };
        const parsed = parseWalletSnapshotResponse(res.data);
        if (!parsed) return { ok: false, error: { code: 'invalid_response', retryable: false } };
        return { ok: true, data: parsed };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async getOperationResult(operationId: string): Promise<MultiplayerResult<MultiplayerOperationResult>> {
      try {
        const res = await withTimeout(
          client.rpc('rpc_get_operation_result', { p_operation_id: operationId }),
        );
        if (res.error) return { ok: false, error: mapRpcError(res.error) };
        const raw = res.data as Record<string, unknown> | null;
        if (!raw || typeof raw.found !== 'boolean') {
          return { ok: false, error: { code: 'invalid_response', retryable: false } };
        }
        return {
          ok: true,
          data: {
            found: raw.found,
            commandName: typeof raw.command_name === 'string' ? raw.command_name : undefined,
            status: raw.status === 'completed' || raw.status === 'rejected' ? raw.status : undefined,
            txId: typeof raw.tx_id === 'string' ? raw.tx_id : null,
            responseJson:
              raw.response_json && typeof raw.response_json === 'object'
                ? (raw.response_json as Record<string, unknown>)
                : undefined,
          },
        };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },

    async requestAccountDeletion(): Promise<
      MultiplayerResult<{ lifecycleStatus: string; pendingCompanyDeparture: boolean }>
    > {
      try {
        const res = await withTimeout(client.rpc('rpc_request_account_deletion'));
        if (res.error) return { ok: false, error: mapRpcError(res.error) };
        const raw = res.data as Record<string, unknown> | null;
        return {
          ok: true,
          data: {
            lifecycleStatus:
              raw && typeof raw.lifecycle_status === 'string'
                ? raw.lifecycle_status
                : 'deletion_requested',
            pendingCompanyDeparture: Boolean(raw?.pending_company_departure),
          },
        };
      } catch (err) {
        return { ok: false, error: mapRpcError(err) };
      }
    },
  };
}
