import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeft } from '@/components/icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BrandLogo } from '@/components/BrandLogo';
import { DetailedPriceChart } from '@/components/DetailedPriceChart';
import { PageHeader } from '@/components/PageHeader';
import { ScreenContainer } from '@/components/ScreenContainer';
import { findStockSpec } from '@/config/markets';
import {
  ZERO_MONEY,
  getMaxAffordableStockShares,
  gteMoney,
  quoteStockBuy,
  quoteStockSell,
  toDecimal,
  toMoneyString,
} from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { borderWidths, colors, fontFamilies, radii, spacing, typography } from '@/theme';
import { formatAssetPrice, formatMoney } from '@/utils/format';
import { useSafeTopInset } from '@/utils/safeArea';

import { AssetTradeView } from './AssetTradeView';
import { formatIntegerCount, getHoldingDeltaInfo } from './marketFormatters';

type TradeMode = 'overview' | 'buy' | 'sell';

export function StockDetailScreen() {
  const { id, mode: initialModeParam } = useLocalSearchParams<{ id: string; mode?: string }>();
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const safeTop = useSafeTopInset();

  const [tradeMode, setTradeMode] = useState<TradeMode>(
    initialModeParam === 'buy' ? 'buy' : 'overview',
  );
  const [quantityText, setQuantityText] = useState<string>('1');

  const priceState = useGameStore((s) => (id ? s.gameState.market.stocks[id] : undefined));
  const lastUpdatedAtMs = useGameStore((s) => s.gameState.market.lastUpdatedAtMs);
  const holding = useGameStore((s) =>
    id ? s.gameState.stockHoldings.find((h) => h.stockId === id) : undefined,
  );
  const balance = useGameStore((s) =>
    tradeMode === 'overview' ? ZERO_MONEY : s.gameState.profile.balance,
  );
  const buyStockShares = useGameStore((s) => s.buyStockShares);
  const sellStockShares = useGameStore((s) => s.sellStockShares);

  const spec = id ? findStockSpec(id) : undefined;

  if (!spec || !priceState) {
    return (
      <ScreenContainer>
        <PageHeader title={t('investing.stockMarket')} />
        <Text style={styles.notFound}>{t('common.empty')}</Text>
      </ScreenContainer>
    );
  }

  const ownedShares = holding?.shares ?? 0;
  const remainingCatalogShares = Math.max(0, spec.totalShares - ownedShares);
  const parsedShares = Number.parseInt(quantityText.replace(/[^0-9]/g, ''), 10);
  const safeShares = Number.isFinite(parsedShares) && parsedShares > 0 ? parsedShares : 0;

  if (tradeMode === 'buy' || tradeMode === 'sell') {
    const isBuy = tradeMode === 'buy';
    const maxBuyShares = getMaxAffordableStockShares(
      balance,
      priceState.currentPrice,
      remainingCatalogShares,
    );
    const maxQty = isBuy ? maxBuyShares : ownedShares;
    const buyQuote = quoteStockBuy(priceState.currentPrice, safeShares);
    const sellQuote = quoteStockSell(priceState.currentPrice, safeShares);
    const feePctText = (Number(buyQuote.feeRate) * 100).toFixed(2);
    const subtotalMoney = isBuy ? buyQuote.grossAmount : sellQuote.grossProceeds;
    const feeMoney = isBuy ? buyQuote.fee : sellQuote.fee;
    const summaryMoney = isBuy ? buyQuote.totalCost : sellQuote.netProceeds;

    const hasValidRange = isBuy
      ? safeShares > 0 && safeShares <= remainingCatalogShares
      : safeShares > 0 && safeShares <= ownedShares;
    const hasFunds = !isBuy || gteMoney(balance, buyQuote.totalCost);
    const canSubmit = hasValidRange && hasFunds;

    const handleSubmit = () => {
      if (!canSubmit) return;
      const ok = isBuy ? buyStockShares(spec.id, safeShares) : sellStockShares(spec.id, safeShares);
      if (ok) {
        setQuantityText('1');
        setTradeMode('overview');
      }
    };

    return (
      <AssetTradeView
        kind="stock"
        assetId={spec.id}
        title={isBuy ? t('investing.trade.buyingStocks') : t('investing.trade.sellingStocks')}
        assetName={spec.name}
        assetSubtitle={
          ownedShares > 0
            ? t('investing.stockDetail.sharesCount', {
                count: ownedShares,
                formattedCount: formatIntegerCount(ownedShares, i18n.language),
              })
            : t('investing.available')
        }
        fallbackColor={spec.accentColor}
        fallbackLabel={spec.ticker}
        balance={balance}
        balanceLabel={t('earnings.balanceLabel')}
        currentPrice={priceState.currentPrice}
        previousPrice={priceState.previousPrice}
        quantityLabel={t('investing.trade.quantity')}
        quantityText={quantityText}
        onChangeQuantityText={(next) => setQuantityText(next.replace(/[^0-9]/g, ''))}
        maxLabel={t('investing.trade.max')}
        onPressMax={() => setQuantityText(String(Math.max(0, maxQty)))}
        availableLabel={t('investing.trade.pcsAvailable', {
          count: isBuy ? remainingCatalogShares : ownedShares,
          formattedCount: formatIntegerCount(
            isBuy ? remainingCatalogShares : ownedShares,
            i18n.language,
          ),
        })}
        subtotalLabel={t('investing.trade.subtotal')}
        subtotalMoney={subtotalMoney}
        feeLabel={t('investing.trade.fee', { pct: feePctText })}
        feeMoney={feeMoney}
        summaryLabel={isBuy ? t('investing.trade.totalCost') : t('investing.trade.netProceeds')}
        summaryMoney={summaryMoney}
        ctaLabel={isBuy ? t('common.buy') : t('common.sell')}
        canSubmit={canSubmit}
        insufficientFundsHint={
          isBuy && safeShares > 0 && !hasFunds ? t('investing.trade.insufficientFunds') : null
        }
        onSubmit={handleSubmit}
        onBack={() => setTradeMode('overview')}
        allowDecimal={false}
        language={i18n.language}
      />
    );
  }

  const positionValue = holding
    ? toMoneyString(toDecimal(priceState.currentPrice).times(holding.shares))
    : ZERO_MONEY;
  const costBasis = holding
    ? (holding.totalCostBasis ?? toMoneyString(toDecimal(holding.averageBuyPrice).times(holding.shares)))
    : ZERO_MONEY;
  const positionDelta = holding ? getHoldingDeltaInfo(positionValue, costBasis) : null;
  const ownershipPct = ((ownedShares / spec.totalShares) * 100).toFixed(4);

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={[
        styles.content,
        { paddingTop: safeTop + spacing.sm, paddingBottom: insets.bottom + spacing.xl },
      ]}
      showsVerticalScrollIndicator={false}
    >
      <Pressable onPress={() => router.back()} hitSlop={12} style={styles.backBtn}>
        <ArrowLeft size={24} color={colors.textPrimary} />
      </Pressable>

      <View style={styles.heroCenter}>
        <BrandLogo
          id={spec.id}
          kind="stock"
          size={76}
          fallbackColor={spec.accentColor}
          fallbackLabel={spec.ticker}
        />
        <Text style={styles.companyTitle} numberOfLines={2}>
          {spec.name}
        </Text>

        {holding && positionDelta ? (
          <View style={styles.holdingPill}>
            <Text
              style={styles.holdingPillMain}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.72}
            >
              {t('investing.stockDetail.sharesCount', {
                count: holding.shares,
                formattedCount: formatIntegerCount(holding.shares, i18n.language),
              })}{' '}
              • {formatMoney(positionValue, i18n.language, { compact: false })}
            </Text>
            <Text
              style={[
                styles.holdingPillDelta,
                { color: positionDelta.isUp ? colors.successAccent : colors.dangerAccent },
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
            >
              {positionDelta.arrowChar}{' '}
              {formatMoney(positionDelta.absDeltaMoney, i18n.language, { compact: false })} (
              {positionDelta.pctText})
            </Text>
          </View>
        ) : null}
      </View>

      <View style={styles.chartWrap}>
        <DetailedPriceChart
          history={priceState.history}
          lastUpdatedAtMs={lastUpdatedAtMs}
          locale={i18n.language}
        />
      </View>

      {ownedShares > 0 ? (
        <View style={styles.splitBtnRow}>
          <Pressable
            onPress={() => {
              setQuantityText(String(ownedShares));
              setTradeMode('sell');
            }}
            style={({ pressed }) => [styles.primarySplitBtn, pressed && styles.pressed]}
          >
            <Text
              style={styles.primaryBtnText}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
            >
              {t('common.sell')}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => {
              setQuantityText('1');
              setTradeMode('buy');
            }}
            style={({ pressed }) => [styles.softSplitBtn, pressed && styles.pressed]}
          >
            <Text
              style={styles.softSplitBtnText}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
            >
              {t('investing.trade.buyMore')}
            </Text>
          </Pressable>
        </View>
      ) : (
        <Pressable
          onPress={() => {
            setQuantityText('1');
            setTradeMode('buy');
          }}
          style={({ pressed }) => [styles.primaryFullBtn, pressed && styles.pressed]}
        >
          <Text
            style={styles.primaryBtnText}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.78}
          >
            {t('investing.stockDetail.buyShares')}
          </Text>
        </Pressable>
      )}

      <Text style={styles.detailsHeading}>{t('investing.trade.details')}</Text>

      <View style={styles.detailsList}>
        <View style={styles.detailBlock}>
          <Text style={styles.detailLabel}>{t('investing.stockDetail.sharePrice')}</Text>
          <Text
            style={styles.detailBigValue}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.72}
          >
            {formatAssetPrice(priceState.currentPrice, i18n.language)}
          </Text>
        </View>

        <View style={styles.detailRow}>
          <Text style={styles.detailLabel}>{t('investing.stockDetail.dividendYield')}</Text>
          <Text style={styles.detailVal}>
            {(spec.dividendHourlyRate * 100).toFixed(2)}% {t('common.perHour')}
          </Text>
        </View>

        <View style={styles.detailRow}>
          <Text style={styles.detailLabel}>{t('investing.stockDetail.availableShares')}</Text>
          <Text style={styles.detailVal}>
            {formatIntegerCount(remainingCatalogShares, i18n.language)}
          </Text>
        </View>

        {holding ? (
          <>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>{t('investing.stockDetail.avgPrice')}</Text>
              <Text style={styles.detailVal}>
                {formatAssetPrice(holding.averageBuyPrice, i18n.language)}
              </Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>{t('investing.stockDetail.ownership')}</Text>
              <Text style={styles.detailVal}>{ownershipPct}%</Text>
            </View>
          </>
        ) : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    paddingHorizontal: spacing.lg,
  },
  backBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notFound: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: spacing.xl,
  },
  heroCenter: {
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.xs,
    marginBottom: spacing.md,
  },
  companyTitle: {
    ...typography.h1,
    fontSize: 26,
    color: colors.textPrimary,
  },
  holdingPill: {
    maxWidth: '100%',
    backgroundColor: colors.surfaceElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    alignItems: 'center',
    gap: 2,
    marginTop: spacing.xs,
  },
  holdingPillMain: {
    ...typography.body,
    fontFamily: fontFamilies.bold,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  holdingPillDelta: {
    ...typography.caption,
    fontFamily: fontFamilies.semibold,
    fontVariant: ['tabular-nums'],
  },
  chartWrap: {
    marginTop: spacing.xs,
    marginBottom: spacing.lg,
  },
  primaryFullBtn: {
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    paddingVertical: 15,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.xs,
  },
  splitBtnRow: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.xs,
  },
  primarySplitBtn: {
    flex: 1,
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    paddingVertical: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  softSplitBtn: {
    flex: 1,
    backgroundColor: colors.surfaceInteractive,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingVertical: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    color: colors.textOnPrimary,
    fontFamily: fontFamilies.semibold,
    fontSize: 16,
  },
  softSplitBtnText: {
    color: colors.primaryAccent,
    fontFamily: fontFamilies.semibold,
    fontSize: 16,
  },
  detailsHeading: {
    ...typography.h2,
    fontSize: 22,
    color: colors.textPrimary,
    marginTop: spacing.xl,
    marginBottom: spacing.md,
  },
  detailsList: {
    gap: spacing.md,
  },
  detailBlock: {
    gap: 4,
    paddingBottom: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingVertical: 4,
  },
  detailLabel: {
    ...typography.body,
    color: colors.textSecondary,
    fontSize: 15,
    flexShrink: 1,
  },
  detailBigValue: {
    ...typography.h1,
    fontSize: 22,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  detailVal: {
    ...typography.body,
    fontFamily: fontFamilies.bold,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
    maxWidth: '58%',
    textAlign: 'right',
  },
  pressed: {
    opacity: 0.85,
  },
});
