/**
 * Centralized Multiplayer configuration & fail-closed environment separation.
 * - `production`: ALWAYS disabled during Phase 2.x regardless of env toggle.
 * - `staging`: REQUIRES HTTPS, rejects localhost/RFC1918 LAN IPs, rejects mismatched project refs.
 * - `local`: REJECTS remote `supabase.co` hosts so local builds never touch Cloud Staging.
 * - Client validation rejects secret/service_role key patterns in EXPO_PUBLIC_*.
 * - Sessions are deterministically namespaced by environment + backend origin.
 */

export type MultiplayerAppEnv = 'development' | 'preview' | 'production';
export type MultiplayerEnv = 'local' | 'staging' | 'production';

export interface MultiplayerEnvInput {
  readonly appEnv?: string;
  readonly multiplayerEnv?: string;
  readonly enabled?: string;
  readonly supabaseUrl?: string;
  readonly supabasePublishableKey?: string;
  readonly googleWebClientId?: string;
  readonly expectedStagingProjectRef?: string;
}

export interface ResolvedMultiplayerConfig {
  readonly appEnv: MultiplayerAppEnv;
  readonly multiplayerEnv: MultiplayerEnv;
  readonly enabled: boolean;
  readonly isConfigured: boolean;
  readonly supabaseUrl: string;
  readonly supabasePublishableKey: string;
  readonly googleWebClientId: string;
  readonly storageNamespace: string;
  readonly reason: string | null;
}

function parseAppEnv(raw?: string): MultiplayerAppEnv {
  const n = raw?.trim().toLowerCase();
  if (n === 'production') return 'production';
  if (n === 'preview') return 'preview';
  return 'development';
}

function parseMultiplayerEnv(raw: string | undefined, appEnv: MultiplayerAppEnv, url: string): MultiplayerEnv {
  if (appEnv === 'production') return 'production';
  const n = raw?.trim().toLowerCase();
  if (n === 'staging') return 'staging';
  if (n === 'local') return 'local';
  if (n === 'production') return 'production';
  // Infer safely from URL when explicit flag omitted (backward compatibility with existing tests/configs)
  if (url.toLowerCase().startsWith('https://')) {
    return 'staging';
  }
  return 'local';
}

function parseBool(raw?: string): boolean {
  const n = raw?.trim().toLowerCase();
  return n === 'true' || n === '1';
}

function isPrivateOrLocalHost(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '10.0.2.2' ||
      /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)
    );
  } catch {
    return true;
  }
}

/** Deterministic FNV-1a 32-bit hash for session storage namespacing (safe chars only). */
function shortNamespaceHash(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

function looksLikePrivilegedKey(key: string): boolean {
  const lower = key.toLowerCase();
  if (lower.startsWith('sb_secret_') || lower.includes('service_role')) {
    return true;
  }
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
    multiplayerEnv: process.env.EXPO_PUBLIC_MULTIPLAYER_ENV,
    enabled: process.env.EXPO_PUBLIC_MULTIPLAYER_ENABLED,
    supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL,
    supabasePublishableKey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    googleWebClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
    expectedStagingProjectRef: process.env.EXPO_PUBLIC_STAGING_PROJECT_REF,
  };
}

function disabledResult(
  appEnv: MultiplayerAppEnv,
  multiplayerEnv: MultiplayerEnv,
  reason: string,
  enabled: boolean = false,
): ResolvedMultiplayerConfig {
  return {
    appEnv,
    multiplayerEnv,
    enabled,
    isConfigured: false,
    supabaseUrl: '',
    supabasePublishableKey: '',
    googleWebClientId: '',
    storageNamespace: `${multiplayerEnv}_disabled`,
    reason,
  };
}

/**
 * Resolves effective multiplayer configuration safely with strict environment separation.
 * Production builds ALWAYS remain disabled during Phase 2.x regardless of env toggle.
 */
export function resolveMultiplayerConfig(
  env: MultiplayerEnvInput = readRuntimeMultiplayerEnv(),
): ResolvedMultiplayerConfig {
  const appEnv = parseAppEnv(env.appEnv);
  const requestedEnabled = parseBool(env.enabled);
  const supabaseUrl = env.supabaseUrl?.trim() ?? '';
  const supabasePublishableKey = env.supabasePublishableKey?.trim() ?? '';
  const googleWebClientId = env.googleWebClientId?.trim() ?? '';
  const multiplayerEnv = parseMultiplayerEnv(env.multiplayerEnv, appEnv, supabaseUrl);

  // Hard production safety gate: disabled by default in production.
  if (appEnv === 'production' || multiplayerEnv === 'production') {
    return disabledResult(appEnv, 'production', 'multiplayer_disabled_in_production_phase_2_1');
  }

  if (!requestedEnabled) {
    return disabledResult(appEnv, multiplayerEnv, 'feature_flag_disabled');
  }

  if (!supabaseUrl || !supabasePublishableKey) {
    return disabledResult(appEnv, multiplayerEnv, 'missing_supabase_configuration', true);
  }

  if (looksLikePrivilegedKey(supabasePublishableKey)) {
    return disabledResult(appEnv, multiplayerEnv, 'privileged_key_rejected', true);
  }

  if (multiplayerEnv === 'staging') {
    if (!supabaseUrl.toLowerCase().startsWith('https://')) {
      return disabledResult(appEnv, 'staging', 'staging_requires_https', true);
    }
    if (isPrivateOrLocalHost(supabaseUrl)) {
      return disabledResult(appEnv, 'staging', 'staging_refuses_local_host', true);
    }
    const expectedRef = env.expectedStagingProjectRef?.trim().toLowerCase();
    if (expectedRef && !supabaseUrl.toLowerCase().includes(expectedRef)) {
      return disabledResult(appEnv, 'staging', 'staging_project_ref_mismatch', true);
    }
  } else if (multiplayerEnv === 'local') {
    if (supabaseUrl.toLowerCase().includes('supabase.co')) {
      return disabledResult(appEnv, 'local', 'local_refuses_remote_supabase', true);
    }
  }

  return {
    appEnv,
    multiplayerEnv,
    enabled: true,
    isConfigured: true,
    supabaseUrl,
    supabasePublishableKey,
    googleWebClientId,
    storageNamespace: `${multiplayerEnv}_${shortNamespaceHash(supabaseUrl.toLowerCase())}`,
    reason: null,
  };
}
