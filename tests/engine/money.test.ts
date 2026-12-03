import {
  ZERO_MONEY,
  addMoney,
  divMoney,
  fromNumber,
  fromString,
  gtMoney,
  gteMoney,
  isNegative,
  maxMoney,
  mulMoney,
  subMoney,
  toDecimal,
  toMoneyString,
} from '@/engine/money';

describe('engine/money', () => {
  it('avoids IEEE-754 floating-point drift on decimal addition', () => {
    expect(addMoney('0.10', '0.20')).toBe('0.30');
    expect(subMoney('1.00', '0.90')).toBe('0.10');
  });

  it('supports arbitrarily large tycoon balances without precision loss or scientific notation', () => {
    const a = '1000000000000000000000000000000000000.00'; // 1e36
    const b = '2500000000000000000000000000000000000.55'; // 2.5e36 + 0.55
    expect(addMoney(a, b)).toBe('3500000000000000000000000000000000000.55');

    const huge = '99999999999999999999999999999999999999.00';
    expect(mulMoney(huge, 2)).toBe('199999999999999999999999999999999999998.00');
  });

  it('applies banker rounding (HALF_EVEN) cleanly', () => {
    expect(toMoneyString(toDecimal('10.005'))).toBe('10.00');
    expect(toMoneyString(toDecimal('10.015'))).toBe('10.02');
    expect(divMoney('100.00', 3)).toBe('33.33');
  });

  it('compares and validates canonical MoneyString operations', () => {
    expect(fromString('42.5')).toBe('42.50');
    expect(fromNumber(1000)).toBe('1000.00');
    expect(maxMoney('12.50', '99.99')).toBe('99.99');
    expect(gteMoney('50.00', '50.00')).toBe(true);
    expect(gtMoney('50.01', '50.00')).toBe(true);
    expect(isNegative(ZERO_MONEY)).toBe(false);
    expect(isNegative('-0.01')).toBe(true);
  });

  it('throws on division by zero or non-finite inputs', () => {
    expect(() => divMoney('10.00', 0)).toThrow(RangeError);
    expect(() => fromNumber(Number.NaN)).toThrow(RangeError);
    expect(() => fromNumber(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });
});
