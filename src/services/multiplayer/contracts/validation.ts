import type { CanonicalMoneyString, MultiplayerProfile, MultiplayerWalletSnapshot } from './types';

const CANONICAL_MONEY_REGEX = /^-?\d{1,22}\.\d{2}$/;
const HANDLE_REGEX = /^[a-z0-9_]{3,20}$/;
const UNSAFE_DISPLAY_CHARS = /[\x00-\x1F\x7F\u200B-\u200F\u202A-\u202E\uFEFF]/;

const RESERVED_HANDLES = new Set([
  'admin',
  'administrator',
  'support',
  'moderator',
  'mod',
  'capitalboss',
  'capital_boss',
  'wildmind',
  'wildmindgames',
  'system',
  'official',
  'staff',
  'security',
  'root',
  'help',
]);

/** Strictly validates server-returned canonical decimal money strings (rejects JS numbers/scientific notation). */
export function isCanonicalMoneyString(value: unknown): value is CanonicalMoneyString {
  if (typeof value !== 'string') {
    return false;
  }
  return CANONICAL_MONEY_REGEX.test(value);
}

export function validateHandleInput(raw: string):
  | { readonly ok: true; readonly normalized: string }
  | { readonly ok: false; readonly reason: 'invalid_handle' | 'reserved_handle' } {
  const normalized = raw.trim().toLowerCase();
  if (!HANDLE_REGEX.test(normalized)) {
    return { ok: false, reason: 'invalid_handle' };
  }
  if (RESERVED_HANDLES.has(normalized)) {
    return { ok: false, reason: 'reserved_handle' };
  }
  return { ok: true, normalized };
}

export function validateDisplayNameInput(raw: string): boolean {
  const trimmed = raw.trim();
  return trimmed.length >= 2 && trimmed.length <= 32 && !UNSAFE_DISPLAY_CHARS.test(trimmed);
}

export function parseProfileResponse(raw: unknown): MultiplayerProfile | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || typeof r.handle !== 'string' || typeof r.display_name !== 'string') {
    return null;
  }
  const lang = r.preferred_lang === 'es' ? 'es' : 'en';
  const lifecycle =
    r.lifecycle_status === 'restricted' ||
    r.lifecycle_status === 'deletion_requested' ||
    r.lifecycle_status === 'disabled' ||
    r.lifecycle_status === 'deleted'
      ? r.lifecycle_status
      : 'active';
  const mod =
    r.moderation_status === 'flagged' || r.moderation_status === 'restricted'
      ? r.moderation_status
      : 'clear';
  return {
    id: r.id,
    handle: r.handle,
    displayName: r.display_name,
    avatarId: typeof r.avatar_id === 'string' ? r.avatar_id : 'default_01',
    preferredLang: lang,
    lifecycleStatus: lifecycle,
    moderationStatus: mod,
  };
}

export function parseWalletSnapshotResponse(
  raw: unknown,
  syncedAtMs: number = Date.now(),
): MultiplayerWalletSnapshot | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const r = raw as Record<string, unknown>;
  if (typeof r.account_id !== 'string' || !isCanonicalMoneyString(r.balance)) {
    return null;
  }
  return {
    accountId: r.account_id,
    balance: r.balance,
    updatedAt: typeof r.updated_at === 'string' ? r.updated_at : new Date(syncedAtMs).toISOString(),
    syncedAtMs,
  };
}
