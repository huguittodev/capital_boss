import { Activity, CandlestickChart, ChevronDown, ChevronUp } from '@/components/icons';
import React, { useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Dimensions,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import Svg, {
  Defs,
  Line,
  LinearGradient as SvgLinearGradient,
  Path,
  Rect,
  Stop,
} from 'react-native-svg';

import {
  buildFinancialChartSeries,
  downsampleChartPointsPreservingExtrema,
  findNearestChartPointIndex,
  type MarketAssetPriceState,
  type MarketTimeframeId,
  type MoneyString,
  type TimestampMs,
} from '@/engine';
import {
  borderWidths,
  chartTheme,
  colors,
  fontFamilies,
  radii,
  spacing,
  typography,
} from '@/theme';
import { formatAssetPrice, formatPercent } from '@/utils/format';

export type ChartMode = 'line' | 'candles';

interface FinancialChartProps {
  readonly priceState: MarketAssetPriceState;
  readonly lastUpdatedAtMs: TimestampMs;
  readonly timeframe: MarketTimeframeId;
  readonly onChangeTimeframe: (next: MarketTimeframeId) => void;
  readonly mode: ChartMode;
  readonly onChangeMode: (next: ChartMode) => void;
  readonly settingsOpen: boolean;
  readonly onToggleSettings: () => void;
  readonly averageBuyPrice?: MoneyString | null;
  readonly locale: string;
  readonly height?: number;
}

const PRIMARY_TIMEFRAMES: readonly MarketTimeframeId[] = ['1h', '8h', '24h'];
const ALL_TIMEFRAMES: readonly MarketTimeframeId[] = ['15m', '1h', '4h', '8h', '24h'];
const DEFAULT_WIDTH = Math.max(268, Dimensions.get('window').width - 32);
const Y_AXIS_WIDTH = 62;
const TOP_PAD = 10;
const BOTTOM_AXIS_H = 22;
const MAX_LINE_POINTS = 72;
const MAX_CANDLES = 48;

function formatAxisPrice(value: number, locale: string): string {
  const abs = Math.abs(value);
  const isEs = locale.startsWith('es');
  const dec = (txt: string) => (isEs ? txt.replace('.', ',') : txt);
  if (abs >= 1_000_000_000_000) return `${dec((value / 1_000_000_000_000).toFixed(2))}T`;
  if (abs >= 1_000_000_000) return `${dec((value / 1_000_000_000).toFixed(2))}B`;
  if (abs >= 1_000_000) return `${dec((value / 1_000_000).toFixed(2))}M`;
  if (abs >= 10_000) return `${dec((value / 1_000).toFixed(1))}K`;
  if (abs < 0.05) return dec(value.toFixed(5));
  if (abs < 1) return dec(value.toFixed(4));
  if (abs < 10) return dec(value.toFixed(3));
  const fixed = value.toFixed(2);
  if (abs < 1000) return dec(fixed);
  const [intPart = '0', decPart = '00'] = fixed.split('.');
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, isEs ? '.' : ',');
  return `${grouped}${isEs ? ',' : '.'}${decPart}`;
}

function formatClockTime(timestampMs: TimestampMs, includeDate: boolean): string {
  const date = new Date(timestampMs);
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  if (!includeDate) return `${hh}:${mm}`;
  const dd = String(date.getDate()).padStart(2, '0');
  const mo = String(date.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mo} ${hh}:${mm}`;
}

function formatCoverageText(minutes: number): string {
  if (minutes >= 120) {
    const h = Math.floor(minutes / 60);
    return `${h}h`;
  }
  return `${Math.max(1, Math.round(minutes))}m`;
}

function FinancialChartBase({
  priceState,
  lastUpdatedAtMs,
  timeframe,
  onChangeTimeframe,
  mode,
  onChangeMode,
  settingsOpen,
  onToggleSettings,
  averageBuyPrice = null,
  locale,
  height = 220,
}: FinancialChartProps) {
  const { t } = useTranslation();
  const rawUid = useId();
  const gradientId = useMemo(
    () => `fcGrad${rawUid.replace(/[^a-zA-Z0-9]/g, '')}`,
    [rawUid],
  );

  const [measuredWidth, setMeasuredWidth] = useState<number>(DEFAULT_WIDTH);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  const series = useMemo(
    () => buildFinancialChartSeries(priceState, lastUpdatedAtMs, timeframe),
    [lastUpdatedAtMs, priceState, timeframe],
  );

  const effectiveMode: ChartMode =
    mode === 'candles' && series.candlesAvailable ? 'candles' : 'line';

  const plotWidth = Math.max(120, measuredWidth - Y_AXIS_WIDTH);
  const plotHeight = Math.max(110, height - TOP_PAD - BOTTOM_AXIS_H);

  const displayLinePoints = useMemo(
    () =>
      downsampleChartPointsPreservingExtrema(
        series.linePoints,
        MAX_LINE_POINTS,
        (pt) => pt.price,
      ),
    [series.linePoints],
  );

  const displayCandles = useMemo(
    () =>
      series.candles.length <= MAX_CANDLES
        ? series.candles
        : series.candles.slice(series.candles.length - MAX_CANDLES),
    [series.candles],
  );

  const pointCount =
    effectiveMode === 'candles' ? displayCandles.length : displayLinePoints.length;

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => pointCount >= 2,
        onMoveShouldSetPanResponder: (_evt, gs) =>
          pointCount >= 2 && Math.abs(gs.dx) > Math.abs(gs.dy) * 0.9,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (evt) => {
          const x = evt.nativeEvent.locationX;
          setSelectedIndex(
            findNearestChartPointIndex(pointCount, x / Math.max(1, plotWidth)),
          );
        },
        onPanResponderMove: (evt) => {
          const x = evt.nativeEvent.locationX;
          setSelectedIndex(
            findNearestChartPointIndex(pointCount, x / Math.max(1, plotWidth)),
          );
        },
        onPanResponderRelease: () => {
          setSelectedIndex(null);
        },
        onPanResponderTerminate: () => {
          setSelectedIndex(null);
        },
      }),
    [plotWidth, pointCount],
  );

  const isPositive = (series.periodChangePct ?? 0) >= 0;
  const strokeColor =
    series.periodChangePct === null
      ? colors.primaryAccent
      : isPositive
        ? colors.successAccent
        : colors.dangerAccent;

  const geometry = useMemo(() => {
    let rawMin = Number.POSITIVE_INFINITY;
    let rawMax = Number.NEGATIVE_INFINITY;

    if (effectiveMode === 'candles') {
      for (const c of displayCandles) {
        const l = Number(c.l);
        const h = Number(c.h);
        if (l < rawMin) rawMin = l;
        if (h > rawMax) rawMax = h;
      }
    } else {
      for (const pt of displayLinePoints) {
        if (pt.price < rawMin) rawMin = pt.price;
        if (pt.price > rawMax) rawMax = pt.price;
      }
    }

    if (!Number.isFinite(rawMin) || !Number.isFinite(rawMax)) {
      rawMin = 0;
      rawMax = 1;
    }

    const rawSpan = rawMax - rawMin;
    const flatPad = Math.max(Math.abs(rawMax) * 0.03, rawMax < 0.01 ? 0.0005 : 0.01);
    const topPadVal = rawSpan > 0 ? rawSpan * 0.16 : flatPad;
    const bottomPadVal = rawSpan > 0 ? rawSpan * 0.14 : flatPad;
    const minY = Math.max(0, rawMin - bottomPadVal);
    const maxY = rawMax + topPadVal;
    const spanY = Math.max(maxY - minY, 1e-8);

    const toY = (val: number) => TOP_PAD + plotHeight - ((val - minY) / spanY) * plotHeight;

    let linePath = '';
    let areaPath = '';
    if (effectiveMode === 'line' && displayLinePoints.length > 0) {
      const denom = Math.max(1, displayLinePoints.length - 1);
      const baseLineY = TOP_PAD + plotHeight;
      let firstX = 0;
      let lastX = plotWidth;
      for (let i = 0; i < displayLinePoints.length; i += 1) {
        const pt = displayLinePoints[i]!;
        const x = Number(((i / denom) * plotWidth).toFixed(1));
        const y = Number(toY(pt.price).toFixed(1));
        if (i === 0) {
          firstX = x;
          linePath = `M${x} ${y}`;
        } else {
          linePath += ` L${x} ${y}`;
        }
        if (i === displayLinePoints.length - 1) lastX = x;
      }
      areaPath = `${linePath} L${lastX} ${baseLineY} L${firstX} ${baseLineY} Z`;
    }

    const yTicks = [0, 1, 2, 3].map((idx) => {
      const ratio = idx / 3;
      const value = maxY - ratio * spanY;
      return { value, label: formatAxisPrice(value, locale), y: TOP_PAD + ratio * plotHeight };
    });

    const sourceTimes =
      effectiveMode === 'candles'
        ? displayCandles.map((c) => c.t)
        : displayLinePoints.map((p) => p.t);
    const includeDate = timeframe === '24h';
    const xLabels =
      sourceTimes.length >= 2
        ? [0, 1, 2, 3].map((slot) => {
            const idx = Math.round((slot / 3) * (sourceTimes.length - 1));
            return formatClockTime(sourceTimes[idx]!, includeDate);
          })
        : [];

    const avgNum = averageBuyPrice ? Number(averageBuyPrice) : Number.NaN;
    // Only display acquisition price reference line when strictly within visible chart range (never distort scaling).
    const avgLineY =
      Number.isFinite(avgNum) && avgNum > 0 && avgNum >= minY && avgNum <= maxY
        ? toY(avgNum)
        : null;

    return { minY, maxY, spanY, toY, linePath, areaPath, yTicks, xLabels, avgLineY };
  }, [averageBuyPrice, displayCandles, displayLinePoints, effectiveMode, locale, plotHeight, plotWidth, timeframe]);

  const activeLinePt =
    effectiveMode === 'line' &&
    selectedIndex !== null &&
    selectedIndex >= 0 &&
    selectedIndex < displayLinePoints.length
      ? displayLinePoints[selectedIndex]!
      : null;
  const activeCandle =
    effectiveMode === 'candles' &&
    selectedIndex !== null &&
    selectedIndex >= 0 &&
    selectedIndex < displayCandles.length
      ? displayCandles[selectedIndex]!
      : null;

  const latestPriceNum = Number(priceState.currentPrice);
  const crosshairX = useMemo(() => {
    if (selectedIndex === null || pointCount <= 1) return null;
    if (effectiveMode === 'candles') {
      const slotW = plotWidth / pointCount;
      return selectedIndex * slotW + slotW / 2;
    }
    return (selectedIndex / (pointCount - 1)) * plotWidth;
  }, [effectiveMode, plotWidth, pointCount, selectedIndex]);

  const handleLayout = (evt: LayoutChangeEvent) => {
    const w = Math.round(evt.nativeEvent.layout.width);
    if (w > 120 && Math.abs(w - measuredWidth) > 4) {
      setMeasuredWidth(w);
    }
  };

  const renderInspectHeader = () => {
    if (activeLinePt) {
      const deltaPct =
        activeLinePt.price > 0
          ? ((latestPriceNum - activeLinePt.price) / activeLinePt.price) * 100
          : 0;
      const up = deltaPct >= 0;
      return (
        <View style={styles.inspectBar}>
          <Text style={styles.inspectTime}>
            {formatClockTime(activeLinePt.t, timeframe === '24h')}
          </Text>
          <Text style={styles.inspectPrice}>
            {formatAssetPrice(activeLinePt.priceStr, locale)}
          </Text>
          <Text
            style={[
              styles.inspectDelta,
              { color: up ? colors.successAccent : colors.dangerAccent },
            ]}
          >
            {up ? '▲ +' : '▼ -'}
            {formatPercent(Math.abs(deltaPct), locale, { decimals: 2 })}
          </Text>
        </View>
      );
    }
    if (activeCandle) {
      return (
        <View style={styles.inspectBar}>
          <Text style={styles.inspectTime}>
            {formatClockTime(activeCandle.t, timeframe === '24h')}
          </Text>
          <Text style={styles.inspectOhlc} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
            O {formatAssetPrice(activeCandle.o, locale)} · H {formatAssetPrice(activeCandle.h, locale)} · L {formatAssetPrice(activeCandle.l, locale)} · C {formatAssetPrice(activeCandle.c, locale)}
          </Text>
        </View>
      );
    }
    return (
      <View style={styles.inspectBar}>
        <Text style={styles.inspectHint} numberOfLines={1}>
          {series.available
            ? t('investing.chart.touchHint')
            : t('investing.chart.limitedData')}
        </Text>
        {series.isPartialCoverage && series.available ? (
          <View style={styles.coverageBadge}>
            <Text style={styles.coverageBadgeText}>
              {t('investing.chart.coverageBadge', {
                range: formatCoverageText(series.coverageMinutes),
              })}
            </Text>
          </View>
        ) : null}
      </View>
    );
  };

  const candleSlotWidth = displayCandles.length > 0 ? plotWidth / displayCandles.length : 8;
  const candleBodyWidth = Math.max(2, Math.min(9, candleSlotWidth * 0.62));

  return (
    <View style={styles.wrapper} onLayout={handleLayout}>
      {renderInspectHeader()}

      <View style={[styles.chartArea, { height }]}>
        <View style={styles.plotRow}>
          <View
            style={[
              styles.yAxisColumn,
              { width: Y_AXIS_WIDTH, height: TOP_PAD + plotHeight + 6 },
            ]}
          >
            {geometry.yTicks.map((tick, idx) => (
              <Text
                key={`y-${idx}`}
                numberOfLines={1}
                style={[styles.yTickLabel, { top: Math.max(0, tick.y - 7) }]}
              >
                {tick.label}
              </Text>
            ))}
          </View>

          <View
            style={{ width: plotWidth, height: TOP_PAD + plotHeight + 6 }}
            {...panResponder.panHandlers}
          >
            <Svg width={plotWidth} height={TOP_PAD + plotHeight + 6}>
              <Defs>
                <SvgLinearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor={strokeColor} stopOpacity="0.22" />
                  <Stop offset="1" stopColor={strokeColor} stopOpacity="0.01" />
                </SvgLinearGradient>
              </Defs>

              {geometry.yTicks.map((tick, idx) => (
                <Line
                  key={`grid-${idx}`}
                  x1={0}
                  y1={tick.y}
                  x2={plotWidth}
                  y2={tick.y}
                  stroke={idx === 3 ? colors.borderStrong : chartTheme.gridLine}
                  strokeWidth={idx === 3 ? 1 : 0.8}
                />
              ))}

              {geometry.avgLineY !== null ? (
                <Line
                  x1={0}
                  y1={geometry.avgLineY}
                  x2={plotWidth}
                  y2={geometry.avgLineY}
                  stroke={colors.gold}
                  strokeWidth={1}
                  strokeDasharray="4,4"
                  opacity={0.78}
                />
              ) : null}

              {effectiveMode === 'line' && series.available ? (
                <>
                  <Path d={geometry.areaPath} fill={`url(#${gradientId})`} />
                  <Path
                    d={geometry.linePath}
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth={1.8}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                </>
              ) : null}

              {effectiveMode === 'candles' && series.candlesAvailable
                ? displayCandles.map((c, idx) => {
                    const o = Number(c.o);
                    const h = Number(c.h);
                    const l = Number(c.l);
                    const cl = Number(c.c);
                    const bullish = cl >= o;
                    const color = bullish ? colors.successAccent : colors.dangerAccent;
                    const cx = idx * candleSlotWidth + candleSlotWidth / 2;
                    const yH = geometry.toY(h);
                    const yL = geometry.toY(l);
                    const yO = geometry.toY(o);
                    const yC = geometry.toY(cl);
                    const bodyTop = Math.min(yO, yC);
                    const bodyH = Math.max(1.5, Math.abs(yC - yO));
                    const isLastForming =
                      series.isLastCandleForming && idx === displayCandles.length - 1;
                    return (
                      <React.Fragment key={`c-${c.t}`}>
                        <Line
                          x1={cx}
                          y1={yH}
                          x2={cx}
                          y2={yL}
                          stroke={color}
                          strokeWidth={1}
                          opacity={isLastForming ? 0.65 : 0.92}
                        />
                        <Rect
                          x={cx - candleBodyWidth / 2}
                          y={bodyTop}
                          width={candleBodyWidth}
                          height={bodyH}
                          rx={1}
                          fill={color}
                          opacity={isLastForming ? 0.6 : 0.95}
                        />
                      </React.Fragment>
                    );
                  })
                : null}

              {crosshairX !== null ? (
                <Line
                  x1={crosshairX}
                  y1={TOP_PAD}
                  x2={crosshairX}
                  y2={TOP_PAD + plotHeight}
                  stroke={colors.textSecondary}
                  strokeWidth={1}
                  strokeDasharray="3,3"
                />
              ) : null}

              {activeLinePt && crosshairX !== null ? (
                <Rect
                  x={crosshairX - 4}
                  y={geometry.toY(activeLinePt.price) - 4}
                  width={8}
                  height={8}
                  rx={4}
                  fill={strokeColor}
                  stroke={colors.background}
                  strokeWidth={1.5}
                />
              ) : null}
            </Svg>
          </View>
        </View>

        <View style={[styles.xAxisRow, { paddingLeft: Y_AXIS_WIDTH }]}>
          {geometry.xLabels.map((label, idx) => (
            <Text key={`x-${idx}`} style={styles.xTickLabel}>
              {label}
            </Text>
          ))}
        </View>
      </View>

      {geometry.avgLineY !== null && averageBuyPrice ? (
        <Text style={styles.avgLegend}>
          — {t('investing.chart.avgBuyRef', { price: formatAssetPrice(averageBuyPrice, locale) })}
        </Text>
      ) : null}

      <View style={styles.controlsRow}>
        <View style={styles.rangeGroup}>
          {PRIMARY_TIMEFRAMES.map((tf) => {
            const active = timeframe === tf;
            return (
              <Pressable
                key={tf}
                onPress={() => {
                  setSelectedIndex(null);
                  onChangeTimeframe(tf);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={[styles.rangePill, active && styles.rangePillActive]}
              >
                <Text style={[styles.rangeText, active && styles.rangeTextActive]}>
                  {tf}
                </Text>
              </Pressable>
            );
          })}
          {!PRIMARY_TIMEFRAMES.includes(timeframe) ? (
            <View style={[styles.rangePill, styles.rangePillActive]}>
              <Text style={[styles.rangeText, styles.rangeTextActive]}>{timeframe}</Text>
            </View>
          ) : null}
        </View>

        <Pressable
          onPress={onToggleSettings}
          accessibilityRole="button"
          accessibilityState={{ expanded: settingsOpen }}
          accessibilityLabel={t('investing.chart.settings')}
          style={[
            styles.settingsBtn,
            (settingsOpen || effectiveMode === 'candles' || !PRIMARY_TIMEFRAMES.includes(timeframe)) &&
              styles.settingsBtnActive,
          ]}
        >
          <Text
            style={[
              styles.settingsBtnText,
              (settingsOpen || effectiveMode === 'candles' || !PRIMARY_TIMEFRAMES.includes(timeframe)) &&
                styles.settingsBtnTextActive,
            ]}
            numberOfLines={1}
          >
            {t('investing.chart.settings')}
          </Text>
          {settingsOpen ? (
            <ChevronUp size={13} color={colors.primaryAccent} />
          ) : (
            <ChevronDown size={13} color={colors.textMuted} />
          )}
        </Pressable>
      </View>

      {settingsOpen ? (
        <View style={styles.settingsPanel}>
          <View style={styles.settingsRow}>
            <Text style={styles.settingsLabel}>{t('investing.chart.modeLabel')}</Text>
            <View style={styles.modeToggle}>
              <Pressable
                onPress={() => onChangeMode('line')}
                accessibilityRole="button"
                accessibilityState={{ selected: effectiveMode === 'line' }}
                accessibilityLabel={t('investing.chart.lineMode')}
                style={[styles.modeBtnWide, effectiveMode === 'line' && styles.modeBtnActive]}
              >
                <Activity
                  size={13}
                  color={effectiveMode === 'line' ? colors.primaryAccent : colors.textMuted}
                />
                <Text
                  style={[
                    styles.modeBtnLabel,
                    effectiveMode === 'line' && styles.modeBtnLabelActive,
                  ]}
                >
                  {t('investing.chart.lineShort')}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  if (series.candlesAvailable) onChangeMode('candles');
                }}
                disabled={!series.candlesAvailable}
                accessibilityRole="button"
                accessibilityState={{
                  selected: effectiveMode === 'candles',
                  disabled: !series.candlesAvailable,
                }}
                accessibilityLabel={t('investing.chart.candleMode')}
                style={[
                  styles.modeBtnWide,
                  effectiveMode === 'candles' && styles.modeBtnActive,
                  !series.candlesAvailable && styles.modeBtnDisabled,
                ]}
              >
                <CandlestickChart
                  size={13}
                  color={
                    effectiveMode === 'candles'
                      ? colors.primaryAccent
                      : series.candlesAvailable
                        ? colors.textMuted
                        : colors.textDisabled
                  }
                />
                <Text
                  style={[
                    styles.modeBtnLabel,
                    effectiveMode === 'candles' && styles.modeBtnLabelActive,
                    !series.candlesAvailable && styles.modeBtnLabelDisabled,
                  ]}
                >
                  {t('investing.chart.candlesShort')}
                </Text>
              </Pressable>
            </View>
          </View>

          <View style={styles.settingsRow}>
            <Text style={styles.settingsLabel}>{t('investing.chart.rangeLabel')}</Text>
            <View style={styles.allRangesGroup}>
              {ALL_TIMEFRAMES.map((tf) => {
                const active = timeframe === tf;
                return (
                  <Pressable
                    key={`all-${tf}`}
                    onPress={() => {
                      setSelectedIndex(null);
                      onChangeTimeframe(tf);
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    style={[styles.rangePillCompact, active && styles.rangePillActive]}
                  >
                    <Text style={[styles.rangeText, active && styles.rangeTextActive]}>{tf}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {series.periodHigh && series.periodLow ? (
            <View
              style={styles.summaryRow}
              accessibilityLabel={t('investing.chart.summaryAria', {
                high: formatAssetPrice(series.periodHigh, locale),
                low: formatAssetPrice(series.periodLow, locale),
              })}
            >
              <Text style={styles.summaryItem}>
                {t('investing.stats.high')}:{' '}
                <Text style={styles.summaryValue}>
                  {formatAssetPrice(series.periodHigh, locale)}
                </Text>
              </Text>
              <Text style={styles.summaryItem}>
                {t('investing.stats.low')}:{' '}
                <Text style={styles.summaryValue}>
                  {formatAssetPrice(series.periodLow, locale)}
                </Text>
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

export const FinancialChart = React.memo(FinancialChartBase);

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
    gap: spacing.sm,
  },
  inspectBar: {
    minHeight: 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  inspectHint: {
    ...typography.caption,
    color: colors.textMuted,
    flex: 1,
    minWidth: 0,
  },
  inspectTime: {
    ...typography.caption,
    color: colors.textMuted,
    fontVariant: ['tabular-nums'],
  },
  inspectPrice: {
    ...typography.secondary,
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
  },
  inspectDelta: {
    ...typography.caption,
    fontFamily: fontFamilies.semibold,
    fontVariant: ['tabular-nums'],
  },
  inspectOhlc: {
    ...typography.caption,
    color: colors.textPrimary,
    fontFamily: fontFamilies.semibold,
    fontVariant: ['tabular-nums'],
    flex: 1,
    textAlign: 'right',
  },
  coverageBadge: {
    backgroundColor: colors.warningSubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.warningBorder,
    borderRadius: radii.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
    flexShrink: 0,
  },
  coverageBadgeText: {
    ...typography.micro,
    color: colors.warning,
    fontSize: 10,
  },
  chartArea: {
    width: '100%',
  },
  plotRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  yAxisColumn: {
    position: 'relative',
    paddingRight: 6,
  },
  yTickLabel: {
    position: 'absolute',
    right: 6,
    color: colors.textMuted,
    fontSize: 10.5,
    fontFamily: fontFamilies.regular,
    fontVariant: ['tabular-nums'],
  },
  xAxisRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  xTickLabel: {
    fontSize: 10.5,
    color: colors.textMuted,
    fontFamily: fontFamilies.regular,
    fontVariant: ['tabular-nums'],
  },
  avgLegend: {
    ...typography.micro,
    color: colors.gold,
    fontVariant: ['tabular-nums'],
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  rangeGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flex: 1,
    minWidth: 0,
  },
  rangePill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.sm,
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderSubtle,
  },
  rangePillActive: {
    backgroundColor: colors.primarySubtle,
    borderColor: colors.primaryBorder,
  },
  rangeText: {
    ...typography.micro,
    color: colors.textMuted,
  },
  rangeTextActive: {
    color: colors.primaryAccent,
  },
  modeToggle: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: radii.sm,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderSubtle,
    padding: 2,
    gap: 2,
  },
  modeBtn: {
    minWidth: 30,
    minHeight: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.xs,
  },
  modeBtnActive: {
    backgroundColor: colors.primarySubtle,
  },
  modeBtnDisabled: {
    opacity: 0.4,
  },
  settingsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.sm,
    backgroundColor: colors.surfaceElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderSubtle,
    flexShrink: 0,
  },
  settingsBtnActive: {
    backgroundColor: colors.primarySubtle,
    borderColor: colors.primaryBorder,
  },
  settingsBtnText: {
    ...typography.micro,
    color: colors.textMuted,
    fontSize: 11,
  },
  settingsBtnTextActive: {
    color: colors.primaryAccent,
  },
  settingsPanel: {
    backgroundColor: colors.background,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderSubtle,
    borderRadius: radii.md,
    padding: spacing.sm + 2,
    gap: spacing.sm,
  },
  settingsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  settingsLabel: {
    ...typography.micro,
    color: colors.textMuted,
    flexShrink: 0,
  },
  modeBtnWide: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: radii.xs,
  },
  modeBtnLabel: {
    ...typography.micro,
    color: colors.textMuted,
    fontSize: 11,
  },
  modeBtnLabelActive: {
    color: colors.primaryAccent,
  },
  modeBtnLabelDisabled: {
    color: colors.textDisabled,
  },
  allRangesGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
  },
  rangePillCompact: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radii.xs,
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderSubtle,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 2,
  },
  summaryItem: {
    ...typography.caption,
    color: colors.textMuted,
  },
  summaryValue: {
    color: colors.textSecondary,
    fontFamily: fontFamilies.semibold,
    fontVariant: ['tabular-nums'],
  },
});
