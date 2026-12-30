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

  it('encrypts and decrypts payloads larger than Android SecureStore 2KB limit', async () => {
    const { keys, blobs, storage } = makeStores();
    const bigSession = JSON.stringify({ access_token: 't'.repeat(3500), refresh_token: 'r'.repeat(1200) });

    await storage.setItem('sb-session', bigSession);
    // Key stored in SecureStore stays tiny (64 hex chars << 2048 bytes!)
    expect([...keys.values()][0]!.length).toBe(64);
    // Ciphertext stored separately is NOT plaintext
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
});
