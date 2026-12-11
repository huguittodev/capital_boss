import type { MoneyString } from '@/engine/money';
import type { FacilityId, VehicleCategory } from '@/engine/types';

export interface FacilitySpec {
  readonly id: FacilityId;
  readonly nameKey: string;
  readonly descriptionKey: string;
  readonly cost: MoneyString;
  readonly unlocksCategory: VehicleCategory;
  readonly accentColor: string;
}

export interface VehicleItemSpec {
  readonly id: string;
  readonly category: VehicleCategory;
  readonly name: string;
  readonly subtitleKey: string;
  readonly price: MoneyString;
  /** Non-zero for aircraft; feeds Charter Aviation hourly revenue. */
  readonly charterHourlyRevenue: MoneyString;
}

export type CollectionCategoryId = 'coins' | 'paintings' | 'retro_cars' | 'jewelry' | 'islands';

export interface CollectionItemSpec {
  readonly id: string;
  readonly category: CollectionCategoryId;
  readonly nameKey: string;
  readonly price: MoneyString;
}

export interface CollectionCategoryMeta {
  readonly id: CollectionCategoryId;
  readonly nameKey: string;
  readonly accentColor: string;
}

export const FACILITIES_CATALOG: Readonly<Record<FacilityId, FacilitySpec>> = {
  garage: {
    id: 'garage',
    nameKey: 'items.facilities.garage.name',
    descriptionKey: 'items.facilities.garage.description',
    cost: '5000.00',
    unlocksCategory: 'car',
    accentColor: '#3B82F6',
  },
  hangar: {
    id: 'hangar',
    nameKey: 'items.facilities.hangar.name',
    descriptionKey: 'items.facilities.hangar.description',
    cost: '120000.00',
    unlocksCategory: 'aircraft',
    accentColor: '#0EA5E9',
  },
  harbor: {
    id: 'harbor',
    nameKey: 'items.facilities.harbor.name',
    descriptionKey: 'items.facilities.harbor.description',
    cost: '450000.00',
    unlocksCategory: 'yacht',
    accentColor: '#0D9488',
  },
};

export const FACILITIES_LIST: readonly FacilitySpec[] = [
  FACILITIES_CATALOG.garage,
  FACILITIES_CATALOG.hangar,
  FACILITIES_CATALOG.harbor,
];

export const VEHICLE_ITEMS_CATALOG: readonly VehicleItemSpec[] = [
  // Cars (Garage) — Original fictional models across all price brackets
  {
    id: 'car_golfino',
    category: 'car',
    name: 'Veloce Urban GT',
    subtitleKey: 'items.subtitles.compact',
    price: '4500.00',
    charterHourlyRevenue: '0.00',
  },
  {
    id: 'car_corollaire',
    category: 'car',
    name: 'Kuroda Civicline',
    subtitleKey: 'items.subtitles.sedan',
    price: '14000.00',
    charterHourlyRevenue: '0.00',
  },
  {
    id: 'car_dmw_m4',
    category: 'car',
    name: 'Nordwerk S4 Coupé',
    subtitleKey: 'items.subtitles.sport',
    price: '68000.00',
    charterHourlyRevenue: '0.00',
  },
  {
    id: 'car_porsha_911',
    category: 'car',
    name: 'Stradale 920 Turbo',
    subtitleKey: 'items.subtitles.supercar',
    price: '195000.00',
    charterHourlyRevenue: '0.00',
  },
  {
    id: 'car_ferari_488',
    category: 'car',
    name: 'Corsa 480 Scuderia',
    subtitleKey: 'items.subtitles.supercar',
    price: '340000.00',
    charterHourlyRevenue: '0.00',
  },
  {
    id: 'car_lamborini',
    category: 'car',
    name: 'Valkyrie V12 Apex',
    subtitleKey: 'items.subtitles.hypercar',
    price: '580000.00',
    charterHourlyRevenue: '0.00',
  },
  {
    id: 'car_rolce_phantom',
    category: 'car',
    name: 'Sovereign Majesty XII',
    subtitleKey: 'items.subtitles.ultraLuxury',
    price: '720000.00',
    charterHourlyRevenue: '0.00',
  },
  {
    id: 'car_bugati',
    category: 'car',
    name: 'Hyperion V16 Centurion',
    subtitleKey: 'items.subtitles.hypercar',
    price: '3400000.00',
    charterHourlyRevenue: '0.00',
  },

  // Aircraft (Hangar) — Unlocks & powers Charter Aviation hourly revenue!
  {
    id: 'air_cesna',
    category: 'aircraft',
    name: 'Aerosprint C-172',
    subtitleKey: 'items.subtitles.lightPlane',
    price: '320000.00',
    charterHourlyRevenue: '18500.00',
  },
  {
    id: 'air_pilato',
    category: 'aircraft',
    name: 'Alpine Turboprop T-12',
    subtitleKey: 'items.subtitles.turboprop',
    price: '4800000.00',
    charterHourlyRevenue: '240000.00',
  },
  {
    id: 'air_learjetta',
    category: 'aircraft',
    name: 'Stratos Jet 75',
    subtitleKey: 'items.subtitles.privateJet',
    price: '14500000.00',
    charterHourlyRevenue: '780000.00',
  },
  {
    id: 'air_gulfstreamo',
    category: 'aircraft',
    name: 'Meridian Global 700',
    subtitleKey: 'items.subtitles.longRangeJet',
    price: '78000000.00',
    charterHourlyRevenue: '4500000.00',
  },
  {
    id: 'air_boing_vip',
    category: 'aircraft',
    name: 'Sovereign Airliner 800 VIP',
    subtitleKey: 'items.subtitles.airliner',
    price: '350000000.00',
    charterHourlyRevenue: '22000000.00',
  },

  // Yachts (Harbor)
  {
    id: 'yacht_baylinera',
    category: 'yacht',
    name: 'Riviera 32 Daycruiser',
    subtitleKey: 'items.subtitles.dayCruiser',
    price: '180000.00',
    charterHourlyRevenue: '0.00',
  },
  {
    id: 'yacht_sunseeka',
    category: 'yacht',
    name: 'Solstice 88 Motor Yacht',
    subtitleKey: 'items.subtitles.motorYacht',
    price: '6500000.00',
    charterHourlyRevenue: '0.00',
  },
  {
    id: 'yacht_azimuta',
    category: 'yacht',
    name: 'Poseidon Grande 110',
    subtitleKey: 'items.subtitles.superYacht',
    price: '28000000.00',
    charterHourlyRevenue: '0.00',
  },
  {
    id: 'yacht_lurssena',
    category: 'yacht',
    name: 'Imperium 140 Megayacht',
    subtitleKey: 'items.subtitles.megaYacht',
    price: '240000000.00',
    charterHourlyRevenue: '0.00',
  },
];

export const COLLECTION_CATEGORIES: readonly CollectionCategoryMeta[] = [
  { id: 'coins', nameKey: 'items.collections.coins', accentColor: '#F59E0B' },
  { id: 'paintings', nameKey: 'items.collections.paintings', accentColor: '#EC4899' },
  { id: 'retro_cars', nameKey: 'items.collections.retro_cars', accentColor: '#6366F1' },
  { id: 'jewelry', nameKey: 'items.collections.jewelry', accentColor: '#10B981' },
  { id: 'islands', nameKey: 'items.collections.islands', accentColor: '#0EA5E9' },
];

export const COLLECTION_ITEMS: readonly CollectionItemSpec[] = [
  // Coins ($500 -> $2.5M)
  { id: 'coin_silver_mint', category: 'coins', nameKey: 'items.collectibles.coin_silver_mint', price: '500.00' },
  { id: 'coin_imperial_ducat', category: 'coins', nameKey: 'items.collectibles.coin_imperial_ducat', price: '12000.00' },
  { id: 'coin_sovereign_1887', category: 'coins', nameKey: 'items.collectibles.coin_sovereign_1887', price: '185000.00' },
  { id: 'coin_double_eagle', category: 'coins', nameKey: 'items.collectibles.coin_double_eagle', price: '2500000.00' },

  // Paintings ($3.5k -> $65M)
  { id: 'art_harbor_sketch', category: 'paintings', nameKey: 'items.collectibles.art_harbor_sketch', price: '3500.00' },
  { id: 'art_venetian_sunset', category: 'paintings', nameKey: 'items.collectibles.art_venetian_sunset', price: '95000.00' },
  { id: 'art_monarch_portrait', category: 'paintings', nameKey: 'items.collectibles.art_monarch_portrait', price: '3800000.00' },
  { id: 'art_starry_metropolis', category: 'paintings', nameKey: 'items.collectibles.art_starry_metropolis', price: '65000000.00' },

  // Retro Cars ($28k -> $32M)
  { id: 'retro_citron_2cv', category: 'retro_cars', nameKey: 'items.collectibles.retro_citron_2cv', price: '28000.00' },
  { id: 'retro_mustango_67', category: 'retro_cars', nameKey: 'items.collectibles.retro_mustango_67', price: '240000.00' },
  { id: 'retro_merceda_300sl', category: 'retro_cars', nameKey: 'items.collectibles.retro_merceda_300sl', price: '2900000.00' },
  { id: 'retro_ferari_250gto', category: 'retro_cars', nameKey: 'items.collectibles.retro_ferari_250gto', price: '32000000.00' },

  // Jewelry ($8k -> $45M)
  { id: 'jewel_chronograph', category: 'jewelry', nameKey: 'items.collectibles.jewel_chronograph', price: '8500.00' },
  { id: 'jewel_emerald_tiara', category: 'jewelry', nameKey: 'items.collectibles.jewel_emerald_tiara', price: '420000.00' },
  { id: 'jewel_royal_sapphire', category: 'jewelry', nameKey: 'items.collectibles.jewel_royal_sapphire', price: '8500000.00' },
  { id: 'jewel_crown_diamond', category: 'jewelry', nameKey: 'items.collectibles.jewel_crown_diamond', price: '45000000.00' },

  // Islands ($25M -> $2.5B)
  { id: 'island_coral_cay', category: 'islands', nameKey: 'items.collectibles.island_coral_cay', price: '25000000.00' },
  { id: 'island_azure_atoll', category: 'islands', nameKey: 'items.collectibles.island_azure_atoll', price: '180000000.00' },
  { id: 'island_emerald_isle', category: 'islands', nameKey: 'items.collectibles.island_emerald_isle', price: '2500000000.00' },
];

export function findVehicleSpec(itemId: string): VehicleItemSpec | undefined {
  return VEHICLE_ITEMS_CATALOG.find((item) => item.id === itemId);
}

export function findCollectionItemSpec(itemId: string): CollectionItemSpec | undefined {
  return COLLECTION_ITEMS.find((item) => item.id === itemId);
}
