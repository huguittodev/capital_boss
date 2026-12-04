import { formatDuration, formatMoney } from '@/utils/format';

describe('utils/format', () => {
  it('formats standard and compact money values cleanly', () => {
    expect(formatMoney('50.00', 'en')).toBe('$50.00');
    expect(formatMoney('1250.50', 'en')).toBe('$1,250.50');
    expect(formatMoney('9999.99', 'en', { compact: true })).toBe('$9,999.99');
    expect(formatMoney('180000.00', 'en', { compact: true })).toBe('$180K');
    expect(formatMoney('18500.00', 'en', { compact: true })).toBe('$18.5K');
    expect(formatMoney('180000.00', 'es', { compact: true })).toBe('$180K');
    expect(formatMoney('18500.00', 'es', { compact: true })).toBe('$18,5K');
    expect(formatMoney('999950.00', 'en', { compact: true })).toBe('$1.00M');
    expect(formatMoney('1500000.00', 'en', { compact: true })).toBe('$1.50M');
    expect(formatMoney('4250000000.00', 'en', { compact: true })).toBe('$4.25B');
    expect(formatMoney('9800000000000.00', 'en', { compact: true })).toBe('$9.80T');
    expect(formatMoney('2100000000000000.00', 'en', { compact: true })).toBe('$2.10Qa');
  });

  it('handles huge astronomical balances without overflow', () => {
    const huge = '1000000000000000000000000000000000000.00'; // 1e36
    expect(formatMoney(huge, 'en', { compact: true })).toBe('$1.00e+36');
  });

  it('formats negative and signed positive values', () => {
    expect(formatMoney('-250.00', 'en')).toBe('-$250.00');
    expect(formatMoney('300.00', 'en', { showSign: true })).toBe('+$300.00');
  });

  it('formats durations cleanly', () => {
    expect(formatDuration(45_000)).toBe('45s');
    expect(formatDuration(125_000)).toBe('2m 5s');
    expect(formatDuration(7_500_000)).toBe('2h 5m');
  });
});
