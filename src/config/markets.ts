import type { MoneyString } from '@/engine/money';
import type {
  CryptoProfileId,
  EconomicCyclePhase,
  MarketAssetProfileId,
  MarketRegimeId,
  MarketSectorId,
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
  readonly upgradeCostRatio: string;
  readonly rentBoostPerUpgrade: string;
}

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
  MACRO_SHOCK_STD_PER_MIN: 0.0028,
  SECTOR_SHOCK_STD_PER_MIN: 0.0038,
  /** Momentum update blend per 15s sub-tick. */
  MOMENTUM_BLEND: 0.22,
  MOMENTUM_CLAMP: 0.06,
  /**
   * Macro cycle drift per minute added to asset log-returns (scaled by macroBeta).
   */
  MACRO_CYCLE_DRIFT_PER_MIN: {
    recovery: 0.00015,
    expansion: 0.00065,
    peak: 0.00005,
    contraction: -0.00085,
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
    DISLOCATION_TRANSITION_NUDGE: 1.25,
  },
  REGIME_SPECS: {
    calm: {
      id: 'calm',
      driftPerMin: -0.0001,
      volMult: 0.55,
      minDurationMin: 20,
      maxDurationMin: 60,
      momentumDecay: 0.78,
    },
    bull: {
      id: 'bull',
      driftPerMin: 0.0028,
      volMult: 0.9,
      minDurationMin: 18,
      maxDurationMin: 55,
      momentumDecay: 0.82,
    },
    euphoria: {
      id: 'euphoria',
      driftPerMin: 0.0054,
      volMult: 1.45,
      minDurationMin: 8,
      maxDurationMin: 22,
      momentumDecay: 0.84,
    },
    crash: {
      id: 'crash',
      driftPerMin: -0.008,
      volMult: 1.55,
      minDurationMin: 10,
      maxDurationMin: 28,
      momentumDecay: 0.8,
    },
    consolidation: {
      id: 'consolidation',
      driftPerMin: -0.0003,
      volMult: 0.7,
      minDurationMin: 15,
      maxDurationMin: 45,
      momentumDecay: 0.72,
    },
    recovery: {
      id: 'recovery',
      driftPerMin: 0.0029,
      volMult: 0.95,
      minDurationMin: 18,
      maxDurationMin: 50,
      momentumDecay: 0.8,
    },
    stagnation: {
      id: 'stagnation',
      driftPerMin: -0.0007,
      volMult: 0.45,
      minDurationMin: 25,
      maxDurationMin: 75,
      momentumDecay: 0.7,
    },
  } as Readonly<Record<MarketRegimeId, MarketRegimeSpec>>,
  /**
   * Normalized stochastic transition matrix (each row sums to 1.00).
   * Recovery has a 38% chance of failing or stalling (16% crash, 22% stagnation).
   */
  REGIME_TRANSITIONS: {
    calm: { bull: 0.34, crash: 0.18, stagnation: 0.22, calm: 0.26 },
    bull: { euphoria: 0.26, calm: 0.34, crash: 0.24, consolidation: 0.16 },
    euphoria: { crash: 0.58, consolidation: 0.24, bull: 0.18 },
    crash: { consolidation: 0.48, recovery: 0.22, stagnation: 0.22, crash: 0.08 },
    consolidation: { recovery: 0.42, stagnation: 0.28, crash: 0.18, calm: 0.12 },
    recovery: { bull: 0.3, calm: 0.32, crash: 0.16, stagnation: 0.22 },
    stagnation: { calm: 0.35, recovery: 0.32, bull: 0.18, crash: 0.15 },
  } as Readonly<Record<MarketRegimeId, Readonly<Partial<Record<MarketRegimeId, number>>>>>,
  PROFILE_PARAMS: {
    defensive: {
      driftMult: 0.46,
      volMult: 0.9,
      macroBeta: 0.35,
      sectorBeta: 0.45,
      refAdaptPerMin: 0.004,
      softPullStrength: 0.0035,
      crashTransitionMult: 0.85,
      maxSubtickLogStep: 0.045,
    },
    bluechip: {
      driftMult: 0.54,
      volMult: 0.95,
      macroBeta: 0.5,
      sectorBeta: 0.55,
      refAdaptPerMin: 0.004,
      softPullStrength: 0.0035,
      crashTransitionMult: 0.92,
      maxSubtickLogStep: 0.05,
    },
    cyclical: {
      driftMult: 0.78,
      volMult: 1.0,
      macroBeta: 1.05,
      sectorBeta: 0.9,
      refAdaptPerMin: 0.004,
      softPullStrength: 0.0035,
      crashTransitionMult: 1.02,
      maxSubtickLogStep: 0.058,
    },
    growth: {
      driftMult: 1.02,
      volMult: 1.05,
      macroBeta: 1.15,
      sectorBeta: 0.95,
      refAdaptPerMin: 0.0042,
      softPullStrength: 0.0032,
      crashTransitionMult: 1.08,
      maxSubtickLogStep: 0.065,
    },
    speculative: {
      driftMult: 1.18,
      volMult: 1.1,
      macroBeta: 1.25,
      sectorBeta: 1.05,
      refAdaptPerMin: 0.0045,
      softPullStrength: 0.003,
      crashTransitionMult: 1.15,
      maxSubtickLogStep: 0.072,
    },
    major_crypto: {
      driftMult: 1.42,
      volMult: 1.0,
      macroBeta: 1.3,
      sectorBeta: 0.9,
      refAdaptPerMin: 0.0042,
      softPullStrength: 0.0032,
      crashTransitionMult: 1.08,
      maxSubtickLogStep: 0.078,
    },
    growth_crypto: {
      driftMult: 1.72,
      volMult: 1.04,
      macroBeta: 1.4,
      sectorBeta: 1.0,
      refAdaptPerMin: 0.0045,
      softPullStrength: 0.003,
      crashTransitionMult: 1.14,
      maxSubtickLogStep: 0.088,
    },
    speculative_crypto: {
      driftMult: 1.98,
      volMult: 1.1,
      macroBeta: 1.5,
      sectorBeta: 1.1,
      refAdaptPerMin: 0.0048,
      softPullStrength: 0.0028,
      crashTransitionMult: 1.22,
      maxSubtickLogStep: 0.095,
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
    dividendHourlyRate: 0.024,
    totalShares: 320000000,
    volatility: 0.01,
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
    dividendHourlyRate: 0.007,
    totalShares: 210000000,
    volatility: 0.019,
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
    dividendHourlyRate: 0.015,
    totalShares: 295000000,
    volatility: 0.0135,
    profile: 'cyclical',
    sector: 'automotive',
  },
  {
    id: 'hendaji',
    ticker: 'HNDJ',
    name: 'Hendaji',
    accentColor: '#1E3A8A',
    fairPrice: '152.17',
    dividendHourlyRate: 0.014,
    totalShares: 165000000,
    volatility: 0.014,
    profile: 'cyclical',
    sector: 'automotive',
  },
  {
    id: 'toyoda',
    ticker: 'TYDA',
    name: 'Toyoda',
    accentColor: '#64748B',
    fairPrice: '16.71',
    dividendHourlyRate: 0.016,
    totalShares: 420000000,
    volatility: 0.011,
    profile: 'bluechip',
    sector: 'automotive',
  },
  {
    id: 'marcedes',
    ticker: 'MRCB',
    name: 'Marcedes-Benc',
    accentColor: '#334155',
    fairPrice: '94.00',
    dividendHourlyRate: 0.013,
    totalShares: 185000000,
    volatility: 0.013,
    profile: 'cyclical',
    sector: 'automotive',
  },
  {
    id: 'dmw',
    ticker: 'DMW',
    name: 'DMW',
    accentColor: '#1D4ED8',
    fairPrice: '98.78',
    dividendHourlyRate: 0.011,
    totalShares: 150000000,
    volatility: 0.0155,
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
    dividendHourlyRate: 0.018,
    totalShares: 380000000,
    volatility: 0.0115,
    profile: 'bluechip',
    sector: 'automotive',
  },
  {
    id: 'volgswagon',
    ticker: 'VLGS',
    name: 'Volgswagon',
    accentColor: '#1E40AF',
    fairPrice: '198.58',
    dividendHourlyRate: 0.012,
    totalShares: 140000000,
    volatility: 0.0145,
    profile: 'cyclical',
    sector: 'automotive',
  },
  {
    id: 'xoml',
    ticker: 'XOML',
    name: 'XonMobyll',
    accentColor: '#EF4444',
    fairPrice: '112.00',
    dividendHourlyRate: 0.021,
    totalShares: 120000,
    volatility: 0.0115,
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
    dividendHourlyRate: 0.023,
    totalShares: 250000000,
    volatility: 0.0095,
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
    dividendHourlyRate: 0.022,
    totalShares: 200000000,
    volatility: 0.0085,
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
    dividendHourlyRate: 0.02,
    totalShares: 140000000,
    volatility: 0.009,
    profile: 'defensive',
    sector: 'healthcare',
  },
  {
    id: 'bnva',
    ticker: 'BNVA',
    name: 'Bank of Nova',
    accentColor: '#2563EB',
    fairPrice: '86.00',
    dividendHourlyRate: 0.019,
    totalShares: 180000000,
    volatility: 0.011,
    profile: 'bluechip',
    sector: 'finance',
  },
  {
    id: 'aple',
    ticker: 'APLE',
    name: 'Aple Tech',
    accentColor: '#334155',
    fairPrice: '215.00',
    dividendHourlyRate: 0.008,
    totalShares: 300000000,
    volatility: 0.0165,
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
    dividendHourlyRate: 0.005,
    totalShares: 350000000,
    volatility: 0.022,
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
    dividendHourlyRate: 0.004,
    totalShares: 220000000,
    volatility: 0.0235,
    profile: 'speculative',
    sector: 'automotive',
  },
  {
    id: 'amznx',
    ticker: 'AMZNX',
    name: 'Amazoon',
    accentColor: '#F59E0B',
    fairPrice: '192.00',
    dividendHourlyRate: 0.006,
    totalShares: 280000000,
    volatility: 0.0175,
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
    baseHourlyRent: '1150.00',
    upgradeCostRatio: '0.35',
    rentBoostPerUpgrade: '0.25',
  },
  {
    id: 're_madrid_loft',
    nameKey: 'investing.properties.re_madrid_loft',
    cityKey: 'investing.cities.madrid',
    price: '120000.00',
    baseHourlyRent: '5400.00',
    upgradeCostRatio: '0.35',
    rentBoostPerUpgrade: '0.25',
  },
  {
    id: 're_berlin_office',
    nameKey: 'investing.properties.re_berlin_office',
    cityKey: 'investing.cities.berlin',
    price: '540000.00',
    baseHourlyRent: '24000.00',
    upgradeCostRatio: '0.35',
    rentBoostPerUpgrade: '0.25',
  },
  {
    id: 're_miami_villa',
    nameKey: 'investing.properties.re_miami_villa',
    cityKey: 'investing.cities.miami',
    price: '2400000.00',
    baseHourlyRent: '110000.00',
    upgradeCostRatio: '0.35',
    rentBoostPerUpgrade: '0.25',
  },
  {
    id: 're_london_townhouse',
    nameKey: 'investing.properties.re_london_townhouse',
    cityKey: 'investing.cities.london',
    price: '9500000.00',
    baseHourlyRent: '440000.00',
    upgradeCostRatio: '0.35',
    rentBoostPerUpgrade: '0.25',
  },
  {
    id: 're_tokyo_mall',
    nameKey: 'investing.properties.re_tokyo_mall',
    cityKey: 'investing.cities.tokyo',
    price: '38000000.00',
    baseHourlyRent: '1850000.00',
    upgradeCostRatio: '0.35',
    rentBoostPerUpgrade: '0.25',
  },
  {
    id: 're_nyc_penthouse',
    nameKey: 'investing.properties.re_nyc_penthouse',
    cityKey: 'investing.cities.nyc',
    price: '125000000.00',
    baseHourlyRent: '6200000.00',
    upgradeCostRatio: '0.35',
    rentBoostPerUpgrade: '0.25',
  },
  {
    id: 're_singapore_hub',
    nameKey: 'investing.properties.re_singapore_hub',
    cityKey: 'investing.cities.singapore',
    price: '320000000.00',
    baseHourlyRent: '16500000.00',
    upgradeCostRatio: '0.35',
    rentBoostPerUpgrade: '0.25',
  },
  {
    id: 're_monaco_tower',
    nameKey: 'investing.properties.re_monaco_tower',
    cityKey: 'investing.cities.monaco',
    price: '560000000.00',
    baseHourlyRent: '29500000.00',
    upgradeCostRatio: '0.35',
    rentBoostPerUpgrade: '0.25',
  },
  {
    id: 're_dubai_resort',
    nameKey: 'investing.properties.re_dubai_resort',
    cityKey: 'investing.cities.dubai',
    price: '850000000.00',
    baseHourlyRent: '46000000.00',
    upgradeCostRatio: '0.35',
    rentBoostPerUpgrade: '0.25',
  },
];

export const CRYPTO_CATALOG: readonly CryptoSpec[] = [
  {
    id: 'btcx',
    symbol: 'BTCX',
    name: 'BitCoinX',
    accentColor: '#F59E0B',
    fairPrice: '42000.00',
    volatility: 0.023,
    profile: 'major_crypto',
    sector: 'crypto_major',
  },
  {
    id: 'ethx',
    symbol: 'ETHX',
    name: 'Etherium',
    accentColor: '#6366F1',
    fairPrice: '3450.00',
    volatility: 0.026,
    profile: 'major_crypto',
    sector: 'crypto_major',
  },
  {
    id: 'solx',
    symbol: 'SOLX',
    name: 'Solano',
    accentColor: '#14B8A6',
    fairPrice: '148.00',
    volatility: 0.032,
    profile: 'growth_crypto',
    sector: 'crypto_alt',
  },
  {
    id: 'adax',
    symbol: 'ADAX',
    name: 'Cardana',
    accentColor: '#2563EB',
    fairPrice: '0.62',
    volatility: 0.035,
    profile: 'speculative_crypto',
    sector: 'crypto_alt',
  },
  {
    id: 'dotx',
    symbol: 'DOTX',
    name: 'Polkadat',
    accentColor: '#EC4899',
    fairPrice: '8.15',
    volatility: 0.035,
    profile: 'speculative_crypto',
    sector: 'crypto_alt',
  },
  {
    id: 'dogx',
    symbol: 'DOGX',
    name: 'Dogge',
    accentColor: '#D97706',
    fairPrice: '0.14',
    volatility: 0.042,
    profile: 'speculative_crypto',
    sector: 'crypto_alt',
  },
  {
    id: 'avax',
    symbol: 'AVAX',
    name: 'Avalanch',
    accentColor: '#EF4444',
    fairPrice: '36.50',
    volatility: 0.033,
    profile: 'growth_crypto',
    sector: 'crypto_alt',
  },
  {
    id: 'ltcx',
    symbol: 'LTCX',
    name: 'Litecoyn',
    accentColor: '#64748B',
    fairPrice: '84.00',
    volatility: 0.027,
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
