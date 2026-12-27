import {
  BACKUP_SLOT_ID,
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
  createInitialGameState,
  migrateRawGameState,
  normalizePlayGamesSyncMetadata,
  resolvePlayGamesOwnershipStatus,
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

describe('database/saveMigrationV15 (Phase 1.4)', () => {
  it('migrates v14 save losslessly to v15 keeping ownership unbound and legacy synced flags intact', () => {
    const base = createInitialGameState(101, 1_700_000_000_000);
    const v14Raw = {
      ...base,
      schemaVersion: 14,
      profile: {
        ...base.profile,
        balance: '1234567890.55',
        totalTaps: 420,
      },
      achievements: {
        ...base.achievements!,
        unlocked: [
          {
            id: 'first_business',
            unlockedAtMs: 1_700_000_000_500,
            syncedToPlayGames: true,
          },
        ],
      },
    } as Record<string, unknown>;
    delete v14Raw.playGamesSync;

    const migrated = migrateRawGameState(v14Raw, 1_700_000_005_000);
    expect(migrated.ok).toBe(true);
    if (!migrated.ok) return;

    expect(migrated.fromVersion).toBe(14);
    expect(migrated.migrated).toBe(true);
    expect(migrated.state.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(SAVE_SCHEMA_VERSION).toBeGreaterThanOrEqual(15);
    expect(migrated.state.profile.balance).toBe('1234567890.55');
    expect(migrated.state.profile.totalTaps).toBe(420);
    expect(migrated.state.achievements?.unlocked[0]).toEqual({
      id: 'first_business',
      unlockedAtMs: 1_700_000_000_500,
      syncedToPlayGames: true,
    });
    expect(migrated.state.playGamesSync).toEqual({
      ownerPlayerId: null,
      ownerBoundAtMs: null,
      records: {},
      lastSuccessfulSyncAtMs: null,
      lastReconciledAtMs: null,
    });
  });

  it('sanitizes corrupted or missing playGamesSync metadata safely without throwing', () => {
    const validIds = new Set(['first_business', 'taps_100']);
    const cleaned = normalizePlayGamesSyncMetadata(
      {
        ownerPlayerId: '   ',
        ownerBoundAtMs: 9999,
        records: {
          unknown_id: { status: 'remotely_confirmed', syncedSteps: 5, retryCount: 0 },
          first_business: { status: 'bogus_status', syncedSteps: -10, retryCount: 2.9 },
          taps_100: { status: 'sdk_accepted', syncedSteps: 45.7, lastErrorCode: '  ', retryCount: -3 },
        },
        lastSuccessfulSyncAtMs: Number.NaN,
        lastReconciledAtMs: -5,
      },
      validIds,
    );

    expect(cleaned.ownerPlayerId).toBeNull();
    expect(cleaned.ownerBoundAtMs).toBeNull();
    expect(cleaned.records.unknown_id).toBeUndefined();
    expect(cleaned.records.first_business).toMatchObject({
      status: 'pending',
      syncedSteps: 0,
      retryCount: 2,
    });
    expect(cleaned.records.taps_100).toMatchObject({
      status: 'sdk_accepted',
      syncedSteps: 45,
      lastErrorCode: null,
      retryCount: 0,
    });
    expect(cleaned.lastSuccessfulSyncAtMs).toBeNull();
    expect(cleaned.lastReconciledAtMs).toBeNull();
  });

  it('preserves ownership across export/import round trips and backup recovery', async () => {
    const db = createInMemoryDb();
    const unbound = createInitialGameState(7, 1000);
    await saveGameSnapshot(unbound, [], db, 1000);

    // Export unbound save & import -> stays unbound
    const expUnbound = await exportSaveData(1100, db);
    expect(expUnbound.ok).toBe(true);
    if (!expUnbound.ok) return;
    const impUnbound = await importSaveData(expUnbound.json, 1200, db);
    expect(impUnbound.ok).toBe(true);
    if (impUnbound.ok) {
      expect(resolvePlayGamesOwnershipStatus(impUnbound.state, 'player_A')).toBe('unbound');
    }

    // Bind save to player_A, export, import into fresh DB -> owner stays player_A
    const bound = bindPlayGamesSaveOwner(unbound, 'player_A', 2000);
    expect(bound.ok).toBe(true);
    if (!bound.ok) return;
    await saveGameSnapshot(bound.state, [], db, 2000);
    const expBound = await exportSaveData(2100, db);
    expect(expBound.ok).toBe(true);
    if (!expBound.ok) return;

    const db2 = createInMemoryDb();
    const impBound = await importSaveData(expBound.json, 2200, db2);
    expect(impBound.ok).toBe(true);
    if (impBound.ok) {
      expect(resolvePlayGamesOwnershipStatus(impBound.state, 'player_A')).toBe('owner_match');
      expect(resolvePlayGamesOwnershipStatus(impBound.state, 'player_B')).toBe('owner_mismatch');
    }

    // Simulate corrupted primary slot -> backup rotation recovers owner_A intact
    await saveGameSnapshot(bound.state, [], db2, 2300);
    db2.slots.set(PRIMARY_SLOT_ID, {
      slot_id: PRIMARY_SLOT_ID,
      schema_version: SAVE_SCHEMA_VERSION,
      state_json: '{broken json',
      updated_at_ms: 2400,
    });
    expect(db2.slots.has(BACKUP_SLOT_ID)).toBe(true);
    const recovered = await loadGameStateDetailed(2500, db2);
    expect(recovered.status).toBe('recovered_from_backup');
    if (recovered.state) {
      expect(recovered.state.playGamesSync?.ownerPlayerId).toBe('player_A');
    }
  });
});
