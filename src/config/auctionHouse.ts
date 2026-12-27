import type { MoneyString } from '@/engine/money';
import type {
  AuctionCategoryId,
  AuctionClueId,
  AuctionDemandLevel,
  AuctionPartKey,
  AuctionRarityId,
} from '@/engine/types';

export interface AuctionCategorySpec {
  readonly id: AuctionCategoryId;
  readonly nameKey: string;
  readonly unlockLevel: number;
  readonly accentColor: string;
  readonly inspectionFeeRate: number;
  readonly restoreCostRate: number;
  readonly listingDurationMs: number;
}

export interface AuctionItemTemplateSpec {
  readonly id: string;
  readonly nameKey: string;
  readonly category: AuctionCategoryId;
  readonly rarity: AuctionRarityId;
  readonly minBaseValue: MoneyString;
  readonly maxBaseValue: MoneyString;
  readonly canCollect: boolean;
}

export interface AuctionPartMetaSpec {
  readonly key: AuctionPartKey;
  readonly nameKey: string;
  readonly impactWeight: number;
}

export type AuctionArchetypeId =
  | 'overpriced_trap'
  | 'fair_tight'
  | 'solid_value'
  | 'hidden_gem';

export interface AuctionArchetypeSpec {
  readonly id: AuctionArchetypeId;
  readonly weight: number;
  readonly askRatioMin: number;
  readonly askRatioMax: number;
  readonly reserveRatioMin: number;
  readonly reserveRatioMax: number;
  readonly walkawayRatioMin: number;
  readonly walkawayRatioMax: number;
  readonly highConditionTrap?: boolean;
}

export const AUCTION_HOUSE_CONFIG = {
  OPENING_COST: '15000.00' as MoneyString,
  MAX_SHOWROOM_LEVEL: 10,
  MARKET_OFFERS_COUNT: 6,
  MARKET_REFRESH_COOLDOWN_MS: 75_000,
  EXPRESS_REFRESH_BASE_COST: '1800.00' as MoneyString,
  EXPRESS_REFRESH_COST_RATE: '1.75',
  UPGRADE_BASE_COST: '22000.00' as MoneyString,
  UPGRADE_COST_RATE: '2.25',
  BASE_HOURLY_SHOWROOM_REVENUE: '1800.00' as MoneyString,
  BASE_HOURLY_WORKSHOP_OVERHEAD: '480.00' as MoneyString,
  LEVEL_REVENUE_RATE: '1.66',
  LEVEL_OVERHEAD_RATE: '1.40',
  MAX_RECENT_HISTORY: 15,
  AUTO_SELLER_UNLOCK_LEVEL: 2,
  AUTO_SELLER_MARGIN_OPTIONS: [10, 15, 25] as const,
  INSTANT_SALE_FACTOR: '0.78',
  LISTED_SALE_BASE_FACTOR: '1.04',
  LISTED_SALE_COMMISSION_RATE: '0.09',
  MARKET_REPUTATION_BONUS_PER_POINT: 0.0004,
  LISTED_REPUTATION_BONUS_PER_POINT: 0.0003,
  NEGOTIATION_COUNTER_STICKINESS: '0.72',
  UNINSPECTED_ASK_ANCHOR: 0.85,
  UNINSPECTED_BASE_SPREAD: 0.26,
  APPRAISAL_UNCERTAINTY_MAX_BIAS: 0.10,
  APPRAISAL_DISPLAY_SPREAD: 0.08,
  MIN_INSPECTION_FEE: '30.00' as MoneyString,
  LOWBALL_WALKAWAY_RATIO: '0.58',
  MAX_NEGOTIATION_ATTEMPTS: 2,
  OPPORTUNITY_ARCHETYPES: [
    {
      id: 'overpriced_trap',
      weight: 0.26,
      askRatioMin: 1.18,
      askRatioMax: 1.40,
      reserveRatioMin: 0.91,
      reserveRatioMax: 0.98,
      walkawayRatioMin: 0.80,
      walkawayRatioMax: 0.88,
      highConditionTrap: true,
    },
    {
      id: 'fair_tight',
      weight: 0.40,
      askRatioMin: 0.96,
      askRatioMax: 1.10,
      reserveRatioMin: 0.86,
      reserveRatioMax: 0.95,
      walkawayRatioMin: 0.74,
      walkawayRatioMax: 0.82,
    },
    {
      id: 'solid_value',
      weight: 0.25,
      askRatioMin: 0.82,
      askRatioMax: 0.94,
      reserveRatioMin: 0.82,
      reserveRatioMax: 0.90,
      walkawayRatioMin: 0.68,
      walkawayRatioMax: 0.76,
    },
    {
      id: 'hidden_gem',
      weight: 0.09,
      askRatioMin: 0.62,
      askRatioMax: 0.74,
      reserveRatioMin: 0.75,
      reserveRatioMax: 0.85,
      walkawayRatioMin: 0.60,
      walkawayRatioMax: 0.68,
    },
  ] as readonly AuctionArchetypeSpec[],
  DEMAND_MULTIPLIERS: {
    low: 0.88,
    normal: 1.0,
    hot: 1.18,
  } as Readonly<Record<AuctionDemandLevel, number>>,
  PART_SPECS: [
    {
      key: 'structure',
      nameKey: 'businesses.detail.auctionParts.structure',
      impactWeight: 0.45,
    },
    {
      key: 'cosmetics',
      nameKey: 'businesses.detail.auctionParts.cosmetics',
      impactWeight: 0.30,
    },
    {
      key: 'provenance',
      nameKey: 'businesses.detail.auctionParts.provenance',
      impactWeight: 0.25,
    },
  ] as readonly AuctionPartMetaSpec[],
  CATEGORIES: [
    {
      id: 'electronics',
      nameKey: 'businesses.detail.auctionCategories.electronics',
      unlockLevel: 1,
      accentColor: '#3B82F6',
      inspectionFeeRate: 0.027,
      restoreCostRate: 0.56,
      listingDurationMs: 60_000,
    },
    {
      id: 'mobility',
      nameKey: 'businesses.detail.auctionCategories.mobility',
      unlockLevel: 1,
      accentColor: '#0EA5E9',
      inspectionFeeRate: 0.027,
      restoreCostRate: 0.58,
      listingDurationMs: 80_000,
    },
    {
      id: 'vehicles',
      nameKey: 'businesses.detail.auctionCategories.vehicles',
      unlockLevel: 2,
      accentColor: '#10B981',
      inspectionFeeRate: 0.024,
      restoreCostRate: 0.61,
      listingDurationMs: 120_000,
    },
    {
      id: 'watches_jewelry',
      nameKey: 'businesses.detail.auctionCategories.watches_jewelry',
      unlockLevel: 4,
      accentColor: '#F59E0B',
      inspectionFeeRate: 0.023,
      restoreCostRate: 0.59,
      listingDurationMs: 160_000,
    },
    {
      id: 'fine_art',
      nameKey: 'businesses.detail.auctionCategories.fine_art',
      unlockLevel: 6,
      accentColor: '#8B5CF6',
      inspectionFeeRate: 0.021,
      restoreCostRate: 0.63,
      listingDurationMs: 200_000,
    },
    {
      id: 'classic_luxury',
      nameKey: 'businesses.detail.auctionCategories.classic_luxury',
      unlockLevel: 8,
      accentColor: '#B45309',
      inspectionFeeRate: 0.019,
      restoreCostRate: 0.66,
      listingDurationMs: 240_000,
    },
  ] as readonly AuctionCategorySpec[],
  TEMPLATES: [
    // Level 1: Electronics
    {
      id: 'retro_console',
      nameKey: 'businesses.detail.auctionItems.retro_console',
      category: 'electronics',
      rarity: 'common',
      minBaseValue: '850.00',
      maxBaseValue: '1650.00',
      canCollect: false,
    },
    {
      id: 'tube_amp',
      nameKey: 'businesses.detail.auctionItems.tube_amp',
      category: 'electronics',
      rarity: 'uncommon',
      minBaseValue: '1400.00',
      maxBaseValue: '2800.00',
      canCollect: false,
    },
    {
      id: 'rangefinder_camera',
      nameKey: 'businesses.detail.auctionItems.rangefinder_camera',
      category: 'electronics',
      rarity: 'rare',
      minBaseValue: '2600.00',
      maxBaseValue: '4900.00',
      canCollect: true,
    },
    // Level 1: Mobility
    {
      id: 'carbon_road_bike',
      nameKey: 'businesses.detail.auctionItems.carbon_road_bike',
      category: 'mobility',
      rarity: 'common',
      minBaseValue: '2400.00',
      maxBaseValue: '5200.00',
      canCollect: false,
    },
    {
      id: 'cafe_racer_moto',
      nameKey: 'businesses.detail.auctionItems.cafe_racer_moto',
      category: 'mobility',
      rarity: 'uncommon',
      minBaseValue: '4800.00',
      maxBaseValue: '9800.00',
      canCollect: false,
    },
    {
      id: 'vespa_gran_lusso',
      nameKey: 'businesses.detail.auctionItems.vespa_gran_lusso',
      category: 'mobility',
      rarity: 'rare',
      minBaseValue: '8500.00',
      maxBaseValue: '16000.00',
      canCollect: true,
    },
    // Level 2: Vehicles
    {
      id: 'turbo_hot_hatch',
      nameKey: 'businesses.detail.auctionItems.turbo_hot_hatch',
      category: 'vehicles',
      rarity: 'common',
      minBaseValue: '14000.00',
      maxBaseValue: '28000.00',
      canCollect: false,
    },
    {
      id: 'executive_sedan',
      nameKey: 'businesses.detail.auctionItems.executive_sedan',
      category: 'vehicles',
      rarity: 'uncommon',
      minBaseValue: '26000.00',
      maxBaseValue: '54000.00',
      canCollect: false,
    },
    {
      id: 'twin_cam_roadster',
      nameKey: 'businesses.detail.auctionItems.twin_cam_roadster',
      category: 'vehicles',
      rarity: 'rare',
      minBaseValue: '52000.00',
      maxBaseValue: '98000.00',
      canCollect: true,
    },
    // Level 3: Watches & Jewelry
    {
      id: 'steel_chronograph',
      nameKey: 'businesses.detail.auctionItems.steel_chronograph',
      category: 'watches_jewelry',
      rarity: 'common',
      minBaseValue: '38000.00',
      maxBaseValue: '76000.00',
      canCollect: false,
    },
    {
      id: 'rose_tourbillon',
      nameKey: 'businesses.detail.auctionItems.rose_tourbillon',
      category: 'watches_jewelry',
      rarity: 'rare',
      minBaseValue: '95000.00',
      maxBaseValue: '190000.00',
      canCollect: true,
    },
    {
      id: 'royal_sapphire_set',
      nameKey: 'businesses.detail.auctionItems.royal_sapphire_set',
      category: 'watches_jewelry',
      rarity: 'rare',
      minBaseValue: '140000.00',
      maxBaseValue: '275000.00',
      canCollect: true,
    },
    // Level 4: Fine Art
    {
      id: 'cubist_canvas',
      nameKey: 'businesses.detail.auctionItems.cubist_canvas',
      category: 'fine_art',
      rarity: 'uncommon',
      minBaseValue: '185000.00',
      maxBaseValue: '380000.00',
      canCollect: false,
    },
    {
      id: 'modernist_bronze',
      nameKey: 'businesses.detail.auctionItems.modernist_bronze',
      category: 'fine_art',
      rarity: 'rare',
      minBaseValue: '280000.00',
      maxBaseValue: '560000.00',
      canCollect: true,
    },
    {
      id: 'illuminated_folio',
      nameKey: 'businesses.detail.auctionItems.illuminated_folio',
      category: 'fine_art',
      rarity: 'legendary',
      minBaseValue: '480000.00',
      maxBaseValue: '960000.00',
      canCollect: true,
    },
    // Level 5+: Classic Luxury
    {
      id: 'gullwing_coupe',
      nameKey: 'businesses.detail.auctionItems.gullwing_coupe',
      category: 'classic_luxury',
      rarity: 'rare',
      minBaseValue: '950000.00',
      maxBaseValue: '1950000.00',
      canCollect: true,
    },
    {
      id: 'lemans_prototype',
      nameKey: 'businesses.detail.auctionItems.lemans_prototype',
      category: 'classic_luxury',
      rarity: 'legendary',
      minBaseValue: '2200000.00',
      maxBaseValue: '4600000.00',
      canCollect: true,
    },
    {
      id: 'observatory_chronometer',
      nameKey: 'businesses.detail.auctionItems.observatory_chronometer',
      category: 'classic_luxury',
      rarity: 'legendary',
      minBaseValue: '1450000.00',
      maxBaseValue: '2950000.00',
      canCollect: true,
    },
  ] as readonly AuctionItemTemplateSpec[],
  CLUE_IDS: [
    'estate_rush',
    'barn_find',
    'missing_papers',
    'collector_gem',
    'cosmetic_wear',
    'structural_fault',
  ] as readonly AuctionClueId[],
} as const;

export function getAuctionBayCapacity(showroomLevel: number): number {
  const safe = Math.max(1, Math.floor(showroomLevel));
  if (safe >= 10) return 8;
  if (safe >= 8) return 6;
  if (safe >= 6) return 5;
  if (safe >= 4) return 4;
  if (safe >= 2) return 3;
  return 2;
}

export function findAuctionCategorySpec(categoryId: AuctionCategoryId): AuctionCategorySpec {
  return (
    AUCTION_HOUSE_CONFIG.CATEGORIES.find((c) => c.id === categoryId) ??
    AUCTION_HOUSE_CONFIG.CATEGORIES[0]!
  );
}
