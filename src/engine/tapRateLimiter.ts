import { ECONOMY_CONFIG } from '@/config/economy';

export interface TapRateLimiterConfig {
  readonly maxTapsPerSecond: number;
  readonly burstCapacity: number;
}

export interface TapRateLimiterState {
  readonly tokens: number;
  readonly lastRefillMonotonicMs: number | null;
}

export interface TapConsumeResult {
  readonly accepted: boolean;
  readonly state: TapRateLimiterState;
}

const TOKEN_EPSILON = 1e-9;

export const DEFAULT_TAP_RATE_LIMITER_CONFIG: TapRateLimiterConfig = {
  maxTapsPerSecond: ECONOMY_CONFIG.MAX_TAPS_PER_SECOND,
  burstCapacity: ECONOMY_CONFIG.TAP_BURST_CAPACITY,
};

function sanitizeConfig(config: TapRateLimiterConfig): TapRateLimiterConfig {
  const maxTapsPerSecond =
    Number.isFinite(config.maxTapsPerSecond) && config.maxTapsPerSecond > 0
      ? config.maxTapsPerSecond
      : ECONOMY_CONFIG.MAX_TAPS_PER_SECOND;
  const burstCapacity =
    Number.isFinite(config.burstCapacity) && config.burstCapacity >= 1
      ? config.burstCapacity
      : ECONOMY_CONFIG.TAP_BURST_CAPACITY;

  return { maxTapsPerSecond, burstCapacity };
}

/**
 * Creates a fresh token-bucket limiter seeded with full burst capacity so
 * initial multitouch taps feel instantaneous without accumulating idle debt.
 */
export function createTapRateLimiterState(
  burstCapacity: number = ECONOMY_CONFIG.TAP_BURST_CAPACITY,
): TapRateLimiterState {
  const safeCapacity =
    Number.isFinite(burstCapacity) && burstCapacity >= 1
      ? burstCapacity
      : ECONOMY_CONFIG.TAP_BURST_CAPACITY;
  return {
    tokens: safeCapacity,
    lastRefillMonotonicMs: null,
  };
}

/**
 * Pure monotonic token-bucket consumption step.
 * Preserves burst responsiveness (up to `burstCapacity` simultaneous contacts)
 * while capping sustained tap throughput to `maxTapsPerSecond` and never
 * accumulating unbounded capacity across idle gaps.
 */
export function consumeTapToken(
  limiter: TapRateLimiterState,
  monotonicNowMs: number,
  config: TapRateLimiterConfig = DEFAULT_TAP_RATE_LIMITER_CONFIG,
): TapConsumeResult {
  const safeConfig = sanitizeConfig(config);
  const clampedExistingTokens = Number.isFinite(limiter.tokens)
    ? Math.min(safeConfig.burstCapacity, Math.max(0, limiter.tokens))
    : 0;

  if (!Number.isFinite(monotonicNowMs)) {
    return {
      accepted: false,
      state: {
        tokens: clampedExistingTokens,
        lastRefillMonotonicMs: limiter.lastRefillMonotonicMs,
      },
    };
  }

  const prevMs = limiter.lastRefillMonotonicMs;
  let anchorMs = monotonicNowMs;
  let elapsedMs = 0;

  if (prevMs !== null && Number.isFinite(prevMs)) {
    if (monotonicNowMs >= prevMs) {
      elapsedMs = monotonicNowMs - prevMs;
    } else {
      // Guard backward monotonic clock jitter by holding prior anchor and granting 0 refill.
      anchorMs = prevMs;
      elapsedMs = 0;
    }
  }

  const refilled = (elapsedMs / 1000) * safeConfig.maxTapsPerSecond;
  const available = Math.min(safeConfig.burstCapacity, clampedExistingTokens + refilled);

  if (available + TOKEN_EPSILON >= 1) {
    return {
      accepted: true,
      state: {
        tokens: Math.max(0, available - 1),
        lastRefillMonotonicMs: anchorMs,
      },
    };
  }

  return {
    accepted: false,
    state: {
      tokens: available,
      lastRefillMonotonicMs: anchorMs,
    },
  };
}
