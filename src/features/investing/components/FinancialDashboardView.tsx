import {
  Briefcase,
  ChevronDown,
  ChevronUp,
  Coins,
  Info,
  Newspaper,
  Scale,
  TrendingDown,
  TrendingUp,
  Wallet,
} from '@/components/icons';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  getRankedMarketDiscovery,
  toDecimal,
  type FinancialPortfolioReport,
  type MoneyString,
  type ObservableAssetViewModel,
  type ObservableMarketNewsItem,
} from '@/engine';
import { borderWidths, colors, fontFamilies, opacities, radii, spacing, typography } from '@/theme';
import { formatMoney, formatPercent } from '@/utils/format';

import { MarketAssetRow } from './MarketAssetRow';
import { MarketNewsList } from './MarketNewsList';

interface FinancialDashboardViewProps {
  readonly models: readonly ObservableAssetViewModel[];
  readonly report: FinancialPortfolioReport;
  readonly hourlyDividendsEstimate: MoneyString;
  readonly newsItems: readonly ObservableMarketNewsItem[];
  readonly declineThresholdPct: number;
  readonly language: string;
  readonly detailsExpanded: boolean;
  readonly onToggleDetails: () => void;
  readonly newsExpanded: boolean;
  readonly onToggleNews: () => void;
  readonly onPressAsset: (item: ObservableAssetViewModel) => void;
  readonly onPressNewsAsset: (kind: 'stock' | 'crypto', assetId: string) => void;
  readonly onToggleWatchlist: (assetId: string) => void;
  readonly onOpenStocks: () => void;
  readonly onOpenCrypto: () => void;
  readonly onOpenPortfolio: () => void;
  readonly onOpenDeepDeclines: () => void;
  readonly onOpenBiggestGains: () => void;
}

function FinancialDashboardViewBase({
  models,
  report,
  hourlyDividendsEstimate,
  newsItems,
  declineThresholdPct,
  language,
  detailsExpanded,
  onToggleDetails,
  newsExpanded,
  onToggleNews,
  onPressAsset,
  onPressNewsAsset,
  onToggleWatchlist,
  onOpenStocks,
  onOpenCrypto,
  onOpenPortfolio,
  onOpenDeepDeclines,
  onOpenBiggestGains,
}: FinancialDashboardViewProps) {
  const { t } = useTranslation();
  const [glossaryExpanded, setGlossaryExpanded] = useState(false);

  const discovery = useMemo(
    () => getRankedMarketDiscovery(models, { maxPerSection: 3, declineThresholdPct }),
    [declineThresholdPct, models],
  );

  const hasHoldings = toDecimal(report.portfolioValue).greaterThan(0);
  const unrealizedDec = toDecimal(report.unrealizedPnL);
  const basisDec = toDecimal(report.acquisitionCost);
  const hasCostBasis = basisDec.greaterThan(0);
  const unrealizedPct = hasCostBasis
    ? unrealizedDec.dividedBy(basisDec).times(100).toNumber()
    : 0;
  const pnlUp = unrealizedDec.greaterThanOrEqualTo(0);
  const pnlFlat = unrealizedDec.isZero();

  return (
    <View style={styles.container}>
      <LinearGradient
        colors={['#171324', '#121216']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.summaryCard}
      >
        <Text style={styles.summaryLabel}>{t('investing.dashboard.investmentValue')}</Text>
        <Text
          style={styles.summaryValue}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.68}
        >
          {formatMoney(report.portfolioValue, language, {
            compact: toDecimal(report.portfolioValue).abs().gte('10000000'),
          })}
        </Text>

        <View style={styles.pnlRow}>
          <Text
            style={[
              styles.pnlText,
              pnlFlat ? styles.muted : pnlUp ? styles.positive : styles.negative,
            ]}
          >
            {pnlFlat ? '• ' : pnlUp ? '▲ +' : '▼ -'}
            {formatMoney(unrealizedDec.abs().toFixed(2), language)}
            {hasCostBasis ? ` (${formatPercent(Math.abs(unrealizedPct), language, { decimals: 2 })})` : ''}
          </Text>
          <Text style={styles.pnlSub}>{t('investing.dashboard.yourProfitLoss')}</Text>
        </View>

        <View style={styles.kpiStrip}>
          <View style={styles.kpiCell}>
            <View style={styles.kpiHeader}>
              <Wallet size={12} color={colors.information} />
              <Text style={styles.kpiCaption} numberOfLines={1}>
                {t('investing.dashboard.availableCash')}
              </Text>
            </View>
            <Text style={styles.kpiValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.72}>
              {formatMoney(report.cashBalance, language, {
                compact: toDecimal(report.cashBalance).abs().gte('10000000'),
              })}
            </Text>
          </View>

          <View style={styles.kpiDivider} />

          <View style={styles.kpiCell}>
            <View style={styles.kpiHeader}>
              <Scale size={12} color={colors.gold} />
              <Text style={styles.kpiCaption} numberOfLines={1}>
                {t('investing.dashboard.dividendsPerHour')}
              </Text>
            </View>
            <Text style={styles.kpiValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.72}>
              {formatMoney(hourlyDividendsEstimate, language, {
                compact: toDecimal(hourlyDividendsEstimate).abs().gte('1000000'),
              })}
            </Text>
          </View>
        </View>

        <View style={styles.expandBar}>
          <Pressable
            onPress={onToggleDetails}
            accessibilityRole="button"
            accessibilityState={{ expanded: detailsExpanded }}
            style={styles.expandToggle}
          >
            <Text style={styles.expandText}>{t('investing.dashboard.advancedDetails')}</Text>
            {detailsExpanded ? (
              <ChevronUp size={15} color={colors.textSecondary} />
            ) : (
              <ChevronDown size={15} color={colors.textSecondary} />
            )}
          </Pressable>
          <Pressable
            onPress={() => setGlossaryExpanded((v) => !v)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityState={{ expanded: glossaryExpanded }}
            accessibilityLabel={t('investing.guide.toggleAria')}
            style={styles.glossaryBtn}
          >
            <Info size={15} color={glossaryExpanded ? colors.primaryAccent : colors.textMuted} />
          </Pressable>
        </View>

        {detailsExpanded ? (
          <View style={styles.detailsGrid}>
            <DetailRow
              label={t('investing.portfolio.acquisitionCost')}
              value={formatMoney(report.acquisitionCost, language, { compact: false })}
            />
            <DetailRow
              label={t('investing.portfolio.realizedProfit')}
              value={formatMoney(report.realizedPnL, language, { compact: false, showSign: true })}
              tone={toDecimal(report.realizedPnL).isNegative() ? 'neg' : 'pos'}
            />
            <DetailRow
              label={t('investing.portfolio.earnedDividends')}
              value={formatMoney(report.dividendIncome, language, { compact: false })}
            />
            <DetailRow
              label={t('investing.portfolio.feesPaid')}
              value={formatMoney(report.transactionFeesPaid, language, { compact: false })}
            />
            <DetailRow
              label={t('investing.portfolio.totalFinancialReturn')}
              value={formatMoney(report.totalFinancialReturn, language, { compact: false, showSign: true })}
              tone={toDecimal(report.totalFinancialReturn).isNegative() ? 'neg' : 'pos'}
            />
          </View>
        ) : null}

        {glossaryExpanded ? (
          <View style={styles.glossaryBox}>
            <Text style={styles.glossaryTitle}>{t('investing.guide.title')}</Text>
            <Text style={styles.glossaryLine}>{t('investing.guide.portfolioNote')}</Text>
            <Text style={styles.glossaryLine}>{t('investing.guide.dividendsNote')}</Text>
            <Text style={styles.glossaryLine}>{t('investing.guide.feesNote')}</Text>
            <Text style={styles.glossaryLine}>{t('investing.guide.riskNote')}</Text>
          </View>
        ) : null}
      </LinearGradient>

      <View style={styles.actionStrip}>
        <Pressable
          onPress={onOpenStocks}
          accessibilityRole="button"
          style={({ pressed }) => [styles.actionTile, pressed && styles.pressed]}
        >
          <TrendingUp size={18} color={colors.primaryAccent} />
          <Text style={styles.actionLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.78}>
            {t('investing.segments.stocks')}
          </Text>
        </Pressable>

        <Pressable
          onPress={onOpenCrypto}
          accessibilityRole="button"
          style={({ pressed }) => [styles.actionTile, pressed && styles.pressed]}
        >
          <Coins size={18} color={colors.successAccent} />
          <Text style={styles.actionLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.78}>
            {t('investing.segments.crypto')}
          </Text>
        </Pressable>

        <Pressable
          onPress={onOpenPortfolio}
          accessibilityRole="button"
          style={({ pressed }) => [styles.actionTile, pressed && styles.pressed]}
        >
          <Briefcase size={18} color={colors.gold} />
          <Text style={styles.actionLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.78}>
            {t('investing.actions.myPortfolio')}
          </Text>
        </Pressable>
      </View>

      {!hasHoldings ? (
        <View style={styles.emptyGuide}>
          <Text style={styles.emptyGuideTitle}>{t('investing.dashboard.emptyTitle')}</Text>
          <Text style={styles.emptyGuideSub}>{t('investing.dashboard.emptySub')}</Text>
        </View>
      ) : null}

      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <View style={styles.sectionTitleRow}>
            <TrendingDown size={15} color={colors.dangerAccent} />
            <Text style={styles.sectionTitle}>{t('investing.discovery.deepDeclines')}</Text>
          </View>
          <Pressable onPress={onOpenDeepDeclines} hitSlop={8}>
            <Text style={styles.seeAllText}>{t('investing.showAll')} →</Text>
          </Pressable>
        </View>
        <View style={styles.cardList}>
          {discovery.deepDeclines.length === 0 ? (
            <Text style={styles.emptySectionText}>
              {t('investing.discovery.noDeepDeclines', { pct: declineThresholdPct })}
            </Text>
          ) : (
            discovery.deepDeclines.map((item, idx) => (
              <React.Fragment key={item.assetId}>
                {idx > 0 ? <View style={styles.rowSep} /> : null}
                <MarketAssetRow
                  item={item}
                  language={language}
                  onPress={onPressAsset}
                  onToggleWatchlist={onToggleWatchlist}
                  showDrawdownInsteadOfPrimary
                />
              </React.Fragment>
            ))
          )}
        </View>
      </View>

      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <View style={styles.sectionTitleRow}>
            <TrendingUp size={15} color={colors.successAccent} />
            <Text style={styles.sectionTitle}>{t('investing.discovery.biggestGains')}</Text>
          </View>
          <Pressable onPress={onOpenBiggestGains} hitSlop={8}>
            <Text style={styles.seeAllText}>{t('investing.showAll')} →</Text>
          </Pressable>
        </View>
        <View style={styles.cardList}>
          {discovery.topGainers.length === 0 ? (
            <Text style={styles.emptySectionText}>{t('investing.discovery.noMatches')}</Text>
          ) : (
            discovery.topGainers.map((item, idx) => (
              <React.Fragment key={item.assetId}>
                {idx > 0 ? <View style={styles.rowSep} /> : null}
                <MarketAssetRow
                  item={item}
                  language={language}
                  onPress={onPressAsset}
                  onToggleWatchlist={onToggleWatchlist}
                />
              </React.Fragment>
            ))
          )}
        </View>
      </View>

      <View style={styles.section}>
        <Pressable
          onPress={onToggleNews}
          accessibilityRole="button"
          accessibilityState={{ expanded: newsExpanded }}
          style={({ pressed }) => [styles.newsDisclosureRow, pressed && styles.pressed]}
        >
          <View style={styles.sectionTitleRow}>
            <Newspaper size={15} color={colors.textSecondary} />
            <Text style={styles.newsDisclosureTitle}>
              {t('investing.dashboard.newsToggle', { count: newsItems.length })}
            </Text>
          </View>
          <View style={styles.newsRight}>
            <Text style={styles.fictionalTag}>{t('investing.news.simulatedBadge')}</Text>
            {newsExpanded ? (
              <ChevronUp size={16} color={colors.textMuted} />
            ) : (
              <ChevronDown size={16} color={colors.textMuted} />
            )}
          </View>
        </Pressable>

        {newsExpanded ? (
          <MarketNewsList items={newsItems.slice(0, 4)} onPressAsset={onPressNewsAsset} />
        ) : null}
      </View>
    </View>
  );
}

function DetailRow({
  label,
  value,
  tone,
}: {
  readonly label: string;
  readonly value: string;
  readonly tone?: 'pos' | 'neg';
}) {
  return (
    <View style={styles.detailRow}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text
        style={[
          styles.detailValue,
          tone === 'pos' && styles.positive,
          tone === 'neg' && styles.negative,
        ]}
      >
        {value}
      </Text>
    </View>
  );
}

export const FinancialDashboardView = React.memo(FinancialDashboardViewBase);

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    gap: spacing.md + 2,
  },
  summaryCard: {
    borderRadius: radii.xl,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderStrong,
    padding: spacing.lg,
    gap: 6,
  },
  summaryLabel: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  summaryValue: {
    ...typography.display,
    fontSize: 28,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  pnlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  pnlText: {
    ...typography.secondary,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
  },
  pnlSub: {
    ...typography.micro,
    color: colors.textMuted,
  },
  kpiStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderSubtle,
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.md,
    marginTop: spacing.xs,
  },
  kpiCell: { flex: 1, minWidth: 0, gap: 2 },
  kpiHeader: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  kpiCaption: { ...typography.micro, color: colors.textMuted, flexShrink: 1 },
  kpiValue: {
    ...typography.secondary,
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
  },
  kpiDivider: {
    width: 1,
    height: 28,
    backgroundColor: colors.borderSubtle,
    marginHorizontal: spacing.md,
  },
  expandBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 2,
  },
  expandToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 2,
  },
  expandText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontFamily: fontFamilies.semibold,
  },
  glossaryBtn: { padding: 4 },
  detailsGrid: {
    borderTopWidth: borderWidths.hairline,
    borderTopColor: colors.borderSubtle,
    paddingTop: spacing.sm,
    gap: 6,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  detailLabel: { ...typography.caption, color: colors.textMuted },
  detailValue: {
    ...typography.caption,
    color: colors.textPrimary,
    fontFamily: fontFamilies.semibold,
    fontVariant: ['tabular-nums'],
  },
  glossaryBox: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderSubtle,
    borderRadius: radii.md,
    padding: spacing.md,
    gap: 4,
  },
  glossaryTitle: {
    ...typography.caption,
    color: colors.primaryAccent,
    fontFamily: fontFamilies.bold,
    marginBottom: 2,
  },
  glossaryLine: { ...typography.micro, color: colors.textSecondary, lineHeight: 16 },
  actionStrip: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  actionTile: {
    flex: 1,
    minHeight: 58,
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.lg,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.sm,
  },
  actionLabel: {
    ...typography.micro,
    color: colors.textPrimary,
    fontFamily: fontFamilies.semibold,
    fontSize: 12,
    textAlign: 'center',
  },
  emptyGuide: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderSubtle,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    gap: 2,
  },
  emptyGuideTitle: {
    ...typography.secondary,
    fontFamily: fontFamilies.semibold,
    color: colors.textPrimary,
  },
  emptyGuideSub: {
    ...typography.micro,
    color: colors.textMuted,
    lineHeight: 16,
  },
  section: { gap: spacing.xs + 2 },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  sectionTitle: {
    ...typography.cardTitle,
    color: colors.textPrimary,
    fontSize: 15.5,
    flexShrink: 1,
  },
  seeAllText: {
    ...typography.caption,
    color: colors.primaryAccent,
    fontFamily: fontFamilies.semibold,
    flexShrink: 0,
  },
  cardList: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderSubtle,
    borderRadius: radii.lg,
    paddingHorizontal: spacing.md,
  },
  rowSep: { height: 1, backgroundColor: colors.borderSubtle },
  emptySectionText: {
    ...typography.caption,
    color: colors.textMuted,
    paddingVertical: spacing.md,
    textAlign: 'center',
  },
  newsDisclosureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderSubtle,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 3,
    gap: spacing.sm,
  },
  newsDisclosureTitle: {
    ...typography.secondary,
    color: colors.textSecondary,
    fontFamily: fontFamilies.semibold,
    flexShrink: 1,
  },
  newsRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  fictionalTag: {
    ...typography.micro,
    color: colors.textMuted,
    fontSize: 10,
  },
  positive: { color: colors.successAccent },
  negative: { color: colors.dangerAccent },
  muted: { color: colors.textMuted },
  pressed: { opacity: opacities.pressed },
});
