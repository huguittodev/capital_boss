import type { MoneyString } from '@/engine/money';
import type {
  AirlineAircraftClassId,
  AirlineAirportId,
  AirlineDistanceTier,
  AirlineFleetCounts,
  AirlineRegionId,
  AirlineServiceModelId,
} from '@/engine/types';

export interface AirlineRegionSpec {
  readonly id: AirlineRegionId;
  readonly nameKey: string;
  readonly minHubLevel: number;
  readonly licenseCost: MoneyString;
  readonly accentColor: string;
}

export interface AirlineAirportSpec {
  readonly id: AirlineAirportId;
  readonly regionId: AirlineRegionId;
  readonly cityKey: string;
  /** Stylized 0..100 horizontal coordinate for the world SVG route map. */
  readonly mapX: number;
  /** Stylized 0..100 vertical coordinate for the world SVG route map. */
  readonly mapY: number;
}

export interface AirlineAircraftSpec {
  readonly id: AirlineAircraftClassId;
  readonly nameKey: string;
  readonly unlockHubLevel: number;
  readonly unitCost: MoneyString;
  readonly maxDistanceTier: AirlineDistanceTier;
  readonly hourlyRevenue: MoneyString;
  readonly hourlyCost: MoneyString;
  readonly seats: number;
  readonly cargoSpecialist: boolean;
  readonly maintWeight: number;
}

export interface AirlineServiceModelSpec {
  readonly id: AirlineServiceModelId;
  readonly nameKey: string;
  readonly descriptionKey: string;
  readonly revMult: number;
  readonly costMult: number;
  readonly freighterBonusMult: number;
  readonly accentColor: string;
}

export interface AirlineRouteSpec {
  readonly id: string;
  readonly fromAirportId: AirlineAirportId;
  readonly toAirportId: AirlineAirportId;
  readonly requiredRegions: readonly AirlineRegionId[];
  readonly distanceTier: AirlineDistanceTier;
  readonly openCost: MoneyString;
  readonly demandMultiplier: number;
  readonly maxAircraft: number;
}

const DISTANCE_RANK: Readonly<Record<AirlineDistanceTier, number>> = {
  short: 1,
  medium: 2,
  long: 3,
};

export const GLOBAL_AIRLINE_CONFIG = {
  OPENING_COST: '125000000.00' as MoneyString,
  MAX_HUB_LEVEL: 12,
  HUB_UPGRADE_BASE_COST: '80000000.00' as MoneyString,
  HUB_UPGRADE_COST_RATE: '1.82',
  OPS_DIRECTOR_UNLOCK_LEVEL: 2,
  OPS_DIRECTOR_HIRE_COST: '120000000.00' as MoneyString,
  OPS_DIRECTOR_MAINTAIN_THRESHOLD_PCT: 80,
  OPS_TICK_INTERVAL_MS: 900_000, // 15 min
  WEAR_PER_OPS_TICK_PCT: 1.5,
  MIN_SAFE_FLEET_HEALTH_PCT: 65,
  HUB_HOURLY_OVERHEAD_BASE: '250000.00' as MoneyString,
  HUB_OVERHEAD_RATE: '1.36',
  MAINTENANCE_COST_PER_AIRCRAFT_BASE: '1200000.00' as MoneyString,
  BATCH_BUY_QUANTITIES: [1, 5, 10] as const,
  REGIONS: [
    {
      id: 'europe',
      nameKey: 'businesses.detail.airlineRegions.europe',
      minHubLevel: 1,
      licenseCost: '0.00',
      accentColor: '#2563EB',
    },
    {
      id: 'north_america',
      nameKey: 'businesses.detail.airlineRegions.north_america',
      minHubLevel: 2,
      licenseCost: '180000000.00',
      accentColor: '#0284C7',
    },
    {
      id: 'latin_america',
      nameKey: 'businesses.detail.airlineRegions.latin_america',
      minHubLevel: 3,
      licenseCost: '420000000.00',
      accentColor: '#059669',
    },
    {
      id: 'asia_pacific',
      nameKey: 'businesses.detail.airlineRegions.asia_pacific',
      minHubLevel: 3,
      licenseCost: '650000000.00',
      accentColor: '#7C3AED',
    },
    {
      id: 'middle_east',
      nameKey: 'businesses.detail.airlineRegions.middle_east',
      minHubLevel: 4,
      licenseCost: '1400000000.00',
      accentColor: '#D97706',
    },
    {
      id: 'oceania_africa',
      nameKey: 'businesses.detail.airlineRegions.oceania_africa',
      minHubLevel: 5,
      licenseCost: '2800000000.00',
      accentColor: '#E11D48',
    },
  ] as readonly AirlineRegionSpec[],
  AIRPORTS: [
    { id: 'MAD', regionId: 'europe', cityKey: 'businesses.detail.airlineCities.MAD', mapX: 46, mapY: 34 },
    { id: 'LHR', regionId: 'europe', cityKey: 'businesses.detail.airlineCities.LHR', mapX: 47, mapY: 25 },
    { id: 'FRA', regionId: 'europe', cityKey: 'businesses.detail.airlineCities.FRA', mapX: 52, mapY: 27 },
    { id: 'JFK', regionId: 'north_america', cityKey: 'businesses.detail.airlineCities.JFK', mapX: 28, mapY: 32 },
    { id: 'YYZ', regionId: 'north_america', cityKey: 'businesses.detail.airlineCities.YYZ', mapX: 25, mapY: 27 },
    { id: 'LAX', regionId: 'north_america', cityKey: 'businesses.detail.airlineCities.LAX', mapX: 14, mapY: 36 },
    { id: 'MEX', regionId: 'latin_america', cityKey: 'businesses.detail.airlineCities.MEX', mapX: 19, mapY: 48 },
    { id: 'GRU', regionId: 'latin_america', cityKey: 'businesses.detail.airlineCities.GRU', mapX: 34, mapY: 69 },
    { id: 'EZE', regionId: 'latin_america', cityKey: 'businesses.detail.airlineCities.EZE', mapX: 31, mapY: 79 },
    { id: 'IST', regionId: 'middle_east', cityKey: 'businesses.detail.airlineCities.IST', mapX: 57, mapY: 33 },
    { id: 'DXB', regionId: 'middle_east', cityKey: 'businesses.detail.airlineCities.DXB', mapX: 64, mapY: 43 },
    { id: 'DOH', regionId: 'middle_east', cityKey: 'businesses.detail.airlineCities.DOH', mapX: 62, mapY: 44 },
    { id: 'ICN', regionId: 'asia_pacific', cityKey: 'businesses.detail.airlineCities.ICN', mapX: 83, mapY: 33 },
    { id: 'HND', regionId: 'asia_pacific', cityKey: 'businesses.detail.airlineCities.HND', mapX: 88, mapY: 35 },
    { id: 'SIN', regionId: 'asia_pacific', cityKey: 'businesses.detail.airlineCities.SIN', mapX: 78, mapY: 57 },
    { id: 'CAI', regionId: 'oceania_africa', cityKey: 'businesses.detail.airlineCities.CAI', mapX: 57, mapY: 41 },
    { id: 'JNB', regionId: 'oceania_africa', cityKey: 'businesses.detail.airlineCities.JNB', mapX: 56, mapY: 74 },
    { id: 'SYD', regionId: 'oceania_africa', cityKey: 'businesses.detail.airlineCities.SYD', mapX: 90, mapY: 77 },
  ] as readonly AirlineAirportSpec[],
  AIRCRAFT_CLASSES: [
    {
      id: 'regional',
      nameKey: 'businesses.detail.airlineAircraft.regional',
      unlockHubLevel: 1,
      unitCost: '35000000.00',
      maxDistanceTier: 'short',
      hourlyRevenue: '2400000.00',
      hourlyCost: '750000.00',
      seats: 90,
      cargoSpecialist: false,
      maintWeight: 1.0,
    },
    {
      id: 'narrowbody',
      nameKey: 'businesses.detail.airlineAircraft.narrowbody',
      unlockHubLevel: 2,
      unitCost: '110000000.00',
      maxDistanceTier: 'medium',
      hourlyRevenue: '6200000.00',
      hourlyCost: '1800000.00',
      seats: 185,
      cargoSpecialist: false,
      maintWeight: 2.2,
    },
    {
      id: 'widebody',
      nameKey: 'businesses.detail.airlineAircraft.widebody',
      unlockHubLevel: 3,
      unitCost: '340000000.00',
      maxDistanceTier: 'long',
      hourlyRevenue: '14500000.00',
      hourlyCost: '4200000.00',
      seats: 340,
      cargoSpecialist: false,
      maintWeight: 4.5,
    },
    {
      id: 'freighter',
      nameKey: 'businesses.detail.airlineAircraft.freighter',
      unlockHubLevel: 4,
      unitCost: '480000000.00',
      maxDistanceTier: 'long',
      hourlyRevenue: '19500000.00',
      hourlyCost: '5400000.00',
      seats: 420,
      cargoSpecialist: true,
      maintWeight: 5.5,
    },
  ] as readonly AirlineAircraftSpec[],
  SERVICE_MODELS: [
    {
      id: 'low_cost',
      nameKey: 'businesses.detail.airlineModels.low_cost.name',
      descriptionKey: 'businesses.detail.airlineModels.low_cost.desc',
      revMult: 1.0,
      costMult: 0.9,
      freighterBonusMult: 0.92,
      accentColor: '#0284C7',
    },
    {
      id: 'executive',
      nameKey: 'businesses.detail.airlineModels.executive.name',
      descriptionKey: 'businesses.detail.airlineModels.executive.desc',
      revMult: 1.18,
      costMult: 1.12,
      freighterBonusMult: 0.95,
      accentColor: '#7C3AED',
    },
    {
      id: 'cargo',
      nameKey: 'businesses.detail.airlineModels.cargo.name',
      descriptionKey: 'businesses.detail.airlineModels.cargo.desc',
      revMult: 1.08,
      costMult: 1.02,
      freighterBonusMult: 1.25,
      accentColor: '#D97706',
    },
  ] as readonly AirlineServiceModelSpec[],
  ROUTES: [
    // Europe Regional
    {
      id: 'mad_lhr',
      fromAirportId: 'MAD',
      toAirportId: 'LHR',
      requiredRegions: ['europe'],
      distanceTier: 'short',
      openCost: '9000000.00',
      demandMultiplier: 1.05,
      maxAircraft: 6,
    },
    {
      id: 'lhr_fra',
      fromAirportId: 'LHR',
      toAirportId: 'FRA',
      requiredRegions: ['europe'],
      distanceTier: 'short',
      openCost: '11000000.00',
      demandMultiplier: 1.08,
      maxAircraft: 6,
    },
    {
      id: 'mad_fra',
      fromAirportId: 'MAD',
      toAirportId: 'FRA',
      requiredRegions: ['europe'],
      distanceTier: 'medium',
      openCost: '18000000.00',
      demandMultiplier: 1.12,
      maxAircraft: 8,
    },
    // North America & Transatlantic
    {
      id: 'jfk_yyz',
      fromAirportId: 'JFK',
      toAirportId: 'YYZ',
      requiredRegions: ['north_america'],
      distanceTier: 'short',
      openCost: '14000000.00',
      demandMultiplier: 1.08,
      maxAircraft: 6,
    },
    {
      id: 'jfk_lax',
      fromAirportId: 'JFK',
      toAirportId: 'LAX',
      requiredRegions: ['north_america'],
      distanceTier: 'medium',
      openCost: '30000000.00',
      demandMultiplier: 1.16,
      maxAircraft: 8,
    },
    {
      id: 'lhr_jfk',
      fromAirportId: 'LHR',
      toAirportId: 'JFK',
      requiredRegions: ['europe', 'north_america'],
      distanceTier: 'long',
      openCost: '65000000.00',
      demandMultiplier: 1.28,
      maxAircraft: 10,
    },
    {
      id: 'fra_yyz',
      fromAirportId: 'FRA',
      toAirportId: 'YYZ',
      requiredRegions: ['europe', 'north_america'],
      distanceTier: 'long',
      openCost: '55000000.00',
      demandMultiplier: 1.20,
      maxAircraft: 8,
    },
    // Latin America & Atlantic Corridor
    {
      id: 'gru_eze',
      fromAirportId: 'GRU',
      toAirportId: 'EZE',
      requiredRegions: ['latin_america'],
      distanceTier: 'short',
      openCost: '17000000.00',
      demandMultiplier: 1.10,
      maxAircraft: 6,
    },
    {
      id: 'mex_gru',
      fromAirportId: 'MEX',
      toAirportId: 'GRU',
      requiredRegions: ['latin_america'],
      distanceTier: 'long',
      openCost: '50000000.00',
      demandMultiplier: 1.18,
      maxAircraft: 8,
    },
    {
      id: 'mad_gru',
      fromAirportId: 'MAD',
      toAirportId: 'GRU',
      requiredRegions: ['europe', 'latin_america'],
      distanceTier: 'long',
      openCost: '78000000.00',
      demandMultiplier: 1.26,
      maxAircraft: 10,
    },
    {
      id: 'jfk_mex',
      fromAirportId: 'JFK',
      toAirportId: 'MEX',
      requiredRegions: ['north_america', 'latin_america'],
      distanceTier: 'medium',
      openCost: '38000000.00',
      demandMultiplier: 1.20,
      maxAircraft: 8,
    },
    // Asia Pacific & Transpacific
    {
      id: 'hnd_icn',
      fromAirportId: 'HND',
      toAirportId: 'ICN',
      requiredRegions: ['asia_pacific'],
      distanceTier: 'short',
      openCost: '21000000.00',
      demandMultiplier: 1.14,
      maxAircraft: 8,
    },
    {
      id: 'hnd_sin',
      fromAirportId: 'HND',
      toAirportId: 'SIN',
      requiredRegions: ['asia_pacific'],
      distanceTier: 'medium',
      openCost: '44000000.00',
      demandMultiplier: 1.22,
      maxAircraft: 10,
    },
    {
      id: 'lax_hnd',
      fromAirportId: 'LAX',
      toAirportId: 'HND',
      requiredRegions: ['north_america', 'asia_pacific'],
      distanceTier: 'long',
      openCost: '95000000.00',
      demandMultiplier: 1.32,
      maxAircraft: 12,
    },
    {
      id: 'fra_hnd',
      fromAirportId: 'FRA',
      toAirportId: 'HND',
      requiredRegions: ['europe', 'asia_pacific'],
      distanceTier: 'long',
      openCost: '102000000.00',
      demandMultiplier: 1.30,
      maxAircraft: 12,
    },
    // Middle East Global Bridge
    {
      id: 'dxb_doh',
      fromAirportId: 'DXB',
      toAirportId: 'DOH',
      requiredRegions: ['middle_east'],
      distanceTier: 'short',
      openCost: '24000000.00',
      demandMultiplier: 1.12,
      maxAircraft: 6,
    },
    {
      id: 'ist_dxb',
      fromAirportId: 'IST',
      toAirportId: 'DXB',
      requiredRegions: ['middle_east'],
      distanceTier: 'medium',
      openCost: '48000000.00',
      demandMultiplier: 1.22,
      maxAircraft: 8,
    },
    {
      id: 'jfk_dxb',
      fromAirportId: 'JFK',
      toAirportId: 'DXB',
      requiredRegions: ['north_america', 'middle_east'],
      distanceTier: 'long',
      openCost: '125000000.00',
      demandMultiplier: 1.36,
      maxAircraft: 12,
    },
    {
      id: 'dxb_sin',
      fromAirportId: 'DXB',
      toAirportId: 'SIN',
      requiredRegions: ['middle_east', 'asia_pacific'],
      distanceTier: 'long',
      openCost: '118000000.00',
      demandMultiplier: 1.34,
      maxAircraft: 12,
    },
    // Oceania & Africa Ultra-Long-Haul
    {
      id: 'cai_jnb',
      fromAirportId: 'CAI',
      toAirportId: 'JNB',
      requiredRegions: ['oceania_africa'],
      distanceTier: 'medium',
      openCost: '68000000.00',
      demandMultiplier: 1.24,
      maxAircraft: 8,
    },
    {
      id: 'sin_syd',
      fromAirportId: 'SIN',
      toAirportId: 'SYD',
      requiredRegions: ['asia_pacific', 'oceania_africa'],
      distanceTier: 'long',
      openCost: '140000000.00',
      demandMultiplier: 1.38,
      maxAircraft: 12,
    },
    {
      id: 'lhr_jnb',
      fromAirportId: 'LHR',
      toAirportId: 'JNB',
      requiredRegions: ['europe', 'oceania_africa'],
      distanceTier: 'long',
      openCost: '155000000.00',
      demandMultiplier: 1.40,
      maxAircraft: 12,
    },
  ] as readonly AirlineRouteSpec[],
} as const;

export function createZeroFleetCounts(): AirlineFleetCounts {
  return {
    regional: 0,
    narrowbody: 0,
    widebody: 0,
    freighter: 0,
  };
}

export function getAirlineFleetCapacity(hubLevel: number): number {
  const safeLevel = Math.max(1, Math.floor(hubLevel));
  return 8 + (safeLevel - 1) * 8;
}

export function findAirlineRegionSpec(regionId: AirlineRegionId): AirlineRegionSpec {
  return (
    GLOBAL_AIRLINE_CONFIG.REGIONS.find((r) => r.id === regionId) ??
    GLOBAL_AIRLINE_CONFIG.REGIONS[0]!
  );
}

export function findAirlineAirportSpec(airportId: AirlineAirportId): AirlineAirportSpec {
  return (
    GLOBAL_AIRLINE_CONFIG.AIRPORTS.find((a) => a.id === airportId) ??
    GLOBAL_AIRLINE_CONFIG.AIRPORTS[0]!
  );
}

export function findAirlineAircraftSpec(aircraftClass: AirlineAircraftClassId): AirlineAircraftSpec {
  return (
    GLOBAL_AIRLINE_CONFIG.AIRCRAFT_CLASSES.find((a) => a.id === aircraftClass) ??
    GLOBAL_AIRLINE_CONFIG.AIRCRAFT_CLASSES[0]!
  );
}

export function findAirlineServiceModelSpec(modelId: AirlineServiceModelId): AirlineServiceModelSpec {
  return (
    GLOBAL_AIRLINE_CONFIG.SERVICE_MODELS.find((m) => m.id === modelId) ??
    GLOBAL_AIRLINE_CONFIG.SERVICE_MODELS[0]!
  );
}

export function findAirlineRouteSpec(routeId: string): AirlineRouteSpec | undefined {
  return GLOBAL_AIRLINE_CONFIG.ROUTES.find((r) => r.id === routeId);
}

export function canAircraftFlyRoute(
  aircraftClass: AirlineAircraftClassId,
  distanceTier: AirlineDistanceTier,
): boolean {
  const spec = findAirlineAircraftSpec(aircraftClass);
  return DISTANCE_RANK[spec.maxDistanceTier] >= DISTANCE_RANK[distanceTier];
}
