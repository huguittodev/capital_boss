import { gcm } from '@noble/ciphers/aes.js';
import { bytesToHex, randomBytes } from '@noble/ciphers/utils.js';

import { createSecureSessionStorage } from '@/services/multiplayer/storage/secureSessionStorage';

describe('AEAD AES-256-GCM secure session storage', () => {
  function makeStores() {
    const keys = new Map<string, string>();
    const blobs = new Map<string, string>();
    const keyStore = {
      async getItemAsync(k: string) { return keys.get(k) ?? null; },
      async setItemAsync(k: string, v: string) { keys.set(k, v); },
      async deleteItemAsync(k: string) { keys.delete(k); },
    };
    const blobStore = {
      async getItem(k: string) { return blobs.get(k) ?? null; },
      async setItem(k: string, v: string) { blobs.set(k, v); },
      async removeItem(k: string) { blobs.delete(k); },
    };
    return { keys, blobs, storage: createSecureSessionStorage(keyStore, blobStore) };
  }

  it('encrypts and decrypts payloads larger than Android SecureStore 2KB limit using v2 AAD', async () => {
    const { keys, blobs, storage } = makeStores();
    const bigSession = JSON.stringify({ access_token: 't'.repeat(3500), refresh_token: 'r'.repeat(1200) });

    await storage.setItem('sb-session', bigSession);
    expect([...keys.values()][0]!.length).toBe(64);
    expect([...blobs.values()][0]!).toMatch(/^v2:/);
    expect([...blobs.values()][0]!).not.toContain('access_token');
    expect(await storage.getItem('sb-session')).toBe(bigSession);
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
    const swappedKey = keys.get('cb_mp_aes_key:key-a')!;
    blobs.set('key-b', swappedEnvelope);
    keys.set('cb_mp_aes_key:key-b', swappedKey);

    expect(await storage.getItem('key-b')).toBeNull();
    expect(blobs.has('key-b')).toBe(false);
    expect(keys.has('cb_mp_aes_key:key-b')).toBe(false);
  });

  it('remains backward-compatible reading legacy v1 envelopes without AAD', async () => {
    const { keys, blobs, storage } = makeStores();
    const aesKey = randomBytes(32);
    const nonce = randomBytes(12);
    const ct = gcm(aesKey, nonce).encrypt(new TextEncoder().encode('{"legacy":true}'));
    keys.set('cb_mp_aes_key:legacy-session', bytesToHex(aesKey));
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
