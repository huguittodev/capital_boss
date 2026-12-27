import { ArrowLeft, CheckCircle2, ChevronDown, ChevronUp, Info, Newspaper, X } from '@/components/icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BrandLogo } from '@/components/BrandLogo';
import { PageHeader } from '@/components/PageHeader';
import { ScreenContainer } from '@/components/ScreenContainer';
import { findCryptoSpec } from '@/config/markets';
import {
  MoneyDecimal,
  ZERO_MONEY,
  buildFinancialChartSeries,
  getAssetMarketIndicators,
  getMaxAffordableCryptoQuantity,
  getObservableMarketNews,
  gteMoney,
  quoteCryptoBuy,
  quoteCryptoSell,
  subMoney,
  toDecimal,
  toMoneyString,
  trimCryptoQuantityString,
  type MoneyString,
} from '@/engine';
import { useFinancialMarketUiStore } from '@/stores/useFinancialMarketUiStore';
import { useGameStore } from '@/stores/useGameStore';
import { borderWidths, colors, fontFamilies, opacities, radii, spacing, typography } from '@/theme';
import { formatAssetPrice, formatMoney, formatPercent } from '@/utils/format';
import { useSafeTopInset } from '@/utils/safeArea';

import { AssetTradeView, type QuickPresetChip } from './AssetTradeView';
import { FinancialChart } from './components/FinancialChart';
import { MarketNewsList } from './components/MarketNewsList';
import { WatchlistButton } from './components/WatchlistButton';
import { formatCryptoDisplayQuantity, getHoldingDeltaInfo } from './marketFormatters';

type CryptoTradeMode = 'overview' | 'buy' | 'sell';

interface ReceiptState {
  readonly isBuy: boolean;
  readonly quantity: string;
  readonly settledAmount: MoneyString;
  readonly fee: MoneyString;
  readonly realizedProfit?: MoneyString;
}

function sanitizeDecimalInput(raw: string): string {
  const normalized = raw.replace(',', '.').replace(/[^0-9.]/g, '');
  const parts = normalized.split('.');
  if (parts.length <= 1) return normalized;
  const [head, ...rest] = parts;
  return `${head}.${rest.join('').slice(0, 8)}`;
}

function formatHonestCoverage(minutes: number): string {
  if (minutes >= 120) return `${Math.floor(minutes / 60)}h`;
  return `${Math.max(1, Math.round(minutes))}m`;
}

export function CryptoDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const safeTop = useSafeTopInset();

  const [tradeMode, setTradeMode] = useState<CryptoTradeMode>('overview');
  const [quantityText, setQuantityText] = useState<string>('1');
  const [initialQuotedPrice, setInitialQuotedPrice] = useState<MoneyString | undefined>(undefined);
  const [receipt, setReceipt] = useState<ReceiptState | null>(null);

  const preferredChartMode = useFinancialMarketUiStore((s) => s.preferredChartMode);
  const preferredChartRange = useFinancialMarketUiStore((s) => s.preferredChartRange);
  const chartSettingsOpen = useFinancialMarketUiStore((s) => s.chartSettingsOpen);
  const advancedDetailsExpanded = useFinancialMarketUiStore((s) => s.advancedDetailsExpanded);
  const setPreferredChartMode = useFinancialMarketUiStore((s) => s.setPreferredChartMode);
  const setPreferredChartRange = useFinancialMarketUiStore((s) => s.setPreferredChartRange);
  const setChartSettingsOpen = useFinancialMarketUiStore((s) => s.setChartSettingsOpen);
  const setAdvancedDetailsExpanded = useFinancialMarketUiStore((s) => s.setAdvancedDetailsExpanded);

  const gameState = useGameStore((s) => s.gameState);
  const executeCryptoBuyQuantity = useGameStore((s) => s.executeCryptoBuyQuantity);
  const executeCryptoSellQuantity = useGameStore((s) => s.executeCryptoSellQuantity);
  const executeCryptoSellFraction = useGameStore((s) => s.executeCryptoSellFraction);
  const toggleWatchlistAsset = useGameStore((s) => s.toggleWatchlistAsset);

  const spec = id ? findCryptoSpec(id) : undefined;
  const priceState = id ? gameState.market.crypto[id] : undefined;
  const holding = id ? gameState.cryptoHoldings.find((h) => h.cryptoId === id) : undefined;
  const balance = gameState.profile.balance;
  const lastUpdatedAtMs = gameState.market.lastUpdatedAtMs;
  const isWatchlisted = id ? (gameState.market.watchlist ?? []).includes(id) : false;

  const series = useMemo(
    () =>
      priceState
        ? buildFinancialChartSeries(priceState, lastUpdatedAtMs, preferredChartRange)
        : null,
    [lastUpdatedAtMs, preferredChartRange, priceState],
  );
  const indicators = useMemo(
    () => (id && advancedDetailsExpanded ? getAssetMarketIndicators(gameState, 'crypto', id) : null),
    [advancedDetailsExpanded, gameState, id],
  );
  const assetNews = useMemo(
    () => (id && advancedDetailsExpanded ? getObservableMarketNews(gameState, { assetId: id, limit: 4 }) : []),
    [advancedDetailsExpanded, gameState, id],
  );

  if (!spec || !priceState) {
    return (
      <ScreenContainer>
        <PageHeader title={t('investing.cryptoExchange')} />
        <Text style={styles.notFound}>{t('common.empty')}</Text>
      </ScreenContainer>
    );
  }

  const heldDec = holding ? toDecimal(holding.quantity) : toDecimal(0);
  const hasHolding = heldDec.greaterThan(0);
  const heldTrimmed = hasHolding ? trimCryptoQuantityString(heldDec) : '0';
  const heldDisplay =
    holding && hasHolding ? formatCryptoDisplayQuantity(holding.quantity, i18n.language) : '0';
  const avgBuyPrice =
    holding && hasHolding
      ? toMoneyString(toDecimal(holding.totalCostBasis).dividedBy(heldDec), 6).replace(
          /(\.\d{2,}?)0+$/,
          '$1',
        )
      : null;

  if (tradeMode === 'buy' || tradeMode === 'sell') {
    const isBuy = tradeMode === 'buy';
    const maxQtyStr = isBuy
      ? getMaxAffordableCryptoQuantity(balance, priceState.currentPrice)
      : heldTrimmed;

    const cleanInput = sanitizeDecimalInput(quantityText);
    let parsedQty = toDecimal(0);
    if (/^\d+(\.\d+)?$/.test(cleanInput)) {
      parsedQty = new MoneyDecimal(cleanInput).toDecimalPlaces(8, MoneyDecimal.ROUND_DOWN);
    }

    const qtyStrForQuote = parsedQty.greaterThan(0) ? trimCryptoQuantityString(parsedQty) : '0';
    const isFullExit = !isBuy && hasHolding && heldDec.minus(parsedQty).lessThan('0.00000001') && parsedQty.greaterThan(0);
    const effectiveSellQtyStr = isFullExit ? heldTrimmed : qtyStrForQuote;
    const buyQuote = quoteCryptoBuy(priceState.currentPrice, qtyStrForQuote);
    const sellQuote = quoteCryptoSell(priceState.currentPrice, effectiveSellQtyStr);
    const feePctText = formatPercent(Number(buyQuote.feeRate) * 100, i18n.language, { decimals: 2 }).replace(/%$/, '');
    const subtotalMoney = isBuy ? buyQuote.grossAmount : sellQuote.grossProceeds;
    const feeMoney = isBuy ? buyQuote.fee : sellQuote.fee;
    const summaryMoney = isBuy ? buyQuote.totalCost : sellQuote.netProceeds;

    const isPositiveQty = parsedQty.greaterThan(0) && (isFullExit || toDecimal(subtotalMoney).greaterThan(0));
    const hasBalanceOrHeld = isBuy
      ? gteMoney(balance, buyQuote.totalCost)
      : parsedQty.lessThanOrEqualTo(heldDec);
    const sellNetOk = isBuy || isFullExit || toDecimal(sellQuote.netProceeds).greaterThan(0);
    const canSubmit = isPositiveQty && hasBalanceOrHeld && sellNetOk;

    const remainingCashAfterBuy =
      isBuy && hasBalanceOrHeld ? subMoney(balance, buyQuote.totalCost) : null;
    const estSoldBasis =
      !isBuy && hasHolding && parsedQty.greaterThan(0)
        ? isFullExit
          ? holding!.totalCostBasis
          : toMoneyString(toDecimal(holding!.totalCostBasis).times(parsedQty.dividedBy(heldDec)))
        : ZERO_MONEY;
    const estRealizedPnl =
      !isBuy && parsedQty.greaterThan(0) ? subMoney(sellQuote.netProceeds, estSoldBasis) : null;
    const remainingQtyAfterSell =
      !isBuy && hasHolding && parsedQty.greaterThan(0) && parsedQty.lessThanOrEqualTo(heldDec)
        ? trimCryptoQuantityString(MoneyDecimal.max(toDecimal(0), heldDec.minus(parsedQty)))
        : null;

    const quickChips: QuickPresetChip[] = isBuy
      ? [0.25, 0.5, 0.75, 1].map((pct) => {
          const budget = toMoneyString(toDecimal(balance).times(pct));
          const q = getMaxAffordableCryptoQuantity(budget, priceState.currentPrice);
          return {
            key: `cb-${pct}`,
            label: pct === 1 ? t('investing.trade.max') : `${Math.round(pct * 100)}%`,
            disabled: toDecimal(q).lessThanOrEqualTo(0),
            onPress: () => setQuantityText(q),
          };
        })
      : [0.25, 0.5, 0.75, 1].map((pct) => {
          const qDec =
            pct === 1
              ? heldDec
              : heldDec.times(pct).toDecimalPlaces(8, MoneyDecimal.ROUND_DOWN);
          const qStr = trimCryptoQuantityString(qDec);
          return {
            key: `cs-${pct}`,
            label: pct === 1 ? t('investing.trade.max') : `${Math.round(pct * 100)}%`,
            disabled: qDec.lessThanOrEqualTo(0),
            onPress: () => setQuantityText(qStr),
          };
        });

    const handleSubmit = () => {
      if (!canSubmit) return;
      if (isBuy) {
        const res = executeCryptoBuyQuantity(spec.id, qtyStrForQuote);
        if (res.ok) {
          setReceipt({
            isBuy: true,
            quantity: res.quantity,
            settledAmount: res.settledAmount,
            fee: res.fee,
          });
          setQuantityText('1');
          setTradeMode('overview');
        }
      } else {
        const res = isFullExit
          ? executeCryptoSellFraction(spec.id, 1)
          : executeCryptoSellQuantity(spec.id, qtyStrForQuote);
        if (res.ok) {
          setReceipt({
            isBuy: false,
            quantity: res.quantity,
            settledAmount: res.settledAmount,
            fee: res.fee,
            realizedProfit: res.realizedProfit,
          });
          setQuantityText('1');
          setTradeMode('overview');
        }
      }
    };

    const hint =
      isBuy && parsedQty.greaterThan(0) && !hasBalanceOrHeld
        ? t('investing.trade.insufficientFunds')
        : !isBuy && parsedQty.greaterThan(0) && !isFullExit && !sellNetOk
          ? t('investing.trade.feeExceedsPartial')
          : !isBuy && parsedQty.greaterThan(heldDec)
            ? t('investing.trade.insufficientHoldings')
            : null;

    return (
      <AssetTradeView
        kind="crypto"
        assetId={spec.id}
        title={isBuy ? t('investing.trade.buyingCrypto') : t('investing.trade.sellingCrypto')}
        assetName={spec.name}
        assetSubtitle={hasHolding ? `${heldDisplay} ${spec.symbol}` : spec.symbol}
        fallbackColor={spec.accentColor}
        fallbackLabel={spec.symbol}
        balance={balance}
        balanceLabel={t('earnings.balanceLabel')}
        currentPrice={priceState.currentPrice}
        previousPrice={priceState.previousPrice}
        initialQuotedPrice={initialQuotedPrice}
        quantityLabel={t('investing.trade.quantity')}
        quantityText={quantityText}
        onChangeQuantityText={(next) => setQuantityText(sanitizeDecimalInput(next))}
        maxLabel={t('investing.trade.max')}
        onPressMax={() => setQuantityText(maxQtyStr)}
        quickChips={quickChips}
        availableLabel={t('investing.trade.coinsAvailable', {
          count: `${maxQtyStr} ${spec.symbol}`,
        })}
        subtotalLabel={t('investing.trade.subtotal')}
        subtotalMoney={subtotalMoney}
        feeLabel={t('investing.trade.fee', { pct: feePctText })}
        feeMoney={feeMoney}
        summaryLabel={isBuy ? t('investing.trade.totalCost') : t('investing.trade.youReceive')}
        summaryMoney={summaryMoney}
        secondaryInfoLabel={
          isBuy ? t('investing.trade.remainingCash') : t('investing.trade.estRealizedPnl')
        }
        secondaryInfoValue={
          isBuy
            ? remainingCashAfterBuy !== null
              ? formatMoney(remainingCashAfterBuy, i18n.language, { compact: false })
              : '—'
            : estRealizedPnl !== null
              ? formatMoney(estRealizedPnl, i18n.language, { compact: false, showSign: true })
              : '—'
        }
        secondaryInfoTone={
          !isBuy && estRealizedPnl !== null
            ? toDecimal(estRealizedPnl).isNegative()
              ? 'neg'
              : 'pos'
            : 'neutral'
        }
        tertiaryInfoLabel={!isBuy && remainingQtyAfterSell !== null ? t('investing.trade.remainingPosition') : undefined}
        tertiaryInfoValue={
          !isBuy && remainingQtyAfterSell !== null
            ? `${formatCryptoDisplayQuantity(remainingQtyAfterSell, i18n.language)} ${spec.symbol}`
            : undefined
        }
        ctaLabel={isBuy ? t('common.buy') : t('common.sell')}
        canSubmit={canSubmit}
        insufficientFundsHint={hint}
        onSubmit={handleSubmit}
        onBack={() => setTradeMode('overview')}
        allowDecimal
        language={i18n.language}
      />
    );
  }

  const positionValue =
    holding && hasHolding
      ? toMoneyString(heldDec.times(toDecimal(priceState.currentPrice)))
      : ZERO_MONEY;
  const deltaInfo = holding && hasHolding
    ? getHoldingDeltaInfo(positionValue, holding.totalCostBasis, i18n.language)
    : null;

  // Headline % matches selected chart timeframe honestly.
  const hasSeriesChange = series !== null && series.periodChangePct !== null;
  const headerChange = hasSeriesChange
    ? series.periodChangePct!
    : ((Number(priceState.currentPrice) - Number(priceState.previousPrice)) /
        Math.max(1e-8, Number(priceState.previousPrice))) *
      100;
  const headerPeriod = hasSeriesChange
    ? series.isPartialCoverage
      ? formatHonestCoverage(series.coverageMinutes)
      : preferredChartRange
    : '';
  const changeUp = headerChange >= 0;

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={[
        styles.content,
        { paddingTop: safeTop + spacing.sm, paddingBottom: insets.bottom + 84 },
      ]}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.topBar}>
        <Pressable
          onPress={() => router.back()}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel={t('common.back')}
          style={styles.iconBtn}
        >
          <ArrowLeft size={22} color={colors.textPrimary} />
        </Pressable>
        <WatchlistButton
          assetName={spec.name}
          isWatchlisted={isWatchlisted}
          onPress={() => toggleWatchlistAsset(spec.id)}
          size={20}
        />
      </View>

      <View style={styles.heroRow}>
        <BrandLogo
          id={spec.id}
          kind="crypto"
          size={48}
          fallbackColor={spec.accentColor}
          fallbackLabel={spec.symbol}
        />
        <View style={styles.heroMeta}>
          <Text style={styles.companyTitle} numberOfLines={1}>
            {spec.name}
          </Text>
          <Text style={styles.tickerSub}>{spec.symbol}</Text>
        </View>
      </View>

      <View style={styles.priceBlock}>
        <Text style={styles.heroPrice} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
          {formatAssetPrice(priceState.currentPrice, i18n.language)}
        </Text>
        <Text style={[styles.heroDelta, changeUp ? styles.pos : styles.neg]}>
          {changeUp ? '▲ +' : '▼ -'}
          {formatPercent(Math.abs(headerChange), i18n.language, { decimals: 2 })}{headerPeriod ? ` (${headerPeriod})` : ''}
        </Text>
      </View>

      {receipt ? (
        <View style={styles.receiptBanner}>
          <CheckCircle2 size={18} color={colors.successAccent} />
          <View style={styles.receiptMeta}>
            <Text style={styles.receiptTitle}>
              {receipt.isBuy
                ? t('investing.trade.receiptBought', { qty: receipt.quantity, symbol: spec.symbol })
                : t('investing.trade.receiptSold', { qty: receipt.quantity, symbol: spec.symbol })}
            </Text>
            <Text style={styles.receiptSub}>
              {receipt.isBuy ? t('investing.trade.totalCost') : t('investing.trade.youReceive')}{' '}
              {formatMoney(receipt.settledAmount, i18n.language, { compact: false })} ·{' '}
              {t('investing.trade.feeShort')} {formatMoney(receipt.fee, i18n.language, { compact: false })}
              {receipt.realizedProfit !== undefined
                ? ` · ${t('investing.trade.pnlShort')} ${formatMoney(receipt.realizedProfit, i18n.language, { compact: false, showSign: true })}`
                : ''}
            </Text>
          </View>
          <Pressable onPress={() => setReceipt(null)} hitSlop={8}>
            <X size={16} color={colors.textMuted} />
          </Pressable>
        </View>
      ) : null}

      <View style={styles.chartCard}>
        <FinancialChart
          priceState={priceState}
          lastUpdatedAtMs={lastUpdatedAtMs}
          timeframe={preferredChartRange}
          onChangeTimeframe={setPreferredChartRange}
          mode={preferredChartMode}
          onChangeMode={setPreferredChartMode}
          settingsOpen={chartSettingsOpen}
          onToggleSettings={() => setChartSettingsOpen(!chartSettingsOpen)}
          averageBuyPrice={avgBuyPrice}
          locale={i18n.language}
        />
      </View>

      {holding && deltaInfo && hasHolding ? (
        <View style={styles.positionCard}>
          <View style={styles.positionCol}>
            <Text style={styles.positionLabel}>{t('investing.stats.currentValue')}</Text>
            <Text style={styles.positionValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.72}>
              {formatMoney(positionValue, i18n.language, { compact: false })}
            </Text>
          </View>
          <View style={styles.positionColRight}>
            <Text style={styles.positionLabel}>{t('investing.dashboard.yourProfitLoss')}</Text>
            <Text
              style={[styles.positionDelta, deltaInfo.isUp ? styles.pos : styles.neg]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.72}
            >
              {deltaInfo.signChar}
              {formatMoney(deltaInfo.absDeltaMoney, i18n.language, { compact: false })} (
              {deltaInfo.pctText})
            </Text>
            <Text style={styles.qtySubText}>
              {heldDisplay} {spec.symbol}
            </Text>
          </View>
        </View>
      ) : null}

      {hasHolding ? (
        <View style={styles.splitBtnRow}>
          <Pressable
            onPress={() => {
              setReceipt(null);
              setInitialQuotedPrice(priceState.currentPrice);
              setQuantityText(heldTrimmed);
              setTradeMode('sell');
            }}
            style={({ pressed }) => [styles.softSplitBtn, pressed && styles.pressed]}
          >
            <Text style={styles.softSplitBtnText}>{t('common.sell')}</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              setReceipt(null);
              setInitialQuotedPrice(priceState.currentPrice);
              setQuantityText('1');
              setTradeMode('buy');
            }}
            style={({ pressed }) => [styles.primarySplitBtn, pressed && styles.pressed]}
          >
            <Text style={styles.primaryBtnText}>{t('investing.trade.buyMore')}</Text>
          </Pressable>
        </View>
      ) : (
        <Pressable
          onPress={() => {
            setReceipt(null);
            setInitialQuotedPrice(priceState.currentPrice);
            const affordable = getMaxAffordableCryptoQuantity(balance, priceState.currentPrice);
            setQuantityText(toDecimal(affordable).greaterThan(1) ? '1' : affordable);
            setTradeMode('buy');
          }}
          style={({ pressed }) => [styles.primaryFullBtn, pressed && styles.pressed]}
        >
          <Text style={styles.primaryBtnText}>{t('common.buy')}</Text>
        </Pressable>
      )}

      <Pressable
        onPress={() => setAdvancedDetailsExpanded(!advancedDetailsExpanded)}
        accessibilityRole="button"
        accessibilityState={{ expanded: advancedDetailsExpanded }}
        style={({ pressed }) => [styles.accordionHeader, pressed && styles.pressed]}
      >
        <Text style={styles.accordionTitle}>{t('investing.dashboard.advancedDetails')}</Text>
        {advancedDetailsExpanded ? (
          <ChevronUp size={18} color={colors.textSecondary} />
        ) : (
          <ChevronDown size={18} color={colors.textSecondary} />
        )}
      </Pressable>

      {advancedDetailsExpanded ? (
        <View style={styles.advancedBody}>
          {holding && hasHolding ? (
            <View style={styles.card}>
              <Text style={styles.cardHeading}>{t('investing.stats.positionTitle')}</Text>
              <View style={styles.grid}>
                <StatCell
                  label={t('investing.cryptoDetail.heldQty')}
                  value={`${heldDisplay} ${spec.symbol}`}
                />
                <StatCell
                  label={t('investing.stockDetail.avgPrice')}
                  value={avgBuyPrice ? formatAssetPrice(avgBuyPrice, i18n.language) : '—'}
                />
                <StatCell
                  label={t('investing.portfolio.acquisitionCost')}
                  value={formatMoney(holding.totalCostBasis, i18n.language, { compact: false })}
                />
              </View>
            </View>
          ) : null}

          <View style={styles.card}>
            <Text style={styles.cardHeading}>{t('investing.stats.marketTitle')}</Text>
            <View style={styles.grid}>
              <StatCell
                label={t('investing.stats.high')}
                value={indicators?.recentHigh ? formatAssetPrice(indicators.recentHigh, i18n.language) : '—'}
              />
              <StatCell
                label={t('investing.stats.low')}
                value={indicators?.recentLow ? formatAssetPrice(indicators.recentLow, i18n.language) : '—'}
              />
              <StatCell
                label={t('investing.stats.fromHigh')}
                value={
                  indicators?.drawdownFromHighPct !== null && indicators?.drawdownFromHighPct !== undefined
                    ? formatPercent(indicators.drawdownFromHighPct, i18n.language, { decimals: 2 })
                    : '—'
                }
              />
              <StatCell
                label={t('investing.stats.fromLow')}
                value={
                  indicators?.reboundFromLowPct !== null && indicators?.reboundFromLowPct !== undefined
                    ? formatPercent(indicators.reboundFromLowPct, i18n.language, { decimals: 2, showSign: true })
                    : '—'
                }
              />
              <StatCell
                label={t('investing.stats.volatility')}
                value={
                  indicators?.observedVolatilityPct !== null && indicators?.observedVolatilityPct !== undefined
                    ? formatPercent(indicators.observedVolatilityPct, i18n.language, { decimals: 2 })
                    : '—'
                }
              />
              <StatCell
                label={t('investing.stats.sideFee')}
                value={formatPercent(Number(indicators?.sideFeeRate ?? '0') * 100, i18n.language, { decimals: 2 })}
              />
            </View>
            <Text style={styles.cryptoPrecisionNote}>{t('investing.stats.cryptoPrecisionNote')}</Text>
          </View>

          <View style={styles.sectionBlock}>
            <View style={styles.newsHeader}>
              <Newspaper size={15} color={colors.textSecondary} />
              <Text style={styles.cardHeading}>{t('investing.news.assetTitle')}</Text>
            </View>
            <MarketNewsList items={assetNews} emptyText={t('investing.news.assetEmpty')} />
          </View>

          <View style={styles.riskNoteRow}>
            <Info size={14} color={colors.textMuted} />
            <Text style={styles.riskNoteText}>{t('investing.guide.riskNote')}</Text>
          </View>
        </View>
      ) : null}
    </ScrollView>
  );
}

function StatCell({
  label,
  value,
}: {
  readonly label: string;
  readonly value: string;
}) {
  return (
    <View style={styles.statCell}>
      <Text style={styles.statLabel} numberOfLines={1}>
        {label}
      </Text>
      <Text
        style={styles.statValue}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.72}
      >
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: spacing.lg, gap: spacing.md },
  notFound: { ...typography.body, color: colors.textSecondary, textAlign: 'center', marginTop: spacing.xl },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  iconBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  heroMeta: { flex: 1, minWidth: 0, gap: 2 },
  companyTitle: { ...typography.h2, color: colors.textPrimary },
  tickerSub: { ...typography.caption, color: colors.textMuted },
  priceBlock: { gap: 2 },
  heroPrice: {
    ...typography.display,
    fontSize: 30,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  heroDelta: { ...typography.secondary, fontFamily: fontFamilies.bold, fontVariant: ['tabular-nums'] },
  receiptBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.successSubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.successBorder,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
  },
  receiptMeta: { flex: 1, minWidth: 0, gap: 2 },
  receiptTitle: { ...typography.secondary, fontFamily: fontFamilies.bold, color: colors.textPrimary },
  receiptSub: { ...typography.micro, color: colors.textSecondary, fontVariant: ['tabular-nums'] },
  chartCard: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderSubtle,
    borderRadius: radii.xl,
    padding: spacing.md,
  },
  positionCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderSubtle,
    borderRadius: radii.lg,
    padding: spacing.md,
    gap: spacing.md,
  },
  positionCol: { flex: 1, minWidth: 0, gap: 2 },
  positionColRight: { flex: 1, minWidth: 0, alignItems: 'flex-end', gap: 2 },
  positionLabel: { ...typography.micro, color: colors.textMuted },
  positionValue: { ...typography.h3, color: colors.textPrimary, fontVariant: ['tabular-nums'] },
  positionDelta: { ...typography.caption, fontFamily: fontFamilies.bold, fontVariant: ['tabular-nums'] },
  qtySubText: { ...typography.micro, color: colors.textMuted, fontVariant: ['tabular-nums'] },
  primaryFullBtn: {
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    paddingVertical: 14,
    alignItems: 'center',
  },
  splitBtnRow: { flexDirection: 'row', alignItems: 'stretch', gap: spacing.sm },
  primarySplitBtn: {
    flex: 1,
    minHeight: 46,
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    paddingVertical: 13,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  softSplitBtn: {
    flex: 1,
    minHeight: 46,
    backgroundColor: colors.surfaceElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderStrong,
    borderRadius: radii.md,
    paddingVertical: 13,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: { ...typography.bodyMedium, fontFamily: fontFamilies.bold, color: colors.textOnPrimary, textAlign: 'center' },
  softSplitBtnText: { ...typography.bodyMedium, fontFamily: fontFamilies.bold, color: colors.textPrimary, textAlign: 'center' },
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
  card: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderSubtle,
    borderRadius: radii.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  cardHeading: { ...typography.secondary, fontFamily: fontFamilies.bold, color: colors.textPrimary },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  statCell: { flexBasis: '47%', flexGrow: 1, minWidth: 130, gap: 2 },
  statLabel: { ...typography.micro, color: colors.textMuted },
  statValue: { ...typography.secondary, fontFamily: fontFamilies.semibold, color: colors.textPrimary, fontVariant: ['tabular-nums'] },
  cryptoPrecisionNote: { ...typography.micro, color: colors.textMuted, lineHeight: 15 },
  sectionBlock: { gap: spacing.sm },
  newsHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  riskNoteRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, paddingVertical: spacing.xs },
  riskNoteText: { ...typography.micro, color: colors.textMuted, flex: 1, lineHeight: 16 },
  pos: { color: colors.successAccent },
  neg: { color: colors.dangerAccent },
  pressed: { opacity: opacities.pressed },
});
