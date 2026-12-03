import { toDecimal, toMoneyString, type MoneyString } from '@/engine';

export interface PriceDeltaInfo {
  readonly isUp: boolean;
  readonly isFlat: boolean;
  readonly absDeltaMoney: MoneyString;
  readonly pctText: string;
  readonly signChar: '+' | '-';
  readonly arrowChar: '▲' | '▼';
}

export function getPriceDeltaInfo(
  currentPrice: MoneyString,
  previousPrice: MoneyString,
): PriceDeltaInfo {
  const curDec = toDecimal(currentPrice);
  const prevDec = toDecimal(previousPrice);
  const diffDec = curDec.minus(prevDec);
  const isFlat = diffDec.isZero();
  const isUp = diffDec.greaterThanOrEqualTo(0);
  const absDec = diffDec.abs();
  const pct = prevDec.greaterThan(0)
    ? absDec.dividedBy(prevDec).times(100).toNumber()
    : 0;

  return {
    isUp,
    isFlat,
    absDeltaMoney: toMoneyString(absDec),
    pctText: `${pct.toFixed(2)} %`,
    signChar: isUp ? '+' : '-',
    arrowChar: isUp ? '▲' : '▼',
  };
}

export function getHoldingDeltaInfo(
  currentValue: MoneyString,
  costBasis: MoneyString,
): PriceDeltaInfo {
  return getPriceDeltaInfo(currentValue, costBasis);
}

export function formatIntegerCount(value: number, language: string): string {
  const locale = language.startsWith('es') ? 'es-ES' : 'en-US';
  return value.toLocaleString(locale);
}
