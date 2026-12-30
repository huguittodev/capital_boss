import { gcm } from '@noble/ciphers/aes.js';
import { bytesToHex, randomBytes } from '@noble/ciphers/utils.js';

import {
  createSecureSessionStorage,
  toSafeSecureStoreKey,
} from '@/services/multiplayer/storage/secureSessionStorage';

const EXPO_SECURE_STORE_KEY_REGEX = /^[\w.-]+$/;

function assertValidSecureStoreKey(key: string): void {
  if (!EXPO_SECURE_STORE_KEY_REGEX.test(key)) {
    throw new Error(
      `Invalid key provided to SecureStore. Keys must not be empty and contain only alphanumeric characters, ".", "-", and "_". Got: ${key}`,
    );
  }
}

describe('AEAD AES-256-GCM secure session storage', () => {
  function makeStores(options?: { failCipherWrite?: boolean; failKeyWrite?: boolean }) {
    const keys = new Map<string, string>();
    const blobs = new Map<string, string>();
    const keyStore = {
      async getItemAsync(k: string) {
        assertValidSecureStoreKey(k);
        return keys.get(k) ?? null;
      },
      async setItemAsync(k: string, v: string) {
        assertValidSecureStoreKey(k);
        if (options?.failKeyWrite) {
          throw new Error('SecureStore unavailable');
        }
        keys.set(k, v);
      },
      async deleteItemAsync(k: string) {
        assertValidSecureStoreKey(k);
        keys.delete(k);
      },
    };
    const blobStore = {
      async getItem(k: string) {
        return blobs.get(k) ?? null;
      },
      async setItem(k: string, v: string) {
        if (options?.failCipherWrite) {
          throw new Error('SQLite write failed');
        }
        blobs.set(k, v);
      },
      async removeItem(k: string) {
        blobs.delete(k);
      },
    };
    return { keys, blobs, storage: createSecureSessionStorage(keyStore, blobStore) };
  }

  it('produces Android SecureStore-safe keys matching /^[\\w.-]+$/ without colons', () => {
    const cases = [
      'sb-127-auth-token',
      'sb-192.168.0.17:54321-auth-token',
      'https://local/auth:v1/session token',
      'key:with:colons',
    ];
    for (const raw of cases) {
      const safe = toSafeSecureStoreKey(raw);
      expect(safe).toMatch(EXPO_SECURE_STORE_KEY_REGEX);
      expect(safe).not.toContain(':');
    }
    // Distinct raw keys never collide
    expect(toSafeSecureStoreKey('a:b')).not.toBe(toSafeSecureStoreKey('a_b'));
  });

  it('encrypts and decrypts payloads larger than Android SecureStore 2KB limit using v2 AAD', async () => {
    const { keys, blobs, storage } = makeStores();
    const bigSession = JSON.stringify({ access_token: 't'.repeat(3500), refresh_token: 'r'.repeat(1200) });

    await storage.setItem('sb-192.168.0.17:54321-auth-token', bigSession);
    const savedKeyName = [...keys.keys()][0]!;
    expect(savedKeyName).toMatch(EXPO_SECURE_STORE_KEY_REGEX);
    expect([...keys.values()][0]!.length).toBe(64);
    expect([...blobs.values()][0]!).toMatch(/^v2:/);
    expect([...blobs.values()][0]!).not.toContain('access_token');
    expect(await storage.getItem('sb-192.168.0.17:54321-auth-token')).toBe(bigSession);
  });

  it('rolls back encryption key when ciphertext write fails and propagates error without plaintext fallback', async () => {
    const { keys, blobs, storage } = makeStores({ failCipherWrite: true });
    await expect(storage.setItem('sb-session', '{"secret":true}')).rejects.toThrow('SQLite write failed');
    expect(keys.size).toBe(0);
    expect(blobs.size).toBe(0);
  });

  it('fails closed when SecureStore key write fails', async () => {
    const { keys, blobs, storage } = makeStores({ failKeyWrite: true });
    await expect(storage.setItem('sb-session', '{"secret":true}')).rejects.toThrow('SecureStore unavailable');
    expect(keys.size).toBe(0);
    expect(blobs.size).toBe(0);
  });

  it('detects ciphertext tampering via GCM auth tag and wipes corrupted state', async () => {
    const { keys, blobs, storage } = makeStores();
    await storage.setItem('sb-session', '{"ok":true}');
    const original = blobs.get('sb-session')!;
    const flipped = original.slice(0, -1) + (original.endsWith('0') ? '1' : '0');
    blobs.set('sb-session', flipped);

    expect(await storage.getItem('sb-session')).toBeNull();
    expect(keys.size).toBe(0);
    expect(blobs.size).toBe(0);
  });

  it('rejects cross-key ciphertext swapping via v2 AAD binding', async () => {
    const { keys, blobs, storage } = makeStores();
    await storage.setItem('key-a', '{"user":"A"}');
    const swappedEnvelope = blobs.get('key-a')!;
    const swappedKey = keys.get(toSafeSecureStoreKey('key-a'))!;
    blobs.set('key-b', swappedEnvelope);
    keys.set(toSafeSecureStoreKey('key-b'), swappedKey);

    expect(await storage.getItem('key-b')).toBeNull();
    expect(blobs.has('key-b')).toBe(false);
    expect(keys.has(toSafeSecureStoreKey('key-b'))).toBe(false);
  });

  it('remains backward-compatible reading legacy v1 envelopes without AAD', async () => {
    const { keys, blobs, storage } = makeStores();
    const aesKey = randomBytes(32);
    const nonce = randomBytes(12);
    const ct = gcm(aesKey, nonce).encrypt(new TextEncoder().encode('{"legacy":true}'));
    keys.set(toSafeSecureStoreKey('legacy-session'), bytesToHex(aesKey));
    blobs.set('legacy-session', `v1:${bytesToHex(nonce)}:${bytesToHex(ct)}`);

    expect(await storage.getItem('legacy-session')).toBe('{"legacy":true}');
  });

  it('clears orphaned ciphertext when encryption key is missing and removes cleanly on signOut', async () => {
    const { keys, blobs, storage } = makeStores();
    await storage.setItem('sb-session', '{"a":1}');
    keys.clear();
    expect(await storage.getItem('sb-session')).toBeNull();
    expect(blobs.size).toBe(0);

    await storage.setItem('sb-session', '{"a":2}');
    await storage.removeItem('sb-session');
    expect(keys.size).toBe(0);
    expect(blobs.size).toBe(0);
  });

  it('serializes concurrent writes and deletes per key without leaving mismatched key/ciphertext', async () => {
    const { storage } = makeStores();
    await Promise.all([
      storage.setItem('sb-race', '{"step":1}'),
      storage.setItem('sb-race', '{"step":2}'),
      storage.setItem('sb-race', '{"step":3}'),
    ]);
    expect(await storage.getItem('sb-race')).toBe('{"step":3}');

    await Promise.all([
      storage.setItem('sb-race', '{"step":4}'),
      storage.removeItem('sb-race'),
    ]);
    expect(await storage.getItem('sb-race')).toBeNull();
  });
});
