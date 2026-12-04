import {
  migrateRawGameState,
  type GameState,
  type TransactionRecord,
  type TransactionType,
} from '@/engine';
import type { SupportedLanguage } from '@/locales/i18n';

import { ECONOMY_CONFIG } from '@/config/economy';

import { getDatabase } from './client';

const PRIMARY_SLOT_ID = 'main';

let writeQueue: Promise<void> = Promise.resolve();

function enqueueWrite<T>(task: () => Promise<T>): Promise<T> {
  const result = writeQueue.then(task);
  writeQueue = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

export interface UserPreferences {
  readonly sfxEnabled: boolean;
  readonly musicEnabled: boolean;
  readonly hapticsEnabled: boolean;
  readonly language?: SupportedLanguage;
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

function normalizeLoadedGameState(raw: unknown): GameState | null {
  const result = migrateRawGameState(raw, Date.now());
  return result.ok ? result.state : null;
}

export async function loadGameState(): Promise<GameState | null> {
  try {
    const db = await getDatabase();
    const row = await db.getFirstAsync<SaveSlotRow>(
      'SELECT slot_id, schema_version, state_json, updated_at_ms FROM save_slots WHERE slot_id = ?;',
      [PRIMARY_SLOT_ID],
    );
    if (!row) {
      return null;
    }
    const parsed: unknown = JSON.parse(row.state_json);
    return normalizeLoadedGameState(parsed);
  } catch {
    return null;
  }
}

export function saveGameSnapshot(
  state: GameState,
  newTransactions: readonly TransactionRecord[] = [],
): Promise<void> {
  return enqueueWrite(async () => {
    const db = await getDatabase();
    const savedAtMs = Date.now();
    const stateToPersist: GameState = {
      ...state,
      lastSavedAtMs: savedAtMs,
    };
    const serialized = JSON.stringify(stateToPersist);

    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `INSERT OR REPLACE INTO save_slots (slot_id, schema_version, state_json, updated_at_ms)
         VALUES (?, ?, ?, ?);`,
        [PRIMARY_SLOT_ID, stateToPersist.schemaVersion, serialized, savedAtMs],
      );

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

export async function loadRecentTransactions(limit: number = 25): Promise<TransactionRecord[]> {
  try {
    const db = await getDatabase();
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

export async function loadPreferences(): Promise<Partial<UserPreferences>> {
  try {
    const db = await getDatabase();
    const rows = await db.getAllAsync<PreferenceRow>('SELECT key, value FROM user_preferences;');
    const map = new Map(rows.map((r) => [r.key, r.value]));

    const result: {
      sfxEnabled?: boolean;
      musicEnabled?: boolean;
      hapticsEnabled?: boolean;
      language?: SupportedLanguage;
    } = {};

    if (map.has('sfxEnabled')) {
      result.sfxEnabled = map.get('sfxEnabled') === 'true';
    }
    if (map.has('musicEnabled')) {
      result.musicEnabled = map.get('musicEnabled') === 'true';
    }
    if (map.has('hapticsEnabled')) {
      result.hapticsEnabled = map.get('hapticsEnabled') === 'true';
    }
    const lang = map.get('language');
    if (lang === 'en' || lang === 'es') {
      result.language = lang;
    }

    return result;
  } catch {
    return {};
  }
}

export function savePreferences(prefs: UserPreferences): Promise<void> {
  return enqueueWrite(async () => {
    const db = await getDatabase();
    await db.withTransactionAsync(async () => {
      const entries: (readonly [string, string])[] = [
        ['sfxEnabled', String(prefs.sfxEnabled)],
        ['musicEnabled', String(prefs.musicEnabled)],
        ['hapticsEnabled', String(prefs.hapticsEnabled)],
      ];
      if (prefs.language) {
        entries.push(['language', prefs.language]);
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

export function clearAllSaveData(): Promise<void> {
  return enqueueWrite(async () => {
    const db = await getDatabase();
    await db.withTransactionAsync(async () => {
      await db.runAsync('DELETE FROM save_slots;');
      await db.runAsync('DELETE FROM transactions;');
    });
  });
}
