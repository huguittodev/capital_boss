import type { MoneyString } from './money';
import {
  deriveDomainRngStreamsFromLegacy,
  nextInt,
  type DomainRngStreams,
  type RngDomain,
  type SeededRngState,
} from './prng';
import type { GameState, TimestampMs, TransactionRecord, TransactionType } from './types';

export function generateDeterministicId(
  rng: SeededRngState,
  prefix: string,
  nowMs: TimestampMs,
): readonly [string, SeededRngState] {
  const [suffix, nextRng] = nextInt(rng, 100000, 999999);
  return [`${prefix}-${nowMs}-${suffix}-${nextRng.calls}`, nextRng] as const;
}

/**
 * Creates a deterministic transaction record backed by an explicit monotonic sequence number.
 * Never consumes PRNG steps so logging/offline claims cannot perturb market or event streams.
 */
export function createSequencedTransaction(
  nextTxSeq: number,
  type: TransactionType,
  amount: MoneyString,
  balanceAfter: MoneyString,
  nowMs: TimestampMs,
  referenceId?: string,
): readonly [TransactionRecord, number] {
  const safeSeq = Number.isInteger(nextTxSeq) && nextTxSeq >= 1 ? nextTxSeq : 1;
  return [
    {
      id: `tx-s${safeSeq}`,
      type,
      amount,
      balanceAfter,
      referenceId,
      createdAtMs: nowMs,
    },
    safeSeq + 1,
  ] as const;
}

export function getRngStreams(state: GameState): DomainRngStreams {
  if (state.rngStreams) {
    return state.rngStreams;
  }
  return deriveDomainRngStreamsFromLegacy(state.rng);
}

export function getDomainRng(state: GameState, domain: RngDomain): SeededRngState {
  return getRngStreams(state)[domain];
}

export function withDomainRng(
  state: GameState,
  domain: RngDomain,
  nextRng: SeededRngState,
): { readonly rng: SeededRngState; readonly rngStreams: DomainRngStreams } {
  const current = getRngStreams(state);
  const nextStreams: DomainRngStreams = {
    ...current,
    [domain]: nextRng,
  };
  return {
    rng: domain === 'gameplay' ? nextRng : state.rng,
    rngStreams: nextStreams,
  };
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
