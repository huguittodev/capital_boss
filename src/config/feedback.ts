export const FEEDBACK_CONFIG = {
  /** Minimum owned businesses before the standard automatic feedback pop-up can appear. */
  MIN_BUSINESSES_FOR_PROMPT: 1,
  /** Minimum accumulated active foreground play time for the 1-business milestone (~5 minutes). */
  MIN_ACTIVE_PLAY_MS: 5 * 60 * 1000,
  /** Fast-progression key moment: opening 2+ businesses after at least 2 minutes of play. */
  FAST_MILESTONE_BUSINESSES: 2,
  FAST_MILESTONE_ACTIVE_PLAY_MS: 2 * 60 * 1000,
  /** Cooldown when the player taps "Later" (48 hours). */
  LATER_COOLDOWN_MS: 48 * 60 * 60 * 1000,
  /** Calm grace period after milestones are satisfied before displaying the modal. */
  CALM_TRIGGER_DELAY_MS: 4_000,
  /** How often accumulated foreground play time is flushed to SQLite user_preferences. */
  PLAYTIME_PERSIST_INTERVAL_MS: 30_000,
  /** Network request timeout for Google Forms submission. */
  REQUEST_TIMEOUT_MS: 10_000,
  /** Maximum feedback text length. */
  MAX_MESSAGE_LENGTH: 1000,
  /** Valid fun rating range (1..5 stars). */
  MIN_RATING: 1,
  MAX_RATING: 5,
} as const;

export interface GoogleFormsFeedbackEndpoint {
  readonly actionUrl: string;
  readonly ratingEntryKey: string;
  readonly messageEntryKey: string;
  readonly metaEntryKey: string;
}

function normalizeGoogleFormsActionUrl(raw: string | undefined): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) {
    return '';
  }
  if (!trimmed.startsWith('https://docs.google.com/forms/')) {
    return '';
  }
  // Automatically convert a pasted /viewform link into /formResponse if needed.
  if (trimmed.includes('/viewform')) {
    return trimmed.replace(/\/viewform(\?.*)?$/, '/formResponse');
  }
  return trimmed;
}

function normalizeEntryKey(raw: string | undefined): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) {
    return '';
  }
  if (/^entry\.\d+$/.test(trimmed)) {
    return trimmed;
  }
  if (/^\d+$/.test(trimmed)) {
    return `entry.${trimmed}`;
  }
  return '';
}

export interface FeedbackEnvInput {
  readonly EXPO_PUBLIC_FEEDBACK_FORM_ACTION_URL?: string;
  readonly EXPO_PUBLIC_FEEDBACK_ENTRY_RATING?: string;
  readonly EXPO_PUBLIC_FEEDBACK_ENTRY_MESSAGE?: string;
  readonly EXPO_PUBLIC_FEEDBACK_ENTRY_META?: string;
}

/**
 * Reads runtime feedback env vars via literal static `process.env.EXPO_PUBLIC_*`
 * member accesses so Expo/Metro Babel inlining embeds them into release APKs and AABs.
 */
export function readRuntimeFeedbackEnv(): FeedbackEnvInput {
  return {
    EXPO_PUBLIC_FEEDBACK_FORM_ACTION_URL: process.env.EXPO_PUBLIC_FEEDBACK_FORM_ACTION_URL,
    EXPO_PUBLIC_FEEDBACK_ENTRY_RATING: process.env.EXPO_PUBLIC_FEEDBACK_ENTRY_RATING,
    EXPO_PUBLIC_FEEDBACK_ENTRY_MESSAGE: process.env.EXPO_PUBLIC_FEEDBACK_ENTRY_MESSAGE,
    EXPO_PUBLIC_FEEDBACK_ENTRY_META: process.env.EXPO_PUBLIC_FEEDBACK_ENTRY_META,
  };
}

export function resolveFeedbackEndpoint(
  env: FeedbackEnvInput = readRuntimeFeedbackEnv(),
): GoogleFormsFeedbackEndpoint | null {
  const actionUrl = normalizeGoogleFormsActionUrl(env.EXPO_PUBLIC_FEEDBACK_FORM_ACTION_URL);
  const ratingEntryKey = normalizeEntryKey(env.EXPO_PUBLIC_FEEDBACK_ENTRY_RATING);
  const messageEntryKey = normalizeEntryKey(env.EXPO_PUBLIC_FEEDBACK_ENTRY_MESSAGE);
  const metaEntryKey = normalizeEntryKey(env.EXPO_PUBLIC_FEEDBACK_ENTRY_META);

  if (!actionUrl || !ratingEntryKey || !messageEntryKey) {
    return null;
  }

  return {
    actionUrl,
    ratingEntryKey,
    messageEntryKey,
    metaEntryKey,
  };
}
