import { ECONOMY_CONFIG } from '@/config/economy';
import {
  type GameState,
  type TransactionRecord,
  type TransactionType,
} from '@/engine';
import type { SupportedLanguage } from '@/locales/i18n';

import { getDatabase } from './client';
import {
  parseAndValidateImport,
  parseStoredSaveJson,
  serializeExportBundle,
  type ImportParseFailureReason,
} from './saveCodec';

export const PRIMARY_SLOT_ID = 'main';
export const BACKUP_SLOT_ID = 'main_backup';
export const PRE_IMPORT_BACKUP_SLOT_ID = 'pre_import_backup';

export type SqlParam = string | number | null;

export interface SqlDatabaseLike {
  getFirstAsync<T>(source: string, params?: readonly SqlParam[]): Promise<T | null>;
  getAllAsync<T>(source: string, params?: readonly SqlParam[]): Promise<T[]>;
  runAsync(source: string, params?: readonly SqlParam[]): Promise<unknown>;
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
}

export type LoadGameStatus =
  | 'ok'
  | 'recovered_from_backup'
  | 'empty'
  | 'corrupted'
  | 'read_error'
  | 'incompatible_version'
  | 'migration_error';

export type LoadGameResult =
  | {
      readonly status: 'ok';
      readonly state: GameState;
      readonly fromVersion: number;
      readonly migrated: boolean;
      readonly retroactiveUnlockedIds?: readonly string[];
    }
  | {
      readonly status: 'recovered_from_backup';
      readonly state: GameState;
      readonly fromVersion: number;
      readonly migrated: boolean;
      readonly message: string;
      readonly retroactiveUnlockedIds?: readonly string[];
    }
  | {
      readonly status: 'empty';
      readonly state: null;
    }
  | {
      readonly status: 'corrupted' | 'read_error' | 'incompatible_version' | 'migration_error';
      readonly state: null;
      readonly detectedVersion?: number;
      readonly message: string;
    };

export type ExportSaveResult =
  | {
      readonly ok: true;
      readonly json: string;
      readonly state: GameState;
    }
  | {
      readonly ok: false;
      readonly status: LoadGameStatus;
      readonly message: string;
    };

export type ImportSaveResult =
  | {
      readonly ok: true;
      readonly state: GameState;
      readonly fromVersion: number;
    }
  | {
      readonly ok: false;
      readonly reason: ImportParseFailureReason | 'write_error';
      readonly detectedVersion?: number;
      readonly message: string;
    };

let writeQueue: Promise<void> = Promise.resolve();
const lastValidMainByDb = new WeakMap<SqlDatabaseLike, string>();

function enqueueWrite<T>(task: () => Promise<T>): Promise<T> {
  const result = writeQueue.then(task);
  writeQueue = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

async function resolveDb(dbOverride?: SqlDatabaseLike): Promise<SqlDatabaseLike> {
  if (dbOverride) {
    return dbOverride;
  }
  return getDatabase() as Promise<SqlDatabaseLike>;
}

export interface UserPreferences {
  readonly audioEnabled?: boolean;
  readonly sfxEnabled: boolean;
  readonly musicEnabled: boolean;
  readonly introSoundEnabled?: boolean;
  readonly hapticsEnabled: boolean;
  readonly masterVolume?: number;
  readonly musicVolume?: number;
  readonly sfxVolume?: number;
  readonly tutorialCompleted?: boolean;
  readonly language?: SupportedLanguage;
  readonly feedbackSubmitted?: boolean;
  readonly feedbackDismissedForever?: boolean;
  readonly feedbackNextPromptAtMs?: number;
  readonly feedbackActivePlayMs?: number;
}

interface SaveSlotRow {
  readonly slot_id: string;
  readonly schema_version: number;
  readonly state_json: string;
  readonly updated_at_ms: number;
}

interface TransactionRow {
  readonly id: string;
  readonly type: string;
  readonly amount: string;
  readonly balance_after: string;
  readonly reference_id: string | null;
  readonly created_at_ms: number;
}

interface PreferenceRow {
  readonly key: string;
  readonly value: string;
}

export async function loadGameStateDetailed(
  nowMs: number = Date.now(),
  dbOverride?: SqlDatabaseLike,
): Promise<LoadGameResult> {
  let primaryRow: SaveSlotRow | null = null;
  let backupRow: SaveSlotRow | null = null;

  try {
    const db = await resolveDb(dbOverride);
    primaryRow = await db.getFirstAsync<SaveSlotRow>(
      'SELECT slot_id, schema_version, state_json, updated_at_ms FROM save_slots WHERE slot_id = ?;',
      [PRIMARY_SLOT_ID],
    );
    backupRow = await db.getFirstAsync<SaveSlotRow>(
      'SELECT slot_id, schema_version, state_json, updated_at_ms FROM save_slots WHERE slot_id = ?;',
      [BACKUP_SLOT_ID],
    );
  } catch (err) {
    return {
      status: 'read_error',
      state: null,
      message: err instanceof Error ? err.message : 'Failed reading SQLite save slots.',
    };
  }

  if (primaryRow) {
    const parsedPrimary = parseStoredSaveJson(primaryRow.state_json, nowMs);
    if (parsedPrimary.ok) {
      return {
        status: 'ok',
        state: parsedPrimary.state,
        fromVersion: parsedPrimary.fromVersion,
        migrated: parsedPrimary.migrated,
        retroactiveUnlockedIds: parsedPrimary.retroactiveUnlockedIds,
      };
    }

    if (backupRow) {
      const parsedBackup = parseStoredSaveJson(backupRow.state_json, nowMs);
      if (parsedBackup.ok) {
        return {
          status: 'recovered_from_backup',
          state: parsedBackup.state,
          fromVersion: parsedBackup.fromVersion,
          migrated: parsedBackup.migrated,
          message: parsedPrimary.message,
          retroactiveUnlockedIds: parsedBackup.retroactiveUnlockedIds,
        };
      }
    }

    return {
      status: parsedPrimary.status,
      state: null,
      detectedVersion: parsedPrimary.detectedVersion,
      message: parsedPrimary.message,
    };
  }

  if (backupRow) {
    const parsedBackup = parseStoredSaveJson(backupRow.state_json, nowMs);
    if (parsedBackup.ok) {
      return {
        status: 'recovered_from_backup',
        state: parsedBackup.state,
        fromVersion: parsedBackup.fromVersion,
        migrated: parsedBackup.migrated,
        message: 'Primary slot missing; restored from backup slot.',
        retroactiveUnlockedIds: parsedBackup.retroactiveUnlockedIds,
      };
    }
    return {
      status: parsedBackup.status,
      state: null,
      detectedVersion: parsedBackup.detectedVersion,
      message: parsedBackup.message,
    };
  }

  return {
    status: 'empty',
    state: null,
  };
}

export async function loadGameState(dbOverride?: SqlDatabaseLike): Promise<GameState | null> {
  const result = await loadGameStateDetailed(Date.now(), dbOverride);
  return result.state;
}

export function saveGameSnapshot(
  state: GameState,
  newTransactions: readonly TransactionRecord[] = [],
  dbOverride?: SqlDatabaseLike,
  savedAtMs: number = Date.now(),
): Promise<void> {
  return enqueueWrite(async () => {
    const db = await resolveDb(dbOverride);
    const stateToPersist: GameState = {
      ...state,
      lastSavedAtMs: savedAtMs,
    };
    const serialized = JSON.stringify(stateToPersist);

    await db.withTransactionAsync(async () => {
      // Atomic backup rotation: promote current valid 'main' into 'main_backup' before overwrite.
      const existingMain = await db.getFirstAsync<SaveSlotRow>(
        'SELECT slot_id, schema_version, state_json, updated_at_ms FROM save_slots WHERE slot_id = ?;',
        [PRIMARY_SLOT_ID],
      );
      if (existingMain) {
        const isKnownValid = existingMain.state_json === lastValidMainByDb.get(db);
        const canPromote = isKnownValid || parseStoredSaveJson(existingMain.state_json, savedAtMs).ok;
        if (canPromote) {
          await db.runAsync(
            `INSERT OR REPLACE INTO save_slots (slot_id, schema_version, state_json, updated_at_ms)
             VALUES (?, ?, ?, ?);`,
            [
              BACKUP_SLOT_ID,
              existingMain.schema_version,
              existingMain.state_json,
              existingMain.updated_at_ms,
            ],
          );
        }
      }

      await db.runAsync(
        `INSERT OR REPLACE INTO save_slots (slot_id, schema_version, state_json, updated_at_ms)
         VALUES (?, ?, ?, ?);`,
        [PRIMARY_SLOT_ID, stateToPersist.schemaVersion, serialized, savedAtMs],
      );
      lastValidMainByDb.set(db, serialized);

      for (const tx of newTransactions) {
        await db.runAsync(
          `INSERT OR IGNORE INTO transactions (id, type, amount, balance_after, reference_id, created_at_ms)
           VALUES (?, ?, ?, ?, ?, ?);`,
          [tx.id, tx.type, tx.amount, tx.balanceAfter, tx.referenceId ?? null, tx.createdAtMs],
        );
      }

      if (newTransactions.length > 0) {
        await db.runAsync(
          `DELETE FROM transactions
           WHERE id NOT IN (
             SELECT id FROM transactions ORDER BY created_at_ms DESC LIMIT ?
           );`,
          [ECONOMY_CONFIG.MAX_STORED_TRANSACTIONS],
        );
      }
    });
  });
}

export async function exportSaveData(
  nowMs: number = Date.now(),
  dbOverride?: SqlDatabaseLike,
): Promise<ExportSaveResult> {
  const loaded = await loadGameStateDetailed(nowMs, dbOverride);
  if (!loaded.state) {
    return {
      ok: false,
      status: loaded.status,
      message: 'message' in loaded ? loaded.message : 'No save data available to export.',
    };
  }
  return {
    ok: true,
    json: serializeExportBundle(loaded.state, nowMs),
    state: loaded.state,
  };
}

export async function importSaveData(
  rawJson: string,
  nowMs: number = Date.now(),
  dbOverride?: SqlDatabaseLike,
): Promise<ImportSaveResult> {
  const validated = parseAndValidateImport(rawJson, nowMs);
  if (!validated.ok) {
    return {
      ok: false,
      reason: validated.reason,
      detectedVersion: validated.detectedVersion,
      message: validated.message,
    };
  }

  const importedState: GameState = {
    ...validated.state,
    lastSavedAtMs: nowMs,
  };
  const serialized = JSON.stringify(importedState);

  try {
    await enqueueWrite(async () => {
      const db = await resolveDb(dbOverride);
      await db.withTransactionAsync(async () => {
        const existingMain = await db.getFirstAsync<SaveSlotRow>(
          'SELECT slot_id, schema_version, state_json, updated_at_ms FROM save_slots WHERE slot_id = ?;',
          [PRIMARY_SLOT_ID],
        );
        if (existingMain) {
          await db.runAsync(
            `INSERT OR REPLACE INTO save_slots (slot_id, schema_version, state_json, updated_at_ms)
             VALUES (?, ?, ?, ?);`,
            [
              PRE_IMPORT_BACKUP_SLOT_ID,
              existingMain.schema_version,
              existingMain.state_json,
              existingMain.updated_at_ms,
            ],
          );
        }

        await db.runAsync(
          `INSERT OR REPLACE INTO save_slots (slot_id, schema_version, state_json, updated_at_ms)
           VALUES (?, ?, ?, ?);`,
          [PRIMARY_SLOT_ID, importedState.schemaVersion, serialized, nowMs],
        );
        lastValidMainByDb.set(db, serialized);
      });
    });
  } catch (err) {
    return {
      ok: false,
      reason: 'write_error',
      message: err instanceof Error ? err.message : 'Failed writing imported save.',
    };
  }

  return {
    ok: true,
    state: importedState,
    fromVersion: validated.fromVersion,
  };
}

export async function restorePreImportBackup(
  nowMs: number = Date.now(),
  dbOverride?: SqlDatabaseLike,
): Promise<ImportSaveResult> {
  try {
    return await enqueueWrite(async () => {
      const db = await resolveDb(dbOverride);
      const backupRow = await db.getFirstAsync<SaveSlotRow>(
        'SELECT slot_id, schema_version, state_json, updated_at_ms FROM save_slots WHERE slot_id = ?;',
        [PRE_IMPORT_BACKUP_SLOT_ID],
      );
      if (!backupRow) {
        return {
          ok: false,
          reason: 'invalid_json',
          message: 'No pre-import backup slot found.',
        };
      }

      const parsed = parseStoredSaveJson(backupRow.state_json, nowMs);
      if (!parsed.ok) {
        return {
          ok: false,
          reason: parsed.status,
          detectedVersion: parsed.detectedVersion,
          message: parsed.message,
        };
      }

      const restoredState: GameState = {
        ...parsed.state,
        lastSavedAtMs: nowMs,
      };
      const serialized = JSON.stringify(restoredState);

      await db.withTransactionAsync(async () => {
        const existingMain = await db.getFirstAsync<SaveSlotRow>(
          'SELECT slot_id, schema_version, state_json, updated_at_ms FROM save_slots WHERE slot_id = ?;',
          [PRIMARY_SLOT_ID],
        );
        if (existingMain && parseStoredSaveJson(existingMain.state_json, nowMs).ok) {
          await db.runAsync(
            `INSERT OR REPLACE INTO save_slots (slot_id, schema_version, state_json, updated_at_ms)
             VALUES (?, ?, ?, ?);`,
            [
              BACKUP_SLOT_ID,
              existingMain.schema_version,
              existingMain.state_json,
              existingMain.updated_at_ms,
            ],
          );
        }

        await db.runAsync(
          `INSERT OR REPLACE INTO save_slots (slot_id, schema_version, state_json, updated_at_ms)
           VALUES (?, ?, ?, ?);`,
          [PRIMARY_SLOT_ID, restoredState.schemaVersion, serialized, nowMs],
        );
        lastValidMainByDb.set(db, serialized);
      });

      return {
        ok: true,
        state: restoredState,
        fromVersion: parsed.fromVersion,
      };
    });
  } catch (err) {
    return {
      ok: false,
      reason: 'write_error',
      message: err instanceof Error ? err.message : 'Failed restoring pre-import backup.',
    };
  }
}

export async function loadRecentTransactions(
  limit: number = 25,
  dbOverride?: SqlDatabaseLike,
): Promise<TransactionRecord[]> {
  try {
    const db = await resolveDb(dbOverride);
    const rows = await db.getAllAsync<TransactionRow>(
      `SELECT id, type, amount, balance_after, reference_id, created_at_ms
       FROM transactions
       ORDER BY created_at_ms DESC
       LIMIT ?;`,
      [limit],
    );
    return rows.map((row) => ({
      id: row.id,
      type: row.type as TransactionType,
      amount: row.amount,
      balanceAfter: row.balance_after,
      referenceId: row.reference_id ?? undefined,
      createdAtMs: row.created_at_ms,
    }));
  } catch {
    return [];
  }
}

function parseUnitVolume(raw: string | undefined): number | undefined {
  if (raw === undefined) {
    return undefined;
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) {
    return undefined;
  }
  return Math.min(1, Math.max(0, parsed));
}

function parseNonNegativeInteger(raw: string | undefined): number | undefined {
  if (raw === undefined) {
    return undefined;
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return undefined;
  }
  return Math.floor(parsed);
}

export async function loadPreferences(
  dbOverride?: SqlDatabaseLike,
): Promise<Partial<UserPreferences>> {
  try {
    const db = await resolveDb(dbOverride);
    const rows = await db.getAllAsync<PreferenceRow>('SELECT key, value FROM user_preferences;');
    const map = new Map(rows.map((r) => [r.key, r.value]));

    const result: {
      audioEnabled?: boolean;
      sfxEnabled?: boolean;
      musicEnabled?: boolean;
      introSoundEnabled?: boolean;
      hapticsEnabled?: boolean;
      masterVolume?: number;
      musicVolume?: number;
      sfxVolume?: number;
      tutorialCompleted?: boolean;
      language?: SupportedLanguage;
      feedbackSubmitted?: boolean;
      feedbackDismissedForever?: boolean;
      feedbackNextPromptAtMs?: number;
      feedbackActivePlayMs?: number;
    } = {};

    if (map.has('audioEnabled')) {
      result.audioEnabled = map.get('audioEnabled') === 'true';
    }
    if (map.has('sfxEnabled')) {
      result.sfxEnabled = map.get('sfxEnabled') === 'true';
    }
    if (map.has('musicEnabled')) {
      result.musicEnabled = map.get('musicEnabled') === 'true';
    }
    if (map.has('introSoundEnabled')) {
      result.introSoundEnabled = map.get('introSoundEnabled') === 'true';
    }
    if (map.has('hapticsEnabled')) {
      result.hapticsEnabled = map.get('hapticsEnabled') === 'true';
    }
    const masterVol = parseUnitVolume(map.get('masterVolume'));
    if (masterVol !== undefined) {
      result.masterVolume = masterVol;
    }
    const musicVol = parseUnitVolume(map.get('musicVolume'));
    if (musicVol !== undefined) {
      result.musicVolume = musicVol;
    }
    const sfxVol = parseUnitVolume(map.get('sfxVolume'));
    if (sfxVol !== undefined) {
      result.sfxVolume = sfxVol;
    }
    if (map.has('tutorialCompleted')) {
      result.tutorialCompleted = map.get('tutorialCompleted') === 'true';
    }
    const lang = map.get('language');
    if (lang === 'en' || lang === 'es') {
      result.language = lang;
    }
    if (map.has('feedbackSubmitted')) {
      result.feedbackSubmitted = map.get('feedbackSubmitted') === 'true';
    }
    if (map.has('feedbackDismissedForever')) {
      result.feedbackDismissedForever = map.get('feedbackDismissedForever') === 'true';
    }
    const nextPromptAt = parseNonNegativeInteger(map.get('feedbackNextPromptAtMs'));
    if (nextPromptAt !== undefined) {
      result.feedbackNextPromptAtMs = nextPromptAt;
    }
    const activePlayMs = parseNonNegativeInteger(map.get('feedbackActivePlayMs'));
    if (activePlayMs !== undefined) {
      result.feedbackActivePlayMs = activePlayMs;
    }

    return result;
  } catch {
    return {};
  }
}

export function savePreferences(
  prefs: UserPreferences,
  dbOverride?: SqlDatabaseLike,
): Promise<void> {
  return enqueueWrite(async () => {
    const db = await resolveDb(dbOverride);
    await db.withTransactionAsync(async () => {
      const entries: (readonly [string, string])[] = [
        ['sfxEnabled', String(prefs.sfxEnabled)],
        ['musicEnabled', String(prefs.musicEnabled)],
        ['hapticsEnabled', String(prefs.hapticsEnabled)],
      ];
      if (prefs.audioEnabled !== undefined) {
        entries.push(['audioEnabled', String(prefs.audioEnabled)]);
      }
      if (prefs.introSoundEnabled !== undefined) {
        entries.push(['introSoundEnabled', String(prefs.introSoundEnabled)]);
      }
      if (prefs.masterVolume !== undefined && Number.isFinite(prefs.masterVolume)) {
        entries.push(['masterVolume', String(Math.min(1, Math.max(0, prefs.masterVolume)))]);
      }
      if (prefs.musicVolume !== undefined && Number.isFinite(prefs.musicVolume)) {
        entries.push(['musicVolume', String(Math.min(1, Math.max(0, prefs.musicVolume)))]);
      }
      if (prefs.sfxVolume !== undefined && Number.isFinite(prefs.sfxVolume)) {
        entries.push(['sfxVolume', String(Math.min(1, Math.max(0, prefs.sfxVolume)))]);
      }
      if (prefs.tutorialCompleted !== undefined) {
        entries.push(['tutorialCompleted', String(prefs.tutorialCompleted)]);
      }
      if (prefs.language) {
        entries.push(['language', prefs.language]);
      }
      if (prefs.feedbackSubmitted !== undefined) {
        entries.push(['feedbackSubmitted', String(prefs.feedbackSubmitted)]);
      }
      if (prefs.feedbackDismissedForever !== undefined) {
        entries.push(['feedbackDismissedForever', String(prefs.feedbackDismissedForever)]);
      }
      if (
        prefs.feedbackNextPromptAtMs !== undefined &&
        Number.isFinite(prefs.feedbackNextPromptAtMs)
      ) {
        entries.push([
          'feedbackNextPromptAtMs',
          String(Math.max(0, Math.floor(prefs.feedbackNextPromptAtMs))),
        ]);
      }
      if (
        prefs.feedbackActivePlayMs !== undefined &&
        Number.isFinite(prefs.feedbackActivePlayMs)
      ) {
        entries.push([
          'feedbackActivePlayMs',
          String(Math.max(0, Math.floor(prefs.feedbackActivePlayMs))),
        ]);
      }
      for (const [key, value] of entries) {
        await db.runAsync(
          'INSERT OR REPLACE INTO user_preferences (key, value) VALUES (?, ?);',
          [key, value],
        );
      }
    });
  });
}

export function clearAllSaveData(dbOverride?: SqlDatabaseLike): Promise<void> {
  return enqueueWrite(async () => {
    const db = await resolveDb(dbOverride);
    lastValidMainByDb.delete(db);
    await db.withTransactionAsync(async () => {
      await db.runAsync('DELETE FROM save_slots;');
      await db.runAsync('DELETE FROM transactions;');
    });
  });
}
