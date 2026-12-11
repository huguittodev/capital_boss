import type { MoneyString } from '@/engine/money';

export interface StockSpec {
  readonly id: string;
  readonly ticker: string;
  readonly name: string;
  readonly accentColor: string;
  readonly fairPrice: MoneyString;
  /** Hourly dividend yield as a fraction of current stock value (e.g. 0.046 = 4.6%/hr). */
  readonly dividendHourlyRate: number;
  readonly totalShares: number;
  readonly volatility: number;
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
  readonly volatility: number;
}

export const STOCK_CATALOG: readonly StockSpec[] = [
  {
    id: 'add',
    ticker: 'TLRA',
    name: 'Telora Networks',
    accentColor: '#0D9488',
    fairPrice: '28.50',
    dividendHourlyRate: 0.0532,
    totalShares: 320000000,
    volatility: 0.026,
    highlight: 'dividend',
  },
  {
    id: 'naek',
    ticker: 'KNTX',
    name: 'Kinetix Athletics',
    accentColor: '#84CC16',
    fairPrice: '104.20',
    dividendHourlyRate: 0.015,
    totalShares: 210000000,
    volatility: 0.082,
    highlight: 'growth',
  },
  {
    id: 'renolt',
    ticker: 'VLMT',
    name: 'Valmont Motors',
    accentColor: '#F59E0B',
    fairPrice: '36.93',
    dividendHourlyRate: 0.039,
    totalShares: 295000000,
    volatility: 0.042,
  },
  {
    id: 'hendaji',
    ticker: 'SORA',
    name: 'Seora Mobility',
    accentColor: '#0EA5E9',
    fairPrice: '152.17',
    dividendHourlyRate: 0.036,
    totalShares: 165000000,
    volatility: 0.044,
  },
  {
    id: 'toyoda',
    ticker: 'KRDA',
    name: 'Kuroda Automotive',
    accentColor: '#9F1239',
    fairPrice: '16.71',
    dividendHourlyRate: 0.033,
    totalShares: 420000000,
    volatility: 0.035,
  },
  {
    id: 'marcedes',
    ticker: 'AURL',
    name: 'Aurelia Coachworks',
    accentColor: '#CA8A04',
    fairPrice: '94.00',
    dividendHourlyRate: 0.031,
    totalShares: 185000000,
    volatility: 0.04,
  },
  {
    id: 'dmw',
    ticker: 'NWDK',
    name: 'Nordwerk Dynamics',
    accentColor: '#1D4ED8',
    fairPrice: '98.78',
    dividendHourlyRate: 0.024,
    totalShares: 150000000,
    volatility: 0.055,
    highlight: 'growth',
  },
  {
    id: 'fort',
    ticker: 'IRBG',
    name: 'Ironbridge Motors',
    accentColor: '#0369A1',
    fairPrice: '15.71',
    dividendHourlyRate: 0.041,
    totalShares: 380000000,
    volatility: 0.034,
  },
  {
    id: 'volgswagon',
    ticker: 'BRGM',
    name: 'Bergman Auto Group',
    accentColor: '#047857',
    fairPrice: '198.58',
    dividendHourlyRate: 0.029,
    totalShares: 140000000,
    volatility: 0.046,
  },
  {
    id: 'xoml',
    ticker: 'HLOS',
    name: 'Helios Energy Corp',
    accentColor: '#DC2626',
    fairPrice: '112.00',
    dividendHourlyRate: 0.046,
    totalShares: 120000,
    volatility: 0.035,
    highlight: 'dividend',
  },
  {
    id: 'vznx',
    ticker: 'STRT',
    name: 'Stratos Telecom',
    accentColor: '#7C3AED',
    fairPrice: '44.50',
    dividendHourlyRate: 0.042,
    totalShares: 250000000,
    volatility: 0.03,
    highlight: 'dividend',
  },
  {
    id: 'koko',
    ticker: 'SOLS',
    name: 'Solis Beverages',
    accentColor: '#EA580C',
    fairPrice: '64.00',
    dividendHourlyRate: 0.038,
    totalShares: 200000000,
    volatility: 0.025,
    highlight: 'dividend',
  },
  {
    id: 'jjph',
    ticker: 'VRON',
    name: 'Vireon BioLabs',
    accentColor: '#0284C7',
    fairPrice: '158.00',
    dividendHourlyRate: 0.032,
    totalShares: 140000000,
    volatility: 0.028,
  },
  {
    id: 'bnva',
    ticker: 'MRDN',
    name: 'Meridian Bancorp',
    accentColor: '#1E40AF',
    fairPrice: '86.00',
    dividendHourlyRate: 0.034,
    totalShares: 180000000,
    volatility: 0.032,
  },
  {
    id: 'aple',
    ticker: 'ONYX',
    name: 'Onyx Consumer Tech',
    accentColor: '#475569',
    fairPrice: '215.00',
    dividendHourlyRate: 0.018,
    totalShares: 300000000,
    volatility: 0.05,
    highlight: 'growth',
  },
  {
    id: 'nvdax',
    ticker: 'CRTX',
    name: 'Cortex Silicon',
    accentColor: '#059669',
    fairPrice: '142.00',
    dividendHourlyRate: 0.012,
    totalShares: 350000000,
    volatility: 0.075,
    highlight: 'growth',
  },
  {
    id: 'tslo',
    ticker: 'VLTR',
    name: 'Voltara Electric',
    accentColor: '#4F46E5',
    fairPrice: '248.00',
    dividendHourlyRate: 0.01,
    totalShares: 220000000,
    volatility: 0.08,
  },
  {
    id: 'amznx',
    ticker: 'OMNI',
    name: 'OmniCart Global',
    accentColor: '#D97706',
    fairPrice: '192.00',
    dividendHourlyRate: 0.014,
    totalShares: 280000000,
    volatility: 0.052,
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
    symbol: 'AURX',
    name: 'Aurum Ledger',
    accentColor: '#D97706',
    fairPrice: '42000.00',
    volatility: 0.085,
  },
  {
    id: 'ethx',
    symbol: 'NEXA',
    name: 'Nexa Protocol',
    accentColor: '#4F46E5',
    fairPrice: '3450.00',
    volatility: 0.095,
  },
  {
    id: 'solx',
    symbol: 'HLXC',
    name: 'Helix Chain',
    accentColor: '#14B8A6',
    fairPrice: '148.00',
    volatility: 0.12,
  },
  {
    id: 'adax',
    symbol: 'VRTS',
    name: 'Veritas Network',
    accentColor: '#2563EB',
    fairPrice: '0.62',
    volatility: 0.13,
  },
  {
    id: 'dotx',
    symbol: 'SYNP',
    name: 'Synapse Relay',
    accentColor: '#DB2777',
    fairPrice: '8.15',
    volatility: 0.125,
  },
  {
    id: 'dogx',
    symbol: 'PAWS',
    name: 'Paws Token',
    accentColor: '#EA580C',
    fairPrice: '0.14',
    volatility: 0.16,
  },
  {
    id: 'avax',
    symbol: 'GLCR',
    name: 'Glacier Mesh',
    accentColor: '#DC2626',
    fairPrice: '36.50',
    volatility: 0.13,
  },
  {
    id: 'ltcx',
    symbol: 'QSLV',
    name: 'Quicksilver Pay',
    accentColor: '#475569',
    fairPrice: '84.00',
    volatility: 0.1,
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
