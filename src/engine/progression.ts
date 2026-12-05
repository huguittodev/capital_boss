import { ECONOMY_CONFIG } from '@/config/economy';
import {
  EMPIRE_RANKS_CATALOG,
  LEGACY_PRE_V7_BUSINESS_SLOTS,
  findEmpireRankSpec,
  getNextEmpireRankSpec,
  type EmpireRankSpec,
} from '@/config/ranks';

import { gteMoney, toDecimal, type MoneyString } from './money';
import type { EmpireProgressionState, TimestampMs } from './types';

export interface EmpireRankProgressSummary {
  readonly currentRank: EmpireRankSpec;
  readonly nextRank: EmpireRankSpec | null;
  readonly currentFortune: MoneyString;
  readonly maxBusinessSlots: number;
  readonly usedBusinessSlots: number;
  readonly isSlotsFull: boolean;
  readonly progressToNextRatio: number; // 0..1
  readonly preservedLegacySlots: boolean;
}

export function createInitialEmpireProgression(
  nowMs: TimestampMs,
  preservedSlotCapacity: number = EMPIRE_RANKS_CATALOG[0]!.maxBusinessSlots,
): EmpireProgressionState {
  const baseSlots = EMPIRE_RANKS_CATALOG[0]!.maxBusinessSlots;
  return {
    unlockedRankId: EMPIRE_RANKS_CATALOG[0]!.id,
    unlockedAtMs: nowMs,
    preservedSlotCapacity: Math.max(baseSlots, Math.floor(preservedSlotCapacity)),
  };
}

export function getRankSpecForNetWorth(netWorth: MoneyString): EmpireRankSpec {
  let highest = EMPIRE_RANKS_CATALOG[0]!;
  for (const rank of EMPIRE_RANKS_CATALOG) {
    if (gteMoney(netWorth, rank.requiredFortune) && rank.order >= highest.order) {
      highest = rank;
    }
  }
  return highest;
}

export function resolveUnlockedRankSpec(
  progression: EmpireProgressionState | undefined,
  netWorth: MoneyString,
): EmpireRankSpec {
  const stored = progression
    ? findEmpireRankSpec(progression.unlockedRankId)
    : EMPIRE_RANKS_CATALOG[0]!;
  const reached = getRankSpecForNetWorth(netWorth);
  return reached.order > stored.order ? reached : stored;
}

export function computeMaxBusinessSlotsFromProgression(
  progression: EmpireProgressionState | undefined,
  netWorth: MoneyString,
  currentBusinessesCount: number,
): number {
  const rankSpec = resolveUnlockedRankSpec(progression, netWorth);
  const preserved = progression?.preservedSlotCapacity ?? ECONOMY_CONFIG.MAX_BUSINESS_SLOTS;
  return Math.max(rankSpec.maxBusinessSlots, preserved, currentBusinessesCount);
}

export function getDefaultPreV7PreservedSlots(businessesCount: number): number {
  return Math.max(
    LEGACY_PRE_V7_BUSINESS_SLOTS,
    ECONOMY_CONFIG.MAX_BUSINESS_SLOTS,
    businessesCount,
  );
}

export function buildNextEmpireProgression(
  current: EmpireProgressionState | undefined,
  netWorth: MoneyString,
  currentBusinessesCount: number,
  nowMs: TimestampMs,
): EmpireProgressionState {
  const base = current ?? createInitialEmpireProgression(nowMs);
  const storedSpec = findEmpireRankSpec(base.unlockedRankId);
  const resolvedSpec = resolveUnlockedRankSpec(base, netWorth);
  const rankAdvanced = resolvedSpec.order > storedSpec.order;
  const nextPreserved = Math.max(
    base.preservedSlotCapacity,
    resolvedSpec.maxBusinessSlots,
    currentBusinessesCount,
  );

  if (!rankAdvanced && nextPreserved === base.preservedSlotCapacity && current !== undefined) {
    return current;
  }

  return {
    unlockedRankId: resolvedSpec.id,
    unlockedAtMs: rankAdvanced ? nowMs : base.unlockedAtMs,
    preservedSlotCapacity: nextPreserved,
  };
}

export function computeEmpireRankProgressSummary(
  progression: EmpireProgressionState | undefined,
  netWorth: MoneyString,
  usedBusinessSlots: number,
): EmpireRankProgressSummary {
  const currentRank = resolveUnlockedRankSpec(progression, netWorth);
  const nextRank = getNextEmpireRankSpec(currentRank.id);
  const maxBusinessSlots = computeMaxBusinessSlotsFromProgression(
    progression,
    netWorth,
    usedBusinessSlots,
  );

  let progressToNextRatio = 1;
  if (nextRank) {
    const floorDec = toDecimal(currentRank.requiredFortune);
    const ceilDec = toDecimal(nextRank.requiredFortune);
    const span = ceilDec.minus(floorDec);
    if (span.greaterThan(0)) {
      const ratio = toDecimal(netWorth).minus(floorDec).dividedBy(span).toNumber();
      progressToNextRatio = Number.isFinite(ratio) ? Math.max(0, Math.min(1, ratio)) : 0;
    }
  }

  return {
    currentRank,
    nextRank,
    currentFortune: netWorth,
    maxBusinessSlots,
    usedBusinessSlots,
    isSlotsFull: usedBusinessSlots >= maxBusinessSlots,
    progressToNextRatio,
    preservedLegacySlots: maxBusinessSlots > currentRank.maxBusinessSlots,
  };
}
