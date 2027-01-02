import type {
  MaritimeRegionId,
  MaritimeShipClass,
  PartnerSpecialty,
} from '@/services/multiplayer/contracts/types';

export interface MaritimePortNode {
  readonly id: string;
  readonly code: string;
  readonly regionId: MaritimeRegionId;
  readonly mapX: number;
  readonly mapY: number;
}

export interface MaritimeRouteGeo {
  readonly id: string;
  readonly regionId: MaritimeRegionId;
  readonly fromPortId: string;
  readonly toPortId: string;
  readonly arcLift: number;
}

export const MARITIME_REGION_ORDER: readonly MaritimeRegionId[] = [
  'mediterranean',
  'north_atlantic',
  'panama_corridor',
  'indian_ocean',
  'east_asia',
  'arctic_express',
];

export const MARITIME_SHIP_ORDER: readonly MaritimeShipClass[] = [
  'feeder_freighter',
  'panamax_container',
  'vlcc_tanker',
  'megamax_carrier',
];

export const PARTNER_SPECIALTIES: readonly PartnerSpecialty[] = [
  'navigator',
  'fleet_engineer',
  'trade_broker',
  'treasurer',
];

export const MARITIME_PORTS: readonly MaritimePortNode[] = [
  { id: 'gib', code: 'GIB', regionId: 'mediterranean', mapX: 43, mapY: 31 },
  { id: 'suz', code: 'SUZ', regionId: 'mediterranean', mapX: 54, mapY: 34 },
  { id: 'rtm', code: 'RTM', regionId: 'north_atlantic', mapX: 46, mapY: 22 },
  { id: 'nyc', code: 'NYC', regionId: 'north_atlantic', mapX: 25, mapY: 26 },
  { id: 'pan', code: 'PAN', regionId: 'panama_corridor', mapX: 22, mapY: 43 },
  { id: 'lax', code: 'LAX', regionId: 'panama_corridor', mapX: 11, mapY: 31 },
  { id: 'dxb', code: 'DXB', regionId: 'indian_ocean', mapX: 62, mapY: 37 },
  { id: 'bom', code: 'BOM', regionId: 'indian_ocean', mapX: 70, mapY: 42 },
  { id: 'sin', code: 'SIN', regionId: 'east_asia', mapX: 78, mapY: 48 },
  { id: 'tyo', code: 'TYO', regionId: 'east_asia', mapX: 90, mapY: 29 },
  { id: 'mmk', code: 'MMK', regionId: 'arctic_express', mapX: 60, mapY: 11 },
  { id: 'ber', code: 'BER', regionId: 'arctic_express', mapX: 93, mapY: 14 },
];

export const MARITIME_ROUTES_GEO: readonly MaritimeRouteGeo[] = [
  { id: 'med_gibraltar', regionId: 'mediterranean', fromPortId: 'gib', toPortId: 'rtm', arcLift: -2 },
  { id: 'med_suez', regionId: 'mediterranean', fromPortId: 'gib', toPortId: 'suz', arcLift: 3 },
  { id: 'atl_rotterdam_ny', regionId: 'north_atlantic', fromPortId: 'rtm', toPortId: 'nyc', arcLift: -6 },
  { id: 'pan_canal_link', regionId: 'panama_corridor', fromPortId: 'nyc', toPortId: 'pan', arcLift: 5 },
  { id: 'pan_pacific_coast', regionId: 'panama_corridor', fromPortId: 'pan', toPortId: 'lax', arcLift: -4 },
  { id: 'ind_dubai_mumbai', regionId: 'indian_ocean', fromPortId: 'dxb', toPortId: 'bom', arcLift: 5 },
  { id: 'asia_singapore_tokyo', regionId: 'east_asia', fromPortId: 'sin', toPortId: 'tyo', arcLift: 6 },
  { id: 'arc_northern_sea', regionId: 'arctic_express', fromPortId: 'mmk', toPortId: 'ber', arcLift: -6 },
];

export function findMaritimePort(portId: string): MaritimePortNode | undefined {
  return MARITIME_PORTS.find((p) => p.id === portId);
}

export function findMaritimeRouteGeo(routeId: string): MaritimeRouteGeo | undefined {
  return MARITIME_ROUTES_GEO.find((r) => r.id === routeId);
}
