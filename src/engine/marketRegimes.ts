import { ECONOMY_CONFIG } from '@/config/economy';
import { VAULT_COMMODITY_CATALOG } from '@/config/livingEconomy';
import {
  CRYPTO_CATALOG,
  FINANCIAL_MARKET_CONFIG,
  MARKET_REGIME_ORDER,
  MARKET_SECTOR_ORDER,
  STOCK_CATALOG,
  type CryptoSpec,
  type MarketProfileParams,
  type StockSpec,
} from '@/config/markets';

import {
  ASSET_PRICE_DECIMALS,
  MoneyDecimal,
  toAssetPriceString,
  toDecimal,
  toMoneyString,
  type MoneyString,
} from './money';
import { nextFloat, type SeededRngState } from './prng';
import { getDomainRng, withDomainRng } from './txHelpers';
import type {
  EconomicCyclePhase,
  FinancialMarketEvent,
  FinancialMarketEventCategory,
  GameState,
  MarketAssetPriceState,
  MarketAssetProfileId,
  MarketAssetRuntimeState,
  MarketEvent,
  MarketOhlcCandle,
  MarketRegimeId,
  MarketSectorId,
  MarketState,
  TimestampMs,
  VaultAssetId,
} from './types';

const ONE_DEC = toDecimal(1);
const TWO_DEC = toDecimal(2);
const COMMODITY_REVERSION_DEC = toDecimal('0.07');
const CENT_FLOOR_DEC = toDecimal('0.01');
const INITIAL_HISTORY_POINTS = 120;
const MAX_NORMAL_CLAMP = 4;
const TWO_PI = Math.PI * 2;
const SUBTICKS_PER_MINUTE = FINANCIAL_MARKET_CONFIG.SUBTICKS_PER_MINUTE;
const SQRT_SUBTICKS = Math.sqrt(SUBTICKS_PER_MINUTE);
const CANDLE_MS = FINANCIAL_MARKET_CONFIG.CANDLE_15M_INTERVAL_MS;
const MAX_HISTORY_15S = ECONOMY_CONFIG.MARKET_HISTORY_LENGTH;
const MAX_HISTORY_1M = FINANCIAL_MARKET_CONFIG.HISTORY_1M_LENGTH;
const MAX_CANDLES_15M = FINANCIAL_MARKET_CONFIG.CANDLES_15M_LENGTH;

const VALID_REGIMES = new Set<string>(MARKET_REGIME_ORDER);
const VALID_SECTORS = new Set<string>(MARKET_SECTOR_ORDER);
const VALID_EVENT_CATEGORIES = new Set<string>([
  'strong_growth',
  'increased_volatility',
  'market_correction',
  'severe_decline',
  'sector_slowdown',
  'stabilization_signal',
  'speculative_enthusiasm',
  'economic_expansion',
]);

const VALID_FINANCIAL_ASSET_IDS = new Set<string>([
  ...STOCK_CATALOG.map((s) => s.id),
  ...CRYPTO_CATALOG.map((c) => c.id),
]);

interface PrecomputedCommoditySpec {
  readonly id: VaultAssetId;
  readonly fairPrice: MoneyString;
  readonly fairDec: InstanceType<typeof MoneyDecimal>;
  readonly minBound: InstanceType<typeof MoneyDecimal>;
  readonly maxBound: InstanceType<typeof MoneyDecimal>;
  readonly volFactorDec: InstanceType<typeof MoneyDecimal>;
  readonly cycleDriftDec: Readonly<Record<EconomicCyclePhase, InstanceType<typeof MoneyDecimal>>>;
}

interface PrecomputedRegimeAssetSpec {
  readonly id: string;
  readonly kind: 'stock' | 'crypto';
  readonly displaySymbol: string;
  readonly fairPrice: MoneyString;
  readonly fairDec: InstanceType<typeof MoneyDecimal>;
  readonly fairNum: number;
  readonly baseVolatility: number;
  readonly profile: MarketAssetProfileId;
  readonly profileParams: MarketProfileParams;
  readonly sector: MarketSectorId;
  readonly safetyMinDec: InstanceType<typeof MoneyDecimal>;
  readonly safetyMaxDec: InstanceType<typeof MoneyDecimal>;
  readonly safetyMinNum: number;
  readonly safetyMaxNum: number;
  readonly refMinDec: InstanceType<typeof MoneyDecimal>;
  readonly refMaxDec: InstanceType<typeof MoneyDecimal>;
  readonly refMinNum: number;
  readonly refMaxNum: number;
}

const PRECOMPUTED_COMMODITY_SPECS: readonly PrecomputedCommoditySpec[] =
  VAULT_COMMODITY_CATALOG.map((spec) => {
    const fairDec = toDecimal(spec.fairPrice);
    return {
      id: spec.id,
      fairPrice: spec.fairPrice,
      fairDec,
      minBound: MoneyDecimal.max(fairDec.times(toDecimal(spec.minFactor)), CENT_FLOOR_DEC),
      maxBound: fairDec.times(toDecimal(spec.maxFactor)),
      volFactorDec: toDecimal(spec.volatility * 0.42),
      cycleDriftDec: {
        recovery: toDecimal(spec.cycleDrift.recovery),
        expansion: toDecimal(spec.cycleDrift.expansion),
        peak: toDecimal(spec.cycleDrift.peak),
        contraction: toDecimal(spec.cycleDrift.contraction),
      },
    };
  });

function buildRegimeAssetSpec(
  spec: StockSpec | CryptoSpec,
  kind: 'stock' | 'crypto',
): PrecomputedRegimeAssetSpec {
  const fairDec = toDecimal(spec.fairPrice);
  const { SAFETY_BOUNDS, PROFILE_PARAMS } = FINANCIAL_MARKET_CONFIG;
  const safetyMinDec = MoneyDecimal.max(
    fairDec.times(toDecimal(SAFETY_BOUNDS.MIN_PRICE_RATIO)),
    toDecimal(SAFETY_BOUNDS.MIN_ABSOLUTE_PRICE),
  );
  const safetyMaxDec = fairDec.times(toDecimal(SAFETY_BOUNDS.MAX_PRICE_RATIO));
  const refMinDec = MoneyDecimal.max(
    fairDec.times(toDecimal(SAFETY_BOUNDS.REF_MIN_RATIO)),
    toDecimal(SAFETY_BOUNDS.MIN_ABSOLUTE_PRICE),
  );
  const refMaxDec = fairDec.times(toDecimal(SAFETY_BOUNDS.REF_MAX_RATIO));
  return {
    id: spec.id,
    kind,
    displaySymbol: kind === 'stock' ? (spec as StockSpec).ticker : (spec as CryptoSpec).symbol,
    fairPrice: spec.fairPrice,
    fairDec,
    fairNum: fairDec.toNumber(),
    baseVolatility: spec.volatility,
    profile: spec.profile,
    profileParams: PROFILE_PARAMS[spec.profile],
    sector: spec.sector,
    safetyMinDec,
    safetyMaxDec,
    safetyMinNum: safetyMinDec.toNumber(),
    safetyMaxNum: safetyMaxDec.toNumber(),
    refMinDec,
    refMaxDec,
    refMinNum: refMinDec.toNumber(),
    refMaxNum: refMaxDec.toNumber(),
  };
}

const PRECOMPUTED_STOCK_SPECS: readonly PrecomputedRegimeAssetSpec[] = STOCK_CATALOG.map((spec) =>
  buildRegimeAssetSpec(spec, 'stock'),
);

const PRECOMPUTED_CRYPTO_SPECS: readonly PrecomputedRegimeAssetSpec[] = CRYPTO_CATALOG.map((spec) =>
  buildRegimeAssetSpec(spec, 'crypto'),
);

function hashString32(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

function mixSeed32(baseSeed: number, salt: number): number {
  let h = ((baseSeed >>> 0) ^ (salt >>> 0)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * Derives an isolated deterministic PRNG stream for an asset so adding or reordering
 * catalog entries never perturbs unrelated asset trajectories.
 */
export function deriveAssetRngState(marketSeed: number, assetId: string): SeededRngState {
  return {
    seed: mixSeed32(marketSeed, hashString32(`cb-mkt:${assetId}`)),
    calls: 0,
  };
}

function nextFloatMutable(state: { rngSeed: number; rngCalls: number }): number {
  let t = (state.rngSeed + 0x6d2b79f5) | 0;
  state.rngSeed = t >>> 0;
  state.rngCalls += 1;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function nextNormalMutable(state: { rngSeed: number; rngCalls: number }): number {
  const u1Raw = nextFloatMutable(state);
  const u2 = nextFloatMutable(state);
  const u1 = u1Raw > 1e-9 ? u1Raw : 1e-9;
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(TWO_PI * u2);
  if (!Number.isFinite(z)) return 0;
  return z > MAX_NORMAL_CLAMP ? MAX_NORMAL_CLAMP : z < -MAX_NORMAL_CLAMP ? -MAX_NORMAL_CLAMP : z;
}

function nextNormal(rng: SeededRngState): readonly [number, SeededRngState] {
  const [u1Raw, r1] = nextFloat(rng);
  const [u2, r2] = nextFloat(r1);
  const u1 = Math.max(1e-9, u1Raw);
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(TWO_PI * u2);
  const clamped = Number.isFinite(z)
    ? Math.max(-MAX_NORMAL_CLAMP, Math.min(MAX_NORMAL_CLAMP, z))
    : 0;
  return [clamped, r2] as const;
}

function isFiniteMoneyString(value: unknown): value is MoneyString {
  if (typeof value !== 'string' || value.trim().length === 0) return false;
  try {
    const dec = new MoneyDecimal(value);
    return dec.isFinite() && dec.greaterThan(0);
  } catch {
    return false;
  }
}

function isValidRngState(value: unknown): value is SeededRngState {
  if (!value || typeof value !== 'object') return false;
  const r = value as Partial<SeededRngState>;
  return (
    typeof r.seed === 'number' &&
    Number.isFinite(r.seed) &&
    typeof r.calls === 'number' &&
    Number.isFinite(r.calls) &&
    r.calls >= 0
  );
}

function clampPriceDec(
  rawNext: InstanceType<typeof MoneyDecimal>,
  minBound: InstanceType<typeof MoneyDecimal>,
  maxBound: InstanceType<typeof MoneyDecimal>,
): InstanceType<typeof MoneyDecimal> {
  return MoneyDecimal.min(maxBound, MoneyDecimal.max(minBound, rawNext)).toDecimalPlaces(
    2,
    MoneyDecimal.ROUND_HALF_EVEN,
  );
}

function clampAssetPriceDec(
  rawNext: InstanceType<typeof MoneyDecimal>,
  minBound: InstanceType<typeof MoneyDecimal>,
  maxBound: InstanceType<typeof MoneyDecimal>,
): InstanceType<typeof MoneyDecimal> {
  return MoneyDecimal.min(maxBound, MoneyDecimal.max(minBound, rawNext)).toDecimalPlaces(
    ASSET_PRICE_DECIMALS,
    MoneyDecimal.ROUND_HALF_EVEN,
  );
}

const ASSET_PRICE_SCALE = 10 ** ASSET_PRICE_DECIMALS;

function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(min, Math.min(max, value));
}

function toCandleBucketMs(timestampMs: TimestampMs): TimestampMs {
  return Math.floor(timestampMs / CANDLE_MS) * CANDLE_MS;
}

/**
 * Returns normalized transition probabilities for all outgoing regimes from `currentRegime`.
 */
export function getNormalizedTransitionDistribution(
  currentRegime: MarketRegimeId,
  profile: MarketAssetProfileId,
  cyclePhase: EconomicCyclePhase,
  priceToRefRatio: number,
): Readonly<Record<MarketRegimeId, number>> {
  const baseRow = FINANCIAL_MARKET_CONFIG.REGIME_TRANSITIONS[currentRegime];
  const profileParams = FINANCIAL_MARKET_CONFIG.PROFILE_PARAMS[profile];
  const macroMults = FINANCIAL_MARKET_CONFIG.MACRO_CYCLE_TRANSITION_MULTS[cyclePhase];
  const { HIGH_DISLOCATION_RATIO, LOW_DISLOCATION_RATIO, DISLOCATION_TRANSITION_NUDGE } =
    FINANCIAL_MARKET_CONFIG.SAFETY_BOUNDS;

  const weighted: Partial<Record<MarketRegimeId, number>> = {};
  let sum = 0;

  for (const target of MARKET_REGIME_ORDER) {
    const baseWeight = baseRow[target];
    if (baseWeight === undefined || baseWeight <= 0) continue;
    let w = baseWeight;

    const macroMult = macroMults[target];
    if (macroMult !== undefined) {
      w *= macroMult;
    }

    if (target === 'crash') {
      w *= profileParams.crashTransitionMult;
    }

    // Mild probabilistic nudge only at extreme dislocations — never guarantees a reversal.
    if (priceToRefRatio > HIGH_DISLOCATION_RATIO) {
      if (target === 'crash') w *= DISLOCATION_TRANSITION_NUDGE;
      if (target === 'euphoria') w *= 1 / DISLOCATION_TRANSITION_NUDGE;
    } else if (priceToRefRatio < LOW_DISLOCATION_RATIO) {
      if (target === 'consolidation' || target === 'recovery') w *= DISLOCATION_TRANSITION_NUDGE;
      if (target === 'crash') w *= 1 / DISLOCATION_TRANSITION_NUDGE;
    }

    weighted[target] = w;
    sum += w;
  }

  const normalized: Record<MarketRegimeId, number> = {
    calm: 0,
    bull: 0,
    euphoria: 0,
    crash: 0,
    consolidation: 0,
    recovery: 0,
    stagnation: 0,
  };

  if (sum <= 0) {
    normalized.calm = 1;
    return normalized;
  }

  for (const target of MARKET_REGIME_ORDER) {
    const w = weighted[target];
    if (w !== undefined) {
      normalized[target] = w / sum;
    }
  }
  return normalized;
}

export function sampleNextRegime(
  currentRegime: MarketRegimeId,
  profile: MarketAssetProfileId,
  cyclePhase: EconomicCyclePhase,
  priceToRefRatio: number,
  rng: SeededRngState,
): readonly [MarketRegimeId, SeededRngState] {
  const dist = getNormalizedTransitionDistribution(
    currentRegime,
    profile,
    cyclePhase,
    priceToRefRatio,
  );
  const [roll, nextRng] = nextFloat(rng);
  let cumulative = 0;
  let lastPositive: MarketRegimeId = 'calm';
  for (const target of MARKET_REGIME_ORDER) {
    const p = dist[target];
    if (p <= 0) continue;
    lastPositive = target;
    cumulative += p;
    if (roll <= cumulative) {
      return [target, nextRng] as const;
    }
  }
  return [lastPositive, nextRng] as const;
}

export function sampleRegimeDurationMinutes(
  regime: MarketRegimeId,
  rng: SeededRngState,
): readonly [number, SeededRngState] {
  const spec = FINANCIAL_MARKET_CONFIG.REGIME_SPECS[regime];
  const [u, nextRng] = nextFloat(rng);
  const span = Math.max(0, spec.maxDurationMin - spec.minDurationMin);
  const duration = spec.minDurationMin + Math.floor(u * (span + 1));
  return [
    Math.min(spec.maxDurationMin, Math.max(spec.minDurationMin, duration)),
    nextRng,
  ] as const;
}

function classifyEventForTransition(
  prevRegime: MarketRegimeId,
  nextRegime: MarketRegimeId,
  priceChangePctFromAnchor: number,
  kind: 'stock' | 'crypto',
): { category: FinancialMarketEventCategory; tone: 'positive' | 'negative' | 'neutral' } | null {
  if (nextRegime === 'crash') {
    const isSevere =
      priceChangePctFromAnchor <= (kind === 'crypto' ? -18 : -10) || prevRegime === 'euphoria';
    return {
      category: isSevere ? 'severe_decline' : 'market_correction',
      tone: 'negative',
    };
  }
  if (nextRegime === 'euphoria') {
    return { category: 'speculative_enthusiasm', tone: 'neutral' };
  }
  if (nextRegime === 'bull') {
    return { category: 'strong_growth', tone: 'positive' };
  }
  if (nextRegime === 'recovery' && (prevRegime === 'crash' || prevRegime === 'consolidation')) {
    return { category: 'stabilization_signal', tone: 'positive' };
  }
  if (nextRegime === 'consolidation' && prevRegime === 'crash') {
    return { category: 'increased_volatility', tone: 'neutral' };
  }
  if (nextRegime === 'stagnation' && (prevRegime === 'bull' || prevRegime === 'recovery')) {
    return { category: 'sector_slowdown', tone: 'negative' };
  }
  return null;
}

function createInitialRuntimeForAsset(
  spec: PrecomputedRegimeAssetSpec,
  marketSeed: number,
  initialPrice: MoneyString,
  startMs: TimestampMs,
  initialRegime: MarketRegimeId,
): MarketAssetRuntimeState {
  const baseRng = deriveAssetRngState(marketSeed, spec.id);
  const [duration, rngAfterDuration] = sampleRegimeDurationMinutes(initialRegime, baseRng);
  return {
    regime: initialRegime,
    regimeStartedAtMs: startMs,
    regimeDurationMinutes: duration,
    regimeElapsedMinutes: 0,
    referencePrice: initialPrice,
    regimeAnchorPrice: initialPrice,
    momentum: 0,
    rng: rngAfterDuration,
  };
}

function deriveHonestHistory1mFromLegacy(
  history: readonly MoneyString[],
  fallbackPrice: MoneyString,
): MoneyString[] {
  if (history.length === 0) return [fallbackPrice];
  const out: MoneyString[] = [];
  for (let i = history.length - 1; i >= 0; i -= SUBTICKS_PER_MINUTE) {
    out.push(history[i]!);
  }
  out.reverse();
  return out.slice(-MAX_HISTORY_1M);
}

function deriveHonestCandlesFromLegacy(
  history: readonly MoneyString[],
  lastUpdatedAtMs: TimestampMs,
  fallbackPrice: MoneyString,
): MarketOhlcCandle[] {
  const source = history.length > 0 ? history : [fallbackPrice];
  const totalPoints = source.length;
  const bucketMap = new Map<TimestampMs, MarketOhlcCandle>();
  const tickMs = ECONOMY_CONFIG.MARKET_TICK_INTERVAL_MS;

  for (let i = 0; i < totalPoints; i += 1) {
    const pointMs = lastUpdatedAtMs - (totalPoints - 1 - i) * tickMs;
    const bucketMs = toCandleBucketMs(pointMs);
    const px = source[i]!;
    const pxDec = toDecimal(px);
    const existing = bucketMap.get(bucketMs);
    if (!existing) {
      bucketMap.set(bucketMs, { t: bucketMs, o: px, h: px, l: px, c: px });
    } else {
      const hDec = toDecimal(existing.h);
      const lDec = toDecimal(existing.l);
      bucketMap.set(bucketMs, {
        t: existing.t,
        o: existing.o,
        h: pxDec.greaterThan(hDec) ? px : existing.h,
        l: pxDec.lessThan(lDec) ? px : existing.l,
        c: px,
      });
    }
  }

  return [...bucketMap.values()]
    .sort((a, b) => a.t - b.t)
    .slice(-MAX_CANDLES_15M);
}

function stepCommodityPriceDec(
  currentDec: InstanceType<typeof MoneyDecimal>,
  spec: PrecomputedCommoditySpec,
  rng: SeededRngState,
  cyclePhase: EconomicCyclePhase,
): readonly [InstanceType<typeof MoneyDecimal>, SeededRngState] {
  const [u, nextRng] = nextFloat(rng);
  const reversionPull = spec.fairDec
    .minus(currentDec)
    .dividedBy(spec.fairDec)
    .times(COMMODITY_REVERSION_DEC);
  const shock = toDecimal(u - 0.5).times(TWO_DEC).times(spec.volFactorDec);
  const drift = spec.cycleDriftDec[cyclePhase];
  const multiplier = ONE_DEC.plus(reversionPull).plus(shock).plus(drift);
  return [clampPriceDec(currentDec.times(multiplier), spec.minBound, spec.maxBound), nextRng] as const;
}

function generateCommodityHistory(
  fairPrice: MoneyString,
  volatility: number,
  minFactor: number,
  maxFactor: number,
  steps: number,
  rng: SeededRngState,
  anchorEndPrice?: MoneyString,
): readonly [MoneyString, MoneyString, MoneyString[], SeededRngState] {
  let currentRng = rng;
  const fairDec = toDecimal(fairPrice);
  const minBound = MoneyDecimal.max(fairDec.times(toDecimal(minFactor)), CENT_FLOOR_DEC);
  const maxBound = fairDec.times(toDecimal(maxFactor));
  const startBase = anchorEndPrice ?? fairPrice;
  let price = startBase;
  let prev = startBase;
  let drift = 0;
  const rawHistory: MoneyString[] = [price];

  for (let i = 0; i < steps; i += 1) {
    const [u1, r1] = nextFloat(currentRng);
    const [u2, r2] = nextFloat(r1);
    currentRng = r2;
    const currentDec = toDecimal(price);
    const reversionPull = fairDec.minus(currentDec).dividedBy(fairDec).toNumber() * 0.032;
    drift = drift * 0.88 + (u1 - 0.5) * 0.012;
    const microNoise = (u2 - 0.5) * volatility * 0.28;
    const multiplier = toDecimal(1 + reversionPull + drift + microNoise);
    prev = price;
    price = toMoneyString(clampPriceDec(currentDec.times(multiplier), minBound, maxBound));
    rawHistory.push(price);
  }

  if (!anchorEndPrice || rawHistory.length <= 1) {
    return [price, prev, rawHistory, currentRng] as const;
  }

  const anchorDec = toDecimal(anchorEndPrice);
  const lastRawDec = toDecimal(rawHistory[rawHistory.length - 1] ?? anchorEndPrice);
  const diffDec = anchorDec.minus(lastRawDec);
  const blended = rawHistory.map((item, idx) => {
    const t = idx / Math.max(1, rawHistory.length - 1);
    const adjusted = toDecimal(item).plus(diffDec.times(toDecimal(t * t)));
    return toMoneyString(clampPriceDec(adjusted, minBound, maxBound));
  });
  return [price, prev, blended, currentRng] as const;
}

export interface CommodityWorkingBuffer {
  priceDec: InstanceType<typeof MoneyDecimal>;
  prevDec: InstanceType<typeof MoneyDecimal>;
  readonly historyRing: MoneyString[];
  ringHead: number;
  ringLength: number;
}

interface MutableOhlcCandle {
  t: TimestampMs;
  o: MoneyString | null;
  oDec: InstanceType<typeof MoneyDecimal> | null;
  h: MoneyString | null;
  hDec: InstanceType<typeof MoneyDecimal> | null;
  l: MoneyString | null;
  lDec: InstanceType<typeof MoneyDecimal> | null;
  c: MoneyString | null;
  cDec: InstanceType<typeof MoneyDecimal> | null;
  hNum: number;
  lNum: number;
}

type RingItem = MoneyString | InstanceType<typeof MoneyDecimal>;

export interface RegimeAssetWorkingBuffer {
  priceDec: InstanceType<typeof MoneyDecimal>;
  prevDec: InstanceType<typeof MoneyDecimal>;
  priceStr: MoneyString;
  prevStr: MoneyString;
  priceNum: number;
  readonly historyRing: RingItem[];
  ringHead: number;
  ringLength: number;
  readonly history1mRing: RingItem[];
  ring1mHead: number;
  ring1mLength: number;
  candles15m: MutableOhlcCandle[];
  regime: MarketRegimeId;
  regimeStartedAtMs: TimestampMs;
  regimeDurationMinutes: number;
  regimeElapsedMinutes: number;
  referencePriceDec: InstanceType<typeof MoneyDecimal>;
  refNum: number;
  regimeAnchorPriceDec: InstanceType<typeof MoneyDecimal>;
  anchorNum: number;
  momentum: number;
  rngSeed: number;
  rngCalls: number;
}

export interface MarketWorkingBuffers {
  readonly stocks: Record<string, RegimeAssetWorkingBuffer>;
  readonly crypto: Record<string, RegimeAssetWorkingBuffer>;
  readonly commodities: Record<VaultAssetId, CommodityWorkingBuffer>;
  lastUpdatedAtMs: TimestampMs;
  tickCounter: number;
  lastMacroShock: number;
  lastSectorShocks: Partial<Record<MarketSectorId, number>>;
  events: FinancialMarketEvent[];
  lastEventAtByAsset: Record<string, TimestampMs>;
  readonly watchlist: readonly string[];
}

function buildRing(
  raw: readonly MoneyString[],
  maxLen: number,
  fallback: MoneyString,
): { ring: MoneyString[]; head: number; length: number } {
  const src = raw.length > 0 ? raw : [fallback];
  const sliced = src.length > maxLen ? src.slice(src.length - maxLen) : src;
  const ring = new Array<MoneyString>(maxLen);
  for (let i = 0; i < sliced.length; i += 1) {
    ring[i] = sliced[i]!;
  }
  return { ring, head: sliced.length % maxLen, length: sliced.length };
}

function pushRing(ring: MoneyString[], head: number, length: number, val: MoneyString, maxLen: number) {
  ring[head] = val;
  return {
    head: (head + 1) % maxLen,
    length: length < maxLen ? length + 1 : maxLen,
  };
}

function extractRing(ring: readonly MoneyString[], head: number, length: number, maxLen: number): MoneyString[] {
  const start = length === maxLen ? head : 0;
  const out = new Array<MoneyString>(length);
  for (let i = 0; i < length; i += 1) {
    out[i] = ring[(start + i) % maxLen]!;
  }
  return out;
}

function buildRegimeWorkingBuffer(
  existing: MarketAssetPriceState | undefined,
  spec: PrecomputedRegimeAssetSpec,
  nowMs: TimestampMs,
  fallbackSeed: number,
): RegimeAssetWorkingBuffer {
  const priceDec = existing && isFiniteMoneyString(existing.currentPrice)
    ? toDecimal(existing.currentPrice)
    : spec.fairDec;
  const priceStr = toAssetPriceString(priceDec);
  const prevDec = existing && isFiniteMoneyString(existing.previousPrice)
    ? toDecimal(existing.previousPrice)
    : priceDec;
  const hist15s = existing?.history ?? [priceStr];
  const hist1m = existing?.history1m ?? deriveHonestHistory1mFromLegacy(hist15s, priceStr);
  const rawCandles = existing?.candles15m
    ? existing.candles15m
    : deriveHonestCandlesFromLegacy(hist15s, nowMs, priceStr);
  const candles: MutableOhlcCandle[] = rawCandles.slice(-MAX_CANDLES_15M).map((c) => ({
    t: c.t,
    o: c.o,
    oDec: null,
    h: c.h,
    hDec: null,
    l: c.l,
    lDec: null,
    c: c.c,
    cDec: null,
    hNum: Number(c.h),
    lNum: Number(c.l),
  }));

  const ring15 = buildRing(hist15s, MAX_HISTORY_15S, priceStr);
  const ring1m = buildRing(hist1m, MAX_HISTORY_1M, priceStr);

  const runtime =
    existing?.runtime && VALID_REGIMES.has(existing.runtime.regime)
      ? existing.runtime
      : createInitialRuntimeForAsset(spec, fallbackSeed, priceStr, nowMs, 'calm');

  const referencePriceDec = isFiniteMoneyString(runtime.referencePrice)
    ? toDecimal(runtime.referencePrice)
    : priceDec;
  const regimeAnchorPriceDec = isFiniteMoneyString(runtime.regimeAnchorPrice)
    ? toDecimal(runtime.regimeAnchorPrice)
    : priceDec;
  const prevStr = toAssetPriceString(prevDec);
  const resolvedRng = isValidRngState(runtime.rng)
    ? runtime.rng
    : deriveAssetRngState(fallbackSeed, spec.id);

  return {
    priceDec,
    prevDec,
    priceStr,
    prevStr,
    priceNum: priceDec.toNumber(),
    historyRing: ring15.ring,
    ringHead: ring15.head,
    ringLength: ring15.length,
    history1mRing: ring1m.ring,
    ring1mHead: ring1m.head,
    ring1mLength: ring1m.length,
    candles15m: candles,
    regime: runtime.regime,
    regimeStartedAtMs: runtime.regimeStartedAtMs,
    regimeDurationMinutes: runtime.regimeDurationMinutes,
    regimeElapsedMinutes: runtime.regimeElapsedMinutes,
    referencePriceDec,
    refNum: referencePriceDec.toNumber(),
    regimeAnchorPriceDec,
    anchorNum: regimeAnchorPriceDec.toNumber(),
    momentum: clampNumber(
      runtime.momentum,
      -FINANCIAL_MARKET_CONFIG.MOMENTUM_CLAMP,
      FINANCIAL_MARKET_CONFIG.MOMENTUM_CLAMP,
    ),
    rngSeed: resolvedRng.seed,
    rngCalls: resolvedRng.calls,
  };
}

function buildCommodityWorkingBuffer(
  existing: MarketAssetPriceState | undefined,
  spec: PrecomputedCommoditySpec,
): CommodityWorkingBuffer {
  const ring = buildRing(existing?.history ?? [spec.fairPrice], MAX_HISTORY_15S, spec.fairPrice);
  return {
    priceDec: existing ? toDecimal(existing.currentPrice) : spec.fairDec,
    prevDec: existing ? toDecimal(existing.previousPrice) : spec.fairDec,
    historyRing: ring.ring,
    ringHead: ring.head,
    ringLength: ring.length,
  };
}

export function createMarketWorkingBuffers(market: MarketState): MarketWorkingBuffers {
  const fallbackSeed = market.lastUpdatedAtMs & 0xffffffff;
  const stocks: Record<string, RegimeAssetWorkingBuffer> = {};
  for (const spec of PRECOMPUTED_STOCK_SPECS) {
    stocks[spec.id] = buildRegimeWorkingBuffer(
      market.stocks[spec.id],
      spec,
      market.lastUpdatedAtMs,
      fallbackSeed,
    );
  }

  const crypto: Record<string, RegimeAssetWorkingBuffer> = {};
  for (const spec of PRECOMPUTED_CRYPTO_SPECS) {
    crypto[spec.id] = buildRegimeWorkingBuffer(
      market.crypto[spec.id],
      spec,
      market.lastUpdatedAtMs,
      fallbackSeed,
    );
  }

  const commodities = {} as Record<VaultAssetId, CommodityWorkingBuffer>;
  const rawCommodities = market.commodities as
    | Partial<Record<VaultAssetId, MarketAssetPriceState>>
    | undefined;
  for (const spec of PRECOMPUTED_COMMODITY_SPECS) {
    commodities[spec.id] = buildCommodityWorkingBuffer(rawCommodities?.[spec.id], spec);
  }

  return {
    stocks,
    crypto,
    commodities,
    lastUpdatedAtMs: market.lastUpdatedAtMs,
    tickCounter:
      typeof market.tickCounter === 'number' && Number.isInteger(market.tickCounter) && market.tickCounter >= 0
        ? market.tickCounter
        : 0,
    lastMacroShock:
      typeof market.lastMacroShock === 'number' && Number.isFinite(market.lastMacroShock)
        ? market.lastMacroShock
        : 0,
    lastSectorShocks: market.lastSectorShocks ? { ...market.lastSectorShocks } : {},
    events: market.events ? [...market.events] : [],
    lastEventAtByAsset: market.lastEventAtByAsset ? { ...market.lastEventAtByAsset } : {},
    watchlist: market.watchlist ? [...market.watchlist] : [],
  };
}

function updateCandle15m(
  candles: MutableOhlcCandle[],
  tickMs: TimestampMs,
  prevDec: InstanceType<typeof MoneyDecimal>,
  prevNum: number,
  nextDec: InstanceType<typeof MoneyDecimal>,
  nextNum: number,
): void {
  const bucketMs = toCandleBucketMs(tickMs);
  const len = candles.length;
  const tail = len > 0 ? candles[len - 1] : undefined;
  if (tail && tail.t === bucketMs) {
    if (nextNum > tail.hNum) {
      tail.hNum = nextNum;
      tail.hDec = nextDec;
      tail.h = null;
    }
    if (nextNum < tail.lNum) {
      tail.lNum = nextNum;
      tail.lDec = nextDec;
      tail.l = null;
    }
    tail.cDec = nextDec;
    tail.c = null;
    return;
  }

  const isUp = nextNum >= prevNum;
  candles.push({
    t: bucketMs,
    o: null,
    oDec: prevDec,
    h: null,
    hDec: isUp ? nextDec : prevDec,
    l: null,
    lDec: isUp ? prevDec : nextDec,
    c: null,
    cDec: nextDec,
    hNum: isUp ? nextNum : prevNum,
    lNum: isUp ? prevNum : nextNum,
  });
  if (candles.length > MAX_CANDLES_15M) {
    candles.shift();
  }
}

function maybeEmitMarketEvent(
  buffers: MarketWorkingBuffers,
  spec: PrecomputedRegimeAssetSpec,
  entry: RegimeAssetWorkingBuffer,
  prevRegime: MarketRegimeId,
  tickMs: TimestampMs,
  tickCounter: number,
  anchorChangePct: number,
): void {
  const lastAt = buffers.lastEventAtByAsset[spec.id] ?? Number.NEGATIVE_INFINITY;
  if (tickMs - lastAt < FINANCIAL_MARKET_CONFIG.EVENT_ASSET_COOLDOWN_MS) {
    return;
  }

  const classified = classifyEventForTransition(
    prevRegime,
    entry.regime,
    anchorChangePct,
    spec.kind,
  );
  if (!classified) return;

  const event: FinancialMarketEvent = {
    id: `mev-${spec.id}-${tickCounter}-${classified.category}`,
    assetId: spec.id,
    assetKind: spec.kind,
    sectorId: spec.sector,
    category: classified.category,
    createdAtMs: tickMs,
    titleKey: `investing.marketEvents.${classified.category}.title`,
    summaryKey: `investing.marketEvents.${classified.category}.summary`,
    params: {
      assetId: spec.id,
      symbol: spec.displaySymbol,
      changePct: Math.round(anchorChangePct * 10) / 10,
    },
    impactTone: classified.tone,
  };

  buffers.lastEventAtByAsset[spec.id] = tickMs;
  buffers.events.unshift(event);
  if (buffers.events.length > FINANCIAL_MARKET_CONFIG.MAX_MARKET_EVENTS) {
    buffers.events.length = FINANCIAL_MARKET_CONFIG.MAX_MARKET_EVENTS;
  }
}

function stepSingleRegimeAsset(
  buffers: MarketWorkingBuffers,
  spec: PrecomputedRegimeAssetSpec,
  entry: RegimeAssetWorkingBuffer,
  cyclePhase: EconomicCyclePhase,
  tickMs: TimestampMs,
  nextTickCounter: number,
  isMinuteBoundary: boolean,
  emitEvents: boolean,
): void {
  const { REGIME_SPECS, MACRO_CYCLE_DRIFT_PER_MIN, MOMENTUM_BLEND, MOMENTUM_CLAMP } =
    FINANCIAL_MARKET_CONFIG;
  const pp = spec.profileParams;

  const prevDec = entry.priceDec;
  entry.prevDec = prevDec;
  const prevNum = entry.priceNum;
  const priceNum = prevNum > 0.000001 ? prevNum : 0.000001;

  if (isMinuteBoundary) {
    // Slow geometric (log-space) adaptive reference anchor: eliminates Jensen upward ratchet
    // on volatile log-normal prices while avoiding fixed-corridor wiki exploits.
    const refBase = entry.refNum > 0.000001 ? entry.refNum : 0.000001;
    const rawAdapted = refBase * Math.exp(pp.refAdaptPerMin * Math.log(priceNum / refBase));
    const boundedAdapted = Number.isFinite(rawAdapted) ? rawAdapted : spec.fairNum;
    const clampedRefNum = Math.min(spec.refMaxNum, Math.max(spec.refMinNum, boundedAdapted));
    entry.refNum = Math.round(clampedRefNum * ASSET_PRICE_SCALE) / ASSET_PRICE_SCALE;

    entry.regimeElapsedMinutes += 1;
    if (entry.regimeElapsedMinutes >= entry.regimeDurationMinutes) {
      const prevRegime = entry.regime;
      const anchorNum = entry.anchorNum > 0.000001 ? entry.anchorNum : 0.000001;
      const anchorChangePct = ((priceNum - anchorNum) / anchorNum) * 100;
      const ratioToRef = priceNum / (entry.refNum > 0.000001 ? entry.refNum : 0.000001);

      const curRng = { seed: entry.rngSeed, calls: entry.rngCalls };
      const [nextRegime, rng1] = sampleNextRegime(
        prevRegime,
        spec.profile,
        cyclePhase,
        ratioToRef,
        curRng,
      );
      const [nextDuration, rng2] = sampleRegimeDurationMinutes(nextRegime, rng1);
      entry.rngSeed = rng2.seed;
      entry.rngCalls = rng2.calls;
      entry.regime = nextRegime;
      entry.regimeStartedAtMs = tickMs;
      entry.regimeDurationMinutes = nextDuration;
      entry.regimeElapsedMinutes = 0;
      entry.regimeAnchorPriceDec = entry.priceDec;
      entry.anchorNum = prevNum;

      if (emitEvents) {
        maybeEmitMarketEvent(
          buffers,
          spec,
          entry,
          prevRegime,
          tickMs,
          nextTickCounter,
          anchorChangePct,
        );
      }
    }
  }

  const regimeSpec = REGIME_SPECS[entry.regime];
  const z = nextNormalMutable(entry);

  const refNumNow = entry.refNum > 0.000001 ? entry.refNum : 0.000001;
  const driftSub = (regimeSpec.driftPerMin * pp.driftMult) / SUBTICKS_PER_MINUTE;
  const softPullSub = (pp.softPullStrength * Math.log(refNumNow / priceNum)) / SUBTICKS_PER_MINUTE;
  const macroDrift = MACRO_CYCLE_DRIFT_PER_MIN[cyclePhase];
  const macroSub = ((macroDrift + buffers.lastMacroShock) * pp.macroBeta) / SUBTICKS_PER_MINUTE;
  const sectorShock = buffers.lastSectorShocks[spec.sector] ?? 0;
  const sectorSub = (sectorShock * pp.sectorBeta) / SUBTICKS_PER_MINUTE;
  const idioSub =
    (spec.baseVolatility * pp.volMult * regimeSpec.volMult * z) / SQRT_SUBTICKS;
  const momSub = entry.momentum * 0.12;

  const rawLogReturn = driftSub + softPullSub + macroSub + sectorSub + idioSub + momSub;
  const logReturn = clampNumber(rawLogReturn, -pp.maxSubtickLogStep, pp.maxSubtickLogStep);

  entry.momentum = clampNumber(
    entry.momentum * regimeSpec.momentumDecay + logReturn * MOMENTUM_BLEND,
    -MOMENTUM_CLAMP,
    MOMENTUM_CLAMP,
  );

  const multNum = Math.exp(logReturn);
  let nextDec = entry.priceDec;
  let nextNum = prevNum;
  if (Number.isFinite(multNum) && multNum > 0) {
    const rawScaled = Math.round(prevNum * multNum * ASSET_PRICE_SCALE);
    const minScaled = Math.round(spec.safetyMinNum * ASSET_PRICE_SCALE);
    const maxScaled = Math.round(spec.safetyMaxNum * ASSET_PRICE_SCALE);
    if (prevNum < 1_000_000 && rawScaled > minScaled && rawScaled < maxScaled) {
      // Fast exact Decimal path avoiding intermediate min/max/times allocations in normal range.
      nextDec = entry.priceDec
        .times(multNum)
        .toDecimalPlaces(ASSET_PRICE_DECIMALS, MoneyDecimal.ROUND_HALF_EVEN);
      if (nextDec.lessThan(spec.safetyMinDec)) nextDec = spec.safetyMinDec;
      else if (nextDec.greaterThan(spec.safetyMaxDec)) nextDec = spec.safetyMaxDec;
    } else {
      nextDec = clampAssetPriceDec(
        entry.priceDec.times(multNum),
        spec.safetyMinDec,
        spec.safetyMaxDec,
      );
    }
    nextNum = nextDec.toNumber();
  }

  entry.priceDec = nextDec;
  entry.priceNum = nextNum;

  entry.historyRing[entry.ringHead] = nextDec;
  entry.ringHead = (entry.ringHead + 1) % MAX_HISTORY_15S;
  if (entry.ringLength < MAX_HISTORY_15S) entry.ringLength += 1;

  if (isMinuteBoundary) {
    entry.history1mRing[entry.ring1mHead] = nextDec;
    entry.ring1mHead = (entry.ring1mHead + 1) % MAX_HISTORY_1M;
    if (entry.ring1mLength < MAX_HISTORY_1M) entry.ring1mLength += 1;
  }

  updateCandle15m(entry.candles15m, tickMs, prevDec, prevNum, nextDec, nextNum);
}

export interface StepMarketBuffersOptions {
  readonly activeEvents?: readonly MarketEvent[];
  readonly emitEvents?: boolean;
}

export function stepMarketWorkingBuffers(
  buffers: MarketWorkingBuffers,
  marketRng: SeededRngState,
  cyclePhase: EconomicCyclePhase = 'recovery',
  options?: StepMarketBuffersOptions,
): SeededRngState {
  let currentRng = marketRng;
  const nextTickCounter = buffers.tickCounter + 1;
  const tickMs = buffers.lastUpdatedAtMs + ECONOMY_CONFIG.MARKET_TICK_INTERVAL_MS;
  const isMinuteBoundary = nextTickCounter % SUBTICKS_PER_MINUTE === 0;
  const emitEvents = options?.emitEvents ?? true;

  if (isMinuteBoundary) {
    const [macroZ, rngAfterMacro] = nextNormal(currentRng);
    currentRng = rngAfterMacro;
    buffers.lastMacroShock = macroZ * FINANCIAL_MARKET_CONFIG.MACRO_SHOCK_STD_PER_MIN;

    const nextSectors: Partial<Record<MarketSectorId, number>> = {};
    for (let i = 0; i < MARKET_SECTOR_ORDER.length; i += 1) {
      const sectorId = MARKET_SECTOR_ORDER[i]!;
      const [secZ, rngAfterSec] = nextNormal(currentRng);
      currentRng = rngAfterSec;
      nextSectors[sectorId] = secZ * FINANCIAL_MARKET_CONFIG.SECTOR_SHOCK_STD_PER_MIN;
    }
    buffers.lastSectorShocks = nextSectors;
  }

  for (let i = 0; i < PRECOMPUTED_STOCK_SPECS.length; i += 1) {
    const spec = PRECOMPUTED_STOCK_SPECS[i]!;
    stepSingleRegimeAsset(
      buffers,
      spec,
      buffers.stocks[spec.id]!,
      cyclePhase,
      tickMs,
      nextTickCounter,
      isMinuteBoundary,
      emitEvents,
    );
  }

  for (let i = 0; i < PRECOMPUTED_CRYPTO_SPECS.length; i += 1) {
    const spec = PRECOMPUTED_CRYPTO_SPECS[i]!;
    stepSingleRegimeAsset(
      buffers,
      spec,
      buffers.crypto[spec.id]!,
      cyclePhase,
      tickMs,
      nextTickCounter,
      isMinuteBoundary,
      emitEvents,
    );
  }

  // Commodities remain untouched so Vault v2 economics stay bit-for-bit stable.
  for (let i = 0; i < PRECOMPUTED_COMMODITY_SPECS.length; i += 1) {
    const spec = PRECOMPUTED_COMMODITY_SPECS[i]!;
    const entry = buffers.commodities[spec.id]!;
    entry.prevDec = entry.priceDec;
    const [nextDec, nextRng] = stepCommodityPriceDec(entry.priceDec, spec, currentRng, cyclePhase);
    entry.priceDec = nextDec;
    currentRng = nextRng;
    const r = pushRing(
      entry.historyRing,
      entry.ringHead,
      entry.ringLength,
      toMoneyString(nextDec),
      MAX_HISTORY_15S,
    );
    entry.ringHead = r.head;
    entry.ringLength = r.length;
  }

  buffers.tickCounter = nextTickCounter;
  buffers.lastUpdatedAtMs = tickMs;
  return currentRng;
}

export function finalizeMarketWorkingBuffers(buffers: MarketWorkingBuffers): MarketState {
  const extractAssetPriceRing = (
    ring: readonly RingItem[],
    head: number,
    length: number,
    maxLen: number,
  ): MoneyString[] => {
    const start = length === maxLen ? head : 0;
    const out = new Array<MoneyString>(length);
    for (let i = 0; i < length; i += 1) {
      const item = ring[(start + i) % maxLen]!;
      out[i] = typeof item === 'string' ? item : toAssetPriceString(item);
    }
    return out;
  };

  const serializeEntry = (entry: RegimeAssetWorkingBuffer): MarketAssetPriceState => ({
    currentPrice: toAssetPriceString(entry.priceDec),
    previousPrice: toAssetPriceString(entry.prevDec),
    history: extractAssetPriceRing(entry.historyRing, entry.ringHead, entry.ringLength, MAX_HISTORY_15S),
    history1m: extractAssetPriceRing(
      entry.history1mRing,
      entry.ring1mHead,
      entry.ring1mLength,
      MAX_HISTORY_1M,
    ),
    candles15m: entry.candles15m.map((c) => ({
      t: c.t,
      o: c.o ?? toAssetPriceString(c.oDec!),
      h: c.h ?? toAssetPriceString(c.hDec!),
      l: c.l ?? toAssetPriceString(c.lDec!),
      c: c.c ?? toAssetPriceString(c.cDec!),
    })),
    runtime: {
      regime: entry.regime,
      regimeStartedAtMs: entry.regimeStartedAtMs,
      regimeDurationMinutes: entry.regimeDurationMinutes,
      regimeElapsedMinutes: entry.regimeElapsedMinutes,
      referencePrice: toAssetPriceString(toDecimal(entry.refNum)),
      regimeAnchorPrice: toAssetPriceString(entry.regimeAnchorPriceDec),
      momentum: entry.momentum,
      rng: { seed: entry.rngSeed, calls: entry.rngCalls },
    },
  });

  const stocks: Record<string, MarketAssetPriceState> = {};
  for (const spec of PRECOMPUTED_STOCK_SPECS) {
    stocks[spec.id] = serializeEntry(buffers.stocks[spec.id]!);
  }

  const crypto: Record<string, MarketAssetPriceState> = {};
  for (const spec of PRECOMPUTED_CRYPTO_SPECS) {
    crypto[spec.id] = serializeEntry(buffers.crypto[spec.id]!);
  }

  const commodities = {} as Record<VaultAssetId, MarketAssetPriceState>;
  for (const spec of PRECOMPUTED_COMMODITY_SPECS) {
    const entry = buffers.commodities[spec.id]!;
    commodities[spec.id] = {
      currentPrice: toMoneyString(entry.priceDec),
      previousPrice: toMoneyString(entry.prevDec),
      history: extractRing(entry.historyRing, entry.ringHead, entry.ringLength, MAX_HISTORY_15S),
    };
  }

  return {
    stocks,
    crypto,
    commodities,
    lastUpdatedAtMs: buffers.lastUpdatedAtMs,
    tickCounter: buffers.tickCounter,
    lastMacroShock: buffers.lastMacroShock,
    lastSectorShocks: { ...buffers.lastSectorShocks },
    events: [...buffers.events],
    lastEventAtByAsset: { ...buffers.lastEventAtByAsset },
    watchlist: [...buffers.watchlist],
  };
}

export interface EnsureCatalogMarketOptions {
  readonly anchorNewCommoditiesToFair?: boolean;
}

function buildMissingRegimeAsset(
  spec: PrecomputedRegimeAssetSpec,
  marketSeed: number,
  nowMs: TimestampMs,
  initialRegime: MarketRegimeId,
): MarketAssetPriceState {
  const runtime = createInitialRuntimeForAsset(spec, marketSeed, spec.fairPrice, nowMs, initialRegime);
  return {
    currentPrice: spec.fairPrice,
    previousPrice: spec.fairPrice,
    history: [spec.fairPrice],
    history1m: [spec.fairPrice],
    candles15m: [
      {
        t: toCandleBucketMs(nowMs),
        o: spec.fairPrice,
        h: spec.fairPrice,
        l: spec.fairPrice,
        c: spec.fairPrice,
      },
    ],
    runtime,
  };
}

function normalizeCandles15m(
  rawCandles: unknown,
  fallbackHistory: readonly MoneyString[],
  lastUpdatedAtMs: TimestampMs,
  fallbackPrice: MoneyString,
): readonly MarketOhlcCandle[] {
  if (!Array.isArray(rawCandles) || rawCandles.length === 0) {
    return deriveHonestCandlesFromLegacy(fallbackHistory, lastUpdatedAtMs, fallbackPrice);
  }
  const byBucket = new Map<TimestampMs, MarketOhlcCandle>();
  for (const item of rawCandles) {
    if (!item || typeof item !== 'object') continue;
    const c = item as Partial<MarketOhlcCandle>;
    if (
      typeof c.t !== 'number' ||
      !Number.isFinite(c.t) ||
      !isFiniteMoneyString(c.o) ||
      !isFiniteMoneyString(c.h) ||
      !isFiniteMoneyString(c.l) ||
      !isFiniteMoneyString(c.c)
    ) {
      continue;
    }
    const oDec = toDecimal(c.o);
    const hDec = MoneyDecimal.max(toDecimal(c.h), oDec, toDecimal(c.c));
    const lDec = MoneyDecimal.min(toDecimal(c.l), oDec, toDecimal(c.c));
    byBucket.set(c.t, {
      t: c.t,
      o: toAssetPriceString(oDec),
      h: toAssetPriceString(hDec),
      l: toAssetPriceString(lDec),
      c: toAssetPriceString(toDecimal(c.c)),
    });
  }
  if (byBucket.size === 0) {
    return deriveHonestCandlesFromLegacy(fallbackHistory, lastUpdatedAtMs, fallbackPrice);
  }
  return [...byBucket.values()].sort((a, b) => a.t - b.t).slice(-MAX_CANDLES_15M);
}

function normalizeRuntimeState(
  rawRuntime: unknown,
  spec: PrecomputedRegimeAssetSpec,
  currentPrice: MoneyString,
  marketSeed: number,
  nowMs: TimestampMs,
  staggerIndex: number,
): { runtime: MarketAssetRuntimeState; repaired: boolean } {
  if (!rawRuntime || typeof rawRuntime !== 'object') {
    const initialRegime = MARKET_REGIME_ORDER[staggerIndex % MARKET_REGIME_ORDER.length] ?? 'calm';
    // Migration preserves calm neutrality for existing priced assets.
    return {
      runtime: createInitialRuntimeForAsset(
        spec,
        marketSeed,
        currentPrice,
        nowMs,
        rawRuntime === undefined ? 'calm' : initialRegime,
      ),
      repaired: true,
    };
  }
  const rt = rawRuntime as Partial<MarketAssetRuntimeState>;
  let repaired = false;

  const regime: MarketRegimeId =
    typeof rt.regime === 'string' && VALID_REGIMES.has(rt.regime)
      ? (rt.regime as MarketRegimeId)
      : (() => {
          repaired = true;
          return 'calm' as MarketRegimeId;
        })();

  const regimeSpec = FINANCIAL_MARKET_CONFIG.REGIME_SPECS[regime];
  // Prospective compatibility: preserve valid positive in-progress durations from earlier v17
  // configs (e.g. shorter pre-1.6.3.3 windows) instead of abruptly resetting active regimes.
  const regimeDurationMinutes =
    typeof rt.regimeDurationMinutes === 'number' &&
    Number.isInteger(rt.regimeDurationMinutes) &&
    rt.regimeDurationMinutes >= 1 &&
    rt.regimeDurationMinutes <= 1440
      ? rt.regimeDurationMinutes
      : (() => {
          repaired = true;
          return Math.round((regimeSpec.minDurationMin + regimeSpec.maxDurationMin) / 2);
        })();

  const regimeElapsedMinutes =
    typeof rt.regimeElapsedMinutes === 'number' &&
    Number.isInteger(rt.regimeElapsedMinutes) &&
    rt.regimeElapsedMinutes >= 0 &&
    rt.regimeElapsedMinutes <= regimeDurationMinutes
      ? rt.regimeElapsedMinutes
      : (() => {
          repaired = true;
          return 0;
        })();

  const regimeStartedAtMs =
    typeof rt.regimeStartedAtMs === 'number' && Number.isFinite(rt.regimeStartedAtMs)
      ? rt.regimeStartedAtMs
      : (() => {
          repaired = true;
          return nowMs;
        })();

  const referencePrice = isFiniteMoneyString(rt.referencePrice)
    ? toAssetPriceString(clampAssetPriceDec(toDecimal(rt.referencePrice), spec.refMinDec, spec.refMaxDec))
    : (() => {
        repaired = true;
        return currentPrice;
      })();

  const regimeAnchorPrice = isFiniteMoneyString(rt.regimeAnchorPrice)
    ? toAssetPriceString(toDecimal(rt.regimeAnchorPrice))
    : (() => {
        repaired = true;
        return currentPrice;
      })();

  const momentum =
    typeof rt.momentum === 'number' && Number.isFinite(rt.momentum)
      ? clampNumber(
          rt.momentum,
          -FINANCIAL_MARKET_CONFIG.MOMENTUM_CLAMP,
          FINANCIAL_MARKET_CONFIG.MOMENTUM_CLAMP,
        )
      : (() => {
          repaired = true;
          return 0;
        })();

  const rng = isValidRngState(rt.rng)
    ? { seed: rt.rng.seed >>> 0, calls: Math.floor(rt.rng.calls) }
    : (() => {
        repaired = true;
        return deriveAssetRngState(marketSeed, spec.id);
      })();

  return {
    runtime: {
      regime,
      regimeStartedAtMs,
      regimeDurationMinutes,
      regimeElapsedMinutes,
      referencePrice,
      regimeAnchorPrice,
      momentum,
      rng,
    },
    repaired,
  };
}

function normalizeMarketEvents(rawEvents: unknown): readonly FinancialMarketEvent[] {
  if (!Array.isArray(rawEvents)) return [];
  const seen = new Set<string>();
  const out: FinancialMarketEvent[] = [];
  for (const item of rawEvents) {
    if (!item || typeof item !== 'object') continue;
    const ev = item as Partial<FinancialMarketEvent>;
    if (
      typeof ev.id !== 'string' ||
      ev.id.length === 0 ||
      seen.has(ev.id) ||
      typeof ev.category !== 'string' ||
      !VALID_EVENT_CATEGORIES.has(ev.category) ||
      typeof ev.createdAtMs !== 'number' ||
      !Number.isFinite(ev.createdAtMs) ||
      typeof ev.titleKey !== 'string' ||
      typeof ev.summaryKey !== 'string'
    ) {
      continue;
    }
    const assetKind =
      ev.assetKind === 'stock' ||
      ev.assetKind === 'crypto' ||
      ev.assetKind === 'sector' ||
      ev.assetKind === 'macro'
        ? ev.assetKind
        : 'macro';
    const impactTone =
      ev.impactTone === 'positive' || ev.impactTone === 'negative' || ev.impactTone === 'neutral'
        ? ev.impactTone
        : 'neutral';
    const params: Record<string, string | number> = {};
    if (ev.params && typeof ev.params === 'object') {
      for (const [k, v] of Object.entries(ev.params)) {
        if (typeof v === 'string' || (typeof v === 'number' && Number.isFinite(v))) {
          params[k] = v;
        }
      }
    }
    seen.add(ev.id);
    out.push({
      id: ev.id,
      assetId: typeof ev.assetId === 'string' ? ev.assetId : null,
      assetKind,
      ...(typeof ev.sectorId === 'string' && VALID_SECTORS.has(ev.sectorId)
        ? { sectorId: ev.sectorId as MarketSectorId }
        : {}),
      category: ev.category as FinancialMarketEventCategory,
      createdAtMs: ev.createdAtMs,
      titleKey: ev.titleKey,
      summaryKey: ev.summaryKey,
      params,
      impactTone,
    });
    if (out.length >= FINANCIAL_MARKET_CONFIG.MAX_MARKET_EVENTS) break;
  }
  return out;
}

export function normalizeMarketStateForSchemaV17(
  market: MarketState,
  rng: SeededRngState,
  nowMs: TimestampMs,
  options?: EnsureCatalogMarketOptions,
): readonly [MarketState, SeededRngState] {
  let currentRng = rng;
  const marketSeed = rng.seed;
  const lastUpdatedAtMs =
    typeof market.lastUpdatedAtMs === 'number' && Number.isFinite(market.lastUpdatedAtMs)
      ? market.lastUpdatedAtMs
      : nowMs;

  let changed = false;
  const nextStocks: Record<string, MarketAssetPriceState> = {};
  const nextCrypto: Record<string, MarketAssetPriceState> = {};

  const normalizeGroup = (
    specs: readonly PrecomputedRegimeAssetSpec[],
    source: Readonly<Record<string, MarketAssetPriceState>> | undefined,
    dest: Record<string, MarketAssetPriceState>,
    indexOffset: number,
  ) => {
    for (let i = 0; i < specs.length; i += 1) {
      const spec = specs[i]!;
      const existing = source?.[spec.id];
      if (!existing || !isFiniteMoneyString(existing.currentPrice)) {
        const initialRegime =
          MARKET_REGIME_ORDER[(i + indexOffset) % MARKET_REGIME_ORDER.length] ?? 'calm';
        dest[spec.id] = buildMissingRegimeAsset(spec, marketSeed, lastUpdatedAtMs, initialRegime);
        changed = true;
        continue;
      }

      const currentPrice = toAssetPriceString(toDecimal(existing.currentPrice));
      const previousPrice = isFiniteMoneyString(existing.previousPrice)
        ? toAssetPriceString(toDecimal(existing.previousPrice))
        : currentPrice;

      const rawHist = Array.isArray(existing.history)
        ? existing.history.filter(isFiniteMoneyString).map((h) => toAssetPriceString(toDecimal(h)))
        : [];
      const history = rawHist.length > 0 ? rawHist.slice(-MAX_HISTORY_15S) : [currentPrice];

      const rawHist1m = Array.isArray(existing.history1m)
        ? existing.history1m.filter(isFiniteMoneyString).map((h) => toAssetPriceString(toDecimal(h)))
        : [];
      const history1m =
        rawHist1m.length > 0
          ? rawHist1m.slice(-MAX_HISTORY_1M)
          : deriveHonestHistory1mFromLegacy(history, currentPrice);

      const candles15m = normalizeCandles15m(
        existing.candles15m,
        history,
        lastUpdatedAtMs,
        currentPrice,
      );

      const { runtime, repaired } = normalizeRuntimeState(
        existing.runtime,
        spec,
        currentPrice,
        marketSeed,
        lastUpdatedAtMs,
        i + indexOffset,
      );

      if (
        repaired ||
        !existing.history1m ||
        !existing.candles15m ||
        history.length !== (existing.history?.length ?? 0) ||
        previousPrice !== existing.previousPrice ||
        currentPrice !== existing.currentPrice
      ) {
        changed = true;
      }

      dest[spec.id] = {
        currentPrice,
        previousPrice,
        history,
        history1m,
        candles15m,
        runtime,
      };
    }
  };

  normalizeGroup(PRECOMPUTED_STOCK_SPECS, market.stocks, nextStocks, 0);
  normalizeGroup(PRECOMPUTED_CRYPTO_SPECS, market.crypto, nextCrypto, PRECOMPUTED_STOCK_SPECS.length);

  // Preserve commodities & backfill cleanly just like pre-v17.
  const rawCommodities = (market.commodities ?? {}) as Partial<
    Record<VaultAssetId, MarketAssetPriceState>
  >;
  const nextCommodities: Record<VaultAssetId, MarketAssetPriceState> = {
    ...(rawCommodities as Record<VaultAssetId, MarketAssetPriceState>),
  };

  for (const spec of VAULT_COMMODITY_CATALOG) {
    const existing = rawCommodities[spec.id];
    if (!existing) {
      if (options?.anchorNewCommoditiesToFair) {
        const [, , anchoredHistory, nextRng] = generateCommodityHistory(
          spec.fairPrice,
          spec.volatility,
          spec.minFactor,
          spec.maxFactor,
          INITIAL_HISTORY_POINTS - 1,
          currentRng,
          spec.fairPrice,
        );
        currentRng = nextRng;
        nextCommodities[spec.id] = {
          currentPrice: spec.fairPrice,
          previousPrice: anchoredHistory[anchoredHistory.length - 2] ?? spec.fairPrice,
          history: anchoredHistory,
        };
      } else {
        const [price, prev, history, nextRng] = generateCommodityHistory(
          spec.fairPrice,
          spec.volatility,
          spec.minFactor,
          spec.maxFactor,
          INITIAL_HISTORY_POINTS - 1,
          currentRng,
        );
        currentRng = nextRng;
        nextCommodities[spec.id] = { currentPrice: price, previousPrice: prev, history };
      }
      changed = true;
    } else if (existing.history.length < INITIAL_HISTORY_POINTS) {
      const missingSteps = INITIAL_HISTORY_POINTS - existing.history.length - 1;
      const [, , prefixHistory, nextRng] = generateCommodityHistory(
        spec.fairPrice,
        spec.volatility,
        spec.minFactor,
        spec.maxFactor,
        Math.max(0, missingSteps),
        currentRng,
        existing.history[0] ?? existing.currentPrice,
      );
      currentRng = nextRng;
      nextCommodities[spec.id] = {
        ...existing,
        history: [...prefixHistory, ...existing.history].slice(-MAX_HISTORY_15S),
      };
      changed = true;
    }
  }

  const tickCounter =
    typeof market.tickCounter === 'number' && Number.isInteger(market.tickCounter) && market.tickCounter >= 0
      ? market.tickCounter
      : 0;
  const lastMacroShock =
    typeof market.lastMacroShock === 'number' && Number.isFinite(market.lastMacroShock)
      ? market.lastMacroShock
      : 0;

  const lastSectorShocks: Partial<Record<MarketSectorId, number>> = {};
  if (market.lastSectorShocks && typeof market.lastSectorShocks === 'object') {
    for (const [k, v] of Object.entries(market.lastSectorShocks)) {
      if (VALID_SECTORS.has(k) && typeof v === 'number' && Number.isFinite(v)) {
        lastSectorShocks[k as MarketSectorId] = v;
      }
    }
  }

  const events = normalizeMarketEvents(market.events);

  const lastEventAtByAsset: Record<string, TimestampMs> = {};
  if (market.lastEventAtByAsset && typeof market.lastEventAtByAsset === 'object') {
    for (const [k, v] of Object.entries(market.lastEventAtByAsset)) {
      if (VALID_FINANCIAL_ASSET_IDS.has(k) && typeof v === 'number' && Number.isFinite(v)) {
        lastEventAtByAsset[k] = v;
      }
    }
  }

  const watchlistSet = new Set<string>();
  if (Array.isArray(market.watchlist)) {
    for (const id of market.watchlist) {
      if (typeof id === 'string' && VALID_FINANCIAL_ASSET_IDS.has(id)) {
        watchlistSet.add(id);
      }
    }
  }
  const watchlist = [...watchlistSet];

  const watchlistChanged =
    !Array.isArray(market.watchlist) ||
    watchlist.length !== market.watchlist.length ||
    watchlist.some((id, idx) => id !== market.watchlist![idx]);

  if (
    !changed &&
    !watchlistChanged &&
    market.commodities &&
    market.tickCounter !== undefined &&
    market.lastMacroShock !== undefined &&
    market.lastSectorShocks !== undefined &&
    market.events !== undefined &&
    market.lastEventAtByAsset !== undefined &&
    market.watchlist !== undefined
  ) {
    return [market, currentRng] as const;
  }

  return [
    {
      stocks: nextStocks,
      crypto: nextCrypto,
      commodities: nextCommodities,
      lastUpdatedAtMs,
      tickCounter,
      lastMacroShock,
      lastSectorShocks,
      events,
      lastEventAtByAsset,
      watchlist,
    },
    currentRng,
  ] as const;
}

export function ensureCatalogMarketEntries(
  market: MarketState,
  rng: SeededRngState,
  nowMs: TimestampMs,
  options?: EnsureCatalogMarketOptions,
): readonly [MarketState, SeededRngState] {
  return normalizeMarketStateForSchemaV17(market, rng, nowMs, options);
}

export function createInitialMarketState(
  rng: SeededRngState,
  nowMs: TimestampMs,
): readonly [MarketState, SeededRngState] {
  let currentRng = rng;
  const marketSeed = rng.seed;
  const warmupTicks = FINANCIAL_MARKET_CONFIG.WARMUP_TICKS_15S;
  const warmupStartMs = nowMs - warmupTicks * ECONOMY_CONFIG.MARKET_TICK_INTERVAL_MS;

  const baseStocks: Record<string, MarketAssetPriceState> = {};
  for (let i = 0; i < PRECOMPUTED_STOCK_SPECS.length; i += 1) {
    const spec = PRECOMPUTED_STOCK_SPECS[i]!;
    const startRegime = MARKET_REGIME_ORDER[i % MARKET_REGIME_ORDER.length] ?? 'calm';
    baseStocks[spec.id] = buildMissingRegimeAsset(spec, marketSeed, warmupStartMs, startRegime);
  }

  const baseCrypto: Record<string, MarketAssetPriceState> = {};
  for (let i = 0; i < PRECOMPUTED_CRYPTO_SPECS.length; i += 1) {
    const spec = PRECOMPUTED_CRYPTO_SPECS[i]!;
    const startRegime =
      MARKET_REGIME_ORDER[(i + PRECOMPUTED_STOCK_SPECS.length) % MARKET_REGIME_ORDER.length] ??
      'calm';
    baseCrypto[spec.id] = buildMissingRegimeAsset(spec, marketSeed, warmupStartMs, startRegime);
  }

  const baseCommodities = {} as Record<VaultAssetId, MarketAssetPriceState>;
  for (const spec of VAULT_COMMODITY_CATALOG) {
    const [price, prev, history, nextRng] = generateCommodityHistory(
      spec.fairPrice,
      spec.volatility,
      spec.minFactor,
      spec.maxFactor,
      INITIAL_HISTORY_POINTS - 1,
      currentRng,
    );
    currentRng = nextRng;
    baseCommodities[spec.id] = { currentPrice: price, previousPrice: prev, history };
  }

  const buffers = createMarketWorkingBuffers({
    stocks: baseStocks,
    crypto: baseCrypto,
    commodities: baseCommodities,
    lastUpdatedAtMs: warmupStartMs,
    tickCounter: 0,
    lastMacroShock: 0,
    lastSectorShocks: {},
    events: [],
    lastEventAtByAsset: {},
    watchlist: [],
  });

  // Warm up stocks/crypto over 2 hours (480 x 15s = 120 x 1m = 8 x 15m candles).
  let warmupRng = currentRng;
  for (let s = 0; s < warmupTicks; s += 1) {
    const nextTickCounter = buffers.tickCounter + 1;
    const tickMs = buffers.lastUpdatedAtMs + ECONOMY_CONFIG.MARKET_TICK_INTERVAL_MS;
    const isMinuteBoundary = nextTickCounter % SUBTICKS_PER_MINUTE === 0;
    if (isMinuteBoundary) {
      const [macroZ, r1] = nextNormal(warmupRng);
      warmupRng = r1;
      buffers.lastMacroShock = macroZ * FINANCIAL_MARKET_CONFIG.MACRO_SHOCK_STD_PER_MIN;
      const nextSectors: Partial<Record<MarketSectorId, number>> = {};
      for (let k = 0; k < MARKET_SECTOR_ORDER.length; k += 1) {
        const secId = MARKET_SECTOR_ORDER[k]!;
        const [secZ, r2] = nextNormal(warmupRng);
        warmupRng = r2;
        nextSectors[secId] = secZ * FINANCIAL_MARKET_CONFIG.SECTOR_SHOCK_STD_PER_MIN;
      }
      buffers.lastSectorShocks = nextSectors;
    }

    for (let i = 0; i < PRECOMPUTED_STOCK_SPECS.length; i += 1) {
      const spec = PRECOMPUTED_STOCK_SPECS[i]!;
      stepSingleRegimeAsset(
        buffers,
        spec,
        buffers.stocks[spec.id]!,
        'recovery',
        tickMs,
        nextTickCounter,
        isMinuteBoundary,
        false,
      );
    }
    for (let i = 0; i < PRECOMPUTED_CRYPTO_SPECS.length; i += 1) {
      const spec = PRECOMPUTED_CRYPTO_SPECS[i]!;
      stepSingleRegimeAsset(
        buffers,
        spec,
        buffers.crypto[spec.id]!,
        'recovery',
        tickMs,
        nextTickCounter,
        isMinuteBoundary,
        false,
      );
    }

    buffers.tickCounter = nextTickCounter;
    buffers.lastUpdatedAtMs = tickMs;
  }

  const finalized = finalizeMarketWorkingBuffers(buffers);
  // Keep initial 15s history length at 120 points to match established chart/test expectations.
  const trimmedStocks: Record<string, MarketAssetPriceState> = {};
  for (const spec of PRECOMPUTED_STOCK_SPECS) {
    const entry = finalized.stocks[spec.id]!;
    trimmedStocks[spec.id] = {
      ...entry,
      history: entry.history.slice(-INITIAL_HISTORY_POINTS),
    };
  }
  const trimmedCrypto: Record<string, MarketAssetPriceState> = {};
  for (const spec of PRECOMPUTED_CRYPTO_SPECS) {
    const entry = finalized.crypto[spec.id]!;
    trimmedCrypto[spec.id] = {
      ...entry,
      history: entry.history.slice(-INITIAL_HISTORY_POINTS),
    };
  }

  return [
    {
      ...finalized,
      stocks: trimmedStocks,
      crypto: trimmedCrypto,
      commodities: baseCommodities,
      lastUpdatedAtMs: nowMs,
      tickCounter: 0,
      events: [],
      lastEventAtByAsset: {},
      watchlist: [],
    },
    warmupRng,
  ] as const;
}

export function advanceMarketPrices(state: GameState, nowMs: TimestampMs): GameState {
  const elapsedMs = Math.max(0, nowMs - state.market.lastUpdatedAtMs);
  const steps = Math.floor(elapsedMs / ECONOMY_CONFIG.MARKET_TICK_INTERVAL_MS);
  if (steps <= 0) {
    return state;
  }

  const buffers = createMarketWorkingBuffers(state.market);
  let currentRng = getDomainRng(state, 'market');
  const cyclePhase = state.economy.cyclePhase;
  const activeEvents = state.economy.activeEvents;

  for (let s = 0; s < steps; s += 1) {
    currentRng = stepMarketWorkingBuffers(buffers, currentRng, cyclePhase, {
      activeEvents,
      emitEvents: true,
    });
  }

  return {
    ...state,
    market: finalizeMarketWorkingBuffers(buffers),
    ...withDomainRng(state, 'market', currentRng),
  };
}
