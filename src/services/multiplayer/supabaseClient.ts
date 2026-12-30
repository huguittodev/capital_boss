import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { resolveMultiplayerConfig, type ResolvedMultiplayerConfig } from '@/config/multiplayer';

import { createRuntimeSecureSessionStorage } from './storage/secureSessionStorage';

let cachedClient: SupabaseClient | null = null;
let cachedKey = '';

/**
 * Lazy singleton Supabase client for multiplayer ONLY.
 * - Returns null when multiplayer feature flag is disabled or unconfigured (ZERO network calls!).
 * - Never falls back to remote URLs or embeds privileged credentials.
 */
export function getMultiplayerSupabaseClient(
  config: ResolvedMultiplayerConfig = resolveMultiplayerConfig(),
): SupabaseClient | null {
  if (!config.enabled || !config.isConfigured) {
    return null;
  }
  const cacheKey = `${config.supabaseUrl}|${config.supabasePublishableKey}`;
  if (cachedClient && cachedKey === cacheKey) {
    return cachedClient;
  }
  cachedClient = createClient(config.supabaseUrl, config.supabasePublishableKey, {
    auth: {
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
}
