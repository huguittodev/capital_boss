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
    gradient: ['#141418', '#1E1E24'],
    accentText: '#FAFAFA',
    labelColor: '#A1A1AA',
  },
  {
    id: 'silver',
    nameKey: 'cards.silver',
    requiredFortune: '50000.00',
    gradient: ['#1D2129', '#323846'],
    accentText: '#FAFAFA',
    labelColor: '#CBD5E1',
  },
  {
    id: 'gold',
    nameKey: 'cards.gold',
    requiredFortune: '500000.00',
    gradient: ['#261F10', '#4A3916'],
    accentText: '#FEF3C7',
    labelColor: '#D4AF37',
  },
  {
    id: 'platinum',
    nameKey: 'cards.platinum',
    requiredFortune: '10000000.00',
    gradient: ['#1A1230', '#311B5C'],
    accentText: '#FAFAFA',
    labelColor: '#D8B4FE',
  },
  {
    id: 'diamond',
    nameKey: 'cards.diamond',
    requiredFortune: '500000000.00',
    gradient: ['#0B0B10', '#23163D'],
    accentText: '#FAFAFA',
    labelColor: '#BF7AFB',
  },
];

export function findBankCardSpec(cardId: BankCardId): BankCardSpec {
  return BANK_CARDS.find((c) => c.id === cardId) ?? BANK_CARDS[0]!;
}
