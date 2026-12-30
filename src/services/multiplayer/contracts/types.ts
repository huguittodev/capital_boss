import type { MultiplayerAuthErrorCode } from '../auth/googleAuthAdapter';

/** Canonical 2-decimal monetary string returned by server (`NUMERIC(24,2)` serialized as text). */
export type CanonicalMoneyString = string;

export type MultiplayerLifecycleStatus =
  | 'active'
  | 'restricted'
  | 'deletion_requested'
  | 'disabled'
  | 'deleted';

export type MultiplayerModerationStatus = 'clear' | 'flagged' | 'restricted';

export type MultiplayerConnectionStatus = 'online' | 'offline' | 'backend_unavailable';

export interface MultiplayerProfile {
  readonly id: string;
  readonly handle: string;
  readonly displayName: string;
  readonly avatarId: string;
  readonly preferredLang: 'en' | 'es';
  readonly lifecycleStatus: MultiplayerLifecycleStatus;
  readonly moderationStatus: MultiplayerModerationStatus;
}

/** Explicitly marked snapshot — NEVER persisted into solo SQLite saves and NEVER authoritative client-side. */
export interface MultiplayerWalletSnapshot {
  readonly accountId: string;
  readonly balance: CanonicalMoneyString;
  readonly updatedAt: string;
  readonly syncedAtMs: number;
}

export interface MultiplayerOperationResult {
  readonly found: boolean;
  readonly commandName?: string;
  readonly status?: 'completed' | 'rejected';
  readonly txId?: string | null;
  readonly responseJson?: Record<string, unknown>;
}

export interface MultiplayerError {
  readonly code: MultiplayerAuthErrorCode | 'invalid_handle' | 'reserved_handle' | 'handle_unavailable' | 'invalid_display_name' | 'invalid_response' | 'timeout';
  readonly retryable: boolean;
}

export type MultiplayerResult<T> =
  | { readonly ok: true; readonly data: T }
  | { readonly ok: false; readonly error: MultiplayerError };
