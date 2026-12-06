import {
  Building2,
  CarFront,
  Cloud,
  Coffee,
  Crown,
  Gamepad2,
  Gavel,
  Landmark,
  Layers,
  Plane,
  Trophy,
} from 'lucide-react-native';

import type { SectorId } from '@/engine';

export function renderHeroSectorGlyph(sectorId: SectorId, size: number, color: string) {
  switch (sectorId) {
    case 'coffee_chain':
      return <Coffee size={size} color={color} />;
    case 'game_studio':
      return <Gamepad2 size={size} color={color} />;
    case 'saas_startup':
      return <Cloud size={size} color={color} />;
    case 'ev_automaker':
      return <CarFront size={size} color={color} />;
    case 'esports_club':
      return <Trophy size={size} color={color} />;
    case 'auction_house':
      return <Gavel size={size} color={color} />;
    case 'global_airline':
      return <Plane size={size} color={color} />;
    case 'neobank':
      return <Landmark size={size} color={color} />;
    case 'entertainment_holding':
    case 'tech_holding':
      return <Crown size={size} color={color} />;
    case 'mobility_holding':
      return <Layers size={size} color={color} />;
    default:
      return <Building2 size={size} color={color} />;
  }
}
