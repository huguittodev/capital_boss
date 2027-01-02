import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';

import {
  MARITIME_PORTS,
  MARITIME_ROUTES_GEO,
  findMaritimePort,
} from '@/config/maritimeCoop';
import type {
  MaritimeConvoyItem,
  MaritimeRegionId,
  MaritimeRouteItem,
} from '@/services/multiplayer/contracts/types';
import { borderWidths, colors, radii } from '@/theme';

interface MaritimeRouteMapProps {
  readonly unlockedRegions: readonly MaritimeRegionId[];
  readonly routes: readonly MaritimeRouteItem[];
  readonly selectedRouteId: string;
  readonly activeConvoy: MaritimeConvoyItem | null;
  readonly onSelectRoute: (routeId: string) => void;
}

function totalShipsOnRoute(assigned: Readonly<Record<string, number>>): number {
  let sum = 0;
  for (const val of Object.values(assigned)) {
    if (typeof val === 'number' && Number.isFinite(val)) {
      sum += Math.max(0, Math.floor(val));
    }
  }
  return sum;
}

/**
 * Stylized Obsidian interactive world sea map for Co-op Maritime Fleet.
 * Renders glowing cyan trade lanes, amber hot-surge routes (x2.2), pulsing active convoys,
 * and tappable port nodes. Zero coupling to Solo engine or game store.
 */
export const MaritimeRouteMap = memo(function MaritimeRouteMap({
  unlockedRegions,
  routes,
  selectedRouteId,
  activeConvoy,
  onSelectRoute,
}: MaritimeRouteMapProps) {
  const unlockedSet = new Set<MaritimeRegionId>(unlockedRegions);
  const routeById = new Map<string, MaritimeRouteItem>();
  for (const r of routes) routeById.set(r.id, r);

  const pickRouteForPort = (regionId: MaritimeRegionId): string | null => {
    const match = MARITIME_ROUTES_GEO.find((g) => g.regionId === regionId);
    return match ? match.id : null;
  };

  return (
    <View style={styles.container}>
      <Svg width="100%" height={206} viewBox="0 0 100 64">
        {/* Deep obsidian sea background */}
        <Rect x={0} y={0} width={100} height={64} rx={4} fill="#07111A" />

        {/* Subtle nautical latitude/longitude grid */}
        {[16, 32, 48].map((y) => (
          <Line
            key={`lat-${y}`}
            x1={2}
            y1={y}
            x2={98}
            y2={y}
            stroke="rgba(6, 182, 212, 0.10)"
            strokeWidth={0.28}
          />
        ))}
        {[20, 40, 60, 80].map((x) => (
          <Line
            key={`lon-${x}`}
            x1={x}
            y1={2}
            x2={x}
            y2={62}
            stroke="rgba(6, 182, 212, 0.10)"
            strokeWidth={0.28}
          />
        ))}

        {/* Stylized landmass silhouettes */}
        <Path d="M 6 12 L 29 10 L 31 28 L 21 35 L 9 30 Z" fill="#131C26" stroke="rgba(255,255,255,0.06)" strokeWidth={0.25} />
        <Path d="M 19 38 L 28 40 L 33 54 L 26 60 L 21 51 Z" fill="#131C26" stroke="rgba(255,255,255,0.06)" strokeWidth={0.25} />
        <Path d="M 42 12 L 56 11 L 55 27 L 42 29 Z" fill="#131C26" stroke="rgba(255,255,255,0.06)" strokeWidth={0.25} />
        <Path d="M 44 31 L 57 32 L 59 48 L 52 58 L 45 48 Z" fill="#131C26" stroke="rgba(255,255,255,0.06)" strokeWidth={0.25} />
        <Path d="M 56 13 L 89 12 L 90 36 L 75 44 L 58 31 Z" fill="#131C26" stroke="rgba(255,255,255,0.06)" strokeWidth={0.25} />
        <Path d="M 80 49 L 92 50 L 91 59 L 81 58 Z" fill="#131C26" stroke="rgba(255,255,255,0.06)" strokeWidth={0.25} />

        {/* Curved maritime trade routes */}
        {MARITIME_ROUTES_GEO.map((geo) => {
          const from = findMaritimePort(geo.fromPortId);
          const to = findMaritimePort(geo.toPortId);
          if (!from || !to) return null;

          const item = routeById.get(geo.id);
          const isUnlocked = item ? item.unlocked : unlockedSet.has(geo.regionId);
          const isSelected = geo.id === selectedRouteId;
          const shipCount = item ? totalShipsOnRoute(item.assigned) : 0;
          const isHot = item?.isHot === true;
          const hasConvoy = activeConvoy?.routeId === geo.id;

          const midX = (from.mapX + to.mapX) / 2;
          const midY = Math.max(4, Math.min(60, (from.mapY + to.mapY) / 2 + geo.arcLift));
          const d = `M ${from.mapX} ${from.mapY} Q ${midX} ${midY} ${to.mapX} ${to.mapY}`;

          const strokeColor = !isUnlocked
            ? 'rgba(148, 163, 184, 0.25)'
            : hasConvoy
              ? '#FBBF24'
              : isHot
                ? '#F59E0B'
                : shipCount > 0
                  ? '#22D3EE'
                  : 'rgba(34, 211, 238, 0.45)';

          return (
            <G key={geo.id} onPress={() => onSelectRoute(geo.id)}>
              {/* Wide invisible tap hitbox for easy thumb selection */}
              <Path d={d} fill="none" stroke="rgba(0,0,0,0.01)" strokeWidth={5.5} />
              {isSelected ? (
                <Path
                  d={d}
                  fill="none"
                  stroke={isHot ? 'rgba(245, 158, 11, 0.35)' : 'rgba(34, 211, 238, 0.35)'}
                  strokeWidth={2.6}
                />
              ) : null}
              <Path
                d={d}
                fill="none"
                stroke={strokeColor}
                strokeWidth={shipCount > 0 || isSelected ? 1.15 : 0.7}
                strokeDasharray={shipCount > 0 ? undefined : '1.8,1.5'}
              />
              {hasConvoy ? (
                <>
                  <Circle cx={midX} cy={midY} r={2.8} fill="rgba(251, 191, 36, 0.28)" />
                  <Circle cx={midX} cy={midY} r={1.4} fill="#FBBF24" />
                </>
              ) : null}
              {isHot && isUnlocked && !hasConvoy ? (
                <Circle cx={midX} cy={midY} r={1.1} fill="#F59E0B" />
              ) : null}
            </G>
          );
        })}

        {/* Port Nodes */}
        {MARITIME_PORTS.map((port) => {
          const isUnlocked = unlockedSet.has(port.regionId);
          const targetRoute = pickRouteForPort(port.regionId);
          return (
            <G
              key={port.id}
              onPress={() => {
                if (targetRoute) onSelectRoute(targetRoute);
              }}
            >
              <Circle
                cx={port.mapX}
                cy={port.mapY}
                r={isUnlocked ? 2.4 : 1.7}
                fill={isUnlocked ? 'rgba(6, 182, 212, 0.28)' : 'rgba(148, 163, 184, 0.14)'}
              />
              <Circle
                cx={port.mapX}
                cy={port.mapY}
                r={isUnlocked ? 1.15 : 0.85}
                fill={isUnlocked ? '#22D3EE' : '#64748B'}
              />
              <SvgText
                x={port.mapX}
                y={port.mapY + (port.mapY > 45 ? -2.9 : 4.2)}
                fontSize={2.7}
                fontWeight="700"
                fill={isUnlocked ? '#E2E8F0' : '#64748B'}
                textAnchor="middle"
              >
                {port.code}
              </SvgText>
            </G>
          );
        })}
      </Svg>
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    borderRadius: radii.md,
    overflow: 'hidden',
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderStrong,
    backgroundColor: '#07111A',
  },
});
