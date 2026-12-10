import type { MoneyString } from '@/engine/money';
import type { BankCardId } from '@/engine/types';

export type BankCardUnlockType = 'fortune' | 'achievement';

export interface BankCardSpec {
  readonly id: BankCardId;
  readonly nameKey: string;
  readonly unlockType: BankCardUnlockType;
  readonly requiredFortune: MoneyString;
  readonly requiredAchievementId?: string;
  readonly gradient: readonly [string, string];
  readonly accentText: string;
  readonly labelColor: string;
}

export const BANK_CARDS: readonly BankCardSpec[] = [
  {
    id: 'base',
    nameKey: 'cards.base',
    unlockType: 'fortune',
    requiredFortune: '0.00',
    gradient: ['#141418', '#1E1E24'],
    accentText: '#FAFAFA',
    labelColor: '#A1A1AA',
  },
  {
    id: 'silver',
    nameKey: 'cards.silver',
    unlockType: 'fortune',
    requiredFortune: '50000.00',
    gradient: ['#1D2129', '#323846'],
    accentText: '#FAFAFA',
    labelColor: '#CBD5E1',
  },
  {
    id: 'gold',
    nameKey: 'cards.gold',
    unlockType: 'fortune',
    requiredFortune: '500000.00',
    gradient: ['#261F10', '#4A3916'],
    accentText: '#FEF3C7',
    labelColor: '#D4AF37',
  },
  {
    id: 'platinum',
    nameKey: 'cards.platinum',
    unlockType: 'fortune',
    requiredFortune: '10000000.00',
    gradient: ['#1A1230', '#311B5C'],
    accentText: '#FAFAFA',
    labelColor: '#D8B4FE',
  },
  {
    id: 'diamond',
    nameKey: 'cards.diamond',
    unlockType: 'fortune',
    requiredFortune: '500000000.00',
    gradient: ['#0B0B10', '#23163D'],
    accentText: '#FAFAFA',
    labelColor: '#BF7AFB',
  },
  {
    id: 'obsidian_apex',
    nameKey: 'cards.obsidian_apex',
    unlockType: 'achievement',
    requiredFortune: '0.00',
    requiredAchievementId: 'stock_monopolist',
    gradient: ['#050508', '#181828'],
    accentText: '#E2E8F0',
    labelColor: '#38BDF8',
  },
  {
    id: 'gilded_gavel',
    nameKey: 'cards.gilded_gavel',
    unlockType: 'achievement',
    requiredFortune: '0.00',
    requiredAchievementId: 'auction_master',
    gradient: ['#181207', '#3B2A0C'],
    accentText: '#FEF3C7',
    labelColor: '#F59E0B',
  },
  {
    id: 'bullion_noir',
    nameKey: 'cards.bullion_noir',
    unlockType: 'achievement',
    requiredFortune: '0.00',
    requiredAchievementId: 'vault_titan',
    gradient: ['#121216', '#2B2412'],
    accentText: '#FFFBEB',
    labelColor: '#D4AF37',
  },
  {
    id: 'crimson_executive',
    nameKey: 'cards.crimson_executive',
    unlockType: 'achievement',
    requiredFortune: '0.00',
    requiredAchievementId: 'crisis_proof',
    gradient: ['#1B090C', '#45121B'],
    accentText: '#FEE2E2',
    labelColor: '#F87171',
  },
  {
    id: 'royal_amethyst',
    nameKey: 'cards.royal_amethyst',
    unlockType: 'achievement',
    requiredFortune: '0.00',
    requiredAchievementId: 'holding_architect',
    gradient: ['#140B24', '#3F1D72'],
    accentText: '#F5F3FF',
    labelColor: '#BF7AFB',
  },
  {
    id: 'aurora_obsidian',
    nameKey: 'cards.aurora_obsidian',
    unlockType: 'achievement',
    requiredFortune: '0.00',
    requiredAchievementId: 'daily_streak_7',
    gradient: ['#081C18', '#1A1336'],
    accentText: '#ECFDF5',
    labelColor: '#4ADE80',
  },
];

export function findBankCardSpec(cardId: BankCardId): BankCardSpec {
  return BANK_CARDS.find((c) => c.id === cardId) ?? BANK_CARDS[0]!;
}
