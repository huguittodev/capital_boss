import { Decimal } from 'decimal.js';

/**
 * Dedicated arbitrary-precision decimal constructor for Capital Boss.
 * Uses 40 significant digits and banker's rounding (ROUND_HALF_EVEN) so
 * monetary calculations remain exact across arbitrarily large tycoon balances.
 */
export const MoneyDecimal = Decimal.clone({
  precision: 40,
  rounding: Decimal.ROUND_HALF_EVEN,
  toExpPos: 1e9,
  toExpNeg: -1e9,
});

/** Canonical serialized decimal string representation stored in game state and SQLite. */
export type MoneyString = string;

export const ZERO_MONEY: MoneyString = '0.00';

const DISPLAY_DECIMALS = 2;
export const ASSET_PRICE_DECIMALS = 6;

export function toDecimal(value: MoneyString | number | Decimal): Decimal {
  if (value instanceof MoneyDecimal) {
    return value;
  }
  if (typeof value === 'number' && !Number.isFinite(value)) {
    throw new RangeError(`Invalid non-finite numeric money value: ${String(value)}`);
  }
  const parsed = new MoneyDecimal(value);
  if (!parsed.isFinite()) {
    throw new RangeError(`Invalid non-finite money value: ${String(value)}`);
  }
  return parsed;
}

export function fromString(value: string): MoneyString {
  return toMoneyString(toDecimal(value));
}

export function fromNumber(value: number): MoneyString {
  return toMoneyString(toDecimal(value));
}

export function toMoneyString(value: Decimal, decimals: number = DISPLAY_DECIMALS): MoneyString {
  if (!value.isFinite()) {
    throw new RangeError('Cannot serialize non-finite Decimal to MoneyString');
  }
  const rounded = value.toDecimalPlaces(decimals, Decimal.ROUND_HALF_EVEN);
  return rounded.isZero() ? (0).toFixed(decimals) : rounded.toFixed(decimals);
}

/**
 * Serializes a financial asset unit price using banker's rounding (ROUND_HALF_EVEN)
 * up to `maxDecimals` (default 6dp), trimming trailing zeros while keeping at least 2dp.
 * Cash balances, fees, dividends, P&L, and vault commodities continue using `toMoneyString` (2dp).
 */
export function toAssetPriceString(
  value: Decimal,
  maxDecimals: number = ASSET_PRICE_DECIMALS,
): MoneyString {
  if (!value.isFinite()) {
    throw new RangeError('Cannot serialize non-finite Decimal to asset price string');
  }
  const rounded = value.toDecimalPlaces(maxDecimals, Decimal.ROUND_HALF_EVEN);
  if (rounded.isZero()) {
    return (0).toFixed(DISPLAY_DECIMALS);
  }
  const fixed = rounded.toFixed(maxDecimals);
  if (maxDecimals <= DISPLAY_DECIMALS) {
    return fixed;
  }
  const dotIdx = fixed.indexOf('.');
  if (dotIdx === -1) {
    return `${fixed}.00`;
  }
  let end = fixed.length;
  const minEnd = dotIdx + 1 + DISPLAY_DECIMALS;
  while (end > minEnd && fixed.charCodeAt(end - 1) === 48) {
    end -= 1;
  }
  return fixed.slice(0, end);
}

export function addMoney(a: MoneyString, b: MoneyString): MoneyString {
  return toMoneyString(toDecimal(a).plus(toDecimal(b)));
}

export function subMoney(a: MoneyString, b: MoneyString): MoneyString {
  return toMoneyString(toDecimal(a).minus(toDecimal(b)));
}

export function mulMoney(a: MoneyString, factor: string | number): MoneyString {
  return toMoneyString(toDecimal(a).times(toDecimal(factor)));
}

export function divMoney(a: MoneyString, divisor: string | number): MoneyString {
  const d = toDecimal(divisor);
  if (d.isZero()) {
    throw new RangeError('Division by zero in divMoney');
  }
  return toMoneyString(toDecimal(a).dividedBy(d));
}

export function maxMoney(a: MoneyString, b: MoneyString): MoneyString {
  const da = toDecimal(a);
  const db = toDecimal(b);
  return toMoneyString(da.greaterThanOrEqualTo(db) ? da : db);
}

export function minMoney(a: MoneyString, b: MoneyString): MoneyString {
  const da = toDecimal(a);
  const db = toDecimal(b);
  return toMoneyString(da.lessThanOrEqualTo(db) ? da : db);
}

export function isNegative(value: MoneyString): boolean {
  return toDecimal(value).isNegative() && !toDecimal(value).isZero();
}

export function gteMoney(a: MoneyString, b: MoneyString): boolean {
  return toDecimal(a).greaterThanOrEqualTo(toDecimal(b));
}

export function gtMoney(a: MoneyString, b: MoneyString): boolean {
  return toDecimal(a).greaterThan(toDecimal(b));
}
