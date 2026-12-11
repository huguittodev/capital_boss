import type { ComponentType } from 'react';

import type { SectorId } from '@/engine';

import { AiLabSectorView } from './AiLabSectorView';
import { AuctionHouseSectorView } from './AuctionHouseSectorView';
import { CoffeeSectorView } from './CoffeeSectorView';
import { EsportsSectorView } from './EsportsSectorView';
import { EvAutomakerSectorView } from './EvAutomakerSectorView';
import { FashionHouseSectorView } from './FashionHouseSectorView';
import { GameStudioSectorView } from './GameStudioSectorView';
import { GlobalAirlineSectorView } from './GlobalAirlineSectorView';
import { HoldingSectorView } from './HoldingSectorView';
import { NeobankSectorView } from './NeobankSectorView';
import { PropertyDeveloperSectorView } from './PropertyDeveloperSectorView';
import { SaasSectorView } from './SaasSectorView';
import { StreetStandSectorView } from './StreetStandSectorView';
import type { SectorDetailViewProps } from './types';

export const SECTOR_VIEW_REGISTRY: Readonly<Record<SectorId, ComponentType<SectorDetailViewProps>>> = {
  street_stand: StreetStandSectorView,
  coffee_chain: CoffeeSectorView,
  game_studio: GameStudioSectorView,
  saas_startup: SaasSectorView,
  ev_automaker: EvAutomakerSectorView,
  esports_club: EsportsSectorView,
  auction_house: AuctionHouseSectorView,
  global_airline: GlobalAirlineSectorView,
  neobank: NeobankSectorView,
  property_developer: PropertyDeveloperSectorView,
  fashion_house: FashionHouseSectorView,
  ai_lab: AiLabSectorView,
  entertainment_holding: HoldingSectorView,
  tech_holding: HoldingSectorView,
  mobility_holding: HoldingSectorView,
};

export function SectorDetailRenderer(props: SectorDetailViewProps) {
  const { business } = props;
  if (business.mergerId) {
    return <HoldingSectorView {...props} />;
  }

  switch (business.sectorId) {
    case 'street_stand':
      return <StreetStandSectorView {...props} />;
    case 'coffee_chain':
      return <CoffeeSectorView {...props} />;
    case 'game_studio':
      return <GameStudioSectorView {...props} />;
    case 'saas_startup':
      return <SaasSectorView {...props} />;
    case 'ev_automaker':
      return <EvAutomakerSectorView {...props} />;
    case 'esports_club':
      return <EsportsSectorView {...props} />;
    case 'auction_house':
      return <AuctionHouseSectorView {...props} />;
    case 'global_airline':
      return <GlobalAirlineSectorView {...props} />;
    case 'neobank':
      return <NeobankSectorView {...props} />;
    case 'property_developer':
      return <PropertyDeveloperSectorView {...props} />;
    case 'fashion_house':
      return <FashionHouseSectorView {...props} />;
    case 'ai_lab':
      return <AiLabSectorView {...props} />;
    case 'entertainment_holding':
    case 'tech_holding':
    case 'mobility_holding':
      return <HoldingSectorView {...props} />;
    default:
      return null;
  }
}
