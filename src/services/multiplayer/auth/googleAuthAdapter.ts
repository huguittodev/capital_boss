/**
 * Native Google Sign-In OIDC identity token adapter for Supabase Auth.
 * IMPORTANT: Never uses Google Play Games playerId as backend authentication proof.
 * Only passes verified Google OIDC `idToken` to `supabase.auth.signInWithIdToken`.
 */

export type MultiplayerAuthErrorCode =
  | 'user_cancelled'
  | 'network_unavailable'
  | 'invalid_credentials'
  | 'invalid_id_token'
  | 'provider_not_configured'
  | 'play_services_unavailable'
  | 'session_expired'
  | 'secure_storage_failure'
  | 'profile_conflict'
  | 'account_restricted'
  | 'backend_unavailable'
  | 'unexpected';

export type GoogleIdTokenResult =
  | { readonly ok: true; readonly idToken: string; readonly nonce?: string }
  | { readonly ok: false; readonly errorCode: MultiplayerAuthErrorCode };

export interface MultiplayerAuthProvider {
  getGoogleIdToken(webClientId: string): Promise<GoogleIdTokenResult>;
  signOutNative(): Promise<void>;
}

export function mapNativeGoogleSignInError(err: unknown): MultiplayerAuthErrorCode {
  if (!err || typeof err !== 'object') {
    return 'unexpected';
  }
  const rec = err as { code?: unknown; message?: unknown };
  const code = typeof rec.code === 'string' || typeof rec.code === 'number' ? String(rec.code) : '';
  const msg = typeof rec.message === 'string' ? rec.message.toLowerCase() : '';

  if (code === 'SIGN_IN_CANCELLED' || code === '12501' || msg.includes('cancel')) {
    return 'user_cancelled';
  }
  if (code === 'PLAY_SERVICES_NOT_AVAILABLE' || msg.includes('play services')) {
    return 'play_services_unavailable';
  }
  if (code === 'DEVELOPER_ERROR' || code === '10' || msg.includes('developer_error')) {
    return 'provider_not_configured';
  }
  if (msg.includes('network') || msg.includes('timeout') || code === '7') {
    return 'network_unavailable';
  }
  if (msg.includes('id token') || msg.includes('token')) {
    return 'invalid_id_token';
  }
  return 'unexpected';
}

export function createNativeGoogleAuthProvider(): MultiplayerAuthProvider {
  return {
    async getGoogleIdToken(webClientId: string): Promise<GoogleIdTokenResult> {
      const trimmedClientId = webClientId.trim();
      if (!trimmedClientId) {
        return { ok: false, errorCode: 'provider_not_configured' };
      }

      try {
        // Lazy require so Expo Go / unit tests / solo players never fail importing native binary.
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const mod = require('@react-native-google-signin/google-signin') as {
          GoogleSignin: {
            configure: (opts: { webClientId: string }) => void;
            hasPlayServices: (opts?: { showPlayServicesUpdateDialog?: boolean }) => Promise<boolean>;
            signIn: () => Promise<{ type?: string; data?: { idToken?: string | null }; idToken?: string | null }>;
          };
        };

        mod.GoogleSignin.configure({ webClientId: trimmedClientId });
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
        const idToken = response?.data?.idToken ?? response?.idToken ?? null;
        if (!idToken || typeof idToken !== 'string') {
          return { ok: false, errorCode: 'invalid_id_token' };
        }
        return { ok: true, idToken };
      } catch (err) {
        return { ok: false, errorCode: mapNativeGoogleSignInError(err) };
      }
    },

    async signOutNative(): Promise<void> {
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
