import type { MoneyString } from './money';
import { nextInt, type SeededRngState } from './prng';
import type { TimestampMs, TransactionRecord, TransactionType } from './types';

export function generateDeterministicId(
  rng: SeededRngState,
  prefix: string,
  nowMs: TimestampMs,
): readonly [string, SeededRngState] {
  const [suffix, nextRng] = nextInt(rng, 100000, 999999);
  return [`${prefix}-${nowMs}-${suffix}-${nextRng.calls}`, nextRng] as const;
}

export function createTransaction(
  rng: SeededRngState,
  type: TransactionType,
  amount: MoneyString,
  balanceAfter: MoneyString,
  nowMs: TimestampMs,
  referenceId?: string,
): readonly [TransactionRecord, SeededRngState] {
  const [id, nextRng] = generateDeterministicId(rng, 'tx', nowMs);
  return [
    {
      id,
      type,
      amount,
      balanceAfter,
      referenceId,
      createdAtMs: nowMs,
    },
    nextRng,
  ] as const;
}
