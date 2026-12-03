import { createRngState, nextFloat, nextInt } from '@/engine/prng';

describe('engine/prng', () => {
  it('produces identical deterministic sequences for identical seeds', () => {
    let s1 = createRngState(123456);
    let s2 = createRngState(123456);

    const seq1: number[] = [];
    const seq2: number[] = [];

    for (let i = 0; i < 20; i += 1) {
      const [v1, next1] = nextFloat(s1);
      const [v2, next2] = nextFloat(s2);
      seq1.push(v1);
      seq2.push(v2);
      s1 = next1;
      s2 = next2;
    }

    expect(seq1).toEqual(seq2);
    expect(s1.calls).toBe(20);
  });

  it('diverges across different seeds', () => {
    const [a] = nextFloat(createRngState(1));
    const [b] = nextFloat(createRngState(2));
    expect(a).not.toBe(b);
  });

  it('keeps nextFloat in [0, 1) and nextInt within inclusive bounds', () => {
    let state = createRngState(987654321);
    for (let i = 0; i < 200; i += 1) {
      const [f, nextF] = nextFloat(state);
      expect(f).toBeGreaterThanOrEqual(0);
      expect(f).toBeLessThan(1);

      const [n, nextN] = nextInt(nextF, 5, 10);
      expect(Number.isInteger(n)).toBe(true);
      expect(n).toBeGreaterThanOrEqual(5);
      expect(n).toBeLessThanOrEqual(10);
      state = nextN;
    }
  });

  it('rejects invalid integer bounds', () => {
    const state = createRngState(42);
    expect(() => nextInt(state, 10, 5)).toThrow(RangeError);
    expect(() => nextInt(state, 1.5, 5)).toThrow(RangeError);
  });
});
