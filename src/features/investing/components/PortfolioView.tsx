import { ArrowUpDown, ChevronDown, ChevronUp, Scale } from '@/components/icons';
import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { BrandLogo } from '@/components/BrandLogo';
import {
  sortPortfolioHoldings,
  toDecimal,
  type FinancialPortfolioReport,
  type MoneyString,
  type ObservableAssetViewModel,
  type PortfolioAllocationSummary,
  type PortfolioHoldingSortId,
} from '@/engine';
import { borderWidths, colors, fontFamilies, opacities, radii, spacing, typography } from '@/theme';
import { formatMoney, formatPercent } from '@/utils/format';

interface PortfolioViewProps {
  readonly models: readonly ObservableAssetViewModel[];
  readonly report: FinancialPortfolioReport;
  readonly allocation: PortfolioAllocationSummary;
  readonly hourlyDividendsEstimate: MoneyString;
  readonly sort: PortfolioHoldingSortId;
  readonly onChangeSort: (next: PortfolioHoldingSortId) => void;
  readonly sortOpen: boolean;
  readonly onToggleSortOpen: () => void;
  readonly advancedExpanded: boolean;
  readonly onToggleAdvancedExpanded: () => void;
  readonly language: string;
  readonly onPressAsset: (item: ObservableAssetViewModel) => void;
  readonly onExploreMarkets: () => void;
}

function PortfolioViewBase({
  models,
  report,
  allocation,
  hourlyDividendsEstimate,
  sort,
  onChangeSort,
  sortOpen,
  onToggleSortOpen,
  advancedExpanded,
  onToggleAdvancedExpanded,
  language,
  onPressAsset,
  onExploreMarkets,
}: PortfolioViewProps) {
  const { t } = useTranslation();

  const holdings = useMemo(() => sortPortfolioHoldings(models, sort), [models, sort]);

  const sortOptions: readonly { readonly id: PortfolioHoldingSortId; readonly label: string }[] = [
    { id: 'value_desc', label: t('investing.portfolio.sortValue') },
    { id: 'profit_desc', label: t('investing.portfolio.sortProfit') },
    { id: 'loss_desc', label: t('investing.portfolio.sortLoss') },
    { id: 'return_pct_desc', label: t('investing.portfolio.sortReturnPct') },
    { id: 'alphabetical', label: t('investing.sorting.alphabetical') },
  ];

  const totalDec = toDecimal(report.portfolioValue);
  const basisDec = toDecimal(report.acquisitionCost);
  const hasCostBasis = basisDec.greaterThan(0);
  const pnlDec = toDecimal(report.unrealizedPnL);
  const pnlPct = hasCostBasis ? pnlDec.dividedBy(basisDec).times(100).toNumber() : 0;
  const pnlUp = pnlDec.greaterThanOrEqualTo(0);

  return (
    <View style={styles.container}>
      <View style={styles.summaryCard}>
        <Text style={styles.caption}>{t('investing.dashboard.investmentValue')}</Text>
        <Text style={styles.bigValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.68}>
          {formatMoney(report.portfolioValue, language, { compact: false })}
        </Text>
        <Text style={[styles.pnlLine, pnlDec.isZero() ? styles.muted : pnlUp ? styles.pos : styles.neg]}>
          {pnlDec.isZero() ? '• ' : pnlUp ? '▲ +' : '▼ -'}
          {formatMoney(pnlDec.abs().toFixed(2), language, { compact: false })}
          {hasCostBasis ? ` (${formatPercent(Math.abs(pnlPct), language, { decimals: 2 })})` : ''}
        </Text>

        <View style={styles.dividendRow}>
          <Scale size={14} color={colors.gold} />
          <Text style={styles.dividendLabel}>{t('investing.dashboard.dividendsPerHour')}</Text>
          <Text style={styles.dividendVal}>
            {formatMoney(hourlyDividendsEstimate, language, {
              compact: toDecimal(hourlyDividendsEstimate).abs().gte('1000000'),
            })}
          </Text>
        </View>
      </View>

      <View style={styles.holdingsHeader}>
        <Text style={styles.sectionTitle}>
          {t('investing.portfolio.holdingsTitle', { count: holdings.length })}
        </Text>
        {holdings.length > 1 ? (
          <Pressable
            onPress={onToggleSortOpen}
            accessibilityRole="button"
            accessibilityState={{ expanded: sortOpen }}
            style={[styles.sortToggleBtn, sortOpen && styles.sortToggleBtnActive]}
          >
            <ArrowUpDown size={13} color={sortOpen ? colors.primaryAccent : colors.textSecondary} />
            <Text style={[styles.sortToggleText, sortOpen && styles.sortToggleTextActive]}>
              {t('investing.portfolio.sortToggle')}
            </Text>
          </Pressable>
        ) : null}
      </View>

      {holdings.length > 1 && sortOpen ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.sortStrip}
        >
          {sortOptions.map((opt) => {
            const active = sort === opt.id;
            return (
              <Pressable
                key={opt.id}
                onPress={() => onChangeSort(opt.id)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={[styles.sortPill, active && styles.sortPillActive]}
              >
                <Text style={[styles.sortText, active && styles.sortTextActive]}>{opt.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}

      {holdings.length === 0 ? (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyTitle}>{t('investing.portfolio.emptyTitle')}</Text>
          <Text style={styles.emptySub}>{t('investing.portfolio.emptySub')}</Text>
          <Pressable
            onPress={onExploreMarkets}
            style={({ pressed }) => [styles.exploreBtn, pressed && styles.pressed]}
          >
            <Text style={styles.exploreBtnText}>{t('investing.dashboard.exploreStocks')}</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.listCard}>
          {holdings.map((item, idx) => {
            const hPnl = toDecimal(item.unrealizedPnL);
            const hUp = hPnl.greaterThanOrEqualTo(0);
            const hHasBasis = toDecimal(item.costBasis).greaterThan(0);
            const hPct = item.unrealizedPnLPct ?? 0;
            return (
              <React.Fragment key={item.assetId}>
                {idx > 0 ? <View style={styles.sep} /> : null}
                <Pressable
                  onPress={() => onPressAsset(item)}
                  style={({ pressed }) => [styles.holdingRow, pressed && styles.pressed]}
                >
                  <BrandLogo
                    id={item.assetId}
                    kind={item.kind}
                    size={40}
                    fallbackColor={item.accentColor}
                    fallbackLabel={item.symbol}
                  />
                  <View style={styles.meta}>
                    <Text style={styles.name} numberOfLines={1}>
                      {item.name}
                    </Text>
                    <Text style={styles.sub} numberOfLines={1}>
                      {item.symbol}
                    </Text>
                  </View>
                  <View style={styles.valCol}>
                    <Text
                      style={styles.val}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.72}
                    >
                      {formatMoney(item.positionValue, language, {
                        compact: toDecimal(item.positionValue).abs().gte('10000000'),
                      })}
                    </Text>
                    <Text
                      style={[styles.hDelta, hPnl.isZero() ? styles.muted : hUp ? styles.pos : styles.neg]}
                      numberOfLines={1}
                    >
                      {hPnl.isZero() ? '• ' : hUp ? '▲ +' : '▼ -'}
                      {formatMoney(hPnl.abs().toFixed(2), language, {
                        compact: hPnl.abs().gte('1000000'),
                      })}
                      {hHasBasis ? ` (${formatPercent(Math.abs(hPct), language, { decimals: 1 })})` : ''}
                    </Text>
                  </View>
                </Pressable>
              </React.Fragment>
            );
          })}
        </View>
      )}

      <Pressable
        onPress={onToggleAdvancedExpanded}
        accessibilityRole="button"
        accessibilityState={{ expanded: advancedExpanded }}
        style={({ pressed }) => [styles.accordionHeader, pressed && styles.pressed]}
      >
        <Text style={styles.accordionTitle}>{t('investing.dashboard.advancedDetails')}</Text>
        {advancedExpanded ? (
          <ChevronUp size={18} color={colors.textSecondary} />
        ) : (
          <ChevronDown size={18} color={colors.textSecondary} />
        )}
      </Pressable>

      {advancedExpanded ? (
        <View style={styles.advancedBody}>
          <View style={styles.detailsCard}>
            <View style={styles.metricsGrid}>
              <View style={styles.metricCell}>
                <Text style={styles.metricLabel}>{t('investing.portfolio.acquisitionCost')}</Text>
                <Text style={styles.metricVal} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                  {formatMoney(report.acquisitionCost, language)}
                </Text>
              </View>
              <View style={styles.metricCell}>
                <Text style={styles.metricLabel}>{t('investing.portfolio.realizedProfit')}</Text>
                <Text
                  style={[
                    styles.metricVal,
                    toDecimal(report.realizedPnL).isNegative() ? styles.neg : styles.pos,
                  ]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.75}
                >
                  {formatMoney(report.realizedPnL, language, { showSign: true })}
                </Text>
              </View>
              <View style={styles.metricCell}>
                <Text style={styles.metricLabel}>{t('investing.portfolio.earnedDividends')}</Text>
                <Text style={styles.metricVal} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                  {formatMoney(report.dividendIncome, language)}
                </Text>
              </View>
              <View style={styles.metricCell}>
                <Text style={styles.metricLabel}>{t('investing.portfolio.feesPaid')}</Text>
                <Text style={styles.metricVal} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                  {formatMoney(report.transactionFeesPaid, language)}
                </Text>
              </View>
              <View style={styles.metricCellFull}>
                <Text style={styles.metricLabel}>{t('investing.portfolio.totalFinancialReturn')}</Text>
                <Text
                  style={[
                    styles.metricVal,
                    toDecimal(report.totalFinancialReturn).isNegative() ? styles.neg : styles.pos,
                  ]}
                  numberOfLines={1}
                >
                  {formatMoney(report.totalFinancialReturn, language, { showSign: true })}
                </Text>
              </View>
            </View>
          </View>

          {totalDec.greaterThan(0) ? (
            <View style={styles.allocCard}>
              <View style={styles.allocHeader}>
                <Text style={styles.allocTitle}>{t('investing.portfolio.allocationTitle')}</Text>
                <Text style={styles.allocSub}>
                  {t('investing.tabs.shares')} {formatPercent(allocation.stocksPct, language, { decimals: 0 })} ·{' '}
                  {t('investing.tabs.crypto')} {formatPercent(allocation.cryptoPct, language, { decimals: 0 })}
                </Text>
              </View>
              <View style={styles.allocBar}>
                {allocation.topSlices.map((slice) => (
                  <View
                    key={slice.key}
                    style={[
                      styles.allocSegment,
                      {
                        flexGrow: Math.max(0.5, slice.pct),
                        backgroundColor: slice.color,
                      },
                    ]}
                  />
                ))}
              </View>
              <View style={styles.legendWrap}>
                {allocation.topSlices.map((slice) => (
                  <View key={`lg-${slice.key}`} style={styles.legendItem}>
                    <View style={[styles.legendDot, { backgroundColor: slice.color }]} />
                    <Text style={styles.legendText}>
                      {slice.label === 'other' ? t('investing.portfolio.otherSlice') : slice.label}{' '}
                      {formatPercent(slice.pct, language, { decimals: 1 })}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

export const PortfolioView = React.memo(PortfolioViewBase);

const styles = StyleSheet.create({
  container: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, gap: spacing.md },
  summaryCard: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderStrong,
    borderRadius: radii.xl,
    padding: spacing.lg,
    gap: 4,
  },
  caption: { ...typography.caption, color: colors.textSecondary },
  bigValue: { ...typography.display, fontSize: 28, color: colors.textPrimary, fontVariant: ['tabular-nums'] },
  pnlLine: { ...typography.secondary, fontFamily: fontFamilies.bold, fontVariant: ['tabular-nums'], marginBottom: spacing.xs },
  dividendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderTopWidth: borderWidths.hairline,
    borderTopColor: colors.borderSubtle,
    paddingTop: spacing.sm,
  },
  dividendLabel: { ...typography.caption, color: colors.textSecondary, flex: 1 },
  dividendVal: { ...typography.secondary, color: colors.textPrimary, fontFamily: fontFamilies.bold, fontVariant: ['tabular-nums'] },
  holdingsHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.xs },
  sectionTitle: { ...typography.cardTitle, color: colors.textPrimary },
  sortToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.full,
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
  },
  sortToggleBtnActive: { backgroundColor: colors.primarySubtle, borderColor: colors.primaryBorder },
  sortToggleText: { ...typography.micro, color: colors.textSecondary },
  sortToggleTextActive: { color: colors.primaryAccent },
  sortStrip: { gap: 6, alignItems: 'center' },
  sortPill: {
    borderRadius: radii.full,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    backgroundColor: colors.surfaceElevated,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  sortPillActive: { borderColor: colors.primaryBorder, backgroundColor: colors.primarySubtle },
  sortText: { ...typography.micro, color: colors.textSecondary },
  sortTextActive: { color: colors.primaryAccent },
  listCard: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderSubtle,
    borderRadius: radii.lg,
    paddingHorizontal: spacing.md,
  },
  holdingRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, gap: spacing.sm + 2 },
  meta: { flex: 1, minWidth: 0, gap: 2 },
  name: { ...typography.secondary, fontFamily: fontFamilies.bold, color: colors.textPrimary },
  sub: { ...typography.micro, color: colors.textMuted },
  valCol: { alignItems: 'flex-end', flexShrink: 0, gap: 2, maxWidth: '46%' },
  val: { ...typography.secondary, fontFamily: fontFamilies.bold, color: colors.textPrimary, fontVariant: ['tabular-nums'] },
  hDelta: { ...typography.micro, fontVariant: ['tabular-nums'] },
  sep: { height: 1, backgroundColor: colors.borderSubtle },
  accordionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderSubtle,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 4,
  },
  accordionTitle: { ...typography.secondary, fontFamily: fontFamilies.semibold, color: colors.textSecondary },
  advancedBody: { gap: spacing.md },
  detailsCard: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderSubtle,
    borderRadius: radii.lg,
    padding: spacing.md,
  },
  metricsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  metricCell: { flexBasis: '47%', flexGrow: 1, minWidth: 130, gap: 2 },
  metricCellFull: { width: '100%', borderTopWidth: borderWidths.hairline, borderTopColor: colors.borderSubtle, paddingTop: spacing.xs + 2, gap: 2 },
  metricLabel: { ...typography.micro, color: colors.textMuted },
  metricVal: { ...typography.secondary, color: colors.textPrimary, fontFamily: fontFamilies.bold, fontVariant: ['tabular-nums'] },
  allocCard: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderSubtle,
    borderRadius: radii.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  allocHeader: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: spacing.xs },
  allocTitle: { ...typography.secondary, fontFamily: fontFamilies.semibold, color: colors.textPrimary },
  allocSub: { ...typography.micro, color: colors.textMuted, fontVariant: ['tabular-nums'] },
  allocBar: { height: 10, borderRadius: radii.full, overflow: 'hidden', flexDirection: 'row', backgroundColor: colors.surfaceElevated, gap: 2 },
  allocSegment: { height: '100%' },
  legendWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendDot: { width: 7, height: 7, borderRadius: radii.full },
  legendText: { ...typography.micro, color: colors.textSecondary, fontVariant: ['tabular-nums'] },
  emptyBox: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.lg,
    padding: spacing.xl,
    alignItems: 'center',
    gap: spacing.xs + 2,
  },
  emptyTitle: { ...typography.cardTitle, color: colors.textPrimary },
  emptySub: { ...typography.caption, color: colors.textMuted, textAlign: 'center' },
  exploreBtn: { marginTop: spacing.sm, backgroundColor: colors.primary, borderRadius: radii.md, paddingHorizontal: spacing.xl, paddingVertical: 10 },
  exploreBtnText: { ...typography.secondary, color: colors.textOnPrimary, fontFamily: fontFamilies.bold },
  pos: { color: colors.successAccent },
  neg: { color: colors.dangerAccent },
  muted: { color: colors.textMuted },
  pressed: { opacity: opacities.pressed },
});
