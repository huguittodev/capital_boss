import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Line, Path, Rect, Text as SvgText } from 'react-native-svg';

import {
  GLOBAL_AIRLINE_CONFIG,
  findAirlineAirportSpec,
  findAirlineRouteSpec,
  findAirlineServiceModelSpec,
} from '@/config/globalAirline';
import { getTotalFleetCount, type AirlineActiveRoute, type AirlineRegionId } from '@/engine';
import { radii } from '@/theme';

interface AirlineRouteMapProps {
  readonly unlockedRegions: readonly AirlineRegionId[];
  readonly activeRoutes: readonly AirlineActiveRoute[];
}

export const AirlineRouteMap = memo(function AirlineRouteMap({
  unlockedRegions,
  activeRoutes,
}: AirlineRouteMapProps) {
  const unlockedSet = new Set(unlockedRegions);
  const activeAirportSet = new Set<string>();
  for (const r of activeRoutes) {
    const spec = findAirlineRouteSpec(r.routeId);
    if (spec) {
      activeAirportSet.add(spec.fromAirportId);
      activeAirportSet.add(spec.toAirportId);
    }
  }

  return (
    <View style={styles.container}>
      <Svg width="100%" height={186} viewBox="0 0 100 90">
        {/* Stylized radar grid */}
        <Rect x={0} y={0} width={100} height={90} rx={4} fill="#0F172A" />
        {[22, 45, 68].map((y) => (
          <Line
            key={`lat-${y}`}
            x1={2}
            y1={y}
            x2={98}
            y2={y}
            stroke="rgba(148, 163, 184, 0.14)"
            strokeWidth={0.3}
          />
        ))}
        {[25, 50, 75].map((x) => (
          <Line
            key={`lon-${x}`}
            x1={x}
            y1={4}
            x2={x}
            y2={86}
            stroke="rgba(148, 163, 184, 0.14)"
            strokeWidth={0.3}
          />
        ))}

        {/* Stylized landmass silhouettes */}
        <Path
          d="M 8 18 L 32 16 L 34 38 L 22 44 L 10 38 Z"
          fill="rgba(51, 65, 85, 0.55)"
        />
        <Path
          d="M 18 46 L 30 48 L 38 64 L 31 82 L 24 72 Z"
          fill="rgba(51, 65, 85, 0.55)"
        />
        <Path
          d="M 43 18 L 57 18 L 56 36 L 43 37 Z"
          fill="rgba(51, 65, 85, 0.55)"
        />
        <Path
          d="M 46 39 L 61 40 L 63 58 L 56 77 L 48 64 Z"
          fill="rgba(51, 65, 85, 0.55)"
        />
        <Path
          d="M 58 22 L 91 22 L 92 48 L 76 60 L 60 44 Z"
          fill="rgba(51, 65, 85, 0.55)"
        />
        <Path
          d="M 83 68 L 95 69 L 94 82 L 84 80 Z"
          fill="rgba(51, 65, 85, 0.55)"
        />

        {/* Active Flight Arcs */}
        {activeRoutes.map((route) => {
          const spec = findAirlineRouteSpec(route.routeId);
          if (!spec) return null;
          const from = findAirlineAirportSpec(spec.fromAirportId);
          const to = findAirlineAirportSpec(spec.toAirportId);
          const modelSpec = findAirlineServiceModelSpec(route.serviceModel);
          const planesCount = getTotalFleetCount(route.assignedFleet);

          const midX = (from.mapX + to.mapX) / 2;
          const dist = Math.abs(from.mapX - to.mapX) + Math.abs(from.mapY - to.mapY);
          const arcLift = Math.max(4, Math.min(18, dist * 0.22));
          const midY = Math.max(5, Math.min(from.mapY, to.mapY) - arcLift);

          return (
            <Path
              key={route.routeId}
              d={`M ${from.mapX} ${from.mapY} Q ${midX} ${midY} ${to.mapX} ${to.mapY}`}
              fill="none"
              stroke={modelSpec.accentColor}
              strokeWidth={planesCount > 0 ? 1.1 : 0.65}
              strokeOpacity={planesCount > 0 ? 0.92 : 0.45}
              strokeDasharray={planesCount > 0 ? undefined : '1.6,1.6'}
            />
          );
        })}

        {/* Airport Nodes & IATA Badges */}
        {GLOBAL_AIRLINE_CONFIG.AIRPORTS.map((airport) => {
          const isUnlocked = unlockedSet.has(airport.regionId);
          const isActive = activeAirportSet.has(airport.id);
          return (
            <Circle
              key={`node-${airport.id}`}
              cx={airport.mapX}
              cy={airport.mapY}
              r={isActive ? 1.9 : isUnlocked ? 1.45 : 1.1}
              fill={isActive ? '#38BDF8' : isUnlocked ? '#E2E8F0' : '#475569'}
              stroke="#0F172A"
              strokeWidth={0.45}
            />
          );
        })}

        {GLOBAL_AIRLINE_CONFIG.AIRPORTS.map((airport) => {
          const isUnlocked = unlockedSet.has(airport.regionId);
          if (!isUnlocked && !activeAirportSet.has(airport.id)) {
            return null;
          }
          return (
            <SvgText
              key={`lbl-${airport.id}`}
              x={airport.mapX}
              y={airport.mapY - 2.6}
              fill="#F8FAFC"
              fontSize={3.1}
              fontWeight="700"
              textAnchor="middle"
            >
              {airport.id}
            </SvgText>
          );
        })}
      </Svg>
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    borderRadius: radii.lg,
    overflow: 'hidden',
    backgroundColor: '#0F172A',
  },
});
