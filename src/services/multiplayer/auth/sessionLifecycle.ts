/**
 * Pure deterministic authentication state machine & monotonic session-generation guard.
 * Guarantees delayed async responses from Account A can never populate Account B's state.
 */

import type { MultiplayerAuthErrorCode } from './googleAuthAdapter';

export type MultiplayerAuthStatus =
  | 'uninitialized'
  | 'configuration_unavailable'
  | 'restoring'
  | 'signed_out'
  | 'signing_in'
  | 'signed_in'
  | 'refreshing'
  | 'signing_out'
  | 'restricted'
  | 'recoverable_error';

export interface MultiplayerSessionState {
  readonly status: MultiplayerAuthStatus;
  readonly sessionGeneration: number;
  readonly userId: string | null;
  readonly errorCode: MultiplayerAuthErrorCode | null;
}

export type MultiplayerSessionEvent =
  | { readonly type: 'CONFIG_UNAVAILABLE' }
  | { readonly type: 'RESTORE_STARTED' }
  | { readonly type: 'RESTORE_EMPTY' }
  | { readonly type: 'SIGN_IN_STARTED' }
  | { readonly type: 'AUTHENTICATED'; readonly userId: string }
  | { readonly type: 'REFRESH_STARTED' }
  | { readonly type: 'RESTRICTED'; readonly errorCode: MultiplayerAuthErrorCode }
  | { readonly type: 'SIGN_OUT_STARTED' }
  | { readonly type: 'SIGNED_OUT' }
  | { readonly type: 'ERROR'; readonly errorCode: MultiplayerAuthErrorCode };

export function createInitialSessionState(): MultiplayerSessionState {
  return {
    status: 'uninitialized',
    sessionGeneration: 0,
    userId: null,
    errorCode: null,
  };
}

/**
 * Returns true strictly when an async response captured under `capturedGeneration`
 * still matches the active session identity and generation.
 */
export function isResponseGenerationCurrent(
  current: Pick<MultiplayerSessionState, 'sessionGeneration' | 'userId'>,
  capturedGeneration: number,
  expectedUserId?: string | null,
): boolean {
  if (current.sessionGeneration !== capturedGeneration) {
    return false;
  }
  if (expectedUserId !== undefined && current.userId !== expectedUserId) {
    return false;
  }
  return true;
}

export function reduceMultiplayerSession(
  state: MultiplayerSessionState,
  event: MultiplayerSessionEvent,
): MultiplayerSessionState {
  switch (event.type) {
    case 'CONFIG_UNAVAILABLE':
      return {
        status: 'configuration_unavailable',
        sessionGeneration: state.sessionGeneration + 1,
        userId: null,
        errorCode: 'provider_not_configured',
      };

    case 'RESTORE_STARTED':
      return {
        ...state,
        status: 'restoring',
        errorCode: null,
      };

    case 'RESTORE_EMPTY':
      return {
        status: 'signed_out',
        sessionGeneration: state.sessionGeneration + 1,
        userId: null,
        errorCode: null,
      };

    case 'SIGN_IN_STARTED':
      return {
        ...state,
        status: 'signing_in',
        errorCode: null,
      };

    case 'AUTHENTICATED': {
      // Any account change bumps sessionGeneration so old in-flight requests are ignored!
      const changedUser = state.userId !== event.userId;
      return {
        status: 'signed_in',
        sessionGeneration: changedUser ? state.sessionGeneration + 1 : state.sessionGeneration,
        userId: event.userId,
        errorCode: null,
      };
    }

    case 'REFRESH_STARTED':
      if (state.status !== 'signed_in') return state;
      return { ...state, status: 'refreshing', errorCode: null };

    case 'RESTRICTED':
      return {
        status: 'restricted',
        sessionGeneration: state.sessionGeneration + 1,
        userId: state.userId,
        errorCode: event.errorCode,
      };

    case 'SIGN_OUT_STARTED':
      return {
        ...state,
        status: 'signing_out',
        sessionGeneration: state.sessionGeneration + 1,
        errorCode: null,
      };

    case 'SIGNED_OUT':
      return {
        status: 'signed_out',
        sessionGeneration: state.sessionGeneration + 1,
        userId: null,
        errorCode: null,
      };

    case 'ERROR':
      return {
        status: 'recoverable_error',
        sessionGeneration: state.sessionGeneration,
        userId: state.userId,
        errorCode: event.errorCode,
      };
  }
}
