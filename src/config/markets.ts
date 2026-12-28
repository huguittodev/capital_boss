import type { MoneyString } from '@/engine/money';
import type {
  CryptoProfileId,
  EconomicCyclePhase,
  MarketAssetProfileId,
  MarketRegimeId,
  MarketSectorId,
  PropertyArchetypeId,
  PropertyDemandLevel,
  PropertyRenovationTrack,
  StockProfileId,
} from '@/engine/types';

export interface StockSpec {
  readonly id: string;
  readonly ticker: string;
  readonly name: string;
  readonly accentColor: string;
  readonly fairPrice: MoneyString;
  /** Hourly dividend yield as a fraction of current stock value (e.g. 0.024 = 2.4%/hr). */
  readonly dividendHourlyRate: number;
  readonly totalShares: number;
  /** Per-minute base log-return volatility before regime/profile multipliers. */
  readonly volatility: number;
  readonly profile: StockProfileId;
  readonly sector: MarketSectorId;
  readonly highlight?: 'dividend' | 'growth';
}

export interface RealEstateSpec {
  readonly id: string;
  readonly nameKey: string;
  readonly cityKey: string;
  readonly price: MoneyString;
  readonly baseHourlyRent: MoneyString;
  /** Pre-E4 catalog base rent preserved strictly for legacy pre-R2 owned properties (Approach A). */
  readonly legacyBaseHourlyRent?: MoneyString;
  readonly upgradeCostRatio: string;
  readonly rentBoostPerUpgrade: string;
  readonly archetype: PropertyArchetypeId;
  readonly demand: PropertyDemandLevel;
}

export interface PropertyArchetypeConfig {
  readonly rentalFactor: string;
  readonly baseResaleRecovery: string;
}

export interface PropertyRenovationTrackConfig {
  readonly rentBoostFraction: string;
  readonly resaleBonusPerLevel: string;
}

/**
 * Approved R2 — Strategic Ownership real estate configuration.
 * Phase 1.6.6.1 (E4_focused_hybrid): catalog `baseHourlyRent` values calibrated by x0.55 for
 * newly acquired properties; pre-E4 values preserved in `legacyBaseHourlyRent` for legacy_v1 saves.
 * NOTE: Value-track `resaleBonusPerLevel` uses '0.015' (+1.5pp) instead of research '0.02' (+2pp)
 * because '+0.02' allowed zero-time arbitrage on Luxury Lv0->Lv1 (0.255P resale gain > 0.250P cost).
 */
export const REAL_ESTATE_CONFIG = {
  ECONOMIC_MODEL_LEGACY: 'legacy_v1' as const,
  ECONOMIC_MODEL_R2: 'r2_v1' as const,
  RENTAL_UNCERTAINTY_SPREAD: '0.12',
  RENTAL_FACTOR_MIN: '0.88',
  RENTAL_FACTOR_MAX: '1.12',
  ARCHETYPES: {
    residential: {
      rentalFactor: '1.00',
      baseResaleRecovery: '0.90',
    },
    commercial: {
      rentalFactor: '1.06',
      baseResaleRecovery: '0.88',
    },
    luxury: {
      rentalFactor: '0.94',
      baseResaleRecovery: '0.92',
    },
  } satisfies Readonly<Record<PropertyArchetypeId, PropertyArchetypeConfig>>,
  DEMAND_MODIFIERS: {
    low: '0.94',
    medium: '1.00',
    high: '1.06',
  } satisfies Readonly<Record<PropertyDemandLevel, string>>,
  RENOVATION_COST_RATIOS: ['0.25', '0.40', '0.60'] as const,
  RENOVATION_TRACKS: {
    rental: {
      rentBoostFraction: '0.25',
      resaleBonusPerLevel: '0.00',
    },
    value: {
      rentBoostFraction: '0.14',
      resaleBonusPerLevel: '0.015',
    },
  } satisfies Readonly<Record<PropertyRenovationTrack, PropertyRenovationTrackConfig>>,
  MAX_RESALE_RECOVERY: '0.95',
} as const;

export interface CryptoSpec {
  readonly id: string;
  readonly symbol: string;
  readonly name: string;
  readonly accentColor: string;
  readonly fairPrice: MoneyString;
  /** Per-minute base log-return volatility before regime/profile multipliers. */
  readonly volatility: number;
  readonly profile: CryptoProfileId;
  readonly sector: MarketSectorId;
}

export interface MarketRegimeSpec {
  readonly id: MarketRegimeId;
  /** Per-minute drift in log-return units before profile multiplier. */
  readonly driftPerMin: number;
  /** Volatility multiplier applied to asset base volatility. */
  readonly volMult: number;
  readonly minDurationMin: number;
  readonly maxDurationMin: number;
  /** Momentum carry factor per 15s tick. */
  readonly momentumDecay: number;
}

export interface MarketProfileParams {
  readonly driftMult: number;
  readonly volMult: number;
  readonly macroBeta: number;
  readonly sectorBeta: number;
  /** Exponential blend per minute pulling referencePrice toward currentPrice. */
  readonly refAdaptPerMin: number;
  /** Gentle log-anchor pull strength per minute toward referencePrice. */
  readonly softPullStrength: number;
  /** Multiplier on crash transition probability relative to base matrix. */
  readonly crashTransitionMult: number;
  /** Clamp on absolute log-return per 15s sub-tick for numerical stability. */
  readonly maxSubtickLogStep: number;
}

export const MARKET_REGIME_ORDER: readonly MarketRegimeId[] = [
  'calm',
  'bull',
  'euphoria',
  'crash',
  'consolidation',
  'recovery',
  'stagnation',
];

export const MARKET_SECTOR_ORDER: readonly MarketSectorId[] = [
  'telecom',
  'consumer',
  'healthcare',
  'finance',
  'energy',
  'automotive',
  'tech',
  'crypto_major',
  'crypto_alt',
];

export const FINANCIAL_MARKET_CONFIG = {
  /** Number of 15s engine ticks per 1-minute regime/history1m step. */
  SUBTICKS_PER_MINUTE: 4,
  /** Retained 1-minute close samples per asset (2 hours of fine history). */
  HISTORY_1M_LENGTH: 120,
  /** Retained 15-minute OHLC candles per asset (24 hours of bounded history). */
  CANDLES_15M_LENGTH: 96,
  /** Duration of one OHLC aggregation candle in milliseconds (15 minutes). */
  CANDLE_15M_INTERVAL_MS: 900_000,
  /** Initial warmup ticks (480 x 15s = 2 hours) so new games open with organic charts. */
  WARMUP_TICKS_15S: 480,
  /** Maximum retained deterministic financial market events. */
  MAX_MARKET_EVENTS: 24,
  /** Per-asset cooldown preventing event spam on rapid transitions. */
  EVENT_ASSET_COOLDOWN_MS: 900_000,
  /**
   * Transaction fees applied PER SIDE (buy and sell independently).
   * Round-trip friction is ~0.80% for stocks and ~1.70% for cryptocurrencies.
   * Provisional pending Phase 1.6.3.3 tuning.
   */
  FEES: {
    STOCK_SIDE_RATE: '0.004',
    CRYPTO_SIDE_RATE: '0.0085',
    MIN_FEE: '0.01',
  },
  /** Standard deviations for shared 1-minute shocks drawn from rngStreams.market. */
  MACRO_SHOCK_STD_PER_MIN: 0.0013,
  SECTOR_SHOCK_STD_PER_MIN: 0.0019,
  /** Momentum update blend per 15s sub-tick. */
  MOMENTUM_BLEND: 0.09,
  MOMENTUM_CLAMP: 0.03,
  /** Domain-driven minimum hourly dividend rate for discovery tags/highlights. */
  DIVIDEND_HIGHLIGHT_MIN_RATE: 0.0045,
  /**
   * Macro cycle drift per minute added to asset log-returns (scaled by macroBeta).
   */
  MACRO_CYCLE_DRIFT_PER_MIN: {
    recovery: 0.00004,
    expansion: 0.00024,
    peak: 0.0,
    contraction: -0.00028,
  } as Readonly<Record<EconomicCyclePhase, number>>,
  /**
   * Subtle macro cycle transition weight nudges (never deterministic outcomes).
   */
  MACRO_CYCLE_TRANSITION_MULTS: {
    recovery: { recovery: 1.15, bull: 1.05, crash: 0.95 },
    expansion: { bull: 1.18, euphoria: 1.1, crash: 0.9 },
    peak: { euphoria: 1.12, crash: 1.12, stagnation: 1.08 },
    contraction: { crash: 1.18, stagnation: 1.15, bull: 0.85, euphoria: 0.78 },
  } as Readonly<Record<EconomicCyclePhase, Readonly<Partial<Record<MarketRegimeId, number>>>>>,
  /** Authoritative decimal precision for stock/crypto unit prices (cash & fees remain 2dp). */
  ASSET_PRICE_DECIMALS: 6,
  /**
   * Numerical safety limits only — intentionally far wider than normal gameplay swings
   * so they do not form exploitable fixed price corridors.
   */
  SAFETY_BOUNDS: {
    MIN_PRICE_RATIO: 0.02,
    MIN_ABSOLUTE_PRICE: '0.000001',
    MAX_PRICE_RATIO: 25.0,
    REF_MIN_RATIO: 0.15,
    REF_MAX_RATIO: 8.0,
    /** Mild probabilistic transition nudge only at extreme price/ref dislocations. */
    HIGH_DISLOCATION_RATIO: 2.6,
    LOW_DISLOCATION_RATIO: 0.35,
    DISLOCATION_TRANSITION_NUDGE: 1.05,
  },
  REGIME_SPECS: {
    calm: {
      id: 'calm',
      driftPerMin: 0.0,
      volMult: 0.55,
      minDurationMin: 35,
      maxDurationMin: 95,
      momentumDecay: 0.76,
    },
    bull: {
      id: 'bull',
      driftPerMin: 0.00142,
      volMult: 0.85,
      minDurationMin: 30,
      maxDurationMin: 85,
      momentumDecay: 0.78,
    },
    euphoria: {
      id: 'euphoria',
      driftPerMin: 0.0025,
      volMult: 1.35,
      minDurationMin: 14,
      maxDurationMin: 38,
      momentumDecay: 0.8,
    },
    crash: {
      id: 'crash',
      driftPerMin: -0.00342,
      volMult: 1.4,
      minDurationMin: 22,
      maxDurationMin: 60,
      momentumDecay: 0.78,
    },
    consolidation: {
      id: 'consolidation',
      driftPerMin: -0.0001,
      volMult: 0.65,
      minDurationMin: 35,
      maxDurationMin: 95,
      momentumDecay: 0.72,
    },
    recovery: {
      id: 'recovery',
      driftPerMin: 0.00156,
      volMult: 0.9,
      minDurationMin: 30,
      maxDurationMin: 80,
      momentumDecay: 0.78,
    },
    stagnation: {
      id: 'stagnation',
      driftPerMin: -0.00022,
      volMult: 0.45,
      minDurationMin: 50,
      maxDurationMin: 140,
      momentumDecay: 0.68,
    },
  } as Readonly<Record<MarketRegimeId, MarketRegimeSpec>>,
  /**
   * Normalized stochastic transition matrix (each row sums to 1.00).
   * Phase 1.6.3.3 calibration: slower transitions with higher post-crash stagnation
   * and realistic secondary-drop risk (recovery fails/stalls 42%: 18% crash, 24% stagnation).
   */
  REGIME_TRANSITIONS: {
    calm: { bull: 0.3, crash: 0.16, stagnation: 0.24, calm: 0.3 },
    bull: { euphoria: 0.2, calm: 0.36, crash: 0.22, consolidation: 0.22 },
    euphoria: { crash: 0.48, consolidation: 0.3, bull: 0.22 },
    crash: { consolidation: 0.38, recovery: 0.16, stagnation: 0.32, crash: 0.14 },
    consolidation: { recovery: 0.34, stagnation: 0.32, crash: 0.2, calm: 0.14 },
    recovery: { bull: 0.28, calm: 0.3, crash: 0.18, stagnation: 0.24 },
    stagnation: { calm: 0.34, recovery: 0.28, bull: 0.18, crash: 0.12, stagnation: 0.08 },
  } as Readonly<Record<MarketRegimeId, Readonly<Partial<Record<MarketRegimeId, number>>>>>,
  PROFILE_PARAMS: {
    defensive: {
      driftMult: 0.45,
      volMult: 0.85,
      macroBeta: 0.35,
      sectorBeta: 0.45,
      refAdaptPerMin: 0.002,
      softPullStrength: 0.0004,
      crashTransitionMult: 0.85,
      maxSubtickLogStep: 0.035,
    },
    bluechip: {
      driftMult: 0.55,
      volMult: 0.9,
      macroBeta: 0.5,
      sectorBeta: 0.55,
      refAdaptPerMin: 0.002,
      softPullStrength: 0.0004,
      crashTransitionMult: 0.92,
      maxSubtickLogStep: 0.04,
    },
    cyclical: {
      driftMult: 0.78,
      volMult: 0.95,
      macroBeta: 1.0,
      sectorBeta: 0.9,
      refAdaptPerMin: 0.0022,
      softPullStrength: 0.0004,
      crashTransitionMult: 1.0,
      maxSubtickLogStep: 0.048,
    },
    growth: {
      driftMult: 1.0,
      volMult: 1.0,
      macroBeta: 1.15,
      sectorBeta: 0.95,
      refAdaptPerMin: 0.0024,
      softPullStrength: 0.00035,
      crashTransitionMult: 1.05,
      maxSubtickLogStep: 0.055,
    },
    speculative: {
      driftMult: 1.15,
      volMult: 1.05,
      macroBeta: 1.25,
      sectorBeta: 1.05,
      refAdaptPerMin: 0.0026,
      softPullStrength: 0.00035,
      crashTransitionMult: 1.12,
      maxSubtickLogStep: 0.062,
    },
    major_crypto: {
      driftMult: 1.28,
      volMult: 0.98,
      macroBeta: 1.3,
      sectorBeta: 0.9,
      refAdaptPerMin: 0.0025,
      softPullStrength: 0.0003,
      crashTransitionMult: 1.06,
      maxSubtickLogStep: 0.07,
    },
    growth_crypto: {
      driftMult: 1.45,
      volMult: 1.02,
      macroBeta: 1.4,
      sectorBeta: 1.0,
      refAdaptPerMin: 0.0028,
      softPullStrength: 0.0003,
      crashTransitionMult: 1.12,
      maxSubtickLogStep: 0.078,
    },
    speculative_crypto: {
      driftMult: 1.62,
      volMult: 1.08,
      macroBeta: 1.5,
      sectorBeta: 1.1,
      refAdaptPerMin: 0.003,
      softPullStrength: 0.00025,
      crashTransitionMult: 1.18,
      maxSubtickLogStep: 0.085,
    },
  } as Readonly<Record<MarketAssetProfileId, MarketProfileParams>>,
} as const;

export const STOCK_CATALOG: readonly StockSpec[] = [
  {
    id: 'add',
    ticker: 'ADD',
    name: 'AD&D',
    accentColor: '#0EA5E9',
    fairPrice: '28.50',
    dividendHourlyRate: 0.0075,
    totalShares: 320000000,
    volatility: 0.0042,
    profile: 'bluechip',
    sector: 'telecom',
    highlight: 'dividend',
  },
  {
    id: 'naek',
    ticker: 'NAEK',
    name: 'Naek',
    accentColor: '#111827',
    fairPrice: '104.20',
    dividendHourlyRate: 0.0021875,
    totalShares: 210000000,
    volatility: 0.00798,
    profile: 'growth',
    sector: 'consumer',
    highlight: 'growth',
  },
  {
    id: 'renolt',
    ticker: 'RNLT',
    name: 'Renolt',
    accentColor: '#475569',
    fairPrice: '36.93',
    dividendHourlyRate: 0.0046875,
    totalShares: 295000000,
    volatility: 0.00567,
    profile: 'cyclical',
    sector: 'automotive',
  },
  {
    id: 'hendaji',
    ticker: 'HNDJ',
    name: 'Hendaji',
    accentColor: '#1E3A8A',
    fairPrice: '152.17',
    dividendHourlyRate: 0.004375,
    totalShares: 165000000,
    volatility: 0.00588,
    profile: 'cyclical',
    sector: 'automotive',
  },
  {
    id: 'toyoda',
    ticker: 'TYDA',
    name: 'Toyoda',
    accentColor: '#64748B',
    fairPrice: '16.71',
    dividendHourlyRate: 0.005,
    totalShares: 420000000,
    volatility: 0.00462,
    profile: 'bluechip',
    sector: 'automotive',
  },
  {
    id: 'marcedes',
    ticker: 'MRCB',
    name: 'Marcedes-Benc',
    accentColor: '#334155',
    fairPrice: '94.00',
    dividendHourlyRate: 0.0040625,
    totalShares: 185000000,
    volatility: 0.00546,
    profile: 'cyclical',
    sector: 'automotive',
  },
  {
    id: 'dmw',
    ticker: 'DMW',
    name: 'DMW',
    accentColor: '#1D4ED8',
    fairPrice: '98.78',
    dividendHourlyRate: 0.0034375,
    totalShares: 150000000,
    volatility: 0.00651,
    profile: 'cyclical',
    sector: 'automotive',
    highlight: 'growth',
  },
  {
    id: 'fort',
    ticker: 'FORT',
    name: 'Fort',
    accentColor: '#1D4ED8',
    fairPrice: '15.71',
    dividendHourlyRate: 0.005625,
    totalShares: 380000000,
    volatility: 0.00483,
    profile: 'bluechip',
    sector: 'automotive',
  },
  {
    id: 'volgswagon',
    ticker: 'VLGS',
    name: 'Volgswagon',
    accentColor: '#1E40AF',
    fairPrice: '198.58',
    dividendHourlyRate: 0.00375,
    totalShares: 140000000,
    volatility: 0.00609,
    profile: 'cyclical',
    sector: 'automotive',
  },
  {
    id: 'xoml',
    ticker: 'XOML',
    name: 'XonMobyll',
    accentColor: '#EF4444',
    fairPrice: '112.00',
    dividendHourlyRate: 0.0065625,
    totalShares: 120000,
    volatility: 0.00483,
    profile: 'bluechip',
    sector: 'energy',
    highlight: 'dividend',
  },
  {
    id: 'vznx',
    ticker: 'VZNX',
    name: 'Verizone',
    accentColor: '#DC2626',
    fairPrice: '44.50',
    dividendHourlyRate: 0.0071875,
    totalShares: 250000000,
    volatility: 0.00399,
    profile: 'defensive',
    sector: 'telecom',
    highlight: 'dividend',
  },
  {
    id: 'koko',
    ticker: 'KOKO',
    name: 'Coca-Kola',
    accentColor: '#E11D48',
    fairPrice: '64.00',
    dividendHourlyRate: 0.006875,
    totalShares: 200000000,
    volatility: 0.00357,
    profile: 'defensive',
    sector: 'consumer',
    highlight: 'dividend',
  },
  {
    id: 'jjph',
    ticker: 'JJPH',
    name: 'J&J Pharma',
    accentColor: '#0EA5E9',
    fairPrice: '158.00',
    dividendHourlyRate: 0.00625,
    totalShares: 140000000,
    volatility: 0.00378,
    profile: 'defensive',
    sector: 'healthcare',
  },
  {
    id: 'bnva',
    ticker: 'BNVA',
    name: 'Bank of Nova',
    accentColor: '#2563EB',
    fairPrice: '86.00',
    dividendHourlyRate: 0.0059375,
    totalShares: 180000000,
    volatility: 0.00462,
    profile: 'bluechip',
    sector: 'finance',
  },
  {
    id: 'aple',
    ticker: 'APLE',
    name: 'Aple Tech',
    accentColor: '#334155',
    fairPrice: '215.00',
    dividendHourlyRate: 0.0025,
    totalShares: 300000000,
    volatility: 0.00693,
    profile: 'growth',
    sector: 'tech',
    highlight: 'growth',
  },
  {
    id: 'nvdax',
    ticker: 'NVDAX',
    name: 'Nvidya AI',
    accentColor: '#10B981',
    fairPrice: '142.00',
    dividendHourlyRate: 0.0015625,
    totalShares: 350000000,
    volatility: 0.00924,
    profile: 'speculative',
    sector: 'tech',
    highlight: 'growth',
  },
  {
    id: 'tslo',
    ticker: 'TSLO',
    name: 'Teslo Motors',
    accentColor: '#F97316',
    fairPrice: '248.00',
    dividendHourlyRate: 0.00125,
    totalShares: 220000000,
    volatility: 0.00987,
    profile: 'speculative',
    sector: 'automotive',
  },
  {
    id: 'amznx',
    ticker: 'AMZNX',
    name: 'Amazoon',
    accentColor: '#F59E0B',
    fairPrice: '192.00',
    dividendHourlyRate: 0.001875,
    totalShares: 280000000,
    volatility: 0.00735,
    profile: 'growth',
    sector: 'tech',
  },
];

export const REAL_ESTATE_CATALOG: readonly RealEstateSpec[] = [
  {
    id: 're_lisbon_studio',
    nameKey: 'investing.properties.re_lisbon_studio',
    cityKey: 'investing.cities.lisbon',
    price: '25000.00',
    baseHourlyRent: '632.50',
    legacyBaseHourlyRent: '1150.00',
    upgradeCostRatio: '0.35',
    rentBoostPerUpgrade: '0.25',
    archetype: 'residential',
    demand: 'medium',
  },
  {
    id: 're_madrid_loft',
    nameKey: 'investing.properties.re_madrid_loft',
    cityKey: 'investing.cities.madrid',
    price: '120000.00',
    baseHourlyRent: '2970.00',
    legacyBaseHourlyRent: '5400.00',
    upgradeCostRatio: '0.35',
    rentBoostPerUpgrade: '0.25',
    archetype: 'residential',
    demand: 'high',
  },
  {
    id: 're_berlin_office',
    nameKey: 'investing.properties.re_berlin_office',
    cityKey: 'investing.cities.berlin',
    price: '540000.00',
    baseHourlyRent: '13200.00',
    legacyBaseHourlyRent: '24000.00',
    upgradeCostRatio: '0.35',
    rentBoostPerUpgrade: '0.25',
    archetype: 'commercial',
    demand: 'medium',
  },
  {
    id: 're_miami_villa',
    nameKey: 'investing.properties.re_miami_villa',
    cityKey: 'investing.cities.miami',
    price: '2400000.00',
    baseHourlyRent: '60500.00',
    legacyBaseHourlyRent: '110000.00',
    upgradeCostRatio: '0.35',
    rentBoostPerUpgrade: '0.25',
    archetype: 'luxury',
    demand: 'high',
  },
  {
    id: 're_london_townhouse',
    nameKey: 'investing.properties.re_london_townhouse',
    cityKey: 'investing.cities.london',
    price: '9500000.00',
    baseHourlyRent: '242000.00',
    legacyBaseHourlyRent: '440000.00',
    upgradeCostRatio: '0.35',
    rentBoostPerUpgrade: '0.25',
    archetype: 'residential',
    demand: 'low',
  },
  {
    id: 're_tokyo_mall',
    nameKey: 'investing.properties.re_tokyo_mall',
    cityKey: 'investing.cities.tokyo',
    price: '38000000.00',
    baseHourlyRent: '1017500.00',
    legacyBaseHourlyRent: '1850000.00',
    upgradeCostRatio: '0.35',
    rentBoostPerUpgrade: '0.25',
    archetype: 'commercial',
    demand: 'high',
  },
  {
    id: 're_nyc_penthouse',
    nameKey: 'investing.properties.re_nyc_penthouse',
    cityKey: 'investing.cities.nyc',
    price: '125000000.00',
    baseHourlyRent: '3410000.00',
    legacyBaseHourlyRent: '6200000.00',
    upgradeCostRatio: '0.35',
    rentBoostPerUpgrade: '0.25',
    archetype: 'luxury',
    demand: 'medium',
  },
  {
    id: 're_singapore_hub',
    nameKey: 'investing.properties.re_singapore_hub',
    cityKey: 'investing.cities.singapore',
    price: '320000000.00',
    baseHourlyRent: '9075000.00',
    legacyBaseHourlyRent: '16500000.00',
    upgradeCostRatio: '0.35',
    rentBoostPerUpgrade: '0.25',
    archetype: 'commercial',
    demand: 'low',
  },
  {
    id: 're_monaco_tower',
    nameKey: 'investing.properties.re_monaco_tower',
    cityKey: 'investing.cities.monaco',
    price: '560000000.00',
    baseHourlyRent: '16225000.00',
    legacyBaseHourlyRent: '29500000.00',
    upgradeCostRatio: '0.35',
    rentBoostPerUpgrade: '0.25',
    archetype: 'luxury',
    demand: 'low',
  },
  {
    id: 're_dubai_resort',
    nameKey: 'investing.properties.re_dubai_resort',
    cityKey: 'investing.cities.dubai',
    price: '850000000.00',
    baseHourlyRent: '25300000.00',
    legacyBaseHourlyRent: '46000000.00',
    upgradeCostRatio: '0.35',
    rentBoostPerUpgrade: '0.25',
    archetype: 'luxury',
    demand: 'medium',
  },
];

export const CRYPTO_CATALOG: readonly CryptoSpec[] = [
  {
    id: 'btcx',
    symbol: 'BTCX',
    name: 'BitCoinX',
    accentColor: '#F59E0B',
    fairPrice: '42000.00',
    volatility: 0.01288,
    profile: 'major_crypto',
    sector: 'crypto_major',
  },
  {
    id: 'ethx',
    symbol: 'ETHX',
    name: 'Etherium',
    accentColor: '#6366F1',
    fairPrice: '3450.00',
    volatility: 0.01456,
    profile: 'major_crypto',
    sector: 'crypto_major',
  },
  {
    id: 'solx',
    symbol: 'SOLX',
    name: 'Solano',
    accentColor: '#14B8A6',
    fairPrice: '148.00',
    volatility: 0.01792,
    profile: 'growth_crypto',
    sector: 'crypto_alt',
  },
  {
    id: 'adax',
    symbol: 'ADAX',
    name: 'Cardana',
    accentColor: '#2563EB',
    fairPrice: '0.62',
    volatility: 0.0196,
    profile: 'speculative_crypto',
    sector: 'crypto_alt',
  },
  {
    id: 'dotx',
    symbol: 'DOTX',
    name: 'Polkadat',
    accentColor: '#EC4899',
    fairPrice: '8.15',
    volatility: 0.0196,
    profile: 'speculative_crypto',
    sector: 'crypto_alt',
  },
  {
    id: 'dogx',
    symbol: 'DOGX',
    name: 'Dogge',
    accentColor: '#D97706',
    fairPrice: '0.14',
    volatility: 0.02352,
    profile: 'speculative_crypto',
    sector: 'crypto_alt',
  },
  {
    id: 'avax',
    symbol: 'AVAX',
    name: 'Avalanch',
    accentColor: '#EF4444',
    fairPrice: '36.50',
    volatility: 0.01848,
    profile: 'growth_crypto',
    sector: 'crypto_alt',
  },
  {
    id: 'ltcx',
    symbol: 'LTCX',
    name: 'Litecoyn',
    accentColor: '#64748B',
    fairPrice: '84.00',
    volatility: 0.01512,
    profile: 'growth_crypto',
    sector: 'crypto_major',
  },
];

export function findStockSpec(stockId: string): StockSpec | undefined {
  return STOCK_CATALOG.find((s) => s.id === stockId);
}

export function findRealEstateSpec(propertyId: string): RealEstateSpec | undefined {
  return REAL_ESTATE_CATALOG.find((p) => p.id === propertyId);
}

export function findCryptoSpec(cryptoId: string): CryptoSpec | undefined {
  return CRYPTO_CATALOG.find((c) => c.id === cryptoId);
}
