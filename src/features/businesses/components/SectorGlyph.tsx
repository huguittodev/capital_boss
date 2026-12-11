import {
  Brain,
  Building2,
  CarFront,
  Cloud,
  Coffee,
  Crown,
  Gamepad2,
  Gavel,
  HardHat,
  Landmark,
  Layers,
  Plane,
  Shirt,
  Store,
  Trophy,
} from '@/components/icons';

import type { SectorId } from '@/engine';

export function renderHeroSectorGlyph(sectorId: SectorId, size: number, color: string) {
  const strokeWidth = 2.1;
  switch (sectorId) {
    case 'street_stand':
      return <Store size={size} color={color} strokeWidth={strokeWidth} />;
    case 'coffee_chain':
      return <Coffee size={size} color={color} strokeWidth={strokeWidth} />;
    case 'game_studio':
      return <Gamepad2 size={size} color={color} strokeWidth={strokeWidth} />;
    case 'saas_startup':
      return <Cloud size={size} color={color} strokeWidth={strokeWidth} />;
    case 'ev_automaker':
      return <CarFront size={size} color={color} strokeWidth={strokeWidth} />;
    case 'esports_club':
      return <Trophy size={size} color={color} strokeWidth={strokeWidth} />;
    case 'auction_house':
      return <Gavel size={size} color={color} strokeWidth={strokeWidth} />;
    case 'global_airline':
      return <Plane size={size} color={color} strokeWidth={strokeWidth} />;
    case 'neobank':
      return <Landmark size={size} color={color} strokeWidth={strokeWidth} />;
    case 'property_developer':
      return <HardHat size={size} color={color} strokeWidth={strokeWidth} />;
    case 'fashion_house':
      return <Shirt size={size} color={color} strokeWidth={strokeWidth} />;
    case 'ai_lab':
      return <Brain size={size} color={color} strokeWidth={strokeWidth} />;
    case 'entertainment_holding':
    case 'tech_holding':
      return <Crown size={size} color={color} strokeWidth={strokeWidth} />;
    case 'mobility_holding':
      return <Layers size={size} color={color} strokeWidth={strokeWidth} />;
    default:
      return <Building2 size={size} color={color} strokeWidth={strokeWidth} />;
  }
}
