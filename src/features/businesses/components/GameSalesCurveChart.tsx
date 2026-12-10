import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Stop, Line } from 'react-native-svg';

import type { MoneyString } from '@/engine';
import { chartTheme, colors, fontFamilies, radii, spacing, typography } from '@/theme';
import { formatMoney } from '@/utils/format';

interface GameSalesCurveChartProps {
  readonly history: readonly MoneyString[];
  readonly accentColor: string;
  readonly locale: string;
  readonly title: string;
  readonly perHourLabel: string;
}

const CHART_W = 280;
const CHART_H = 92;
const PAD_TOP = 10;
const PAD_BOTTOM = 10;

function GameSalesCurveChartBase({
  history,
  accentColor,
  locale,
  title,
  perHourLabel,
}: GameSalesCurveChartProps) {
  const { linePath, areaPath, maxLabel, minLabel } = useMemo(() => {
    const raw = history.length >= 2 ? history : [history[0] ?? '0.00', history[0] ?? '0.00'];
    const nums = raw.map((v) => {
      const n = Number(v);
      return Number.isFinite(n) && n >= 0 ? n : 0;
    });
    const maxVal = Math.max(...nums, 1);
    const minVal = Math.min(...nums, 0);
    const span = Math.max(1, maxVal - minVal);
    const drawH = CHART_H - PAD_TOP - PAD_BOTTOM;

    const coords = nums.map((v, idx) => {
      const x = nums.length === 1 ? CHART_W / 2 : (idx / (nums.length - 1)) * CHART_W;
      const ratio = (v - minVal) / span;
      const y = PAD_TOP + drawH * (1 - ratio);
      return { x, y };
    });

    const dLine = coords
      .map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`)
      .join(' ');
    const last = coords[coords.length - 1]!;
    const first = coords[0]!;
    const dArea = `${dLine} L${last.x.toFixed(1)},${CHART_H} L${first.x.toFixed(1)},${CHART_H} Z`;

    return {
      linePath: dLine,
      areaPath: dArea,
      maxLabel: formatMoney(String(maxVal.toFixed(2)), locale, { compact: true }),
      minLabel: formatMoney(String(minVal.toFixed(2)), locale, { compact: true }),
    };
  }, [history, locale]);

  return (
    <View style={styles.wrap}>
      <View style={styles.headerRow}>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        <Text style={styles.rangeText} numberOfLines={1}>
          {minLabel} – {maxLabel}
          {perHourLabel}
        </Text>
      </View>
      <View style={styles.svgContainer}>
        <Svg width="100%" height={CHART_H} viewBox={`0 0 ${CHART_W} ${CHART_H}`}>
          <Defs>
            <LinearGradient id="studioCurveGrad" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={accentColor} stopOpacity="0.28" />
              <Stop offset="1" stopColor={accentColor} stopOpacity="0.02" />
            </LinearGradient>
          </Defs>
          <Line
            x1="0"
            y1={PAD_TOP}
            x2={CHART_W}
            y2={PAD_TOP}
            stroke={chartTheme.gridLine}
            strokeDasharray="3,3"
            strokeWidth="1"
          />
          <Line
            x1="0"
            y1={CHART_H - PAD_BOTTOM}
            x2={CHART_W}
            y2={CHART_H - PAD_BOTTOM}
            stroke={chartTheme.gridLine}
            strokeDasharray="3,3"
            strokeWidth="1"
          />
          <Path d={areaPath} fill="url(#studioCurveGrad)" />
          <Path d={linePath} fill="none" stroke={accentColor} strokeWidth="2.5" strokeLinecap="round" />
        </Svg>
      </View>
    </View>
  );
}

export const GameSalesCurveChart = React.memo(GameSalesCurveChartBase);

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    padding: spacing.sm,
    gap: 6,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  title: {
    ...typography.caption,
    color: colors.textSecondary,
    fontFamily: fontFamilies.bold,
    flex: 1,
    minWidth: 0,
  },
  rangeText: {
    ...typography.caption,
    color: colors.textMuted,
    fontVariant: ['tabular-nums'],
    flexShrink: 0,
  },
  svgContainer: {
    width: '100%',
    height: CHART_H,
  },
});
