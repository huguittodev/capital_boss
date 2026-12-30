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
const PAYLOAD_VERSION = 'v1';

function utf8Encode(str: string): Uint8Array {
  return new TextEncoder().encode(str);
}

function utf8Decode(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes);
}

/**
 * Audited AEAD AES-256-GCM session storage adapter for Supabase Auth in React Native / Expo.
 * - Stores ONLY a 32-byte random key (64 hex chars) inside `expo-secure-store`, safely under
 *   Android's ~2,048-byte Keystore limit even for large multi-KB JWT/session payloads.
 * - Generates a fresh 12-byte random nonce on every `setItem` (never reuses nonces).
 * - Authenticates ciphertext via GCM tag; tampered or missing-key entries fail closed (return null
 *   and clear the corrupted ciphertext).
 */
export function createSecureSessionStorage(
  keyStore: SecureKeyStore,
  ciphertextStore: CiphertextStore,
  rng: (len: number) => Uint8Array = randomBytes,
): SessionStorageAdapter {
  return {
    async setItem(key: string, value: string): Promise<void> {
      const aesKey = rng(32); // 256-bit AES key
      const nonce = rng(12); // 96-bit fresh random GCM nonce
      const cipher = gcm(aesKey, nonce);
      const ciphertext = cipher.encrypt(utf8Encode(value));
      const envelope = `${PAYLOAD_VERSION}:${bytesToHex(nonce)}:${bytesToHex(ciphertext)}`;

      // Persist key first, then ciphertext; if ciphertext write fails, roll back key cleanly.
      await keyStore.setItemAsync(`${KEY_PREFIX}${key}`, bytesToHex(aesKey));
      try {
        await ciphertextStore.setItem(key, envelope);
      } catch (err) {
        await keyStore.deleteItemAsync(`${KEY_PREFIX}${key}`).catch(() => {});
        throw err;
      }
    },

    async getItem(key: string): Promise<string | null> {
      const keyHex = await keyStore.getItemAsync(`${KEY_PREFIX}${key}`);
      const envelope = await ciphertextStore.getItem(key);

      if (!keyHex || !envelope) {
        if (envelope && !keyHex) {
          await ciphertextStore.removeItem(key).catch(() => {});
        }
        return null;
      }

      const parts = envelope.split(':');
      if (parts.length !== 3 || parts[0] !== PAYLOAD_VERSION || !parts[1] || !parts[2]) {
        await this.removeItem(key);
        return null;
      }

      try {
        const aesKey = hexToBytes(keyHex);
        const nonce = hexToBytes(parts[1]);
        const ciphertext = hexToBytes(parts[2]);
        const plaintext = gcm(aesKey, nonce).decrypt(ciphertext);
        return utf8Decode(plaintext);
      } catch {
        // GCM auth-tag failure, truncated ciphertext, or corrupted hex -> fail closed & wipe!
        await this.removeItem(key);
        return null;
      }
    },

    async removeItem(key: string): Promise<void> {
      await Promise.allSettled([
        ciphertextStore.removeItem(key),
        keyStore.deleteItemAsync(`${KEY_PREFIX}${key}`),
      ]);
    },
  };
}

/** Lazily creates the runtime Expo SecureStore + SQLite-backed ciphertext store without importing native modules in unit tests. */
export function createRuntimeSecureSessionStorage(): SessionStorageAdapter {
  const memoryFallback = new Map<string, string>();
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
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const { openDatabaseAsync } = require('expo-sqlite') as typeof import('expo-sqlite');
        const db = await openDatabaseAsync('capital_boss_mp_session.db');
        await db.execAsync(
          'CREATE TABLE IF NOT EXISTS mp_secure_kv (k TEXT PRIMARY KEY NOT NULL, v TEXT NOT NULL);',
        );
        const row = await db.getFirstAsync<{ v: string }>('SELECT v FROM mp_secure_kv WHERE k = ?', key);
        return row?.v ?? null;
      } catch {
        return memoryFallback.get(key) ?? null;
      }
    },
    async setItem(key, value) {
      try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const { openDatabaseAsync } = require('expo-sqlite') as typeof import('expo-sqlite');
        const db = await openDatabaseAsync('capital_boss_mp_session.db');
        await db.execAsync(
          'CREATE TABLE IF NOT EXISTS mp_secure_kv (k TEXT PRIMARY KEY NOT NULL, v TEXT NOT NULL);',
        );
        await db.runAsync(
          'INSERT INTO mp_secure_kv (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v;',
          key,
          value,
        );
      } catch {
        memoryFallback.set(key, value);
      }
    },
    async removeItem(key) {
      memoryFallback.delete(key);
      try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const { openDatabaseAsync } = require('expo-sqlite') as typeof import('expo-sqlite');
        const db = await openDatabaseAsync('capital_boss_mp_session.db');
        await db.execAsync(
          'CREATE TABLE IF NOT EXISTS mp_secure_kv (k TEXT PRIMARY KEY NOT NULL, v TEXT NOT NULL);',
        );
        await db.runAsync('DELETE FROM mp_secure_kv WHERE k = ?', key);
      } catch {
        // Ignore cleanup errors on unsupported runtimes
      }
    },
  };

  return createSecureSessionStorage(keyStore, ciphertextStore);
}
