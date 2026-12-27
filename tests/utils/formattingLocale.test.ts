import {
  formatAssetPrice,
  formatDecimalNumber,
  formatDuration,
  formatInteger,
  formatMoney,
  formatPercent,
  formatRatePerHour,
} from '@/utils/format';
import {
  formatCryptoDisplayQuantity,
  getHoldingDeltaInfo,
  getPriceDeltaInfo,
} from '@/features/investing/marketFormatters';

describe('Phase 1.6.3.3.1 — Locale-Aware Number, Currency, Percent & Duration Formatting', () => {
  it('formats percentages consistently with dot in EN and comma in ES', () => {
    expect(formatPercent(-2.16, 'en', { decimals: 2 })).toBe('-2.16%');
    expect(formatPercent(-2.16, 'es', { decimals: 2 })).toBe('-2,16%');
    expect(formatPercent(29.69, 'en', { decimals: 2, showSign: true })).toBe('+29.69%');
    expect(formatPercent(29.69, 'es', { decimals: 2, showSign: true })).toBe('+29,69%');
    expect(formatPercent(-0.0001, 'es', { decimals: 2, showSign: true })).toBe('0,00%');
  });

  it('formats hourly dividend rates consistently with 2 decimals and locale separator', () => {
    expect(formatRatePerHour(0.006, 'en', 2)).toBe('0.60%/h');
    expect(formatRatePerHour(0.006, 'es', 2)).toBe('0,60%/h');
    expect(formatRatePerHour(0.0055, 'es', 2)).toBe('0,55%/h');
  });

  it('formats decimal numbers and integers cleanly per locale', () => {
    expect(formatDecimalNumber(8.4, 'en', { minimumFractionDigits: 1, maximumFractionDigits: 1 })).toBe('8.4');
    expect(formatDecimalNumber(8.4, 'es', { minimumFractionDigits: 1, maximumFractionDigits: 1 })).toBe('8,4');
    expect(formatInteger(1250000, 'en')).toBe('1,250,000');
    expect(formatInteger(1250000, 'es')).toBe('1.250.000');
  });

  it('formats asset prices, large currency values, and >= 1e36 scientific fallback per locale', () => {
    expect(formatAssetPrice('24.47', 'en')).toBe('$24.47');
    expect(formatAssetPrice('24.47', 'es')).toBe('$24,47');
    expect(formatAssetPrice('0.000421', 'es')).toBe('$0,000421');
    expect(formatMoney('1250000.00', 'en')).toBe('$1.25M');
    expect(formatMoney('1250000.00', 'es')).toBe('$1,25M');
    expect(formatMoney('1.2e+36', 'en')).toBe('$1.20e+36');
    expect(formatMoney('1.2e+36', 'es')).toBe('$1,20e+36');
  });

  it('formats market delta info and crypto quantity cleanly per locale', () => {
    const enDelta = getPriceDeltaInfo('97.84', '100.00', 'en');
    const esDelta = getPriceDeltaInfo('97.84', '100.00', 'es');
    expect(enDelta.pctText).toBe('2.16%');
    expect(esDelta.pctText).toBe('2,16%');

    const esHolding = getHoldingDeltaInfo('1296.90', '1000.00', 'es');
    expect(esHolding.pctText).toBe('29,69%');

    expect(formatCryptoDisplayQuantity('1.23456', 'es')).toBe('1,2346');
    expect(formatCryptoDisplayQuantity('1.23456', 'en')).toBe('1.2346');
  });

  it('formats durations cleanly in EN and ES', () => {
    expect(formatDuration(3_600_000 + 25 * 60_000, 'en')).toBe('1h 25m');
    expect(formatDuration(3_600_000 + 25 * 60_000, 'es')).toBe('1 h 25 min');
    expect(formatDuration(86_400_000 * 2 + 3 * 3_600_000, 'es')).toBe('2 d 3 h');
    expect(formatDuration(45_000, 'es')).toBe('45 s');
  });
});
