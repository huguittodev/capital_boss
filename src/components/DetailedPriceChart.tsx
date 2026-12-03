import React, { useId, useMemo, useState } from 'react';
import { Dimensions, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Svg, {
  Defs,
  Line,
  LinearGradient as SvgLinearGradient,
  Polygon,
  Polyline,
  Stop,
} from 'react-native-svg';

import { toDecimal, type MoneyString } from '@/engine';
import { typography } from '@/theme/tokens';

interface DetailedPriceChartProps {
  readonly history: readonly MoneyString[];
  readonly lastUpdatedAtMs: number;
  readonly tickIntervalMs?: number;
  readonly height?: number;
  readonly accentColor?: string;
}

const DEFAULT_CHART_WIDTH = Math.max(280, Dimensions.get('window').width - 32);
const Y_AXIS_WIDTH = 56;
const TOP_PADDING = 10;
const BOTTOM_AXIS_HEIGHT = 24;
const CHART_TIME_STEP_MS = 50_000;

function formatAxisPrice(value: number): string {
  if (Math.abs(value) >= 1000) {
    return value.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }
  if (Math.abs(value) < 1) {
    return value.toFixed(3);
  }
  return value.toFixed(2);
}

function formatTimeLabel(timestampMs: number): string {
  const date = new Date(timestampMs);
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function DetailedPriceChartBase({
  history,
  lastUpdatedAtMs,
  tickIntervalMs = CHART_TIME_STEP_MS,
  height = 250,
  accentColor = '#3D7BE0',
}: DetailedPriceChartProps) {
  const rawUid = useId();
  const gradientId = useMemo(() => `chartFill${rawUid.replace(/[^a-zA-Z0-9]/g, '')}`, [rawUid]);
  const [measuredWidth, setMeasuredWidth] = useState<number>(DEFAULT_CHART_WIDTH);

  const handleLayout = (event: LayoutChangeEvent) => {
    const nextWidth = Math.round(event.nativeEvent.layout.width);
    if (nextWidth > 80 && Math.abs(nextWidth - measuredWidth) > 2) {
      setMeasuredWidth(nextWidth);
    }
  };

  const plotWidth = Math.max(120, measuredWidth - Y_AXIS_WIDTH);
  const plotHeight = Math.max(110, height - TOP_PADDING - BOTTOM_AXIS_HEIGHT);

  const chartGeometry = useMemo(() => {
    const values = history.map((item) => toDecimal(item).toNumber());
    const safeValues = values.length >= 2 ? values : [values[0] ?? 0, values[0] ?? 0];

    const rawMin = Math.min(...safeValues);
    const rawMax = Math.max(...safeValues);
    const rawSpan = rawMax - rawMin;
    const flatPad = Math.max(Math.abs(rawMax) * 0.04, 0.5);
    const topPad = rawSpan > 0 ? rawSpan * 0.22 : flatPad;
    const bottomPad = rawSpan > 0 ? rawSpan * 0.18 : flatPad;

    const minY = Math.max(0, rawMin - bottomPad);
    const maxY = rawMax + topPad;
    const spanY = Math.max(maxY - minY, 0.01);

    const stepX = plotWidth / Math.max(1, safeValues.length - 1);
    const coords = safeValues.map((val, idx) => {
      const x = Number((idx * stepX).toFixed(1));
      const normalized = (val - minY) / spanY;
      const y = Number((TOP_PADDING + plotHeight - normalized * plotHeight).toFixed(1));
      return { x, y };
    });

    const linePoints = coords.map((pt) => `${pt.x},${pt.y}`).join(' ');
    const baseLineY = TOP_PADDING + plotHeight;
    const firstX = coords[0]?.x ?? 0;
    const lastX = coords[coords.length - 1]?.x ?? plotWidth;
    const areaPoints = `${firstX},${baseLineY} ${linePoints} ${lastX},${baseLineY}`;

    const yTicks = [0, 1, 2, 3].map((idx) => {
      const ratio = idx / 3;
      const value = maxY - ratio * spanY;
      const y = TOP_PADDING + ratio * plotHeight;
      return {
        label: formatAxisPrice(value),
        y,
      };
    });

    const totalPoints = Math.max(2, safeValues.length);
    const baseTimeMs = lastUpdatedAtMs - (totalPoints - 1) * tickIntervalMs;
    const xLabels = [0, 1, 2, 3, 4].map((slot) => {
      const pointIndex = Math.round((slot / 4) * (totalPoints - 1));
      return formatTimeLabel(baseTimeMs + pointIndex * tickIntervalMs);
    });

    return {
      linePoints,
      areaPoints,
      yTicks,
      xLabels,
    };
  }, [history, lastUpdatedAtMs, plotHeight, plotWidth, tickIntervalMs]);

  return (
    <View style={[styles.container, { height }]} onLayout={handleLayout}>
      <View style={styles.plotRow}>
        <View style={[styles.yAxisColumn, { width: Y_AXIS_WIDTH, height: TOP_PADDING + plotHeight + 8 }]}>
          {chartGeometry.yTicks.map((tick, index) => (
            <Text
              key={`y-${index}`}
              numberOfLines={1}
              style={[styles.yTickLabel, { top: Math.max(0, tick.y - 8) }]}
            >
              {tick.label}
            </Text>
          ))}
        </View>

        <Svg width={plotWidth} height={TOP_PADDING + plotHeight + 4}>
          <Defs>
            <SvgLinearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#5B8DEF" stopOpacity="0.12" />
              <Stop offset="1" stopColor="#5B8DEF" stopOpacity="0.06" />
            </SvgLinearGradient>
          </Defs>

          {chartGeometry.yTicks.map((tick, index) => (
            <Line
              key={`grid-${index}`}
              x1={0}
              y1={tick.y}
              x2={plotWidth}
              y2={tick.y}
              stroke={index === 3 ? '#D5DCE6' : '#E6EAF0'}
              strokeWidth={index === 3 ? 1.1 : 0.9}
            />
          ))}

          <Polygon points={chartGeometry.areaPoints} fill={`url(#${gradientId})`} />
          <Polyline
            points={chartGeometry.linePoints}
            fill="none"
            stroke={accentColor}
            strokeWidth={1.2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        </Svg>
      </View>

      <View style={[styles.xAxisRow, { paddingLeft: Y_AXIS_WIDTH }]}>
        {chartGeometry.xLabels.map((label, index) => (
          <Text key={`x-${index}`} style={styles.xTickLabel}>
            {label}
          </Text>
        ))}
      </View>
    </View>
  );
}

export const DetailedPriceChart = React.memo(DetailedPriceChartBase);

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
  plotRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  yAxisColumn: {
    position: 'relative',
    paddingRight: 8,
  },
  yTickLabel: {
    position: 'absolute',
    right: 8,
    color: '#8A94A6',
    fontSize: 12,
    fontWeight: '400',
    fontVariant: ['tabular-nums'],
  },
  xAxisRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  xTickLabel: {
    ...typography.caption,
    color: '#8A94A6',
    fontSize: 12,
    fontWeight: '400',
    fontVariant: ['tabular-nums'],
  },
});
