import { gcm } from '@noble/ciphers/aes.js';
import { bytesToHex, hexToBytes } from '@noble/ciphers/utils.js';

export interface SecureKeyStore {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
}

export interface CiphertextStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export interface SessionStorageAdapter {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

// expo-secure-store strictly requires keys matching /^[\w.-]+$/ (colons are rejected at runtime).
const KEY_PREFIX = 'cb_mp_aes_key_';
const SAFE_KEY_SEGMENT_REGEX = /^[\w.-]+$/;
const PAYLOAD_VERSION_V1 = 'v1';
const PAYLOAD_VERSION_V2 = 'v2';

function utf8EncodePure(str: string): Uint8Array {
  const bytes: number[] = [];
  for (let i = 0; i < str.length; i += 1) {
    let code = str.charCodeAt(i);
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
      const next = str.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
        i += 1;
        bytes.push(
          0xf0 | (code >> 18),
          0x80 | ((code >> 12) & 0x3f),
          0x80 | ((code >> 6) & 0x3f),
          0x80 | (code & 0x3f),
        );
      } else {
        bytes.push(0xef, 0xbf, 0xbd);
      }
    } else {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    }
  }
  return new Uint8Array(bytes);
}

function utf8DecodePure(bytes: Uint8Array): string {
  let out = '';
  let i = 0;
  while (i < bytes.length) {
    const b0 = bytes[i++] ?? 0;
    if (b0 < 0x80) {
      out += String.fromCharCode(b0);
    } else if ((b0 & 0xe0) === 0xc0) {
      const b1 = bytes[i++] ?? 0;
      out += String.fromCharCode(((b0 & 0x1f) << 6) | (b1 & 0x3f));
    } else if ((b0 & 0xf0) === 0xe0) {
      const b1 = bytes[i++] ?? 0;
      const b2 = bytes[i++] ?? 0;
      out += String.fromCharCode(((b0 & 0x0f) << 12) | ((b1 & 0x3f) << 6) | (b2 & 0x3f));
    } else {
      const b1 = bytes[i++] ?? 0;
      const b2 = bytes[i++] ?? 0;
      const b3 = bytes[i++] ?? 0;
      const cp = ((b0 & 0x07) << 18) | ((b1 & 0x3f) << 12) | ((b2 & 0x3f) << 6) | (b3 & 0x3f);
      const adj = cp - 0x10000;
      out += String.fromCharCode(0xd800 + (adj >> 10), 0xdc00 + (adj & 0x3ff));
    }
  }
  return out;
}

function utf8Encode(str: string): Uint8Array {
  if (typeof TextEncoder === 'function') {
    return new TextEncoder().encode(str);
  }
  return utf8EncodePure(str);
}

function utf8Decode(bytes: Uint8Array): string {
  if (typeof TextDecoder === 'function') {
    return new TextDecoder().decode(bytes);
  }
  return utf8DecodePure(bytes);
}

/**
 * Produces a deterministic, collision-safe key strictly matching expo-secure-store's /^[\w.-]+$/ rule.
 * Keys containing characters outside [A-Za-z0-9._-] (e.g. `:`, `/`, spaces) are hex-encoded.
 */
export function toSafeSecureStoreKey(key: string): string {
  const safeDirect = `${KEY_PREFIX}${key}`;
  if (key.length > 0 && SAFE_KEY_SEGMENT_REGEX.test(key) && SAFE_KEY_SEGMENT_REGEX.test(safeDirect)) {
    return safeDirect;
  }
  return `${KEY_PREFIX}h_${bytesToHex(utf8Encode(key))}`;
}

/**
 * Returns cryptographically strong random bytes without relying on Math.random().
 * Prefers `expo-crypto` native SecureRandom on Android/iOS, falling back to Web Crypto (Node/Jest).
 */
export function getRuntimeRandomBytes(length: number): Uint8Array {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const ExpoCrypto = require('expo-crypto') as { getRandomBytes?: (size: number) => Uint8Array };
    if (typeof ExpoCrypto?.getRandomBytes === 'function') {
      const bytes = ExpoCrypto.getRandomBytes(length);
      if (bytes instanceof Uint8Array && bytes.length === length) {
        return bytes;
      }
      return new Uint8Array(bytes);
    }
  } catch {
    // Fall through to Web Crypto when running in Node/Jest or environments without native module
  }

  const webCrypto = typeof globalThis === 'object' ? globalThis.crypto : undefined;
  if (typeof webCrypto?.getRandomValues === 'function') {
    const out = new Uint8Array(length);
    webCrypto.getRandomValues(out);
    return out;
  }

  throw new Error('secure_storage_csprng_unavailable');
}

function makeAad(key: string): Uint8Array {
  return utf8Encode(`${PAYLOAD_VERSION_V2}:${key}`);
}

/**
 * Audited AEAD AES-256-GCM session storage adapter for Supabase Auth in React Native / Expo.
 * - Stores ONLY a 32-byte random key (64 hex chars) inside `expo-secure-store`, safely under
 *   Android's ~2,048-byte Keystore limit even for large multi-KB JWT/session payloads.
 * - Sanitizes SecureStore key names strictly to `/^[\w.-]+$/` (fixes Android runtime crash).
 * - Uses native `expo-crypto` SecureRandom (or Web Crypto in Node/Jest) — NEVER Math.random().
 * - Generates a fresh 12-byte random nonce on every `setItem` (never reuses nonces).
 * - Binds storage `key` as GCM Associated Data (`v2`) to prevent cross-key ciphertext swapping,
 *   while remaining able to decrypt legacy `v1` envelopes.
 * - Serializes concurrent operations per key via an async promise queue to prevent write/delete races.
 * - Never falls back to plaintext storage; tampered or missing-key entries fail closed (return null
 *   and clear corrupted ciphertext).
 */
export function createSecureSessionStorage(
  keyStore: SecureKeyStore,
  ciphertextStore: CiphertextStore,
  rng: (len: number) => Uint8Array = getRuntimeRandomBytes,
): SessionStorageAdapter {
  const keyLocks = new Map<string, Promise<void>>();

  async function withKeyLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const prev = keyLocks.get(key) ?? Promise.resolve();
    let release!: () => void;
    const next = new Promise<void>((resolve) => {
      release = resolve;
    });
    const chained = prev.then(() => next);
    keyLocks.set(key, chained);
    await prev;
    try {
      return await fn();
    } finally {
      release();
      if (keyLocks.get(key) === chained) {
        keyLocks.delete(key);
      }
    }
  }

  async function removeUnlocked(key: string): Promise<void> {
    const secureKey = toSafeSecureStoreKey(key);
    await Promise.allSettled([
      ciphertextStore.removeItem(key),
      keyStore.deleteItemAsync(secureKey),
    ]);
  }

  return {
    setItem(key: string, value: string): Promise<void> {
      return withKeyLock(key, async () => {
        const secureKey = toSafeSecureStoreKey(key);
        const aesKey = rng(32); // 256-bit AES key
        const nonce = rng(12); // 96-bit fresh random GCM nonce
        const aad = makeAad(key);
        const cipher = gcm(aesKey, nonce, aad);
        const ciphertext = cipher.encrypt(utf8Encode(value));
        const envelope = `${PAYLOAD_VERSION_V2}:${bytesToHex(nonce)}:${bytesToHex(ciphertext)}`;

        // Persist key first, then ciphertext; if ciphertext write fails, roll back key cleanly.
        await keyStore.setItemAsync(secureKey, bytesToHex(aesKey));
        try {
          await ciphertextStore.setItem(key, envelope);
        } catch (err) {
          await keyStore.deleteItemAsync(secureKey).catch(() => {});
          throw err;
        }
      });
    },

    getItem(key: string): Promise<string | null> {
      return withKeyLock(key, async () => {
        const secureKey = toSafeSecureStoreKey(key);
        const keyHex = await keyStore.getItemAsync(secureKey);
        const envelope = await ciphertextStore.getItem(key);

        if (!keyHex || !envelope) {
          if (envelope && !keyHex) {
            await ciphertextStore.removeItem(key).catch(() => {});
          }
          return null;
        }

        const parts = envelope.split(':');
        if (
          parts.length !== 3 ||
          (parts[0] !== PAYLOAD_VERSION_V1 && parts[0] !== PAYLOAD_VERSION_V2) ||
          !parts[1] ||
          !parts[2]
        ) {
          await removeUnlocked(key);
          return null;
        }

        try {
          const aesKey = hexToBytes(keyHex);
          const nonce = hexToBytes(parts[1]);
          const ciphertext = hexToBytes(parts[2]);
          if (aesKey.length !== 32 || nonce.length !== 12) {
            await removeUnlocked(key);
            return null;
          }
          const plaintext =
            parts[0] === PAYLOAD_VERSION_V2
              ? gcm(aesKey, nonce, makeAad(key)).decrypt(ciphertext)
              : gcm(aesKey, nonce).decrypt(ciphertext);
          return utf8Decode(plaintext);
        } catch {
          // GCM auth-tag / AAD mismatch, truncated ciphertext, or corrupted hex -> fail closed & wipe!
          await removeUnlocked(key);
          return null;
        }
      });
    },

    removeItem(key: string): Promise<void> {
      return withKeyLock(key, () => removeUnlocked(key));
    },
  };
}

/** Lazily creates the runtime Expo SecureStore + SQLite-backed ciphertext store without importing native modules in unit tests. */
export function createRuntimeSecureSessionStorage(): SessionStorageAdapter {
  let dbPromise: Promise<{
    getFirstAsync<T>(sql: string, param: string): Promise<T | null>;
    runAsync(sql: string, ...params: string[]): Promise<unknown>;
  }> | null = null;

  function getCipherDb() {
    if (!dbPromise) {
      dbPromise = (async () => {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const { openDatabaseAsync } = require('expo-sqlite') as typeof import('expo-sqlite');
        const db = await openDatabaseAsync('capital_boss_mp_session.db');
        await db.execAsync(
          'CREATE TABLE IF NOT EXISTS mp_secure_kv (k TEXT PRIMARY KEY NOT NULL, v TEXT NOT NULL);',
        );
        return db;
      })();
      dbPromise.catch(() => {
        dbPromise = null;
      });
    }
    return dbPromise;
  }

  const keyStore: SecureKeyStore = {
    async getItemAsync(key) {
      try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const SecureStore = require('expo-secure-store') as typeof import('expo-secure-store');
        return await SecureStore.getItemAsync(key);
      } catch {
        return null;
      }
    },
    async setItemAsync(key, value) {
      // Fail closed: throw if SecureStore is unavailable — NEVER fall back to plaintext!
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const SecureStore = require('expo-secure-store') as typeof import('expo-secure-store');
      await SecureStore.setItemAsync(key, value);
    },
    async deleteItemAsync(key) {
      try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const SecureStore = require('expo-secure-store') as typeof import('expo-secure-store');
        await SecureStore.deleteItemAsync(key);
      } catch {
        // Ignore cleanup errors on unsupported runtimes
      }
    },
  };

  const ciphertextStore: CiphertextStore = {
    async getItem(key) {
      try {
        const db = await getCipherDb();
        const row = await db.getFirstAsync<{ v: string }>('SELECT v FROM mp_secure_kv WHERE k = ?', key);
        return row?.v ?? null;
      } catch {
        return null;
      }
    },
    async setItem(key, value) {
      const db = await getCipherDb();
      await db.runAsync(
        'INSERT INTO mp_secure_kv (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v;',
        key,
        value,
      );
    },
    async removeItem(key) {
      try {
        const db = await getCipherDb();
        await db.runAsync('DELETE FROM mp_secure_kv WHERE k = ?', key);
      } catch {
        // Ignore cleanup errors on unsupported runtimes
      }
    },
  };

  return createSecureSessionStorage(keyStore, ciphertextStore, getRuntimeRandomBytes);
}
