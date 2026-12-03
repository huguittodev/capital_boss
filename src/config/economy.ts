export const ECONOMY_CONFIG = {
  /** Initial starting cash for a brand new player. */
  STARTING_BALANCE: '500.00',
  /** Base cash earned per tap before multipliers. */
  BASE_TAP_REWARD: '5.00',
  /** Maximum offline accumulation window (in hours) before cap. */
  MAX_OFFLINE_HOURS: 8,
  /** UI settlement cadence when app is in foreground (milliseconds). */
  FOREGROUND_SETTLE_INTERVAL_MS: 1000,
  /** SQLite autosave cadence (milliseconds). */
  AUTOSAVE_INTERVAL_MS: 10_000,
  /** Maximum retained transactions in the local ledger. */
  MAX_STORED_TRANSACTIONS: 500,
} as const;
