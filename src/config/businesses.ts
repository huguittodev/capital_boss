import type { MoneyString } from '@/engine/money';
import type { FacilityId, SectorId } from '@/engine/types';

export type ActiveBusinessSectorId = Extract<
  SectorId,
  'shop' | 'taxi' | 'it_company' | 'charter_airline'
>;

export type ShopSubtypeId = 'local_shop' | 'small_chain' | 'large_chain';
export type ShopPricingMode = 'low' | 'balanced' | 'high';
export type TaxiFareMode = 'economy' | 'standard' | 'premium';
export type ItStaffRole = 'developer' | 'designer';

export interface ShopSubtypeSpec {
  readonly id: ShopSubtypeId;
  readonly nameKey: string;
  readonly defaultBusinessNameKey: string;
  readonly openingCost: MoneyString;
  readonly baseHourlyRevenue: MoneyString;
  readonly baseHourlyExpense: MoneyString;
  readonly upgradeBaseCost: MoneyString;
  readonly upgradeCostRate: string;
  readonly revenueGrowthRate: string;
  readonly expenseGrowthRate: string;
  readonly maxLevel: number;
  readonly initialEmployees: number;
}

export interface TaxiCarModelSpec {
  readonly id: string;
  readonly nameKey: string;
  readonly cost: MoneyString;
  readonly hourlyRevenue: MoneyString;
  readonly hourlyExpense: MoneyString;
}

export interface ItProjectSpec {
  readonly id: string;
  readonly nameKey: string;
  readonly descriptionKey: string;
  readonly minDevelopers: number;
  readonly minDesigners: number;
  readonly budgetCost: MoneyString;
  readonly payoutReward: MoneyString;
  readonly durationSeconds: number;
}

export interface BusinessCategoryMeta {
  readonly sectorId: ActiveBusinessSectorId;
  readonly nameKey: string;
  readonly defaultBusinessNameKey: string;
  readonly descriptionKey: string;
  readonly fromCost: MoneyString;
  readonly accentColor: string;
  readonly requiresFacility?: FacilityId;
}

export const SHOP_SUBTYPES: Readonly<Record<ShopSubtypeId, ShopSubtypeSpec>> = {
  local_shop: {
    id: 'local_shop',
    nameKey: 'businesses.shopSubtypes.local_shop.name',
    defaultBusinessNameKey: 'businesses.shopSubtypes.local_shop.defaultName',
    openingCost: '1500.00',
    baseHourlyRevenue: '620.00',
    baseHourlyExpense: '140.00',
    upgradeBaseCost: '750.00',
    upgradeCostRate: '1.38',
    revenueGrowthRate: '1.28',
    expenseGrowthRate: '1.16',
    maxLevel: 20,
    initialEmployees: 2,
  },
  small_chain: {
    id: 'small_chain',
    nameKey: 'businesses.shopSubtypes.small_chain.name',
    defaultBusinessNameKey: 'businesses.shopSubtypes.small_chain.defaultName',
    openingCost: '12000.00',
    baseHourlyRevenue: '4900.00',
    baseHourlyExpense: '1100.00',
    upgradeBaseCost: '5200.00',
    upgradeCostRate: '1.40',
    revenueGrowthRate: '1.30',
    expenseGrowthRate: '1.17',
    maxLevel: 20,
    initialEmployees: 8,
  },
  large_chain: {
    id: 'large_chain',
    nameKey: 'businesses.shopSubtypes.large_chain.name',
    defaultBusinessNameKey: 'businesses.shopSubtypes.large_chain.defaultName',
    openingCost: '55000.00',
    baseHourlyRevenue: '24000.00',
    baseHourlyExpense: '5500.00',
    upgradeBaseCost: '22000.00',
    upgradeCostRate: '1.42',
    revenueGrowthRate: '1.32',
    expenseGrowthRate: '1.18',
    maxLevel: 20,
    initialEmployees: 25,
  },
};

export const SHOP_SUBTYPE_LIST: readonly ShopSubtypeSpec[] = [
  SHOP_SUBTYPES.local_shop,
  SHOP_SUBTYPES.small_chain,
  SHOP_SUBTYPES.large_chain,
];

export const TAXI_CONFIG = {
  OPENING_COST: '4500.00',
  INITIAL_FLEET_SLOTS: 3,
  SLOTS_PER_EXPANSION: 3,
  SLOT_EXPANSION_BASE_COST: '3500.00',
  SLOT_EXPANSION_COST_MULTIPLIER: '1.75',
  FARE_MULTIPLIERS: {
    economy: { revenue: '0.88', expense: '0.85' },
    standard: { revenue: '1.00', expense: '1.00' },
    premium: { revenue: '1.18', expense: '1.12' },
  } as const,
} as const;

export const TAXI_CAR_CATALOG: readonly TaxiCarModelSpec[] = [
  {
    id: 'taxi_compact',
    nameKey: 'businesses.taxiCars.taxi_compact',
    cost: '800.00',
    hourlyRevenue: '240.00',
    hourlyExpense: '60.00',
  },
  {
    id: 'taxi_sedan',
    nameKey: 'businesses.taxiCars.taxi_sedan',
    cost: '3200.00',
    hourlyRevenue: '980.00',
    hourlyExpense: '220.00',
  },
  {
    id: 'taxi_electric',
    nameKey: 'businesses.taxiCars.taxi_electric',
    cost: '11000.00',
    hourlyRevenue: '3400.00',
    hourlyExpense: '600.00',
  },
  {
    id: 'taxi_vip',
    nameKey: 'businesses.taxiCars.taxi_vip',
    cost: '38000.00',
    hourlyRevenue: '12500.00',
    hourlyExpense: '2000.00',
  },
];

export const IT_CONFIG = {
  OPENING_COST: '25000.00',
  STAFF: {
    developer: {
      hireCost: '1200.00',
      hourlySalary: '320.00',
    },
    designer: {
      hireCost: '1000.00',
      hourlySalary: '260.00',
    },
  } as const,
} as const;

export const IT_PROJECT_CATALOG: readonly ItProjectSpec[] = [
  {
    id: 'corp_site',
    nameKey: 'businesses.itProjects.corp_site.name',
    descriptionKey: 'businesses.itProjects.corp_site.description',
    minDevelopers: 1,
    minDesigners: 1,
    budgetCost: '2000.00',
    payoutReward: '8500.00',
    durationSeconds: 60,
  },
  {
    id: 'fintech_app',
    nameKey: 'businesses.itProjects.fintech_app.name',
    descriptionKey: 'businesses.itProjects.fintech_app.description',
    minDevelopers: 3,
    minDesigners: 2,
    budgetCost: '12000.00',
    payoutReward: '48000.00',
    durationSeconds: 180,
  },
  {
    id: 'cloud_suite',
    nameKey: 'businesses.itProjects.cloud_suite.name',
    descriptionKey: 'businesses.itProjects.cloud_suite.description',
    minDevelopers: 6,
    minDesigners: 4,
    budgetCost: '60000.00',
    payoutReward: '240000.00',
    durationSeconds: 420,
  },
  {
    id: 'ai_engine',
    nameKey: 'businesses.itProjects.ai_engine.name',
    descriptionKey: 'businesses.itProjects.ai_engine.description',
    minDevelopers: 12,
    minDesigners: 6,
    budgetCost: '250000.00',
    payoutReward: '1100000.00',
    durationSeconds: 900,
  },
];

export const CHARTER_AIRLINE_CONFIG = {
  OPENING_COST: '250000.00',
  BASE_HOURLY_OVERHEAD: '4500.00',
  UPGRADE_BASE_COST: '180000.00',
  UPGRADE_COST_RATE: '1.55',
  MAX_LEVEL: 15,
  REVENUE_BOOST_PER_LEVEL: '0.25',
} as const;

export const BUSINESS_CATEGORIES: readonly BusinessCategoryMeta[] = [
  {
    sectorId: 'shop',
    nameKey: 'businesses.sectors.shop.name',
    defaultBusinessNameKey: 'businesses.sectors.shop.defaultName',
    descriptionKey: 'businesses.sectors.shop.description',
    fromCost: '1500.00',
    accentColor: '#10B981',
  },
  {
    sectorId: 'taxi',
    nameKey: 'businesses.sectors.taxi.name',
    defaultBusinessNameKey: 'businesses.sectors.taxi.defaultName',
    descriptionKey: 'businesses.sectors.taxi.description',
    fromCost: '4500.00',
    accentColor: '#F59E0B',
  },
  {
    sectorId: 'it_company',
    nameKey: 'businesses.sectors.it_company.name',
    defaultBusinessNameKey: 'businesses.sectors.it_company.defaultName',
    descriptionKey: 'businesses.sectors.it_company.description',
    fromCost: '25000.00',
    accentColor: '#6366F1',
  },
  {
    sectorId: 'charter_airline',
    nameKey: 'businesses.sectors.charter_airline.name',
    defaultBusinessNameKey: 'businesses.sectors.charter_airline.defaultName',
    descriptionKey: 'businesses.sectors.charter_airline.description',
    fromCost: '250000.00',
    accentColor: '#0EA5E9',
    requiresFacility: 'hangar',
  },
];

export interface MergerBlueprint {
  readonly id: string;
  readonly nameKey: string;
  readonly descriptionKey: string;
  readonly accentColor: string;
  readonly openingInvestment: MoneyString;
  readonly potentialHourlyIncome: MoneyString;
  readonly requirements: readonly {
    readonly sectorId: ActiveBusinessSectorId;
    readonly count: number;
    readonly minLevel: number;
  }[];
}

export const MERGER_BLUEPRINTS: readonly MergerBlueprint[] = [
  {
    id: 'fashion_brand',
    nameKey: 'businesses.mergers.fashion_brand.name',
    descriptionKey: 'businesses.mergers.fashion_brand.description',
    accentColor: '#8B5CF6',
    openingInvestment: '3000000.00',
    potentialHourlyIncome: '450000.00',
    requirements: [
      { sectorId: 'shop', count: 2, minLevel: 8 },
      { sectorId: 'taxi', count: 1, minLevel: 1 },
    ],
  },
  {
    id: 'tech_ecosystem',
    nameKey: 'businesses.mergers.tech_ecosystem.name',
    descriptionKey: 'businesses.mergers.tech_ecosystem.description',
    accentColor: '#2563EB',
    openingInvestment: '25000000.00',
    potentialHourlyIncome: '4200000.00',
    requirements: [
      { sectorId: 'it_company', count: 2, minLevel: 1 },
      { sectorId: 'shop', count: 1, minLevel: 10 },
    ],
  },
  {
    id: 'aviation_conglomerate',
    nameKey: 'businesses.mergers.aviation_conglomerate.name',
    descriptionKey: 'businesses.mergers.aviation_conglomerate.description',
    accentColor: '#0EA5E9',
    openingInvestment: '180000000.00',
    potentialHourlyIncome: '32000000.00',
    requirements: [
      { sectorId: 'charter_airline', count: 1, minLevel: 5 },
      { sectorId: 'taxi', count: 1, minLevel: 1 },
    ],
  },
];

export function isActiveBusinessSectorId(sectorId: SectorId): sectorId is ActiveBusinessSectorId {
  return (
    sectorId === 'shop' ||
    sectorId === 'taxi' ||
    sectorId === 'it_company' ||
    sectorId === 'charter_airline'
  );
}
