import type { MoneyString } from '@/engine/money';
import type { EmpireRankId } from '@/engine/types';

export interface EmpireRankSpec {
  readonly id: EmpireRankId;
  readonly order: number;
  readonly nameKey: string;
  readonly descriptionKey: string;
  readonly requiredFortune: MoneyString;
  readonly maxBusinessSlots: number;
  readonly accentColor: string;
}

/**
 * Centralized irreversible Empire Rank progression and business slot limits.
 * Extending ranks or adjusting slot limits here automatically scales slot validation,
 * offline sync, and UI progression meters without touching engine transitions.
 */
export const EMPIRE_RANKS_CATALOG: readonly EmpireRankSpec[] = [
  {
    id: 'entrepreneur',
    order: 0,
    nameKey: 'ranks.entrepreneur.name',
    descriptionKey: 'ranks.entrepreneur.description',
    requiredFortune: '0.00',
    maxBusinessSlots: 5,
    accentColor: '#64748B',
  },
  {
    id: 'businessman',
    order: 1,
    nameKey: 'ranks.businessman.name',
    descriptionKey: 'ranks.businessman.description',
    requiredFortune: '150000.00',
    maxBusinessSlots: 8,
    accentColor: '#2563EB',
  },
  {
    id: 'investor',
    order: 2,
    nameKey: 'ranks.investor.name',
    descriptionKey: 'ranks.investor.description',
    requiredFortune: '10000000.00',
    maxBusinessSlots: 12,
    accentColor: '#059669',
  },
  {
    id: 'tycoon',
    order: 3,
    nameKey: 'ranks.tycoon.name',
    descriptionKey: 'ranks.tycoon.description',
    requiredFortune: '1500000000.00',
    maxBusinessSlots: 18,
    accentColor: '#7C3AED',
  },
  {
    id: 'capital_boss',
    order: 4,
    nameKey: 'ranks.capital_boss.name',
    descriptionKey: 'ranks.capital_boss.description',
    requiredFortune: '300000000000.00',
    maxBusinessSlots: 25,
    accentColor: '#D97706',
  },
] as const;

export const LEGACY_PRE_V7_BUSINESS_SLOTS = 10 as const;

export function findEmpireRankSpec(rankId: EmpireRankId): EmpireRankSpec {
  return EMPIRE_RANKS_CATALOG.find((r) => r.id === rankId) ?? EMPIRE_RANKS_CATALOG[0]!;
}

export function getNextEmpireRankSpec(rankId: EmpireRankId): EmpireRankSpec | null {
  const current = findEmpireRankSpec(rankId);
  return EMPIRE_RANKS_CATALOG.find((r) => r.order === current.order + 1) ?? null;
}
