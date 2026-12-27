import React, { useId, useMemo, useState } from 'react';
import { Dimensions, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Svg, {
  Defs,
  Line,
  LinearGradient as SvgLinearGradient,
  Path,
  Stop,
} from 'react-native-svg';

import type { MoneyString } from '@/engine';
import { chartTheme, colors, fontFamilies, typography } from '@/theme';

interface DetailedPriceChartProps {
  readonly history: readonly MoneyString[];
  readonly lastUpdatedAtMs: number;
  readonly tickIntervalMs?: number;
  readonly height?: number;
  readonly accentColor?: string;
  readonly locale?: string;
}

const DEFAULT_CHART_WIDTH = Math.max(280, Dimensions.get('window').width - 32);
const Y_AXIS_WIDTH = 56;
const TOP_PADDING = 10;
const BOTTOM_AXIS_HEIGHT = 24;
const CHART_TIME_STEP_MS = 50_000;
const MAX_RENDER_POINTS = 72;

function formatDecimalForLocale(numText: string, locale?: string): string {
  return locale?.startsWith('es') ? numText.replace('.', ',') : numText;
}

function formatAxisPrice(value: number, locale?: string): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000_000) {
    return `${formatDecimalForLocale((value / 1_000_000_000_000).toFixed(2), locale)}T`;
  }
  if (abs >= 1_000_000_000) {
    return `${formatDecimalForLocale((value / 1_000_000_000).toFixed(2), locale)}B`;
  }
  if (abs >= 1_000_000) {
    return `${formatDecimalForLocale((value / 1_000_000).toFixed(2), locale)}M`;
  }
  if (abs >= 10_000) {
    return `${formatDecimalForLocale((value / 1_000).toFixed(1), locale)}K`;
  }
  if (abs < 1) {
    const decimals = abs < 0.05 ? 5 : 4;
    return formatDecimalForLocale(value.toFixed(decimals), locale);
  }
  const fixed = value.toFixed(2);
  if (abs < 1000) {
    return formatDecimalForLocale(fixed, locale);
  }
  const [intPart = '0', decPart = '00'] = fixed.split('.');
  const isEs = locale?.startsWith('es');
  const thousandsSep = isEs ? '.' : ',';
  const decSep = isEs ? ',' : '.';
  return `${intPart.replace(/\B(?=(\d{3})+(?!\d))/g, thousandsSep)}${decSep}${decPart}`;
}

function formatTimeLabel(timestampMs: number): string {
  const date = new Date(timestampMs);
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function downsampleNumericSeries(values: readonly number[], maxPoints: number): number[] {
  if (values.length <= maxPoints) {
    return [...values];
  }
  const sampled: number[] = [];
  const lastIdx = values.length - 1;
  for (let i = 0; i < maxPoints; i += 1) {
    const srcIdx = Math.round((i / (maxPoints - 1)) * lastIdx);
    sampled.push(values[srcIdx] ?? 0);
  }
  return sampled;
}

function DetailedPriceChartBase({
  history,
  lastUpdatedAtMs,
  tickIntervalMs = CHART_TIME_STEP_MS,
  height = 250,
  accentColor = colors.primaryAccent,
  locale,
}: DetailedPriceChartProps) {
  const rawUid = useId();
  const gradientId = useMemo(() => `chartFill${rawUid.replace(/[^a-zA-Z0-9]/g, '')}`, [rawUid]);
  const [measuredWidth, setMeasuredWidth] = useState<number>(DEFAULT_CHART_WIDTH);

  const handleLayout = (event: LayoutChangeEvent) => {
    const nextWidth = Math.round(event.nativeEvent.layout.width);
    if (nextWidth > 80 && Math.abs(nextWidth - measuredWidth) > 4) {
      setMeasuredWidth(nextWidth);
    }
  };

  const plotWidth = Math.max(120, measuredWidth - Y_AXIS_WIDTH);
  const plotHeight = Math.max(110, height - TOP_PADDING - BOTTOM_AXIS_HEIGHT);

  const chartGeometry = useMemo(() => {
    const rawValues = history.map((item) => Number(item) || 0);
    const totalRawPoints = Math.max(2, rawValues.length);
    const padded = rawValues.length >= 2 ? rawValues : [rawValues[0] ?? 0, rawValues[0] ?? 0];
    const safeValues = downsampleNumericSeries(padded, MAX_RENDER_POINTS);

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
    const baseLineY = TOP_PADDING + plotHeight;
    let firstX = 0;
    let lastX = plotWidth;
    let linePath = '';

    for (let idx = 0; idx < safeValues.length; idx += 1) {
      const val = safeValues[idx] ?? 0;
      const x = Number((idx * stepX).toFixed(1));
      const normalized = (val - minY) / spanY;
      const y = Number((TOP_PADDING + plotHeight - normalized * plotHeight).toFixed(1));
      if (idx === 0) {
        firstX = x;
        linePath = `M${x} ${y}`;
      } else {
        linePath += ` L${x} ${y}`;
      }
      if (idx === safeValues.length - 1) {
        lastX = x;
      }
    }

    const areaPath = `${linePath} L${lastX} ${baseLineY} L${firstX} ${baseLineY} Z`;

    const yTicks = [0, 1, 2, 3].map((idx) => {
      const ratio = idx / 3;
      const value = maxY - ratio * spanY;
      const y = TOP_PADDING + ratio * plotHeight;
      return {
        label: formatAxisPrice(value, locale),
        y,
      };
    });

    const baseTimeMs = lastUpdatedAtMs - (totalRawPoints - 1) * tickIntervalMs;
    const xLabels = [0, 1, 2, 3, 4].map((slot) => {
      const pointIndex = Math.round((slot / 4) * (totalRawPoints - 1));
      return formatTimeLabel(baseTimeMs + pointIndex * tickIntervalMs);
    });

    return {
      linePath,
      areaPath,
      yTicks,
      xLabels,
    };
  }, [history, lastUpdatedAtMs, locale, plotHeight, plotWidth, tickIntervalMs]);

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
              <Stop offset="0" stopColor={accentColor} stopOpacity="0.22" />
              <Stop offset="1" stopColor={accentColor} stopOpacity="0.01" />
            </SvgLinearGradient>
          </Defs>

          {chartGeometry.yTicks.map((tick, index) => (
            <Line
              key={`grid-${index}`}
              x1={0}
              y1={tick.y}
              x2={plotWidth}
              y2={tick.y}
              stroke={index === 3 ? colors.borderStrong : chartTheme.gridLine}
              strokeWidth={index === 3 ? 1.1 : 0.9}
            />
          ))}

          <Path d={chartGeometry.areaPath} fill={`url(#${gradientId})`} />
          <Path
            d={chartGeometry.linePath}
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
    color: colors.textMuted,
    fontSize: 12,
    fontFamily: fontFamilies.regular,
    fontVariant: ['tabular-nums'],
  },
  xAxisRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  xTickLabel: {
    ...typography.caption,
    color: colors.textMuted,
    fontSize: 12,
    fontFamily: fontFamilies.regular,
    fontVariant: ['tabular-nums'],
  },
});
