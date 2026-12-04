import type { SqlDatabaseLike, SqlParam } from '@/database/saveRepository';

let mockDb: SqlDatabaseLike;

jest.mock('@/database/client', () => ({
  getDatabase: jest.fn(async () => mockDb),
}));

jest.mock('@/services/sound', () => ({
  soundService: {
    init: jest.fn(async () => undefined),
    setPreferences: jest.fn(),
    playSfx: jest.fn(),
  },
}));

jest.mock('@/locales/i18n', () => ({
  __esModule: true,
  default: {
    language: 'en',
    changeLanguage: jest.fn(async () => undefined),
  },
}));

import * as saveCodec from '@/database/saveCodec';
import {
  BACKUP_SLOT_ID,
  PRE_IMPORT_BACKUP_SLOT_ID,
  PRIMARY_SLOT_ID,
  clearAllSaveData,
  exportSaveData,
  importSaveData,
  loadGameStateDetailed,
  restorePreImportBackup,
  saveGameSnapshot,
} from '@/database/saveRepository';
import { SAVE_SCHEMA_VERSION, buyBusiness, createInitialGameState, upgradeTapLevel } from '@/engine';
import { useGameStore } from '@/stores/useGameStore';

import { FIXTURE_BASE_MS, RAW_V1_SAVE, RAW_V2_SAVE, RAW_V3_LEGACY_SAVE } from '../fixtures/saves';

interface FakeSlotRow {
  slot_id: string;
  schema_version: number;
  state_json: string;
  updated_at_ms: number;
}

interface FakeTxRow {
  id: string;
  type: string;
  amount: string;
  balance_after: string;
  reference_id: string | null;
  created_at_ms: number;
}

class InMemorySqlDatabase implements SqlDatabaseLike {
  public saveSlots = new Map<string, FakeSlotRow>();
  public transactions = new Map<string, FakeTxRow>();
  public preferences = new Map<string, string>();
  public throwOnRead = false;
  public throwOnWrite = false;

  async getFirstAsync<T>(source: string, params: readonly SqlParam[] = []): Promise<T | null> {
    if (this.throwOnRead) {
      throw new Error('Simulated SQLite read failure');
    }
    if (source.includes('FROM save_slots')) {
      const slotId = String(params[0] ?? '');
      const row = this.saveSlots.get(slotId);
      return row ? ({ ...row } as unknown as T) : null;
    }
    return null;
  }

  async getAllAsync<T>(source: string, params: readonly SqlParam[] = []): Promise<T[]> {
    if (this.throwOnRead) {
      throw new Error('Simulated SQLite read failure');
    }
    if (source.includes('FROM transactions')) {
      const limit = Number(params[0] ?? 25);
      const rows = Array.from(this.transactions.values())
        .sort((a, b) => b.created_at_ms - a.created_at_ms)
        .slice(0, limit);
      return rows.map((r) => ({ ...r })) as unknown as T[];
    }
    if (source.includes('FROM user_preferences')) {
      return Array.from(this.preferences.entries()).map(([key, value]) => ({
        key,
        value,
      })) as unknown as T[];
    }
    return [];
  }

  async runAsync(source: string, params: readonly SqlParam[] = []): Promise<unknown> {
    if (this.throwOnWrite) {
      throw new Error('Simulated SQLite write failure');
    }
    if (source.includes('INSERT OR REPLACE INTO save_slots')) {
      const [slot_id, schema_version, state_json, updated_at_ms] = params;
      this.saveSlots.set(String(slot_id), {
        slot_id: String(slot_id),
        schema_version: Number(schema_version),
        state_json: String(state_json),
        updated_at_ms: Number(updated_at_ms),
      });
    } else if (source.includes('INSERT OR IGNORE INTO transactions')) {
      const [id, type, amount, balance_after, reference_id, created_at_ms] = params;
      const key = String(id);
      if (!this.transactions.has(key)) {
        this.transactions.set(key, {
          id: key,
          type: String(type),
          amount: String(amount),
          balance_after: String(balance_after),
          reference_id: reference_id === null ? null : String(reference_id),
          created_at_ms: Number(created_at_ms),
        });
      }
    } else if (source.includes('DELETE FROM transactions') && source.includes('LIMIT')) {
      const keepLimit = Number(params[0] ?? 500);
      const keepIds = new Set(
        Array.from(this.transactions.values())
          .sort((a, b) => b.created_at_ms - a.created_at_ms)
          .slice(0, keepLimit)
          .map((t) => t.id),
      );
      for (const id of Array.from(this.transactions.keys())) {
        if (!keepIds.has(id)) {
          this.transactions.delete(id);
        }
      }
    } else if (source.includes('DELETE FROM save_slots')) {
      this.saveSlots.clear();
    } else if (source.includes('DELETE FROM transactions')) {
      this.transactions.clear();
    } else if (source.includes('INSERT OR REPLACE INTO user_preferences')) {
      this.preferences.set(String(params[0]), String(params[1]));
    }
    return undefined;
  }

  async withTransactionAsync(task: () => Promise<void>): Promise<void> {
    const slotsSnap = new Map(
      Array.from(this.saveSlots.entries()).map(([k, v]) => [k, { ...v }]),
    );
    const txSnap = new Map(
      Array.from(this.transactions.entries()).map(([k, v]) => [k, { ...v }]),
    );
    const prefSnap = new Map(this.preferences.entries());

    try {
      await task();
    } catch (err) {
      this.saveSlots = slotsSnap;
      this.transactions = txSnap;
      this.preferences = prefSnap;
      throw err;
    }
  }
}

describe('database/saveRepository (Block 3.0.6)', () => {
  let db: InMemorySqlDatabase;

  beforeEach(() => {
    db = new InMemorySqlDatabase();
    mockDb = db;
    useGameStore.setState({
      isHydrated: false,
      recentTransactions: [],
      pendingOfflineModal: null,
      lastErrorReason: null,
      isDirty: false,
      persistenceStatus: 'uninitialized',
      autosaveBlocked: false,
      lastPersistenceMessage: null,
    });
  });

  it('reports all 7 explicit loadGameStateDetailed statuses and recovers cleanly from main_backup', async () => {
    // 1. 'empty' when both slots are missing
    const emptyRes = await loadGameStateDetailed(FIXTURE_BASE_MS, db);
    expect(emptyRes.status).toBe('empty');
    expect(emptyRes.state).toBeNull();

    // 2. 'ok' on valid save + 'main_backup' rotation on second save
    const state1 = createInitialGameState(42, FIXTURE_BASE_MS, 'First Save');
    await saveGameSnapshot(state1, [], db, FIXTURE_BASE_MS + 100);
    expect(db.saveSlots.has(PRIMARY_SLOT_ID)).toBe(true);
    expect(db.saveSlots.has(BACKUP_SLOT_ID)).toBe(false);

    const state2 = {
      ...state1,
      profile: { ...state1.profile, balance: '99999.00', bossName: 'Second Save' },
    };
    await saveGameSnapshot(state2, [], db, FIXTURE_BASE_MS + 200);
    expect(db.saveSlots.has(BACKUP_SLOT_ID)).toBe(true);
    const backupRow = db.saveSlots.get(BACKUP_SLOT_ID)!;
    expect(JSON.parse(backupRow.state_json).profile.bossName).toBe('First Save');

    const okRes = await loadGameStateDetailed(FIXTURE_BASE_MS + 300, db);
    expect(okRes.status).toBe('ok');
    expect(okRes.state?.profile.balance).toBe('99999.00');

    // 3. 'recovered_from_backup' when 'main' is truncated JSON and 'main_backup' is healthy
    db.saveSlots.set(PRIMARY_SLOT_ID, {
      slot_id: PRIMARY_SLOT_ID,
      schema_version: SAVE_SCHEMA_VERSION,
      state_json: '{"profile": truncated...',
      updated_at_ms: FIXTURE_BASE_MS + 250,
    });
    const recoveredRes = await loadGameStateDetailed(FIXTURE_BASE_MS + 300, db);
    expect(recoveredRes.status).toBe('recovered_from_backup');
    expect(recoveredRes.state?.profile.bossName).toBe('First Save');

    // Saving while 'main' was corrupted preserves healthy 'main_backup' rather than overwriting it
    await saveGameSnapshot(state2, [], db, FIXTURE_BASE_MS + 260);
    expect(JSON.parse(db.saveSlots.get(BACKUP_SLOT_ID)!.state_json).profile.bossName).toBe(
      'First Save',
    );
    db.saveSlots.set(PRIMARY_SLOT_ID, {
      slot_id: PRIMARY_SLOT_ID,
      schema_version: SAVE_SCHEMA_VERSION,
      state_json: '{"profile": truncated...',
      updated_at_ms: FIXTURE_BASE_MS + 270,
    });
    db.saveSlots.delete(BACKUP_SLOT_ID);

    // 4. 'corrupted' when 'main' is corrupt and no healthy backup exists
    const corruptRes = await loadGameStateDetailed(FIXTURE_BASE_MS + 300, db);
    expect(corruptRes.status).toBe('corrupted');
    expect(corruptRes.state).toBeNull();

    // 5. 'incompatible_version' for future schema versions
    db.saveSlots.set(PRIMARY_SLOT_ID, {
      slot_id: PRIMARY_SLOT_ID,
      schema_version: 99,
      state_json: JSON.stringify({ ...state1, schemaVersion: 99 }),
      updated_at_ms: FIXTURE_BASE_MS,
    });
    const incompatibleRes = await loadGameStateDetailed(FIXTURE_BASE_MS + 300, db);
    expect(incompatibleRes.status).toBe('incompatible_version');
    if (incompatibleRes.status === 'incompatible_version') {
      expect(incompatibleRes.detectedVersion).toBe(99);
    }

    // 6. 'migration_error' surfaced explicitly from saveCodec / migrateRawGameState
    db.saveSlots.set(PRIMARY_SLOT_ID, {
      slot_id: PRIMARY_SLOT_ID,
      schema_version: 2,
      state_json: JSON.stringify(RAW_V2_SAVE),
      updated_at_ms: FIXTURE_BASE_MS,
    });
    const migSpy = jest.spyOn(saveCodec, 'parseStoredSaveJson').mockReturnValueOnce({
      ok: false,
      status: 'migration_error',
      detectedVersion: 2,
      message: 'Simulated migration error',
    });
    const migErrRes = await loadGameStateDetailed(FIXTURE_BASE_MS + 300, db);
    migSpy.mockRestore();
    expect(migErrRes.status).toBe('migration_error');
    if (migErrRes.status === 'migration_error') {
      expect(migErrRes.detectedVersion).toBe(2);
    }

    // 7. 'read_error' when SQLite fails rather than silently returning 'empty'
    db.throwOnRead = true;
    const readErrRes = await loadGameStateDetailed(FIXTURE_BASE_MS + 300, db);
    expect(readErrRes.status).toBe('read_error');
    expect(readErrRes.state).toBeNull();
  });

  it('migrates v1, v2, and v3 saves through saveRepository safely', async () => {
    for (const [label, raw] of [
      ['v1', RAW_V1_SAVE],
      ['v2', RAW_V2_SAVE],
      ['v3', RAW_V3_LEGACY_SAVE],
    ] as const) {
      await clearAllSaveData(db);
      db.saveSlots.set(PRIMARY_SLOT_ID, {
        slot_id: PRIMARY_SLOT_ID,
        schema_version: Number(raw.schemaVersion ?? 1),
        state_json: JSON.stringify(raw),
        updated_at_ms: FIXTURE_BASE_MS,
      });

      const res = await loadGameStateDetailed(FIXTURE_BASE_MS + 500, db);
      expect(res.status).toBe('ok');
      if (res.status === 'ok') {
        expect(res.state.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
        expect(res.state.profile.nextTxSeq).toBeGreaterThanOrEqual(1);
        expect(res.state.rngStreams.market).toBeDefined();
        expect(res.state.clockMeta).toBeDefined();
        if (label === 'v1') {
          expect(res.state.profile.balance).toBe('3650.50');
        }
      }
    }
  });

  it('validates export/import round-trip, rejects tampered checksums without mutating DB, and saves pre_import_backup', async () => {
    let original = createInitialGameState(123, FIXTURE_BASE_MS, 'Original CEO');
    original = {
      ...original,
      profile: { ...original.profile, balance: '75000.00', totalEarnedLifetime: '75000.00' },
    };
    const bought = buyBusiness(original, 'coffee_chain', 'Backup Espresso', FIXTURE_BASE_MS + 100);
    if (!bought.ok) throw new Error('Expected business buy');
    await saveGameSnapshot(bought.state, [bought.transaction], db, FIXTURE_BASE_MS + 150);

    const exported = await exportSaveData(FIXTURE_BASE_MS + 200, db);
    expect(exported.ok).toBe(true);
    if (!exported.ok) return;

    // Tamper JSON balance without recomputing checksum -> rejected BEFORE touching DB
    const envelope = JSON.parse(exported.json);
    envelope.state.profile.balance = '999999999.00';
    const tamperedJson = JSON.stringify(envelope);
    const validateTampered = saveCodec.parseAndValidateImport(tamperedJson, FIXTURE_BASE_MS + 300);
    expect(validateTampered.ok).toBe(false);
    if (!validateTampered.ok) {
      expect(validateTampered.reason).toBe('checksum_mismatch');
    }

    const failedImport = await importSaveData(tamperedJson, FIXTURE_BASE_MS + 300, db);
    expect(failedImport.ok).toBe(false);
    if (!failedImport.ok) {
      expect(failedImport.reason).toBe('checksum_mismatch');
    }
    expect(db.saveSlots.has(PRE_IMPORT_BACKUP_SLOT_ID)).toBe(false);

    // Valid import writes state to 'main' and preserves old 'main' in 'pre_import_backup'
    let importedSeed = createInitialGameState(999, FIXTURE_BASE_MS + 500, 'Imported Tycoon');
    importedSeed = {
      ...importedSeed,
      profile: { ...importedSeed.profile, balance: '1234567.89', totalEarnedLifetime: '1234567.89' },
    };
    await saveGameSnapshot(importedSeed, [], db, FIXTURE_BASE_MS + 600);
    const secondExport = await exportSaveData(FIXTURE_BASE_MS + 700, db);
    if (!secondExport.ok) throw new Error('Expected second export');

    // Restore Original CEO first, then import Imported Tycoon
    await saveGameSnapshot(bought.state, [], db, FIXTURE_BASE_MS + 800);
    const importedRes = await importSaveData(secondExport.json, FIXTURE_BASE_MS + 900, db);
    expect(importedRes.ok).toBe(true);
    expect(db.saveSlots.has(PRE_IMPORT_BACKUP_SLOT_ID)).toBe(true);

    const reloaded = await loadGameStateDetailed(FIXTURE_BASE_MS + 1000, db);
    expect(reloaded.status).toBe('ok');
    expect(reloaded.state?.profile.bossName).toBe('Imported Tycoon');
    expect(reloaded.state?.profile.balance).toBe('1234567.89');

    // Recovering pre_import_backup restores Original CEO cleanly
    const restoredPre = await restorePreImportBackup(FIXTURE_BASE_MS + 1100, db);
    expect(restoredPre.ok).toBe(true);
    const afterRestore = await loadGameStateDetailed(FIXTURE_BASE_MS + 1200, db);
    expect(afterRestore.status).toBe('ok');
    expect(afterRestore.state?.profile.bossName).toBe('Original CEO');
    expect(afterRestore.state?.businesses).toHaveLength(1);
  });

  it('blocks store autosaves on corrupted/read_error bootstrap so existing SQLite evidence is never overwritten', async () => {
    const rawCorrupted = '{{{NOT_VALID_JSON';
    db.saveSlots.set(PRIMARY_SLOT_ID, {
      slot_id: PRIMARY_SLOT_ID,
      schema_version: 4,
      state_json: rawCorrupted,
      updated_at_ms: FIXTURE_BASE_MS,
    });

    await useGameStore.getState().bootstrap();

    const store = useGameStore.getState();
    expect(store.isHydrated).toBe(true);
    expect(store.persistenceStatus).toBe('corrupted');
    expect(store.autosaveBlocked).toBe(true);
    // Corrupt slot must STILL remain untouched in SQLite (no $0 overwrite)
    expect(db.saveSlots.get(PRIMARY_SLOT_ID)?.state_json).toBe(rawCorrupted);

    // Even calling tap() + flushSave(true) must NOT overwrite SQLite while blocked
    useGameStore.getState().tap();
    await useGameStore.getState().flushSave(true);
    const tapCheck = upgradeTapLevel(useGameStore.getState().gameState, FIXTURE_BASE_MS + 100);
    expect(tapCheck.ok).toBe(false);
    expect(db.saveSlots.get(PRIMARY_SLOT_ID)?.state_json).toBe(rawCorrupted);
  });
});
