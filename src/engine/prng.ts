/**
 * Pure, deterministic seeded PRNG (Mulberry32) with explicit state transitions.
 * Never reads Math.random() or wall-clock time so simulations are 100% reproducible.
 */
export interface SeededRngState {
  readonly seed: number;
  readonly calls: number;
}

export type RngDomain = 'market' | 'economy' | 'gameplay';

export interface DomainRngStreams {
  readonly market: SeededRngState;
  readonly economy: SeededRngState;
  readonly gameplay: SeededRngState;
}

const MARKET_DOMAIN_SALT = 0x9e3779b9;
const ECONOMY_DOMAIN_SALT = 0x7f4a7c15;

function mixSeed32(baseSeed: number, salt: number): number {
  let h = (baseSeed ^ salt) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

export function createRngState(seed: number): SeededRngState {
  return {
    seed: seed >>> 0,
    calls: 0,
  };
}

/**
 * Creates orthogonal PRNG streams so market volatility, macro economy events,
 * and player actions never perturb one another's future sequences.
 */
export function createDomainRngStreams(baseSeed: number): DomainRngStreams {
  const normalized = baseSeed >>> 0;
  return {
    market: createRngState(mixSeed32(normalized, MARKET_DOMAIN_SALT)),
    economy: createRngState(mixSeed32(normalized, ECONOMY_DOMAIN_SALT)),
    gameplay: createRngState(normalized),
  };
}

/**
 * Upgrades a legacy single SeededRngState (v1-v3 saves) into domain-separated streams
 * while preserving the legacy gameplay cursor verbatim.
 */
export function deriveDomainRngStreamsFromLegacy(legacyRng: SeededRngState): DomainRngStreams {
  const safeSeed = (typeof legacyRng.seed === 'number' && Number.isFinite(legacyRng.seed)
    ? legacyRng.seed
    : 1) >>> 0;
  const safeCalls =
    typeof legacyRng.calls === 'number' && Number.isFinite(legacyRng.calls) && legacyRng.calls >= 0
      ? Math.floor(legacyRng.calls)
      : 0;
  const mixedSeed = (safeSeed ^ Math.imul(safeCalls + 1, 0x27d4eb2d)) >>> 0;
  return {
    market: createRngState(mixSeed32(mixedSeed, MARKET_DOMAIN_SALT)),
    economy: createRngState(mixSeed32(mixedSeed, ECONOMY_DOMAIN_SALT)),
    gameplay: {
      seed: safeSeed,
      calls: safeCalls,
    },
  };
}

/**
 * Advances the PRNG state by one step and returns [floatInZeroToOneExclusive, nextState].
 */
export function nextFloat(state: SeededRngState): readonly [number, SeededRngState] {
  let t = (state.seed + 0x6d2b79f5) | 0;
  const nextSeed = t >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;

  return [
    value,
    {
      seed: nextSeed,
      calls: state.calls + 1,
    },
  ] as const;
}

/**
 * Returns a deterministic integer in [minInclusive, maxInclusive] along with next PRNG state.
 */
export function nextInt(
  state: SeededRngState,
  minInclusive: number,
  maxInclusive: number,
): readonly [number, SeededRngState] {
  if (!Number.isInteger(minInclusive) || !Number.isInteger(maxInclusive)) {
    throw new RangeError('nextInt bounds must be integers');
  }
  if (maxInclusive < minInclusive) {
    throw new RangeError(`Invalid range: [${minInclusive}, ${maxInclusive}]`);
  }
  const [unit, nextState] = nextFloat(state);
  const span = maxInclusive - minInclusive + 1;
  const result = minInclusive + Math.floor(unit * span);
  return [result, nextState] as const;
}
