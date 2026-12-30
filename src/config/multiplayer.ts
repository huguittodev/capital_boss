/**
 * Centralized Multiplayer Foundation configuration & fail-closed feature flag.
 * - Disabled by default in production (`appEnv === 'production'`).
 * - Missing URL/key fails closed (`configuration_unavailable`) with zero remote fallback.
 * - Rejects any secret/service_role key pattern if accidentally placed in EXPO_PUBLIC_*.
 */

export type MultiplayerAppEnv = 'development' | 'preview' | 'production';

export interface MultiplayerEnvInput {
  readonly appEnv?: string;
  readonly enabled?: string;
  readonly supabaseUrl?: string;
  readonly supabasePublishableKey?: string;
  readonly googleWebClientId?: string;
}

export interface ResolvedMultiplayerConfig {
  readonly appEnv: MultiplayerAppEnv;
  readonly enabled: boolean;
  readonly isConfigured: boolean;
  readonly supabaseUrl: string;
  readonly supabasePublishableKey: string;
  readonly googleWebClientId: string;
  readonly reason: string | null;
}

function parseAppEnv(raw?: string): MultiplayerAppEnv {
  const n = raw?.trim().toLowerCase();
  if (n === 'production') return 'production';
  if (n === 'preview') return 'preview';
  return 'development';
}

function parseBool(raw?: string): boolean {
  const n = raw?.trim().toLowerCase();
  return n === 'true' || n === '1';
}

function looksLikePrivilegedKey(key: string): boolean {
  const lower = key.toLowerCase();
  if (lower.startsWith('sb_secret_') || lower.includes('service_role')) {
    return true;
  }
  // Reject JWTs carrying service_role claim if base64 payload can be decoded safely
  const parts = key.split('.');
  if (parts.length === 3 && parts[1]) {
    try {
      const normalized = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const padLen = (4 - (normalized.length % 4)) % 4;
      const padded = normalized + '='.repeat(padLen);
      const decoded =
        typeof atob === 'function' ? atob(padded) : decodeBase64Pure(padded);
      if (decoded.includes('"role":"service_role"') || decoded.includes('"role": "service_role"')) {
        return true;
      }
    } catch {
      // Ignore non-decodable strings
    }
  }
  return false;
}

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function decodeBase64Pure(input: string): string {
  const clean = input.replace(/=+$/, '');
  const bytes: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (let i = 0; i < clean.length; i += 1) {
    const idx = B64_CHARS.indexOf(clean[i] ?? '');
    if (idx === -1) {
      throw new Error('invalid_base64');
    }
    buffer = (buffer << 6) | idx;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 0xff);
    }
  }
  return String.fromCharCode(...bytes);
}

export function readRuntimeMultiplayerEnv(): MultiplayerEnvInput {
  return {
    appEnv: process.env.EXPO_PUBLIC_APP_ENV,
    enabled: process.env.EXPO_PUBLIC_MULTIPLAYER_ENABLED,
    supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL,
    supabasePublishableKey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    googleWebClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
  };
}

/**
 * Resolves effective multiplayer configuration safely.
 * Production builds ALWAYS remain disabled during Phase 2.1 regardless of env toggle.
 */
export function resolveMultiplayerConfig(
  env: MultiplayerEnvInput = readRuntimeMultiplayerEnv(),
): ResolvedMultiplayerConfig {
  const appEnv = parseAppEnv(env.appEnv);
  const requestedEnabled = parseBool(env.enabled);

  // Phase 2.1 hard production safety gate: disabled by default in production.
  if (appEnv === 'production') {
    return {
      appEnv,
      enabled: false,
      isConfigured: false,
      supabaseUrl: '',
      supabasePublishableKey: '',
      googleWebClientId: '',
      reason: 'multiplayer_disabled_in_production_phase_2_1',
    };
  }

  if (!requestedEnabled) {
    return {
      appEnv,
      enabled: false,
      isConfigured: false,
      supabaseUrl: '',
      supabasePublishableKey: '',
      googleWebClientId: '',
      reason: 'feature_flag_disabled',
    };
  }

  const supabaseUrl = env.supabaseUrl?.trim() ?? '';
  const supabasePublishableKey = env.supabasePublishableKey?.trim() ?? '';
  const googleWebClientId = env.googleWebClientId?.trim() ?? '';

  if (!supabaseUrl || !supabasePublishableKey) {
    return {
      appEnv,
      enabled: true,
      isConfigured: false,
      supabaseUrl: '',
      supabasePublishableKey: '',
      googleWebClientId,
      reason: 'missing_supabase_configuration',
    };
  }

  if (looksLikePrivilegedKey(supabasePublishableKey)) {
    return {
      appEnv,
      enabled: true,
      isConfigured: false,
      supabaseUrl: '',
      supabasePublishableKey: '',
      googleWebClientId: '',
      reason: 'privileged_key_rejected',
    };
  }

  return {
    appEnv,
    enabled: true,
    isConfigured: true,
    supabaseUrl,
    supabasePublishableKey,
    googleWebClientId,
    reason: null,
  };
}
