import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  LinearGradient as SvgGradient,
  Path,
  Polygon,
  Rect,
  Stop,
} from 'react-native-svg';

interface PropertyArtworkProps {
  readonly propertyId: string;
  readonly height?: number;
}

interface PaletteSpec {
  readonly skyTop: string;
  readonly skyBottom: string;
  readonly facade: string;
  readonly roof: string;
  readonly accent: string;
  readonly tier: 'house' | 'loft' | 'villa' | 'tower' | 'resort';
}

const DEFAULT_PALETTE: PaletteSpec = {
  skyTop: '#93C5FD',
  skyBottom: '#EFF6FF',
  facade: '#FEF3C7',
  roof: '#D97706',
  accent: '#2563EB',
  tier: 'house',
};

const PROPERTY_PALETTES: Record<string, PaletteSpec> = {
  re_lisbon_studio: DEFAULT_PALETTE,
  re_madrid_loft: {
    skyTop: '#60A5FA',
    skyBottom: '#DBEAFE',
    facade: '#F8FAFC',
    roof: '#475569',
    accent: '#0EA5E9',
    tier: 'loft',
  },
  re_berlin_office: {
    skyTop: '#3B82F6',
    skyBottom: '#E0F2FE',
    facade: '#E2E8F0',
    roof: '#1E293B',
    accent: '#2563EB',
    tier: 'loft',
  },
  re_miami_villa: {
    skyTop: '#38BDF8',
    skyBottom: '#ECFEFF',
    facade: '#FFFFFF',
    roof: '#0284C7',
    accent: '#10B981',
    tier: 'villa',
  },
  re_london_townhouse: {
    skyTop: '#64748B',
    skyBottom: '#E2E8F0',
    facade: '#F1F5F9',
    roof: '#1E293B',
    accent: '#D97706',
    tier: 'villa',
  },
  re_tokyo_mall: {
    skyTop: '#4F46E5',
    skyBottom: '#E0E7FF',
    facade: '#1E293B',
    roof: '#0F172A',
    accent: '#38BDF8',
    tier: 'tower',
  },
  re_nyc_penthouse: {
    skyTop: '#1E3A8A',
    skyBottom: '#BFDBFE',
    facade: '#334155',
    roof: '#0F172A',
    accent: '#60A5FA',
    tier: 'tower',
  },
  re_singapore_hub: {
    skyTop: '#0369A1',
    skyBottom: '#BAE6FD',
    facade: '#0F172A',
    roof: '#1E293B',
    accent: '#2DD4BF',
    tier: 'tower',
  },
  re_monaco_tower: {
    skyTop: '#0284C7',
    skyBottom: '#E0F2FE',
    facade: '#FFFFFF',
    roof: '#334155',
    accent: '#F59E0B',
    tier: 'resort',
  },
  re_dubai_resort: {
    skyTop: '#0F172A',
    skyBottom: '#1D4ED8',
    facade: '#F8FAFC',
    roof: '#D97706',
    accent: '#F59E0B',
    tier: 'resort',
  },
};

function PropertyArtworkBase({ propertyId, height = 165 }: PropertyArtworkProps) {
  const palette = PROPERTY_PALETTES[propertyId] ?? DEFAULT_PALETTE;
  const gradId = `sky_${propertyId}`;

  return (
    <View style={[styles.container, { height }]}>
      <Svg width="100%" height="100%" viewBox="0 0 360 165" preserveAspectRatio="xMidYMid slice">
        <Defs>
          <SvgGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={palette.skyTop} />
            <Stop offset="1" stopColor={palette.skyBottom} />
          </SvgGradient>
        </Defs>

        <Rect x="0" y="0" width="360" height="165" fill={`url(#${gradId})`} />
        <Circle cx="295" cy="36" r="16" fill="#FFFFFF" opacity={0.38} />
        <Path d="M0 132 Q180 120 360 134 L360 165 L0 165 Z" fill="#10B981" opacity={0.28} />
        <Rect x="0" y="138" width="360" height="27" fill="#334155" opacity={0.14} />

        {palette.tier === 'house' || palette.tier === 'villa' ? (
          <>
            <Rect x="82" y="64" width="196" height="78" rx="4" fill={palette.facade} />
            <Polygon points="68,66 180,26 292,66" fill={palette.roof} />
            <Rect x="96" y="88" width="168" height="54" fill="#0F172A" opacity={0.08} />
            <Rect x="106" y="76" width="34" height="32" rx="3" fill={palette.accent} opacity={0.82} />
            <Rect x="220" y="76" width="34" height="32" rx="3" fill={palette.accent} opacity={0.82} />
            <Rect x="164" y="92" width="32" height="50" rx="3" fill={palette.roof} />
            <Rect x="82" y="114" width="196" height="5" fill={palette.roof} opacity={0.55} />
          </>
        ) : palette.tier === 'loft' ? (
          <>
            <Rect x="74" y="42" width="212" height="100" rx="6" fill={palette.facade} />
            <Rect x="74" y="42" width="212" height="14" rx="4" fill={palette.roof} />
            <Rect x="92" y="68" width="44" height="26" rx="3" fill={palette.accent} opacity={0.78} />
            <Rect x="158" y="68" width="44" height="26" rx="3" fill={palette.accent} opacity={0.78} />
            <Rect x="224" y="68" width="44" height="26" rx="3" fill={palette.accent} opacity={0.78} />
            <Rect x="92" y="104" width="44" height="26" rx="3" fill={palette.accent} opacity={0.62} />
            <Rect x="162" y="102" width="36" height="40" rx="3" fill={palette.roof} />
            <Rect x="224" y="104" width="44" height="26" rx="3" fill={palette.accent} opacity={0.62} />
          </>
        ) : (
          <>
            <Rect x="56" y="54" width="66" height="88" rx="4" fill={palette.roof} opacity={0.45} />
            <Rect x="238" y="46" width="68" height="96" rx="4" fill={palette.roof} opacity={0.55} />
            <Rect x="116" y="22" width="128" height="120" rx="6" fill={palette.facade} />
            <Rect x="148" y="10" width="64" height="14" rx="4" fill={palette.accent} />
            <Rect x="132" y="36" width="26" height="96" rx="2" fill={palette.accent} opacity={0.68} />
            <Rect x="167" y="36" width="26" height="96" rx="2" fill={palette.accent} opacity={0.84} />
            <Rect x="202" y="36" width="26" height="96" rx="2" fill={palette.accent} opacity={0.68} />
          </>
        )}
      </Svg>
    </View>
  );
}

export const PropertyArtwork = React.memo(PropertyArtworkBase);

const styles = StyleSheet.create({
  container: {
    width: '100%',
    overflow: 'hidden',
    backgroundColor: '#E2E8F0',
  },
});
