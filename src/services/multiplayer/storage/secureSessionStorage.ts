import { gcm } from '@noble/ciphers/aes.js';
import { bytesToHex, hexToBytes, randomBytes } from '@noble/ciphers/utils.js';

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

const KEY_PREFIX = 'cb_mp_aes_key:';
const PAYLOAD_VERSION_V1 = 'v1';
const PAYLOAD_VERSION_V2 = 'v2';

function utf8Encode(str: string): Uint8Array {
  return new TextEncoder().encode(str);
}

function utf8Decode(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes);
}

function makeAad(key: string): Uint8Array {
  return utf8Encode(`${PAYLOAD_VERSION_V2}:${key}`);
}

/**
 * Audited AEAD AES-256-GCM session storage adapter for Supabase Auth in React Native / Expo.
 * - Stores ONLY a 32-byte random key (64 hex chars) inside `expo-secure-store`, safely under
 *   Android's ~2,048-byte Keystore limit even for large multi-KB JWT/session payloads.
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
  rng: (len: number) => Uint8Array = randomBytes,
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
    await Promise.allSettled([
      ciphertextStore.removeItem(key),
      keyStore.deleteItemAsync(`${KEY_PREFIX}${key}`),
    ]);
  }

  return {
    setItem(key: string, value: string): Promise<void> {
      return withKeyLock(key, async () => {
        const aesKey = rng(32); // 256-bit AES key
        const nonce = rng(12); // 96-bit fresh random GCM nonce
        const aad = makeAad(key);
        const cipher = gcm(aesKey, nonce, aad);
        const ciphertext = cipher.encrypt(utf8Encode(value));
        const envelope = `${PAYLOAD_VERSION_V2}:${bytesToHex(nonce)}:${bytesToHex(ciphertext)}`;

        // Persist key first, then ciphertext; if ciphertext write fails, roll back key cleanly.
        await keyStore.setItemAsync(`${KEY_PREFIX}${key}`, bytesToHex(aesKey));
        try {
          await ciphertextStore.setItem(key, envelope);
        } catch (err) {
          await keyStore.deleteItemAsync(`${KEY_PREFIX}${key}`).catch(() => {});
          throw err;
        }
      });
    },

    getItem(key: string): Promise<string | null> {
      return withKeyLock(key, async () => {
        const keyHex = await keyStore.getItemAsync(`${KEY_PREFIX}${key}`);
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

  return createSecureSessionStorage(keyStore, ciphertextStore);
}
