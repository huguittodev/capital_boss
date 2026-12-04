export interface TapLevelRule {
  readonly reward: string;
  readonly nextLevelCost: string;
}

export const ECONOMY_CONFIG = {
  /** Player starts strictly from $0.00 just like Business Empire. */
  STARTING_BALANCE: '0.00',
  /** Early hand-tuned clicker progression matching intuitive 0 -> business loop. */
  EARLY_TAP_LEVELS: [
    { reward: '1.00', nextLevelCost: '50.00' }, // Lv 1
    { reward: '2.50', nextLevelCost: '250.00' }, // Lv 2
    { reward: '6.00', nextLevelCost: '1000.00' }, // Lv 3
  ] as readonly TapLevelRule[],
  /** Scaling multipliers from Level 4 onward. */
  TAP_REWARD_LATE_MULTIPLIER: '1.55',
  TAP_COST_LATE_MULTIPLIER: '2.15',
  MAX_TAP_LEVEL: 30,
  /** Maximum active businesses in My Companies (expandable in future phases). */
  MAX_BUSINESS_SLOTS: 10,
  /** Resale recovery rate when selling purchased vehicles/yachts/aircraft. */
  ITEM_RESALE_FACTOR: '0.85',
  /** Market price simulation cadence (15 seconds). */
  MARKET_TICK_INTERVAL_MS: 15_000,
  /** Number of historical price points retained per market asset for charts. */
  MARKET_HISTORY_LENGTH: 128,
  /** Resale recovery rate when selling owned real estate properties. */
  REAL_ESTATE_RESALE_FACTOR: '0.90',
  /** Interval for macro economic cycle rotation (5 minutes). */
  ECONOMY_CYCLE_INTERVAL_MS: 300_000,
  /** Minimum cooldown between timed market event spawns (90 seconds). */
  MARKET_EVENT_COOLDOWN_MS: 90_000,
  /** Maximum concurrent timed market events. */
  MAX_ACTIVE_EVENTS: 2,
  /** Minimum cooldown between executive crisis dilemmas (3 minutes). */
  CRISIS_COOLDOWN_MS: 180_000,
  /** Maximum stored financial newspaper headlines. */
  MAX_NEWS_FEED_ITEMS: 12,
  /** Resale recovery rate when selling safe-haven vault reserves. */
  VAULT_RESALE_FACTOR: '0.95',
  /** Maximum renovation upgrades per property. */
  REAL_ESTATE_MAX_UPGRADES: 3,
  /** Maximum offline accumulation window (in hours) before cap. */
  MAX_OFFLINE_HOURS: 8,
  /** Minimum elapsed offline seconds required to show Welcome Back modal. */
  MIN_OFFLINE_MODAL_SECONDS: 60,
  /** UI settlement cadence when app is in foreground (milliseconds). */
  FOREGROUND_SETTLE_INTERVAL_MS: 1000,
  /** SQLite autosave cadence (milliseconds). */
  AUTOSAVE_INTERVAL_MS: 10_000,
  /** Maximum retained transactions in the local ledger. */
  MAX_STORED_TRANSACTIONS: 500,
} as const;
