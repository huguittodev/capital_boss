/**
 * Centralized Google AdMob Test Unit IDs and rewarded ad boost parameters.
 * Replace only via build-time environment variables (EXPO_PUBLIC_ADMOB_*);
 * never commit production ad credentials into the repository.
 */
export const ADMOB_TEST_IDS = {
  ANDROID_BANNER: 'ca-app-pub-7268796706023421/2135965200',
  IOS_BANNER: 'ca-app-pub-3940256099942544/2934735716',
  ANDROID_REWARDED: 'ca-app-pub-7268796706023421/9715072328',
  IOS_REWARDED: 'ca-app-pub-3940256099942544/1712485313',
} as const;

export const AD_BOOST_CONFIG = {
  /** 6x click payout during active 30-second tap boost (non-stackable). */
  TAP_BOOST_MULTIPLIER: 6,
  TAP_BOOST_DURATION_MS: 30_000,
  /** Cooldown (3 minutes) after tap boost ends during which the tap ad button stays hidden. */
  TAP_BOOST_COOLDOWN_MS: 180_000,
  /** +30% business revenue boost for 4 hours. */
  INCOME_BOOST_BONUS_RATIO: 0.3,
  INCOME_BOOST_DURATION_MS: 4 * 3_600_000,
  /** Cuts remaining business upgrade wait time by 50% (minimum 30 minutes reduction). */
  UPGRADE_SPEEDUP_RATIO: 0.5,
  UPGRADE_SPEEDUP_MIN_MS: 30 * 60_000,
  /** +100% extra offline earnings when doubled via rewarded ad. */
  OFFLINE_DOUBLE_BONUS_RATIO: 1.0,
} as const;
