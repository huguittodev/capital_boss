/**
 * Sanitized, development-only authentication diagnostic recorder.
 *
 * Security invariants:
 *   - NEVER records raw tokens, secrets, headers, email addresses, user IDs, or arbitrary error payloads.
 *   - Allowlists strictly `{ stage, elapsedMs, timestampMs, errorCode?, operation?, method?, path?, httpStatus?, exceptionCategory? }`.
 *   - Emits `console.info('[MP_AUTH_DIAG]', ...)` ONLY when `enabled` is true (development builds).
 */

import type { MultiplayerErrorCode } from '../contracts/types';

export type AuthDiagnosticStage =
  | 'GOOGLE_SIGN_IN_STARTED'
  | 'GOOGLE_ACCOUNT_SELECTED'
  | 'GOOGLE_ID_TOKEN_RECEIVED'
  | 'SUPABASE_AUTH_STARTED'
  | 'SUPABASE_AUTH_SUCCEEDED'
  | 'SESSION_STORAGE_SUCCEEDED'
  | 'PROFILE_FETCH_STARTED'
  | 'PROFILE_SETUP_REQUIRED'
  | 'PROFILE_CREATED'
  | 'SESSION_RESTORED'
  | 'AUTH_CANCELLED'
  | 'AUTH_STAGE_FAILED';

export interface AuthDiagnosticMetadata {
  readonly operation?: string;
  readonly method?: 'GET' | 'POST';
  readonly path?: string;
  readonly httpStatus?: number;
  readonly exceptionCategory?: string;
}

export interface AuthDiagnosticEntry extends AuthDiagnosticMetadata {
  readonly stage: AuthDiagnosticStage;
  readonly elapsedMs: number;
  readonly timestampMs: number;
  readonly errorCode?: MultiplayerErrorCode;
}

const MAX_RING_ENTRIES = 30;
const entries: AuthDiagnosticEntry[] = [];
let flowStartedAtMs: number | null = null;

function sanitizePath(raw?: string): string | undefined {
  if (!raw) return undefined;
  const noQuery = raw.split('?')[0] ?? raw;
  return /^\/[a-zA-Z0-9/_-]{1,80}$/.test(noQuery) ? noQuery : undefined;
}

export function startAuthDiagnosticFlow(nowMs: number = Date.now()): void {
  flowStartedAtMs = nowMs;
}

export function recordAuthDiagnostic(
  stage: AuthDiagnosticStage,
  options: {
    readonly enabled: boolean;
    readonly errorCode?: MultiplayerErrorCode;
    readonly meta?: AuthDiagnosticMetadata;
    readonly nowMs?: number;
  },
): AuthDiagnosticEntry | null {
  if (!options.enabled) {
    return null;
  }

  const timestampMs = options.nowMs ?? Date.now();
  if (stage === 'GOOGLE_SIGN_IN_STARTED' || flowStartedAtMs === null) {
    flowStartedAtMs = timestampMs;
  }
  const elapsedMs = Math.max(0, Math.round(timestampMs - flowStartedAtMs));

  const safePath = sanitizePath(options.meta?.path);
  const entry: AuthDiagnosticEntry = {
    stage,
    elapsedMs,
    timestampMs,
    ...(options.errorCode ? { errorCode: options.errorCode } : {}),
    ...(options.meta?.operation ? { operation: options.meta.operation } : {}),
    ...(options.meta?.method ? { method: options.meta.method } : {}),
    ...(safePath ? { path: safePath } : {}),
    ...(typeof options.meta?.httpStatus === 'number' && options.meta.httpStatus > 0
      ? { httpStatus: options.meta.httpStatus }
      : {}),
    ...(options.meta?.exceptionCategory ? { exceptionCategory: options.meta.exceptionCategory } : {}),
  };

  entries.push(entry);
  if (entries.length > MAX_RING_ENTRIES) {
    entries.splice(0, entries.length - MAX_RING_ENTRIES);
  }

  if (typeof console !== 'undefined' && typeof console.info === 'function') {
    console.info('[MP_AUTH_DIAG]', JSON.stringify(entry));
  }

  return entry;
}

export function getAuthDiagnosticHistory(): readonly AuthDiagnosticEntry[] {
  return [...entries];
}

export function clearAuthDiagnostics(): void {
  entries.length = 0;
  flowStartedAtMs = null;
}
