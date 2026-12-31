import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { resolveMultiplayerConfig, type ResolvedMultiplayerConfig } from '@/config/multiplayer';

import { createRuntimeSecureSessionStorage } from './storage/secureSessionStorage';

let cachedClient: SupabaseClient | null = null;
let cachedKey = '';
let clientOverrideForTests: SupabaseClient | null = null;

export function setMultiplayerSupabaseClientForTests(client: SupabaseClient | null): void {
  clientOverrideForTests = client;
}

/**
 * Lazy singleton Supabase client for multiplayer ONLY.
 * - Returns null when multiplayer feature flag is disabled or unconfigured (ZERO network calls!).
 * - Namespaces auth storage strictly by environment + backend origin so local & staging sessions never collide.
 * - Never falls back to remote URLs or embeds privileged credentials.
 */
export function getMultiplayerSupabaseClient(
  config: ResolvedMultiplayerConfig = resolveMultiplayerConfig(),
): SupabaseClient | null {
  if (clientOverrideForTests) {
    return clientOverrideForTests;
  }
  if (!config.enabled || !config.isConfigured) {
    return null;
  }
  const cacheKey = `${config.multiplayerEnv}|${config.storageNamespace}|${config.supabaseUrl}|${config.supabasePublishableKey}`;
  if (cachedClient && cachedKey === cacheKey) {
    return cachedClient;
  }
  cachedClient = createClient(config.supabaseUrl, config.supabasePublishableKey, {
    auth: {
      storageKey: `sb-${config.storageNamespace}-auth-token`,
      storage: createRuntimeSecureSessionStorage(),
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
  });
  cachedKey = cacheKey;
  return cachedClient;
}

export function resetMultiplayerSupabaseClientForTests(): void {
  cachedClient = null;
  cachedKey = '';
  clientOverrideForTests = null;
}
