import { toAssetPriceString, toDecimal, toMoneyString, type MoneyString } from '@/engine';
import { formatInteger, formatPercent } from '@/utils/format';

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
  language: string = 'en',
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
    absDeltaMoney: toAssetPriceString(absDec),
    pctText: formatPercent(pct, language, { decimals: 2 }),
    signChar: isUp ? '+' : '-',
    arrowChar: isUp ? '▲' : '▼',
  };
}

export function getHoldingDeltaInfo(
  currentValue: MoneyString,
  costBasis: MoneyString,
  language: string = 'en',
): PriceDeltaInfo {
  const curDec = toDecimal(currentValue);
  const basisDec = toDecimal(costBasis);
  const diffDec = curDec.minus(basisDec);
  const isFlat = diffDec.isZero();
  const isUp = diffDec.greaterThanOrEqualTo(0);
  const absDec = diffDec.abs();
  const pct = basisDec.greaterThan(0)
    ? absDec.dividedBy(basisDec).times(100).toNumber()
    : 0;

  return {
    isUp,
    isFlat,
    absDeltaMoney: toMoneyString(absDec),
    pctText: formatPercent(pct, language, { decimals: 2 }),
    signChar: isUp ? '+' : '-',
    arrowChar: isUp ? '▲' : '▼',
  };
}

export function formatIntegerCount(value: number, language: string): string {
  const locale = language.startsWith('es') ? 'es-ES' : 'en-US';
  return formatInteger(value, locale);
}

/** Formats crypto balance cleanly for UI labels (<=4 decimals, or up to 6 for tiny balances) without touching engine precision. */
export function formatCryptoDisplayQuantity(quantity: string, language?: string): string {
  const dec = toDecimal(quantity);
  if (dec.lessThanOrEqualTo(0)) {
    return '0';
  }
  const decimals = dec.lessThan('0.0001') ? 6 : 4;
  const trimmed = dec.toFixed(decimals).replace(/\.?0+$/, '');
  if (trimmed.length === 0) {
    return '0';
  }
  if (language?.startsWith('es')) {
    return trimmed.replace('.', ',');
  }
  return trimmed;
}
