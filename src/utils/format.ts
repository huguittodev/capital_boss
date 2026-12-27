import { MoneyDecimal, toDecimal, type MoneyString } from '@/engine/money';

const COMPACT_SUFFIXES = [
  { exp: 33, suffix: 'Dc', threshold: new MoneyDecimal(10).pow(33) },
  { exp: 30, suffix: 'No', threshold: new MoneyDecimal(10).pow(30) },
  { exp: 27, suffix: 'Oc', threshold: new MoneyDecimal(10).pow(27) },
  { exp: 24, suffix: 'Sp', threshold: new MoneyDecimal(10).pow(24) },
  { exp: 21, suffix: 'Sx', threshold: new MoneyDecimal(10).pow(21) },
  { exp: 18, suffix: 'Qi', threshold: new MoneyDecimal(10).pow(18) },
  { exp: 15, suffix: 'Qa', threshold: new MoneyDecimal(10).pow(15) },
  { exp: 12, suffix: 'T', threshold: new MoneyDecimal(10).pow(12) },
  { exp: 9, suffix: 'B', threshold: new MoneyDecimal(10).pow(9) },
  { exp: 6, suffix: 'M', threshold: new MoneyDecimal(10).pow(6) },
] as const;

const DECIMAL_THRESHOLD_1E36 = new MoneyDecimal(10).pow(36);

const FAST_COMPACT_THRESHOLDS = [
  { threshold: 1e12, suffix: 'T' },
  { threshold: 1e9, suffix: 'B' },
  { threshold: 1e6, suffix: 'M' },
] as const;

export interface FormatMoneyOptions {
  readonly compact?: boolean;
  readonly showSign?: boolean;
}

const decimalFormatterCache = new Map<string, Intl.NumberFormat>();
const compactThousandsFormatterCache = new Map<string, Intl.NumberFormat>();
const integerFormatterCache = new Map<string, Intl.NumberFormat>();
const customDecimalFormatterCache = new Map<string, Intl.NumberFormat>();

function resolveLocaleTag(locale: string): string {
  return locale.startsWith('es') ? 'es-ES' : locale.startsWith('en') ? 'en-US' : locale;
}

function getDecimalFormatter(locale: string): Intl.NumberFormat {
  const tag = resolveLocaleTag(locale);
  let formatter = decimalFormatterCache.get(tag);
  if (!formatter) {
    formatter = new Intl.NumberFormat(tag, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    decimalFormatterCache.set(tag, formatter);
  }
  return formatter;
}

function getCompactThousandsFormatter(locale: string): Intl.NumberFormat {
  const tag = resolveLocaleTag(locale);
  let formatter = compactThousandsFormatterCache.get(tag);
  if (!formatter) {
    formatter = new Intl.NumberFormat(tag, {
      minimumFractionDigits: 0,
      maximumFractionDigits: 1,
    });
    compactThousandsFormatterCache.set(tag, formatter);
  }
  return formatter;
}

function getIntegerFormatter(locale: string): Intl.NumberFormat {
  const tag = resolveLocaleTag(locale);
  let formatter = integerFormatterCache.get(tag);
  if (!formatter) {
    formatter = new Intl.NumberFormat(tag, {
      maximumFractionDigits: 0,
    });
    integerFormatterCache.set(tag, formatter);
  }
  return formatter;
}

function getCustomDecimalFormatter(
  locale: string,
  minDecimals: number,
  maxDecimals: number,
  useGrouping: boolean,
): Intl.NumberFormat {
  const tag = resolveLocaleTag(locale);
  const key = `${tag}|${minDecimals}|${maxDecimals}|${useGrouping ? 1 : 0}`;
  let formatter = customDecimalFormatterCache.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(tag, {
      minimumFractionDigits: minDecimals,
      maximumFractionDigits: maxDecimals,
      useGrouping,
    });
    customDecimalFormatterCache.set(key, formatter);
  }
  return formatter;
}

export function warmFormatters(): void {
  for (const locale of ['en', 'es', 'en-US', 'es-ES']) {
    try {
      getDecimalFormatter(locale);
      getCompactThousandsFormatter(locale);
      getIntegerFormatter(locale);
    } catch {
      // Ignore unsupported locales.
    }
  }
}

export function formatInteger(value: number, locale: string = 'en'): string {
  const safe = Math.round(Number.isFinite(value) ? value : 0);
  try {
    return getIntegerFormatter(locale).format(safe);
  } catch {
    const sep = locale.startsWith('es') ? '.' : ',';
    return String(safe).replace(/\B(?=(\d{3})+(?!\d))/g, sep);
  }
}

export interface FormatDecimalOptions {
  readonly minimumFractionDigits?: number;
  readonly maximumFractionDigits?: number;
  readonly useGrouping?: boolean;
}

/**
 * Formats a finite numeric value using locale-appropriate decimal and thousands separators.
 */
export function formatDecimalNumber(
  value: number,
  locale: string = 'en',
  options: FormatDecimalOptions = {},
): string {
  const safe = Number.isFinite(value) ? value : 0;
  const maxDecimals = Math.max(0, Math.min(8, options.maximumFractionDigits ?? 2));
  const minDecimals = Math.max(0, Math.min(maxDecimals, options.minimumFractionDigits ?? maxDecimals));
  const useGrouping = options.useGrouping ?? true;
  try {
    return getCustomDecimalFormatter(locale, minDecimals, maxDecimals, useGrouping).format(safe);
  } catch {
    const isEs = locale.startsWith('es');
    const fixed = safe.toFixed(maxDecimals);
    const [intPart = '0', decPart] = fixed.split('.');
    const grouped = useGrouping
      ? intPart.replace(/\B(?=(\d{3})+(?!\d))/g, isEs ? '.' : ',')
      : intPart;
    return decPart !== undefined && maxDecimals > 0
      ? `${grouped}${isEs ? ',' : '.'}${decPart}`
      : grouped;
  }
}

export interface FormatPercentOptions {
  readonly decimals?: number;
  readonly showSign?: boolean;
  readonly spaceBeforePercent?: boolean;
}

/**
 * Formats a percentage value (already multiplied by 100, e.g. -2.16 -> "-2.16%" / "-2,16%").
 */
export function formatPercent(
  pctValue: number,
  locale: string = 'en',
  options: FormatPercentOptions = {},
): string {
  const { decimals = 2, showSign = false, spaceBeforePercent = false } = options;
  const safe = Number.isFinite(pctValue) ? pctValue : 0;
  const threshold = Math.pow(10, -decimals) / 2;
  const isZero = Math.abs(safe) < threshold;
  const normalized = isZero ? 0 : safe;
  const sign = normalized < 0 ? '-' : showSign && normalized > 0 ? '+' : '';
  const numText = formatDecimalNumber(Math.abs(normalized), locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
    useGrouping: true,
  });
  return `${sign}${numText}${spaceBeforePercent ? ' ' : ''}%`;
}

/**
 * Formats an hourly dividend or yield rate fraction (e.g. 0.0055 -> "0.55%/hr" or "0,55%/h").
 */
export function formatRatePerHour(
  hourlyRateFraction: number,
  locale: string = 'en',
  decimals: number = 2,
): string {
  const pct = (Number.isFinite(hourlyRateFraction) ? hourlyRateFraction : 0) * 100;
  const suffix = locale.startsWith('es') ? '/h' : '/h';
  return `${formatPercent(pct, locale, { decimals })}${suffix}`;
}

function formatStandardDecimal(absDecimal: InstanceType<typeof MoneyDecimal>, locale: string): string {
  const numeric = absDecimal.toNumber();
  if (Number.isFinite(numeric)) {
    try {
      return getDecimalFormatter(locale).format(numeric);
    } catch {
      // Fall through to deterministic manual grouping if Intl locale fails.
    }
  }
  const isEs = locale.startsWith('es');
  const fixed = absDecimal.toFixed(2);
  const [intPart = '0', decPart = '00'] = fixed.split('.');
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, isEs ? '.' : ',');
  return `${grouped}${isEs ? ',' : '.'}${decPart}`;
}

function formatCompactThousands(absDecimal: InstanceType<typeof MoneyDecimal>, locale: string): string {
  const numeric = absDecimal.toNumber();
  if (Number.isFinite(numeric)) {
    try {
      return getCompactThousandsFormatter(locale).format(numeric);
    } catch {
      // Fall through to deterministic manual formatting if Intl locale fails.
    }
  }
  const isEs = locale.startsWith('es');
  const raw = absDecimal.isInteger() ? absDecimal.toFixed(0) : absDecimal.toFixed(1);
  return isEs ? raw.replace('.', ',') : raw;
}

function formatNumericWithLocale(
  num: number,
  decimals: 2 | 1,
  locale: string,
): string {
  try {
    return decimals === 2
      ? getDecimalFormatter(locale).format(num)
      : getCompactThousandsFormatter(locale).format(num);
  } catch {
    const isEs = locale.startsWith('es');
    const raw = num.toFixed(decimals);
    return isEs ? raw.replace('.', ',') : raw;
  }
}

export function formatMoney(
  value: MoneyString,
  locale: string = 'en',
  options: FormatMoneyOptions = {},
): string {
  const { compact = true, showSign = false } = options;

  // Fast JS-number path for everyday values (< 1e14) avoids 40-digit Decimal allocations per UI cell.
  if (value.length <= 17) {
    const numeric = Number(value);
    if (Number.isFinite(numeric) && Math.abs(numeric) < 1e14) {
      const isZero = numeric === 0;
      const isNeg = numeric < 0;
      const absNum = Math.abs(numeric);
      const prefixSign = isNeg ? '-' : showSign && !isZero ? '+' : '';

      if (!compact || absNum < 10_000) {
        return `${prefixSign}$${formatNumericWithLocale(absNum, 2, locale)}`;
      }
      if (absNum < 1_000_000) {
        const roundedK = Math.round((absNum / 1_000) * 10) / 10;
        if (roundedK >= 1_000) {
          const roundedM = Math.round((absNum / 1_000_000) * 100) / 100;
          return `${prefixSign}$${formatNumericWithLocale(roundedM, 2, locale)}M`;
        }
        return `${prefixSign}$${formatNumericWithLocale(roundedK, 1, locale)}K`;
      }
      for (let i = 0; i < FAST_COMPACT_THRESHOLDS.length; i += 1) {
        const tier = FAST_COMPACT_THRESHOLDS[i]!;
        if (absNum >= tier.threshold) {
          const scaled = Math.round((absNum / tier.threshold) * 100) / 100;
          return `${prefixSign}$${formatNumericWithLocale(scaled, 2, locale)}${tier.suffix}`;
        }
      }
    }
  }

  const decimal = toDecimal(value);
  const isNeg = decimal.isNegative() && !decimal.isZero();
  const abs = decimal.abs();

  const prefixSign = isNeg ? '-' : showSign && !decimal.isZero() ? '+' : '';

  if (!compact || abs.lessThan(10_000)) {
    return `${prefixSign}$${formatStandardDecimal(abs, locale)}`;
  }

  if (abs.lessThan(1_000_000)) {
    const scaledK = abs.dividedBy(1_000).toDecimalPlaces(1, MoneyDecimal.ROUND_HALF_EVEN);
    if (scaledK.greaterThanOrEqualTo(1_000)) {
      const scaledM = abs.dividedBy(1_000_000).toDecimalPlaces(2, MoneyDecimal.ROUND_HALF_EVEN);
      return `${prefixSign}$${formatStandardDecimal(scaledM, locale)}M`;
    }
    return `${prefixSign}$${formatCompactThousands(scaledK, locale)}K`;
  }

  if (abs.lessThan(DECIMAL_THRESHOLD_1E36)) {
    for (const tier of COMPACT_SUFFIXES) {
      if (abs.greaterThanOrEqualTo(tier.threshold)) {
        const scaled = abs.dividedBy(tier.threshold).toDecimalPlaces(2, MoneyDecimal.ROUND_HALF_EVEN);
        const formattedNum = formatStandardDecimal(scaled, locale);
        return `${prefixSign}$${formattedNum}${tier.suffix}`;
      }
    }
  }

  // Fallback for >= 1e36
  const exponent = abs.e;
  const divisor = new MoneyDecimal(10).pow(exponent);
  const mantissa = abs.dividedBy(divisor).toDecimalPlaces(2, MoneyDecimal.ROUND_HALF_EVEN);
  const mantissaText = locale.startsWith('es')
    ? mantissa.toFixed(2).replace('.', ',')
    : mantissa.toFixed(2);
  return `${prefixSign}$${mantissaText}e+${exponent}`;
}

/**
 * Formats a financial asset unit price (stock or crypto) without hiding sub-cent movements:
 * - >= 10: 2 decimals (e.g. $42,000.00)
 * - [1, 10): 2-4 decimals trimmed (e.g. $2.45 or $2.4512)
 * - < 1: 4-6 decimals trimmed (e.g. $0.1400 or $0.142318), never displays a positive price as $0.00.
 */
export function formatAssetPrice(value: MoneyString, locale: string = 'en'): string {
  const decimal = toDecimal(value);
  const isNeg = decimal.isNegative() && !decimal.isZero();
  const abs = decimal.abs();
  const sign = isNeg ? '-' : '';

  if (abs.isZero()) {
    return formatMoney('0.00', locale, { compact: false });
  }
  if (abs.greaterThanOrEqualTo(10)) {
    return `${sign}$${formatStandardDecimal(abs, locale)}`;
  }

  const maxDecimals = abs.lessThan(1) ? 6 : 4;
  const minDecimals = abs.lessThan(1) ? 4 : 2;
  const rounded = abs.toDecimalPlaces(maxDecimals, MoneyDecimal.ROUND_HALF_EVEN);
  if (rounded.isZero()) {
    const tiny = abs.toDecimalPlaces(6, MoneyDecimal.ROUND_UP);
    const tinyStr = tiny.toFixed(6);
    const isEs = locale.startsWith('es');
    return `${sign}$${isEs ? tinyStr.replace('.', ',') : tinyStr}`;
  }

  let text = rounded.toFixed(maxDecimals);
  const dotIdx = text.indexOf('.');
  if (dotIdx !== -1) {
    let end = text.length;
    const minEnd = dotIdx + 1 + minDecimals;
    while (end > minEnd && text.charCodeAt(end - 1) === 48) {
      end -= 1;
    }
    text = text.slice(0, end);
  }
  const isEs = locale.startsWith('es');
  return `${sign}$${isEs ? text.replace('.', ',') : text}`;
}

export interface FormattedRealEstateRentRange {
  readonly minText: string;
  readonly maxText: string;
  readonly rangeText: string;
}

function formatCompactMoneyWithMode(
  value: MoneyString,
  locale: string,
  roundingMode: typeof MoneyDecimal.ROUND_DOWN | typeof MoneyDecimal.ROUND_UP,
): string {
  const abs = toDecimal(value).abs();
  if (abs.lessThan(10_000)) {
    const rounded = abs.toDecimalPlaces(2, roundingMode);
    return `$${formatStandardDecimal(rounded, locale)}`;
  }
  if (abs.lessThan(1_000_000)) {
    const scaledK = abs.dividedBy(1_000).toDecimalPlaces(1, roundingMode);
    if (scaledK.greaterThanOrEqualTo(1_000)) {
      const scaledM = abs.dividedBy(1_000_000).toDecimalPlaces(2, roundingMode);
      return `$${formatStandardDecimal(scaledM, locale)}M`;
    }
    return `$${formatCompactThousands(scaledK, locale)}K`;
  }
  if (abs.lessThan(DECIMAL_THRESHOLD_1E36)) {
    for (const tier of COMPACT_SUFFIXES) {
      if (abs.greaterThanOrEqualTo(tier.threshold)) {
        const scaled = abs.dividedBy(tier.threshold).toDecimalPlaces(2, roundingMode);
        return `$${formatStandardDecimal(scaled, locale)}${tier.suffix}`;
      }
    }
  }
  return formatMoney(value, locale, { compact: true });
}

/**
 * Formats a pre-purchase real estate rental range using outward rounding
 * (floor for min, ceil for max) so a realized rent inside [min, max] never
 * appears visually outside the displayed interval.
 */
export function formatRealEstateRentRange(
  minRent: MoneyString,
  maxRent: MoneyString,
  locale: string = 'en',
): FormattedRealEstateRentRange {
  const minText = formatCompactMoneyWithMode(minRent, locale, MoneyDecimal.ROUND_DOWN);
  const maxText = formatCompactMoneyWithMode(maxRent, locale, MoneyDecimal.ROUND_UP);
  return {
    minText,
    maxText,
    rangeText: `${minText}–${maxText}`,
  };
}

/**
 * Locale-aware property acquisition price formatter without stray spaces after `$` (fixes RE-007).
 */
export function formatPropertyListPrice(price: MoneyString, locale: string = 'en'): string {
  const dec = toDecimal(price);
  if (dec.isFinite() && dec.greaterThanOrEqualTo(0) && dec.lessThan(1_000_000)) {
    if (dec.isInteger()) {
      return `$${formatInteger(dec.toNumber(), locale)}`;
    }
    return `$${formatStandardDecimal(dec, locale)}`;
  }
  return formatMoney(price, locale, { compact: true });
}

export function formatDuration(elapsedMs: number, locale: string = 'en'): string {
  const totalSeconds = Math.max(0, Math.floor(elapsedMs / 1000));
  const days = Math.floor(totalSeconds / 86_400);
  const hours = Math.floor((totalSeconds % 86_400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const isEs = locale.startsWith('es');

  if (days > 0) {
    return hours > 0
      ? isEs
        ? `${days} d ${hours} h`
        : `${days}d ${hours}h`
      : isEs
        ? `${days} d`
        : `${days}d`;
  }
  if (hours > 0) {
    return isEs ? `${hours} h ${minutes} min` : `${hours}h ${minutes}m`;
  }
  if (minutes > 0) {
    return isEs ? `${minutes} min ${seconds} s` : `${minutes}m ${seconds}s`;
  }
  return isEs ? `${seconds} s` : `${seconds}s`;
}
