import * as SQLite from 'expo-sqlite';

import { DATABASE_MIGRATIONS } from './migrations';

const DATABASE_NAME = 'capital_boss.db';

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

async function applyMigrations(db: SQLite.SQLiteDatabase): Promise<void> {
  await db.execAsync('PRAGMA journal_mode = WAL;');

  // Ensure schema_migrations exists before querying applied versions.
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      applied_at_ms INTEGER NOT NULL
    );
  `);

  const appliedRows = await db.getAllAsync<{ version: number }>(
    'SELECT version FROM schema_migrations;',
  );
  const applied = new Set(appliedRows.map((row) => row.version));

  for (const migration of DATABASE_MIGRATIONS) {
    if (applied.has(migration.version)) {
      continue;
    }

    await db.withTransactionAsync(async () => {
      for (const statement of migration.statements) {
        await db.execAsync(statement);
      }
      await db.runAsync(
        'INSERT OR REPLACE INTO schema_migrations (version, name, applied_at_ms) VALUES (?, ?, ?);',
        [migration.version, migration.name, Date.now()],
      );
    });
  }
}

export async function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync(DATABASE_NAME);
      await applyMigrations(db);
      return db;
    })().catch((err) => {
      dbPromise = null;
      throw err;
    });
  }
  return dbPromise;
}
