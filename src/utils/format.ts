import { MoneyDecimal, toDecimal, type MoneyString } from '@/engine/money';

const COMPACT_SUFFIXES = [
  { exp: 33, suffix: 'Dc' },
  { exp: 30, suffix: 'No' },
  { exp: 27, suffix: 'Oc' },
  { exp: 24, suffix: 'Sp' },
  { exp: 21, suffix: 'Sx' },
  { exp: 18, suffix: 'Qi' },
  { exp: 15, suffix: 'Qa' },
  { exp: 12, suffix: 'T' },
  { exp: 9, suffix: 'B' },
  { exp: 6, suffix: 'M' },
] as const;

export interface FormatMoneyOptions {
  readonly compact?: boolean;
  readonly showSign?: boolean;
}

const decimalFormatterCache = new Map<string, Intl.NumberFormat>();
const compactThousandsFormatterCache = new Map<string, Intl.NumberFormat>();
const integerFormatterCache = new Map<string, Intl.NumberFormat>();

function getDecimalFormatter(locale: string): Intl.NumberFormat {
  let formatter = decimalFormatterCache.get(locale);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    decimalFormatterCache.set(locale, formatter);
  }
  return formatter;
}

function getCompactThousandsFormatter(locale: string): Intl.NumberFormat {
  let formatter = compactThousandsFormatterCache.get(locale);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, {
      minimumFractionDigits: 0,
      maximumFractionDigits: 1,
    });
    compactThousandsFormatterCache.set(locale, formatter);
  }
  return formatter;
}

function getIntegerFormatter(locale: string): Intl.NumberFormat {
  let formatter = integerFormatterCache.get(locale);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, {
      maximumFractionDigits: 0,
    });
    integerFormatterCache.set(locale, formatter);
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
    return String(safe).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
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
  const fixed = absDecimal.toFixed(2);
  const [intPart = '0', decPart = '00'] = fixed.split('.');
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${grouped}.${decPart}`;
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
  return absDecimal.isInteger() ? absDecimal.toFixed(0) : absDecimal.toFixed(1);
}

export function formatMoney(
  value: MoneyString,
  locale: string = 'en',
  options: FormatMoneyOptions = {},
): string {
  const { compact = true, showSign = false } = options;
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

  if (abs.lessThan(new MoneyDecimal(10).pow(36))) {
    for (const tier of COMPACT_SUFFIXES) {
      const threshold = new MoneyDecimal(10).pow(tier.exp);
      if (abs.greaterThanOrEqualTo(threshold)) {
        const scaled = abs.dividedBy(threshold).toDecimalPlaces(2, MoneyDecimal.ROUND_HALF_EVEN);
        const formattedNum = formatStandardDecimal(scaled, locale);
        return `${prefixSign}$${formattedNum}${tier.suffix}`;
      }
    }
  }

  // Fallback for >= 1e36
  const exponent = abs.e;
  const divisor = new MoneyDecimal(10).pow(exponent);
  const mantissa = abs.dividedBy(divisor).toDecimalPlaces(2, MoneyDecimal.ROUND_HALF_EVEN);
  return `${prefixSign}$${mantissa.toFixed(2)}e+${exponent}`;
}

export function formatDuration(elapsedMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(elapsedMs / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  if (minutes > 0) {
    return `${minutes}m ${seconds}s`;
  }
  return `${seconds}s`;
}
