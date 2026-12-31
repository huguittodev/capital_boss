/**
 * Native Google Sign-In OIDC identity token adapter for Supabase Auth.
 *
 * Security invariants (Phase 2.3.3):
 *   - Prefers Android Jetpack Credential Manager (`CapitalBossGoogleAuth`) with cryptographic SHA-256 nonce:
 *       1) Generate 32-byte CSPRNG `rawNonce` (hex).
 *       2) Compute `hashedNonce = SHA-256(rawNonce)` via `expo-crypto`.
 *       3) Send `hashedNonce` to Google via `GetSignInWithGoogleOption.Builder.setNonce(...)`.
 *       4) Pass `idToken` + `rawNonce` to `supabase.auth.signInWithIdToken` so GoTrue verifies replay protection.
 *   - Never uses Google Play Games playerId as backend authentication proof.
 *   - Never logs tokens, nonces, emails, or client secrets.
 */

import { bytesToHex } from '@noble/ciphers/utils.js';

import { getRuntimeRandomBytes } from '../storage/secureSessionStorage';

export type MultiplayerAuthErrorCode =
  | 'user_cancelled'
  | 'sign_in_in_progress'
  | 'no_google_account'
  | 'network_unavailable'
  | 'invalid_credentials'
  | 'invalid_id_token'
  | 'provider_not_configured'
  | 'play_services_unavailable'
  | 'session_expired'
  | 'secure_storage_failure'
  | 'profile_conflict'
  | 'account_restricted'
  | 'staging_access_denied'
  | 'backend_unavailable'
  | 'timeout'
  | 'unexpected';

export type GoogleIdTokenResult =
  | { readonly ok: true; readonly idToken: string; readonly nonce?: string }
  | { readonly ok: false; readonly errorCode: MultiplayerAuthErrorCode };

export interface MultiplayerAuthProvider {
  getGoogleIdToken(webClientId: string): Promise<GoogleIdTokenResult>;
  signOutNative(): Promise<void>;
}

let configuredWebClientId: string | null = null;

export function resetGoogleSignInConfigCacheForTests(): void {
  configuredWebClientId = null;
}

export async function generateOidcNoncePair(): Promise<{ readonly rawNonce: string; readonly hashedNonce: string }> {
  const rawNonce = bytesToHex(getRuntimeRandomBytes(32));
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const ExpoCrypto = require('expo-crypto') as {
    digestStringAsync: (alg: string, data: string) => Promise<string>;
    CryptoDigestAlgorithm: { SHA256: string };
  };
  const hashedNonce = await ExpoCrypto.digestStringAsync(
    ExpoCrypto.CryptoDigestAlgorithm.SHA256,
    rawNonce,
  );
  return { rawNonce, hashedNonce };
}

export function mapNativeGoogleSignInError(err: unknown): MultiplayerAuthErrorCode {
  if (!err || typeof err !== 'object') {
    return 'unexpected';
  }
  const rec = err as { code?: unknown; message?: unknown };
  const code = typeof rec.code === 'string' || typeof rec.code === 'number' ? String(rec.code) : '';
  const msg = typeof rec.message === 'string' ? rec.message.toLowerCase() : '';

  if (code === 'SIGN_IN_CANCELLED' || code === '12501' || code === 'user_cancelled' || msg.includes('cancel')) {
    return 'user_cancelled';
  }
  if (code === 'no_google_account') {
    return 'no_google_account';
  }
  if (code === 'IN_PROGRESS' || msg.includes('in progress')) {
    return 'sign_in_in_progress';
  }
  if (code === 'PLAY_SERVICES_NOT_AVAILABLE' || code === 'play_services_unavailable' || msg.includes('play services')) {
    return 'play_services_unavailable';
  }
  if (code === 'DEVELOPER_ERROR' || code === '10' || code === 'provider_not_configured' || msg.includes('developer_error')) {
    return 'provider_not_configured';
  }
  if (code === 'timeout' || msg.includes('timeout') || msg.includes('timed out')) {
    return 'timeout';
  }
  if (code === 'network_unavailable' || msg.includes('network') || code === '7') {
    return 'network_unavailable';
  }
  if (code === 'invalid_id_token' || msg.includes('id token') || msg.includes('token')) {
    return 'invalid_id_token';
  }
  return 'unexpected';
}

/**
 * Classifies Supabase Auth / session storage exceptions into sanitized player-safe categories.
 * Never returns raw error messages, tokens, or private identifiers.
 */
export function mapSupabaseAuthError(err: unknown): { readonly code: MultiplayerAuthErrorCode; readonly retryable: boolean } {
  const rec = err && typeof err === 'object' ? (err as { message?: unknown; status?: unknown; code?: unknown }) : {};
  const msg = typeof rec.message === 'string' ? rec.message.toLowerCase() : '';
  const code = typeof rec.code === 'string' ? rec.code.toLowerCase() : '';
  const status = typeof rec.status === 'number' ? rec.status : 0;

  if (msg.includes('staging_access_denied')) {
    return { code: 'staging_access_denied', retryable: false };
  }
  if (
    msg.includes('securestore') ||
    msg.includes('invalid key') ||
    msg.includes('getrandomvalues') ||
    msg.includes('csprng') ||
    msg.includes('secure_storage') ||
    msg.includes('sqlite') ||
    msg.includes('keystore') ||
    msg.includes('mp_secure_kv')
  ) {
    return { code: 'secure_storage_failure', retryable: true };
  }
  if (msg.includes('timeout') || msg.includes('timed out') || msg.includes('abort')) {
    return { code: 'timeout', retryable: true };
  }
  if (
    msg.includes('network') ||
    msg.includes('failed to fetch') ||
    msg.includes('fetch failed') ||
    msg.includes('load failed') ||
    msg.includes('connection refused')
  ) {
    return { code: 'network_unavailable', retryable: true };
  }
  if (
    msg.includes('provider is not enabled') ||
    msg.includes('unsupported provider') ||
    code === 'provider_disabled'
  ) {
    return { code: 'provider_not_configured', retryable: false };
  }
  if (
    msg.includes('audience') ||
    msg.includes('unacceptable audience') ||
    msg.includes(' id token') ||
    msg.includes('id_token') ||
    msg.includes('nonce') ||
    msg.includes('issuer') ||
    msg.includes('jwt malformed') ||
    msg.includes('bad_id_token') ||
    code === 'bad_jwt' ||
    code === 'bad_oauth_callback'
  ) {
    return { code: 'invalid_id_token', retryable: false };
  }
  if (
    msg.includes('invalid login credentials') ||
    msg.includes('invalid grant') ||
    code === 'invalid_credentials'
  ) {
    return { code: 'invalid_credentials', retryable: false };
  }
  if (status >= 500 || msg.includes('server error') || msg.includes('service unavailable')) {
    return { code: 'backend_unavailable', retryable: true };
  }
  return { code: 'backend_unavailable', retryable: true };
}

function getOptionalCredentialManagerModule() {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('../../../../modules/google-credential-auth') as {
      getOptionalGoogleCredentialAuthModule: () => {
        isAvailable: () => boolean;
        signInAsync: (webClientId: string, hashedNonce: string) => Promise<{
          ok: boolean;
          idToken?: string;
          code?: string;
        }>;
        signOutAsync: () => Promise<void>;
      } | null;
    };
    const nativeMod = mod.getOptionalGoogleCredentialAuthModule();
    return nativeMod && nativeMod.isAvailable() ? nativeMod : null;
  } catch {
    return null;
  }
}

export function createNativeGoogleAuthProvider(): MultiplayerAuthProvider {
  return {
    async getGoogleIdToken(webClientId: string): Promise<GoogleIdTokenResult> {
      const trimmedClientId = webClientId.trim();
      if (!trimmedClientId) {
        return { ok: false, errorCode: 'provider_not_configured' };
      }

      // Preferred secure path: Android Credential Manager WITH cryptographic SHA-256 nonce
      const credMod = getOptionalCredentialManagerModule();
      if (credMod) {
        try {
          const { rawNonce, hashedNonce } = await generateOidcNoncePair();
          const res = await credMod.signInAsync(trimmedClientId, hashedNonce);
          if (!res.ok) {
            return { ok: false, errorCode: mapNativeGoogleSignInError({ code: res.code }) };
          }
          if (!res.idToken || typeof res.idToken !== 'string' || res.idToken.trim().length === 0) {
            return { ok: false, errorCode: 'invalid_id_token' };
          }
          return { ok: true, idToken: res.idToken, nonce: rawNonce };
        } catch (err) {
          return { ok: false, errorCode: mapNativeGoogleSignInError(err) };
        }
      }

      // Fallback legacy adapter ONLY when Credential Manager native module is unavailable
      try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const mod = require('@react-native-google-signin/google-signin') as {
          GoogleSignin: {
            configure: (opts: { webClientId: string }) => void;
            hasPlayServices: (opts?: { showPlayServicesUpdateDialog?: boolean }) => Promise<boolean>;
            signIn: () => Promise<{
              type?: string;
              data?: { idToken?: string | null } | null;
              idToken?: string | null;
            }>;
          };
        };

        if (configuredWebClientId !== trimmedClientId) {
          mod.GoogleSignin.configure({ webClientId: trimmedClientId });
          configuredWebClientId = trimmedClientId;
        }

        const hasServices = await mod.GoogleSignin.hasPlayServices({
          showPlayServicesUpdateDialog: true,
        });
        if (!hasServices) {
          return { ok: false, errorCode: 'play_services_unavailable' };
        }

        const response = await mod.GoogleSignin.signIn();
        if (response?.type === 'cancelled') {
          return { ok: false, errorCode: 'user_cancelled' };
        }
        if (response?.type !== undefined && response.type !== 'success') {
          return { ok: false, errorCode: 'unexpected' };
        }
        const idToken = response?.data?.idToken ?? response?.idToken ?? null;
        if (!idToken || typeof idToken !== 'string' || idToken.trim().length === 0) {
          return { ok: false, errorCode: 'invalid_id_token' };
        }
        return { ok: true, idToken };
      } catch (err) {
        return { ok: false, errorCode: mapNativeGoogleSignInError(err) };
      }
    },

    async signOutNative(): Promise<void> {
      const credMod = getOptionalCredentialManagerModule();
      if (credMod) {
        try {
          await credMod.signOutAsync();
        } catch {
          // Ignore best-effort credential state clear errors
        }
      }
      try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const mod = require('@react-native-google-signin/google-signin') as {
          GoogleSignin: { signOut: () => Promise<unknown> };
        };
        await mod.GoogleSignin.signOut();
      } catch {
        // Ignore if native module not loaded or already signed out
      }
    },
  };
}
