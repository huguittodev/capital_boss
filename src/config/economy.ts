export interface TapLevelRule {
  readonly reward: string;
  readonly nextLevelCost: string;
}

export const ECONOMY_CONFIG = {
  /** Player starts strictly from $0.00 just like Business Empire. */
  STARTING_BALANCE: '0.00',
  /** Early hand-tuned clicker progression matching Business Empire's organic decimal jumps (~1.64x/lvl). */
  EARLY_TAP_LEVELS: [
    { reward: '2.00', nextLevelCost: '150.00' },         // Lv 1 -> Lv 2 (+$1.28)
    { reward: '3.28', nextLevelCost: '457.50' },         // Lv 2 -> Lv 3 (+$2.10)
    { reward: '5.38', nextLevelCost: '1395.38' },        // Lv 3 -> Lv 4 (+$3.44)
    { reward: '8.82', nextLevelCost: '4255.91' },        // Lv 4 -> Lv 5 (+$5.65)
    { reward: '14.47', nextLevelCost: '12980.53' },      // Lv 5 -> Lv 6 (+$9.26)
    { reward: '23.73', nextLevelCost: '39590.62' },      // Lv 6 -> Lv 7 (+$15.18)
    { reward: '38.91', nextLevelCost: '120751.39' },     // Lv 7 -> Lv 8 (+$24.91)
    { reward: '63.82', nextLevelCost: '368291.74' },     // Lv 8 -> Lv 9 (+$40.84)
    { reward: '104.66', nextLevelCost: '1123289.81' },   // Lv 9 -> Lv 10 (+$66.98)
    { reward: '171.64', nextLevelCost: '3426033.92' },   // Lv 10 -> Lv 11 (+$109.85)
  ] as readonly TapLevelRule[],
  /** Scaling multipliers from Level 11 onward. */
  TAP_REWARD_LATE_MULTIPLIER: '1.50',
  TAP_COST_LATE_MULTIPLIER: '3.00',
  MAX_TAP_LEVEL: 20,
  /** Sustained tap rate ceiling enforced via monotonic token bucket. */
  MAX_TAPS_PER_SECOND: 10,
  /** Maximum simultaneous tap burst tokens (preserves 4-finger multitouch feel). */
  TAP_BURST_CAPACITY: 4,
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
