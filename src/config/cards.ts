import type { MoneyString } from '@/engine/money';
import type { BankCardId } from '@/engine/types';

export interface BankCardSpec {
  readonly id: BankCardId;
  readonly nameKey: string;
  readonly requiredFortune: MoneyString;
  readonly gradient: readonly [string, string];
  readonly accentText: string;
  readonly labelColor: string;
}

export const BANK_CARDS: readonly BankCardSpec[] = [
  {
    id: 'base',
    nameKey: 'cards.base',
    requiredFortune: '0.00',
    gradient: ['#27272A', '#3F3F46'],
    accentText: '#FFFFFF',
    labelColor: '#CBD5E1',
  },
  {
    id: 'silver',
    nameKey: 'cards.silver',
    requiredFortune: '50000.00',
    gradient: ['#475569', '#94A3B8'],
    accentText: '#FFFFFF',
    labelColor: '#E2E8F0',
  },
  {
    id: 'gold',
    nameKey: 'cards.gold',
    requiredFortune: '500000.00',
    gradient: ['#B45309', '#F59E0B'],
    accentText: '#FFFFFF',
    labelColor: '#FEF3C7',
  },
  {
    id: 'platinum',
    nameKey: 'cards.platinum',
    requiredFortune: '10000000.00',
    gradient: ['#1E293B', '#38BDF8'],
    accentText: '#FFFFFF',
    labelColor: '#E0F2FE',
  },
  {
    id: 'diamond',
    nameKey: 'cards.diamond',
    requiredFortune: '500000000.00',
    gradient: ['#0F766E', '#2DD4BF'],
    accentText: '#FFFFFF',
    labelColor: '#CCFBF1',
  },
];

export function findBankCardSpec(cardId: BankCardId): BankCardSpec {
  return BANK_CARDS.find((c) => c.id === cardId) ?? BANK_CARDS[0]!;
}
