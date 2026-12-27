import {
  PRIMARY_SLOT_ID,
  exportSaveData,
  importSaveData,
  loadGameStateDetailed,
  saveGameSnapshot,
  type SqlDatabaseLike,
  type SqlParam,
} from '@/database/saveRepository';
import {
  SAVE_SCHEMA_VERSION,
  bindPlayGamesSaveOwner,
  buyBusiness,
  buyRealEstateProperty,
  createInitialGameState,
  migrateRawGameState,
  resolvePlayGamesOwnershipStatus,
  sellBusiness,
  sellRealEstateProperty,
} from '@/engine';

interface SlotEntry {
  slot_id: string;
  schema_version: number;
  state_json: string;
  updated_at_ms: number;
}

function createInMemoryDb(): SqlDatabaseLike & { readonly slots: Map<string, SlotEntry> } {
  const slots = new Map<string, SlotEntry>();
  return {
    slots,
    async getFirstAsync<T>(sql: string, params: readonly SqlParam[] = []): Promise<T | null> {
      if (sql.includes('FROM save_slots')) {
        const row = slots.get(String(params[0]));
        return (row ?? null) as T | null;
      }
      return null;
    },
    async getAllAsync<T>(): Promise<T[]> {
      return [];
    },
    async runAsync(sql: string, params: readonly SqlParam[] = []): Promise<unknown> {
      if (sql.includes('INSERT OR REPLACE INTO save_slots')) {
        const [slotId, schemaVersion, stateJson, updatedAtMs] = params;
        slots.set(String(slotId), {
          slot_id: String(slotId),
          schema_version: Number(schemaVersion),
          state_json: String(stateJson),
          updated_at_ms: Number(updatedAtMs),
        });
      }
      return undefined;
    },
    async withTransactionAsync(task: () => Promise<void>): Promise<void> {
      await task();
    },
  };
}

describe('database/saveMigrationV16 (Phase 1.6.1)', () => {
  it('migrates a representative v15 save honestly to v16 while preserving all assets and GPGS ownership', () => {
    expect(SAVE_SCHEMA_VERSION).toBeGreaterThanOrEqual(16);

    const t0 = 1_700_000_000_000;
    let base = createInitialGameState(55, t0, 'Founder');
    base = {
      ...base,
      profile: {
        ...base.profile,
        balance: '500000.00',
        totalTaps: 88,
      },
    };
    const biz = buyBusiness(base, 'coffee_chain', 'Main Cafe', t0 + 100);
    if (!biz.ok) throw new Error('biz buy failed');
    const prop = buyRealEstateProperty(biz.state, 're_lisbon_studio', t0 + 200);
    if (!prop.ok) throw new Error('prop buy failed');
    const bound = bindPlayGamesSaveOwner(prop.state, 'gpgs_player_1', t0 + 300);
    if (!bound.ok) throw new Error('bind failed');

    const v15Raw = {
      ...bound.state,
      schemaVersion: 15,
      achievements: {
        ...bound.state.achievements!,
        unlocked: [
          {
            id: 'first_business',
            unlockedAtMs: t0 + 150,
            syncedToPlayGames: true,
          },
        ],
      },
      playGamesSync: {
        ...bound.state.playGamesSync!,
        records: {
          first_business: {
            status: 'remotely_confirmed',
            syncedSteps: 1,
            lastAttemptAtMs: t0 + 400,
            lastSyncedAtMs: t0 + 410,
            lastErrorCode: null,
            retryCount: 0,
          },
        },
        lastSuccessfulSyncAtMs: t0 + 410,
      },
    } as Record<string, unknown>;
    delete v15Raw.ownedSectorHistory;
    delete v15Raw.ownedPropertyHistory;

    const migrated = migrateRawGameState(v15Raw, t0 + 1_000);
    expect(migrated.ok).toBe(true);
    if (!migrated.ok) return;

    expect(migrated.fromVersion).toBe(15);
    expect(migrated.migrated).toBe(true);
    expect(migrated.state.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(migrated.state.profile.balance).toBe(bound.state.profile.balance);
    expect(migrated.state.businesses.length).toBe(1);
    expect(migrated.state.ownedProperties.length).toBe(1);

    // Honestly seeded strictly from currently owned entities (no fabricated sold items)
    expect(migrated.state.ownedSectorHistory).toEqual(['coffee_chain']);
    expect(migrated.state.ownedPropertyHistory).toEqual(['re_lisbon_studio']);

    // GPGS ownership & sync records preserved untouched
    expect(migrated.state.playGamesSync?.ownerPlayerId).toBe('gpgs_player_1');
    expect(migrated.state.playGamesSync?.records.first_business?.status).toBe('remotely_confirmed');
    expect(resolvePlayGamesOwnershipStatus(migrated.state, 'gpgs_player_1')).toBe('owner_match');
    expect(resolvePlayGamesOwnershipStatus(migrated.state, 'other_player')).toBe('owner_mismatch');
    expect(migrated.state.achievements?.unlocked.find((u) => u.id === 'first_business')?.unlockedAtMs).toBe(
      t0 + 150,
    );
    expect(migrated.state.rngStreams.market.seed).toBe(bound.state.rngStreams.market.seed);
  });

  it('sanitizes malformed or duplicate history arrays without weakening corruption detection', () => {
    const base = createInitialGameState(3, 1_700_000_000_000);
    const dirtyRaw = {
      ...base,
      schemaVersion: 15,
      ownedSectorHistory: ['street_stand', 'not_a_real_sector', 'street_stand', 123, null],
      ownedPropertyHistory: [' re_lisbon_studio ', '', '   ', 're_lisbon_studio', 456],
    };

    const migrated = migrateRawGameState(dirtyRaw, 1_700_000_005_000);
    expect(migrated.ok).toBe(true);
    if (!migrated.ok) return;
    expect(migrated.state.ownedSectorHistory).toEqual(['street_stand']);
    expect(migrated.state.ownedPropertyHistory).toEqual(['re_lisbon_studio']);

    // Invalid balance still rejected as corrupted
    const corrupt = migrateRawGameState(
      { ...dirtyRaw, profile: { ...base.profile, balance: 'not-a-number' } },
      1_700_000_005_000,
    );
    expect(corrupt.ok).toBe(false);
    if (!corrupt.ok) {
      expect(corrupt.reason).toBe('corrupted');
    }
  });

  it('persists ownership history across save/reload, export/import, and backup recovery', async () => {
    const db = createInMemoryDb();
    let state = {
      ...createInitialGameState(21, 1_000),
      profile: { ...createInitialGameState(21, 1_000).profile, balance: '100000.00' },
    };
    const b = buyBusiness(state, 'street_stand', 'Corner Stand', 1_100);
    if (!b.ok) throw new Error('biz setup failed');
    const p = buyRealEstateProperty(b.state, 're_lisbon_studio', 1_200);
    if (!p.ok) throw new Error('prop setup failed');
    const sb = sellBusiness(p.state, b.business.id, 1_300);
    if (!sb.ok) throw new Error('biz sell setup failed');
    const sp = sellRealEstateProperty(sb.state, 're_lisbon_studio', 1_400);
    if (!sp.ok) throw new Error('prop sell setup failed');
    const bound = bindPlayGamesSaveOwner(sp.state, 'owner_xyz', 1_500);
    if (!bound.ok) throw new Error('bind setup failed');
    state = bound.state;

    await saveGameSnapshot(state, [], db, 1_600);
    const reloaded = await loadGameStateDetailed(1_700, db);
    expect(reloaded.status).toBe('ok');
    expect(reloaded.state?.ownedSectorHistory).toEqual(['street_stand']);
    expect(reloaded.state?.ownedPropertyHistory).toEqual(['re_lisbon_studio']);
    expect(reloaded.state?.playGamesSync?.ownerPlayerId).toBe('owner_xyz');

    const exported = await exportSaveData(1_800, db);
    expect(exported.ok).toBe(true);
    if (!exported.ok) return;

    const freshDb = createInMemoryDb();
    const imported = await importSaveData(exported.json, 1_900, freshDb);
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      expect(imported.state.ownedSectorHistory).toEqual(['street_stand']);
      expect(imported.state.ownedPropertyHistory).toEqual(['re_lisbon_studio']);
      expect(imported.state.playGamesSync?.ownerPlayerId).toBe('owner_xyz');
    }

    // Corrupt primary slot and verify backup recovery keeps history + GPGS owner
    await saveGameSnapshot(state, [], freshDb, 2_000);
    freshDb.slots.set(PRIMARY_SLOT_ID, {
      slot_id: PRIMARY_SLOT_ID,
      schema_version: SAVE_SCHEMA_VERSION,
      state_json: '{bad json',
      updated_at_ms: 2_100,
    });
    const recovered = await loadGameStateDetailed(2_200, freshDb);
    expect(recovered.status).toBe('recovered_from_backup');
    expect(recovered.state?.ownedSectorHistory).toEqual(['street_stand']);
    expect(recovered.state?.ownedPropertyHistory).toEqual(['re_lisbon_studio']);
    expect(recovered.state?.playGamesSync?.ownerPlayerId).toBe('owner_xyz');
  });

  it('migrates older supported v1 save cleanly to v16 with empty ownership histories', () => {
    const base = createInitialGameState(1, 1000);
    const v1 = {
      schemaVersion: 1,
      profile: {
        id: 'player-1',
        bossName: 'Old Boss',
        balance: '500.00',
        totalEarnedLifetime: '500.00',
        totalTaps: 10,
        tapLevel: 1,
        baseTapReward: '2.00',
        accruedFraction: '0',
        claimedRewardIds: [],
      },
      businesses: [],
      economy: base.economy,
      rng: base.rng,
      lastTickAtMs: 1000,
      lastSavedAtMs: 1000,
    };

    const migrated = migrateRawGameState(v1, 2000);
    expect(migrated.ok).toBe(true);
    if (!migrated.ok) return;
    expect(migrated.state.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(migrated.state.ownedSectorHistory).toEqual([]);
    expect(migrated.state.ownedPropertyHistory).toEqual([]);
  });
});
