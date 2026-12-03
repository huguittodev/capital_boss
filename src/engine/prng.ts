/**
 * Pure, deterministic seeded PRNG (Mulberry32) with explicit state transitions.
 * Never reads Math.random() or wall-clock time so simulations are 100% reproducible.
 */
export interface SeededRngState {
  readonly seed: number;
  readonly calls: number;
}

export function createRngState(seed: number): SeededRngState {
  return {
    seed: seed >>> 0,
    calls: 0,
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
