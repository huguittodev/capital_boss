export interface Migration {
  readonly version: number;
  readonly name: string;
  readonly statements: readonly string[];
}

export const DATABASE_MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    name: 'initial_schema',
    statements: [
      `CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        applied_at_ms INTEGER NOT NULL
      );`,
      `CREATE TABLE IF NOT EXISTS save_slots (
        slot_id TEXT PRIMARY KEY NOT NULL,
        schema_version INTEGER NOT NULL,
        state_json TEXT NOT NULL,
        updated_at_ms INTEGER NOT NULL
      );`,
      `CREATE TABLE IF NOT EXISTS transactions (
        id TEXT PRIMARY KEY NOT NULL,
        type TEXT NOT NULL,
        amount TEXT NOT NULL,
        balance_after TEXT NOT NULL,
        reference_id TEXT,
        created_at_ms INTEGER NOT NULL
      );`,
      `CREATE INDEX IF NOT EXISTS idx_transactions_created_at
        ON transactions (created_at_ms DESC);`,
    ],
  },
  {
    version: 2,
    name: 'user_preferences',
    statements: [
      `CREATE TABLE IF NOT EXISTS user_preferences (
        key TEXT PRIMARY KEY NOT NULL,
        value TEXT NOT NULL
      );`,
    ],
  },
] as const;
