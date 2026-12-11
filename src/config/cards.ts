import type { MoneyString } from '@/engine/money';
import type { BankCardId } from '@/engine/types';

export type BankCardUnlockType = 'fortune' | 'achievement';

export interface BankCardSpec {
  readonly id: BankCardId;
  readonly nameKey: string;
  readonly unlockType: BankCardUnlockType;
  readonly requiredFortune: MoneyString;
  readonly requiredAchievementId?: string;
  readonly gradient: readonly [string, string, string];
  readonly accentText: string;
  readonly labelColor: string;
  readonly borderColor: string;
  readonly sheenColor: string;
  readonly accentGlow: string;
  readonly chipColors: readonly [string, string];
}

export const BANK_CARDS: readonly BankCardSpec[] = [
  {
    id: 'base',
    nameKey: 'cards.base',
    unlockType: 'fortune',
    requiredFortune: '0.00',
    gradient: ['#121318', '#1F212B', '#111217'],
    accentText: '#F8FAFC',
    labelColor: '#A1A1AA',
    borderColor: 'rgba(161, 161, 170, 0.24)',
    sheenColor: '#94A3B8',
    accentGlow: '#64748B',
    chipColors: ['#71717A', '#3F3F46'],
  },
  {
    id: 'silver',
    nameKey: 'cards.silver',
    unlockType: 'fortune',
    requiredFortune: '50000.00',
    gradient: ['#232934', '#525E70', '#1F2530'],
    accentText: '#FFFFFF',
    labelColor: '#E2E8F0',
    borderColor: 'rgba(226, 232, 240, 0.45)',
    sheenColor: '#F8FAFC',
    accentGlow: '#CBD5E1',
    chipColors: ['#E2E8F0', '#94A3B8'],
  },
  {
    id: 'gold',
    nameKey: 'cards.gold',
    unlockType: 'fortune',
    requiredFortune: '500000.00',
    gradient: ['#291C07', '#755314', '#2F1F08'],
    accentText: '#FFFBEB',
    labelColor: '#F6D365',
    borderColor: 'rgba(246, 211, 101, 0.56)',
    sheenColor: '#FDE68A',
    accentGlow: '#D4AF37',
    chipColors: ['#FDE68A', '#B45309'],
  },
  {
    id: 'platinum',
    nameKey: 'cards.platinum',
    unlockType: 'fortune',
    requiredFortune: '10000000.00',
    gradient: ['#160E2C', '#3E2278', '#1A1136'],
    accentText: '#FAF5FF',
    labelColor: '#E9D5FF',
    borderColor: 'rgba(216, 180, 254, 0.58)',
    sheenColor: '#F3E8FF',
    accentGlow: '#A855F7',
    chipColors: ['#E9D5FF', '#7E22CE'],
  },
  {
    id: 'diamond',
    nameKey: 'cards.diamond',
    unlockType: 'fortune',
    requiredFortune: '500000000.00',
    gradient: ['#070812', '#1F1744', '#0B172A'],
    accentText: '#FFFFFF',
    labelColor: '#BAE6FD',
    borderColor: 'rgba(186, 230, 253, 0.62)',
    sheenColor: '#E0F2FE',
    accentGlow: '#38BDF8',
    chipColors: ['#E0F2FE', '#818CF8'],
  },
  {
    id: 'obsidian_apex',
    nameKey: 'cards.obsidian_apex',
    unlockType: 'achievement',
    requiredFortune: '0.00',
    requiredAchievementId: 'stock_monopolist',
    gradient: ['#04070D', '#0F223D', '#050A14'],
    accentText: '#F0F9FF',
    labelColor: '#38BDF8',
    borderColor: 'rgba(56, 189, 248, 0.54)',
    sheenColor: '#7DD3FC',
    accentGlow: '#0284C7',
    chipColors: ['#7DD3FC', '#0369A1'],
  },
  {
    id: 'gilded_gavel',
    nameKey: 'cards.gilded_gavel',
    unlockType: 'achievement',
    requiredFortune: '0.00',
    requiredAchievementId: 'auction_master',
    gradient: ['#1B1105', '#54350C', '#1D1206'],
    accentText: '#FFFBEB',
    labelColor: '#FBBF24',
    borderColor: 'rgba(251, 191, 36, 0.55)',
    sheenColor: '#FDE68A',
    accentGlow: '#D97706',
    chipColors: ['#FCD34D', '#92400E'],
  },
  {
    id: 'bullion_noir',
    nameKey: 'cards.bullion_noir',
    unlockType: 'achievement',
    requiredFortune: '0.00',
    requiredAchievementId: 'vault_titan',
    gradient: ['#0A0A0E', '#2A210D', '#0E0D12'],
    accentText: '#FFFBEB',
    labelColor: '#EAB308',
    borderColor: 'rgba(234, 179, 8, 0.58)',
    sheenColor: '#FEF08A',
    accentGlow: '#CA8A04',
    chipColors: ['#FDE047', '#A16207'],
  },
  {
    id: 'crimson_executive',
    nameKey: 'cards.crimson_executive',
    unlockType: 'achievement',
    requiredFortune: '0.00',
    requiredAchievementId: 'crisis_proof',
    gradient: ['#1D060A', '#5E1320', '#21070C'],
    accentText: '#FFF1F2',
    labelColor: '#FDA4AF',
    borderColor: 'rgba(251, 113, 133, 0.56)',
    sheenColor: '#FECDD3',
    accentGlow: '#E11D48',
    chipColors: ['#FECDD3', '#BE123C'],
  },
  {
    id: 'royal_amethyst',
    nameKey: 'cards.royal_amethyst',
    unlockType: 'achievement',
    requiredFortune: '0.00',
    requiredAchievementId: 'holding_architect',
    gradient: ['#140826', '#4E1D8F', '#1B0B36'],
    accentText: '#FAF5FF',
    labelColor: '#DDD6FE',
    borderColor: 'rgba(196, 181, 253, 0.58)',
    sheenColor: '#F5D0FE',
    accentGlow: '#9333EA',
    chipColors: ['#FDE68A', '#7C3AED'],
  },
  {
    id: 'aurora_obsidian',
    nameKey: 'cards.aurora_obsidian',
    unlockType: 'achievement',
    requiredFortune: '0.00',
    requiredAchievementId: 'daily_streak_7',
    gradient: ['#051815', '#0D3B34', '#1E1140'],
    accentText: '#ECFDF5',
    labelColor: '#6EE7B7',
    borderColor: 'rgba(110, 231, 183, 0.56)',
    sheenColor: '#A7F3D0',
    accentGlow: '#10B981',
    chipColors: ['#A7F3D0', '#0F766E'],
  },
];

export function findBankCardSpec(cardId: BankCardId): BankCardSpec {
  return BANK_CARDS.find((c) => c.id === cardId) ?? BANK_CARDS[0]!;
}
