/**
 * Centralized public legal and store-compliance URLs for Capital Boss (Wildmind Games).
 * Can be overridden at build time via EXPO_PUBLIC_PRIVACY_POLICY_URL / EXPO_PUBLIC_DEVELOPER_WEBSITE_URL.
 */
const DEFAULT_DEVELOPER_WEBSITE_URL = 'https://wildmindgames.com';
const DEFAULT_PRIVACY_POLICY_URL = 'https://wildmindgames.com/games/capital-boss/privacy';

function readSafeHttpsUrl(raw: string | undefined, fallback: string): string {
  const trimmed = raw?.trim();
  if (trimmed && /^https:\/\/[^\s]+$/i.test(trimmed)) {
    return trimmed;
  }
  return fallback;
}

export const LEGAL_CONFIG = {
  DEVELOPER_WEBSITE_URL: readSafeHttpsUrl(
    process.env.EXPO_PUBLIC_DEVELOPER_WEBSITE_URL,
    DEFAULT_DEVELOPER_WEBSITE_URL,
  ),
  PRIVACY_POLICY_URL: readSafeHttpsUrl(
    process.env.EXPO_PUBLIC_PRIVACY_POLICY_URL,
    DEFAULT_PRIVACY_POLICY_URL,
  ),
} as const;
