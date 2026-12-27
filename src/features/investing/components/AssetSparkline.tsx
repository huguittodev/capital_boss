import React, { useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Polyline } from 'react-native-svg';

import { colors } from '@/theme';

interface AssetSparklineProps {
  readonly values: readonly number[];
  readonly isPositive: boolean;
  readonly isFlat?: boolean;
  readonly width?: number;
  readonly height?: number;
}

function AssetSparklineBase({
  values,
  isPositive,
  isFlat = false,
  width = 54,
  height = 24,
}: AssetSparklineProps) {
  const strokeColor = isFlat
    ? colors.textMuted
    : isPositive
      ? colors.successAccent
      : colors.dangerAccent;

  const pointsAttr = useMemo(() => {
    const safe = values.filter((v) => Number.isFinite(v) && v > 0);
    if (safe.length === 0) {
      return `0,${height / 2} ${width},${height / 2}`;
    }
    if (safe.length === 1) {
      return `0,${height / 2} ${width},${height / 2}`;
    }
    let min = safe[0]!;
    let max = safe[0]!;
    for (let i = 1; i < safe.length; i += 1) {
      const v = safe[i]!;
      if (v < min) min = v;
      if (v > max) max = v;
    }
    const span = max - min;
    const padY = 2.5;
    const drawH = Math.max(1, height - padY * 2);
    const stepX = width / (safe.length - 1);
    let out = '';
    for (let i = 0; i < safe.length; i += 1) {
      const x = (i * stepX).toFixed(1);
      const y =
        span > 0
          ? (padY + drawH - ((safe[i]! - min) / span) * drawH).toFixed(1)
          : (height / 2).toFixed(1);
      out += i === 0 ? `${x},${y}` : ` ${x},${y}`;
    }
    return out;
  }, [height, values, width]);

  return (
    <View
      style={{ width, height }}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
    >
      <Svg width={width} height={height}>
        <Polyline
          points={pointsAttr}
          fill="none"
          stroke={strokeColor}
          strokeWidth={1.6}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      </Svg>
    </View>
  );
}

export const AssetSparkline = React.memo(AssetSparklineBase);
