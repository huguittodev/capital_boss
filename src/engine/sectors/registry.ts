import type { BusinessEntity, SectorId } from '../types';
import { aiLabSectorAdapter } from './aiLab';
import { auctionHouseSectorAdapter } from './auctionHouse';
import { coffeeSectorAdapter } from './coffee';
import { esportsSectorAdapter } from './esports';
import { evAutomakerSectorAdapter } from './evAutomaker';
import { fashionHouseSectorAdapter } from './fashionHouse';
import { gameStudioSectorAdapter } from './gameStudio';
import { globalAirlineSectorAdapter } from './globalAirline';
import { holdingSectorAdapter } from './holdings';
import { neobankSectorAdapter } from './neobank';
import { propertyDeveloperSectorAdapter } from './propertyDeveloper';
import { saasSectorAdapter } from './saas';
import { streetStandSectorAdapter } from './streetStand';
import type { SectorEngineAdapter } from './types';

export const SECTOR_ENGINE_REGISTRY: Readonly<Record<SectorId, SectorEngineAdapter>> = {
  street_stand: streetStandSectorAdapter,
  coffee_chain: coffeeSectorAdapter,
  game_studio: gameStudioSectorAdapter,
  saas_startup: saasSectorAdapter,
  ev_automaker: evAutomakerSectorAdapter,
  esports_club: esportsSectorAdapter,
  auction_house: auctionHouseSectorAdapter,
  global_airline: globalAirlineSectorAdapter,
  neobank: neobankSectorAdapter,
  property_developer: propertyDeveloperSectorAdapter,
  fashion_house: fashionHouseSectorAdapter,
  ai_lab: aiLabSectorAdapter,
  entertainment_holding: holdingSectorAdapter,
  tech_holding: holdingSectorAdapter,
  mobility_holding: holdingSectorAdapter,
};

export function resolveSectorAdapter(business: Pick<BusinessEntity, 'sectorId' | 'mergerId'>): SectorEngineAdapter {
  if (business.mergerId) {
    return holdingSectorAdapter;
  }
  return SECTOR_ENGINE_REGISTRY[business.sectorId];
}
