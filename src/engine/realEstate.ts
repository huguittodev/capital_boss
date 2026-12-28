import { ECONOMY_CONFIG } from '@/config/economy';
import {
  REAL_ESTATE_CONFIG,
  findRealEstateSpec,
  type RealEstateSpec,
} from '@/config/markets';

import {
  MoneyDecimal,
  ZERO_MONEY,
  addMoney,
  gteMoney,
  subMoney,
  toDecimal,
  toMoneyString,
  type MoneyString,
} from './money';
import type { SeededRngState } from './prng';
import type {
  EngineFailureReason,
  GameState,
  OwnedProperty,
  PropertyArchetypeId,
  PropertyDemandLevel,
  PropertyRenovationTrack,
  TimestampMs,
} from './types';

type MoneyDecimalValue = InstanceType<typeof MoneyDecimal>;

const MULBERRY32_INCREMENT = 0x6d2b79f5;
const VALID_DEMAND_LEVELS = new Set<string>(['low', 'medium', 'high']);
const VALID_RENOVATION_TRACKS = new Set<string>(['rental', 'value']);

const ONE_DEC = toDecimal(1);
const FACTOR_MIN_DEC = toDecimal(REAL_ESTATE_CONFIG.RENTAL_FACTOR_MIN);
const FACTOR_MAX_DEC = toDecimal(REAL_ESTATE_CONFIG.RENTAL_FACTOR_MAX);
const MAX_RESALE_DEC = toDecimal(REAL_ESTATE_CONFIG.MAX_RESALE_RECOVERY);
const RENTAL_TRACK_BOOST_DEC = toDecimal(REAL_ESTATE_CONFIG.RENOVATION_TRACKS.rental.rentBoostFraction);
const VALUE_TRACK_BOOST_DEC = toDecimal(REAL_ESTATE_CONFIG.RENOVATION_TRACKS.value.rentBoostFraction);
const VALUE_RESALE_BONUS_DEC = toDecimal(
  REAL_ESTATE_CONFIG.RENOVATION_TRACKS.value.resaleBonusPerLevel,
);
const LEGACY_RESALE_FACTOR_DEC = toDecimal(ECONOMY_CONFIG.REAL_ESTATE_RESALE_FACTOR);

function fnv1a32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

function splitmix32Mix(value: number): number {
  let z = (value + 0x9e3779b9) | 0;
  z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
  z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
  return (z ^ (z >>> 16)) >>> 0;
}

function hashDomainToUnitFloat(domainString: string): number {
  return splitmix32Mix(fnv1a32(domainString)) / 4294967296;
}

/**
 * Recovers the original uint32 gameplay seed from a Mulberry32 state cursor.
 * Exact inverse of `nextFloat`'s additive LCG counter modulo 2^32.
 */
export function deriveImmutableRealEstateSeedFromRng(
  rng: SeededRngState | undefined,
): number {
  if (!rng || typeof rng.seed !== 'number' || !Number.isFinite(rng.seed)) {
    return 1;
  }
  const safeCalls =
    typeof rng.calls === 'number' && Number.isFinite(rng.calls) && rng.calls >= 0
      ? Math.floor(rng.calls)
      : 0;
  return ((rng.seed >>> 0) - Math.imul(safeCalls, MULBERRY32_INCREMENT)) >>> 0;
}

export function getImmutableRealEstateSeed(
  state: Pick<GameState, 'realEstateSeed' | 'rng' | 'rngStreams'>,
): number {
  if (
    typeof state.realEstateSeed === 'number' &&
    Number.isFinite(state.realEstateSeed) &&
    Number.isInteger(state.realEstateSeed)
  ) {
    return state.realEstateSeed >>> 0;
  }
  return deriveImmutableRealEstateSeedFromRng(state.rngStreams?.gameplay ?? state.rng);
}

/**
 * Derives a deterministic, centered triangular rental uncertainty factor in [0.8800, 1.1200]
 * using two independent domain-separated hash samples keyed strictly by (saveSeed, propertyId).
 * Never touches Math.random(), wall-clock time, or any live PRNG stream.
 * Internal engine function — do not expose pre-purchase results to UI previews.
 */
export function deriveRealEstateRentalFactor(saveSeed: number, propertyId: string): string {
  const normalizedSeed = (Number.isFinite(saveSeed) ? saveSeed : 1) >>> 0;
  const u1 = hashDomainToUnitFloat(`cb:re:lease:v1:u1:${normalizedSeed}:${propertyId}`);
  const u2 = hashDomainToUnitFloat(`cb:re:lease:v1:u2:${normalizedSeed}:${propertyId}`);
  const tri = (u1 + u2) / 2;
  const minNum = 0.88;
  const spanNum = 0.24;
  const raw = toDecimal(minNum).plus(toDecimal(spanNum).times(toDecimal(tri)));
  const rounded = raw.toDecimalPlaces(4, MoneyDecimal.ROUND_HALF_EVEN);
  const clamped = MoneyDecimal.min(FACTOR_MAX_DEC, MoneyDecimal.max(FACTOR_MIN_DEC, rounded));
  return clamped.toFixed(4);
}

export function isValidDemandLevel(value: unknown): value is PropertyDemandLevel {
  return typeof value === 'string' && VALID_DEMAND_LEVELS.has(value);
}

export function isValidRenovationTrack(value: unknown): value is PropertyRenovationTrack {
  return typeof value === 'string' && VALID_RENOVATION_TRACKS.has(value);
}

export function isLegacyOwnedProperty(owned: OwnedProperty): boolean {
  return owned.economicModel !== REAL_ESTATE_CONFIG.ECONOMIC_MODEL_R2;
}

export function getPropertyKnownPrePurchaseRentDec(
  spec: RealEstateSpec,
  demandOverride?: PropertyDemandLevel,
): MoneyDecimalValue {
  const archetypeFactor = toDecimal(REAL_ESTATE_CONFIG.ARCHETYPES[spec.archetype].rentalFactor);
  const demandLevel = demandOverride ?? spec.demand;
  const demandFactor = toDecimal(REAL_ESTATE_CONFIG.DEMAND_MODIFIERS[demandLevel]);
  return toDecimal(spec.baseHourlyRent).times(archetypeFactor).times(demandFactor);
}

export interface PropertyEstimatedRentRange {
  readonly knownRent: MoneyString;
  readonly estimatedMinRent: MoneyString;
  readonly estimatedMaxRent: MoneyString;
}

/**
 * Computes the guaranteed pre-purchase rental estimate range around `knownRent`
 * (after archetype & demand modifiers). Uses outward rounding (floor min / ceil max)
 * so every realized actualHourlyRent strictly satisfies min <= actual <= max.
 */
export function getPropertyEstimatedRentRange(
  spec: RealEstateSpec,
  demandOverride?: PropertyDemandLevel,
): PropertyEstimatedRentRange {
  const knownDec = getPropertyKnownPrePurchaseRentDec(spec, demandOverride);
  const minDec = knownDec.times(FACTOR_MIN_DEC).toDecimalPlaces(2, MoneyDecimal.ROUND_DOWN);
  const maxDec = knownDec.times(FACTOR_MAX_DEC).toDecimalPlaces(2, MoneyDecimal.ROUND_UP);
  return {
    knownRent: toMoneyString(knownDec),
    estimatedMinRent: toMoneyString(minDec),
    estimatedMaxRent: toMoneyString(maxDec),
  };
}

export function computeContractedBaseRent(
  spec: RealEstateSpec,
  demand: PropertyDemandLevel,
  rentalMultiplier: string,
): MoneyString {
  const knownDec = getPropertyKnownPrePurchaseRentDec(spec, demand);
  return toMoneyString(knownDec.times(toDecimal(rentalMultiplier)));
}

export interface PropertyRenovationBreakdown {
  readonly total: number;
  readonly legacyCount: number;
  readonly rentalCount: number;
  readonly valueCount: number;
  readonly renovations: readonly PropertyRenovationTrack[];
}

export function getPropertyRenovationCounts(owned: OwnedProperty): PropertyRenovationBreakdown {
  const maxUpgrades = ECONOMY_CONFIG.REAL_ESTATE_MAX_UPGRADES;
  const cleanRenovations = Array.isArray(owned.renovations)
    ? owned.renovations.filter(isValidRenovationTrack)
    : [];

  let legacyCount: number;
  if (
    typeof owned.legacyUpgradeCount === 'number' &&
    Number.isInteger(owned.legacyUpgradeCount) &&
    owned.legacyUpgradeCount >= 0
  ) {
    legacyCount = Math.min(maxUpgrades, owned.legacyUpgradeCount);
  } else if (isLegacyOwnedProperty(owned)) {
    const rawLevel =
      typeof owned.upgradeLevel === 'number' && Number.isFinite(owned.upgradeLevel)
        ? Math.max(0, Math.floor(owned.upgradeLevel))
        : 0;
    legacyCount = Math.min(maxUpgrades, Math.max(0, rawLevel - cleanRenovations.length));
  } else {
    legacyCount = 0;
  }

  const remainingSlots = Math.max(0, maxUpgrades - legacyCount);
  const boundedRenovations = cleanRenovations.slice(0, remainingSlots);
  let rentalCount = 0;
  let valueCount = 0;
  for (let i = 0; i < boundedRenovations.length; i += 1) {
    if (boundedRenovations[i] === 'value') {
      valueCount += 1;
    } else {
      rentalCount += 1;
    }
  }

  return {
    total: legacyCount + boundedRenovations.length,
    legacyCount,
    rentalCount,
    valueCount,
    renovations: boundedRenovations,
  };
}

function parseFiniteNonNegativeMoney(value: unknown): MoneyString | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!/^\d+(\.\d+)?$/.test(trimmed)) return null;
  try {
    const dec = new MoneyDecimal(trimmed);
    if (!dec.isFinite() || dec.isNegative()) return null;
    return toMoneyString(dec);
  } catch {
    return null;
  }
}

function parseValidRentalMultiplier(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!/^\d+(\.\d+)?$/.test(trimmed)) return null;
  try {
    const dec = new MoneyDecimal(trimmed);
    if (!dec.isFinite() || dec.lessThan(FACTOR_MIN_DEC) || dec.greaterThan(FACTOR_MAX_DEC)) {
      return null;
    }
    return dec.toDecimalPlaces(4, MoneyDecimal.ROUND_HALF_EVEN).toFixed(4);
  } catch {
    return null;
  }
}

export function getPropertyContractBaseRentDec(
  owned: OwnedProperty,
  spec: RealEstateSpec,
): MoneyDecimalValue {
  if (isLegacyOwnedProperty(owned)) {
    return toDecimal(spec.legacyBaseHourlyRent ?? spec.baseHourlyRent);
  }
  const parsed = parseFiniteNonNegativeMoney(owned.contractedBaseRent);
  if (parsed !== null && toDecimal(parsed).greaterThan(0)) {
    return toDecimal(parsed);
  }
  const demand = isValidDemandLevel(owned.demandAtPurchase) ? owned.demandAtPurchase : spec.demand;
  const mult = parseValidRentalMultiplier(owned.rentalMultiplier) ?? '1.0000';
  return toDecimal(computeContractedBaseRent(spec, demand, mult));
}

export function computeOwnedPropertyHourlyRentDec(
  owned: OwnedProperty,
  spec: RealEstateSpec,
): MoneyDecimalValue {
  const baseDec = getPropertyContractBaseRentDec(owned, spec);
  const counts = getPropertyRenovationCounts(owned);
  const legacyBoost = toDecimal(spec.rentBoostPerUpgrade).times(counts.legacyCount);
  const rentalBoost = RENTAL_TRACK_BOOST_DEC.times(counts.rentalCount);
  const valueBoost = VALUE_TRACK_BOOST_DEC.times(counts.valueCount);
  return baseDec.times(ONE_DEC.plus(legacyBoost).plus(rentalBoost).plus(valueBoost));
}

export function getPropertyResaleRecoveryFactorDec(
  owned: OwnedProperty,
  spec: RealEstateSpec,
): MoneyDecimalValue {
  const baseRecovery = isLegacyOwnedProperty(owned)
    ? LEGACY_RESALE_FACTOR_DEC
    : toDecimal(REAL_ESTATE_CONFIG.ARCHETYPES[spec.archetype].baseResaleRecovery);
  const counts = getPropertyRenovationCounts(owned);
  const withBonus = baseRecovery.plus(VALUE_RESALE_BONUS_DEC.times(counts.valueCount));
  return MoneyDecimal.min(MAX_RESALE_DEC, withBonus);
}

/**
 * Returns true when a property's resale recovery ratio has already reached the maximum
 * cap (`0.95`), meaning an additional value-focused renovation would provide zero extra
 * resale benefit over rental-focused renovation at the same cost and lower rent gain.
 */
export function isValueRenovationCapReached(
  owned: OwnedProperty,
  spec: RealEstateSpec,
): boolean {
  return getPropertyResaleRecoveryFactorDec(owned, spec).greaterThanOrEqualTo(MAX_RESALE_DEC);
}

/**
 * Computes authoritative property resale proceeds using ROUND_DOWN to 2 decimal places
 * so rounding can never fabricate zero-time resale profit.
 */
export function computeOwnedPropertyResaleValue(
  owned: OwnedProperty,
  spec: RealEstateSpec,
): MoneyString {
  const factorDec = getPropertyResaleRecoveryFactorDec(owned, spec);
  const investedDec = toDecimal(owned.investedTotal);
  const raw = investedDec.times(factorDec).toDecimalPlaces(2, MoneyDecimal.ROUND_DOWN);
  return toMoneyString(MoneyDecimal.max(toDecimal(0), raw));
}

export function getPropertyRenovationCost(
  spec: RealEstateSpec,
  currentUpgradeLevel: number,
): MoneyString | null {
  if (
    !Number.isInteger(currentUpgradeLevel) ||
    currentUpgradeLevel < 0 ||
    currentUpgradeLevel >= ECONOMY_CONFIG.REAL_ESTATE_MAX_UPGRADES
  ) {
    return null;
  }
  const ratio = REAL_ESTATE_CONFIG.RENOVATION_COST_RATIOS[currentUpgradeLevel];
  if (!ratio) {
    return null;
  }
  return toMoneyString(toDecimal(spec.price).times(toDecimal(ratio)));
}

export interface RealEstatePurchaseQuote {
  readonly ok: boolean;
  readonly reason?: EngineFailureReason;
  readonly propertyId: string;
  readonly purchaseCost: MoneyString;
  readonly archetype: PropertyArchetypeId;
  readonly demand: PropertyDemandLevel;
  readonly estimatedMinRent: MoneyString;
  readonly estimatedMaxRent: MoneyString;
  readonly isOwned: boolean;
  readonly previouslyOwned: boolean;
  readonly canAfford: boolean;
}

/**
 * Pure pre-purchase quote. NEVER leaks the hidden realized rental multiplier or actual rent.
 */
export function quoteRealEstatePurchase(
  state: GameState,
  propertyId: string,
): RealEstatePurchaseQuote | null {
  const spec = findRealEstateSpec(propertyId);
  if (!spec) {
    return null;
  }
  const isOwned = state.ownedProperties.some((p) => p.propertyId === propertyId);
  const previouslyOwned = Boolean(state.ownedPropertyHistory?.includes(propertyId));
  const range = getPropertyEstimatedRentRange(spec);
  const canAfford = gteMoney(state.profile.balance, spec.price);
  let reason: EngineFailureReason | undefined;
  if (isOwned) {
    reason = 'already_owned';
  } else if (!canAfford) {
    reason = 'insufficient_funds';
  }
  return {
    ok: !isOwned && canAfford,
    reason,
    propertyId: spec.id,
    purchaseCost: spec.price,
    archetype: spec.archetype,
    demand: spec.demand,
    estimatedMinRent: range.estimatedMinRent,
    estimatedMaxRent: range.estimatedMaxRent,
    isOwned,
    previouslyOwned,
    canAfford,
  };
}

export interface RealEstateRenovationQuote {
  readonly ok: boolean;
  readonly isEligible: boolean;
  readonly reason?: EngineFailureReason;
  readonly propertyId: string;
  readonly track: PropertyRenovationTrack;
  readonly currentLevel: number;
  readonly nextLevel: number;
  readonly cost: MoneyString;
  readonly currentHourlyRent: MoneyString;
  readonly expectedHourlyRent: MoneyString;
  readonly addedHourlyRent: MoneyString;
  readonly currentResaleValue: MoneyString;
  readonly expectedResaleValue: MoneyString;
  readonly addedResaleValue: MoneyString;
  readonly extraResaleOverRental: MoneyString;
  readonly currentResaleRecoveryPct: number;
  readonly expectedResaleRecoveryPct: number;
  readonly canAfford: boolean;
}

export function quoteRealEstateRenovation(
  state: GameState,
  propertyId: string,
  track: PropertyRenovationTrack,
): RealEstateRenovationQuote | null {
  if (!isValidRenovationTrack(track)) {
    return null;
  }
  const existing = state.ownedProperties.find((p) => p.propertyId === propertyId);
  const spec = findRealEstateSpec(propertyId);
  if (!existing || !spec) {
    return null;
  }
  const counts = getPropertyRenovationCounts(existing);
  const currentRentDec = computeOwnedPropertyHourlyRentDec(existing, spec);
  const currentHourlyRent = toMoneyString(currentRentDec);
  const currentResaleFactor = getPropertyResaleRecoveryFactorDec(existing, spec);
  const currentResaleValue = computeOwnedPropertyResaleValue(existing, spec);

  if (counts.total >= ECONOMY_CONFIG.REAL_ESTATE_MAX_UPGRADES) {
    return {
      ok: false,
      isEligible: false,
      reason: 'max_level_reached',
      propertyId,
      track,
      currentLevel: counts.total,
      nextLevel: counts.total,
      cost: ZERO_MONEY,
      currentHourlyRent,
      expectedHourlyRent: currentHourlyRent,
      addedHourlyRent: ZERO_MONEY,
      currentResaleValue,
      expectedResaleValue: currentResaleValue,
      addedResaleValue: ZERO_MONEY,
      extraResaleOverRental: ZERO_MONEY,
      currentResaleRecoveryPct: currentResaleFactor.times(100).toNumber(),
      expectedResaleRecoveryPct: currentResaleFactor.times(100).toNumber(),
      canAfford: false,
    };
  }

  const cost = getPropertyRenovationCost(spec, counts.total);
  if (cost === null) {
    return null;
  }

  const nextInvested = addMoney(existing.investedTotal, cost);
  const projected: OwnedProperty = {
    ...existing,
    upgradeLevel: counts.total + 1,
    investedTotal: nextInvested,
    legacyUpgradeCount: counts.legacyCount,
    renovations: [...counts.renovations, track],
  };
  const rentalProjected: OwnedProperty = {
    ...existing,
    upgradeLevel: counts.total + 1,
    investedTotal: nextInvested,
    legacyUpgradeCount: counts.legacyCount,
    renovations: [...counts.renovations, 'rental'],
  };

  const expectedRentDec = computeOwnedPropertyHourlyRentDec(projected, spec);
  const expectedHourlyRent = toMoneyString(expectedRentDec);
  const addedHourlyRent = subMoney(expectedHourlyRent, currentHourlyRent);
  const expectedResaleFactor = getPropertyResaleRecoveryFactorDec(projected, spec);
  const expectedResaleValue = computeOwnedPropertyResaleValue(projected, spec);
  const rentalExpectedResaleValue = computeOwnedPropertyResaleValue(rentalProjected, spec);
  const addedResaleValue = subMoney(expectedResaleValue, currentResaleValue);
  const extraResaleOverRental = subMoney(expectedResaleValue, rentalExpectedResaleValue);
  const canAfford = gteMoney(state.profile.balance, cost);

  const valueCapReached = track === 'value' && isValueRenovationCapReached(existing, spec);
  const isEligible = !valueCapReached;
  const reason: EngineFailureReason | undefined = valueCapReached
    ? 'value_renovation_cap_reached'
    : canAfford
      ? undefined
      : 'insufficient_funds';

  return {
    ok: isEligible && canAfford,
    isEligible,
    reason,
    propertyId,
    track,
    currentLevel: counts.total,
    nextLevel: counts.total + 1,
    cost,
    currentHourlyRent,
    expectedHourlyRent,
    addedHourlyRent,
    currentResaleValue,
    expectedResaleValue,
    addedResaleValue,
    extraResaleOverRental,
    currentResaleRecoveryPct: currentResaleFactor.times(100).toNumber(),
    expectedResaleRecoveryPct: expectedResaleFactor.times(100).toNumber(),
    canAfford,
  };
}

export interface RealEstateSaleQuote {
  readonly ok: true;
  readonly propertyId: string;
  readonly resaleValue: MoneyString;
  readonly lostHourlyRent: MoneyString;
  readonly investedTotal: MoneyString;
  readonly resaleRecoveryPct: number;
  readonly isLegacy: boolean;
}

export function quoteRealEstateSale(
  state: GameState,
  propertyId: string,
): RealEstateSaleQuote | null {
  const existing = state.ownedProperties.find((p) => p.propertyId === propertyId);
  const spec = findRealEstateSpec(propertyId);
  if (!existing || !spec) {
    return null;
  }
  const resaleFactor = getPropertyResaleRecoveryFactorDec(existing, spec);
  const resaleValue = computeOwnedPropertyResaleValue(existing, spec);
  const lostHourlyRent = toMoneyString(computeOwnedPropertyHourlyRentDec(existing, spec));
  return {
    ok: true,
    propertyId,
    resaleValue,
    lostHourlyRent,
    investedTotal: existing.investedTotal,
    resaleRecoveryPct: resaleFactor.times(100).toNumber(),
    isLegacy: isLegacyOwnedProperty(existing),
  };
}

/**
 * Deterministically validates, deduplicates, and normalizes persisted `ownedProperties`
 * entries without discarding legitimate ownership or altering legacy entitlements.
 * Safe and idempotent across repeated invocations (fixes defect RE-005).
 */
export function normalizeOwnedProperties(
  raw: unknown,
  realEstateSeed: number,
  fallbackNowMs: TimestampMs,
): OwnedProperty[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const safeNowMs = Number.isFinite(fallbackNowMs) && fallbackNowMs >= 0 ? fallbackNowMs : 0;
  const maxUpgrades = ECONOMY_CONFIG.REAL_ESTATE_MAX_UPGRADES;
  const seenIds = new Set<string>();
  const normalized: OwnedProperty[] = [];

  for (let i = 0; i < raw.length; i += 1) {
    const entry = raw[i];
    if (!entry || typeof entry !== 'object') {
      continue;
    }
    const candidate = entry as Partial<OwnedProperty>;
    if (typeof candidate.propertyId !== 'string') {
      continue;
    }
    const propertyId = candidate.propertyId.trim();
    const spec = findRealEstateSpec(propertyId);
    if (!spec || seenIds.has(propertyId)) {
      continue;
    }
    seenIds.add(propertyId);

    const safeInvested = parseFiniteNonNegativeMoney(candidate.investedTotal) ?? spec.price;
    const safePurchasedAtMs =
      typeof candidate.purchasedAtMs === 'number' &&
      Number.isFinite(candidate.purchasedAtMs) &&
      candidate.purchasedAtMs >= 0
        ? Math.floor(candidate.purchasedAtMs)
        : safeNowMs;

    const isR2 = candidate.economicModel === REAL_ESTATE_CONFIG.ECONOMIC_MODEL_R2;
    const cleanRenovations = Array.isArray(candidate.renovations)
      ? candidate.renovations.filter(isValidRenovationTrack)
      : [];

    if (!isR2) {
      let legacyCount: number;
      if (
        typeof candidate.legacyUpgradeCount === 'number' &&
        Number.isInteger(candidate.legacyUpgradeCount) &&
        candidate.legacyUpgradeCount >= 0
      ) {
        legacyCount = Math.min(maxUpgrades, candidate.legacyUpgradeCount);
      } else {
        const rawLevel =
          typeof candidate.upgradeLevel === 'number' && Number.isFinite(candidate.upgradeLevel)
            ? Math.max(0, Math.floor(candidate.upgradeLevel))
            : 0;
        legacyCount = Math.min(maxUpgrades, Math.max(0, rawLevel - cleanRenovations.length));
      }
      const boundedRenovations = cleanRenovations.slice(0, Math.max(0, maxUpgrades - legacyCount));
      const totalLevel = legacyCount + boundedRenovations.length;

      const entryOut: OwnedProperty = {
        propertyId,
        upgradeLevel: totalLevel,
        investedTotal: safeInvested,
        purchasedAtMs: safePurchasedAtMs,
        economicModel: REAL_ESTATE_CONFIG.ECONOMIC_MODEL_LEGACY,
        legacyUpgradeCount: legacyCount,
        ...(boundedRenovations.length > 0 ? { renovations: boundedRenovations } : {}),
      };
      normalized.push(entryOut);
      continue;
    }

    const demandAtPurchase: PropertyDemandLevel = isValidDemandLevel(candidate.demandAtPurchase)
      ? candidate.demandAtPurchase
      : spec.demand;
    const rentalMultiplier =
      parseValidRentalMultiplier(candidate.rentalMultiplier) ??
      deriveRealEstateRentalFactor(realEstateSeed, propertyId);
    const parsedBaseRent = parseFiniteNonNegativeMoney(candidate.contractedBaseRent);
    const contractedBaseRent =
      parsedBaseRent !== null && toDecimal(parsedBaseRent).greaterThan(0)
        ? parsedBaseRent
        : computeContractedBaseRent(spec, demandAtPurchase, rentalMultiplier);

    const legacyCount = 0;
    const boundedRenovations = cleanRenovations.slice(0, maxUpgrades);
    const totalLevel = boundedRenovations.length;

    normalized.push({
      propertyId,
      upgradeLevel: totalLevel,
      investedTotal: safeInvested,
      purchasedAtMs: safePurchasedAtMs,
      economicModel: REAL_ESTATE_CONFIG.ECONOMIC_MODEL_R2,
      rentalMultiplier,
      demandAtPurchase,
      contractedBaseRent,
      legacyUpgradeCount: legacyCount,
      renovations: boundedRenovations,
    });
  }

  return normalized;
}
