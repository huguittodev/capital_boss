import { LinearGradient } from 'expo-linear-gradient';
import { memo } from 'react';
import { StyleSheet } from 'react-native';

import {
  Building2,
  Coffee,
  Cpu,
  Crown,
  Landmark,
  Ship,
  TrendingUp,
  Wrench,
} from '@/components/icons';
import type { CooperativeDesk, CooperativeSectorId } from '@/services/multiplayer/contracts/types';

export interface CoopSectorVisualTheme {
  readonly gradient: readonly [string, string];
  readonly heroGradient: readonly [string, string];
  readonly iconColor: string;
  readonly ringColor: string;
  readonly accentColor: string;
}

export const COOP_SECTOR_VISUALS: Readonly<Record<CooperativeSectorId, CoopSectorVisualTheme>> = {
  tech_studio: {
    gradient: ['#3B82F6', '#1D4ED8'],
    heroGradient: ['#142038', '#121319'],
    iconColor: '#FFFFFF',
    ringColor: 'rgba(59, 130, 246, 0.48)',
    accentColor: '#3B82F6',
  },
  artisan_roastery: {
    gradient: ['#F59E0B', '#B45309'],
    heroGradient: ['#261C14', '#141418'],
    iconColor: '#181004',
    ringColor: 'rgba(245, 158, 11, 0.45)',
    accentColor: '#F59E0B',
  },
  clean_manufacturing: {
    gradient: ['#14B8A6', '#0F766E'],
    heroGradient: ['#122820', '#121417'],
    iconColor: '#FFFFFF',
    ringColor: 'rgba(20, 184, 166, 0.48)',
    accentColor: '#14B8A6',
  },
  maritime_fleet: {
    gradient: ['#06B6D4', '#0E7490'],
    heroGradient: ['#0B2430', '#0D1318'],
    iconColor: '#FFFFFF',
    ringColor: 'rgba(6, 182, 212, 0.50)',
    accentColor: '#22D3EE',
  },
};

export const COOP_DESK_COLORS: Readonly<Record<CooperativeDesk, string>> = {
  ceo: '#A855F7',
  operations: '#14B8A6',
  marketing: '#F59E0B',
  finance: '#22C55E',
};

export function renderCoopSectorGlyph(
  sectorId: CooperativeSectorId,
  size: number,
  color: string,
) {
  const strokeWidth = 2.1;
  switch (sectorId) {
    case 'tech_studio':
      return <Cpu size={size} color={color} strokeWidth={strokeWidth} />;
    case 'artisan_roastery':
      return <Coffee size={size} color={color} strokeWidth={strokeWidth} />;
    case 'clean_manufacturing':
      return <Wrench size={size} color={color} strokeWidth={strokeWidth} />;
    case 'maritime_fleet':
      return <Ship size={size} color={color} strokeWidth={strokeWidth} />;
    default:
      return <Building2 size={size} color={color} strokeWidth={strokeWidth} />;
  }
}

export const CoopSectorBadgeIcon = memo(function CoopSectorBadgeIcon({
  sectorId,
  size = 20,
  circleSize,
}: {
  readonly sectorId: CooperativeSectorId;
  readonly size?: number;
  readonly circleSize?: number;
}) {
  const theme = COOP_SECTOR_VISUALS[sectorId];
  const diameter = circleSize ?? Math.max(32, Math.round(size * 2));

  return (
    <LinearGradient
      colors={[...theme.gradient]}
      start={{ x: 0.15, y: 0.1 }}
      end={{ x: 0.85, y: 0.9 }}
      style={[
        styles.circle,
        {
          width: diameter,
          height: diameter,
          borderRadius: diameter / 2,
          borderColor: theme.ringColor,
        },
      ]}
    >
      {renderCoopSectorGlyph(sectorId, size, theme.iconColor)}
    </LinearGradient>
  );
});

export function CoopDeskIcon({
  desk,
  size = 14,
  color,
}: {
  readonly desk: CooperativeDesk;
  readonly size?: number;
  readonly color?: string;
}) {
  const iconColor = color ?? COOP_DESK_COLORS[desk];
  switch (desk) {
    case 'ceo':
      return <Crown size={size} color={iconColor} strokeWidth={2.1} />;
    case 'operations':
      return <Wrench size={size} color={iconColor} strokeWidth={2.1} />;
    case 'marketing':
      return <TrendingUp size={size} color={iconColor} strokeWidth={2.1} />;
    case 'finance':
      return <Landmark size={size} color={iconColor} strokeWidth={2.1} />;
    default:
      return <Building2 size={size} color={iconColor} strokeWidth={2.1} />;
  }
}

const styles = StyleSheet.create({
  circle: {
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
});
