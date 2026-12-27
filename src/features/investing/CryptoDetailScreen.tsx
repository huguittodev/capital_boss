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
import { findCryptoSpec } from '@/config/markets';
import {
  MoneyDecimal,
  ZERO_MONEY,
  getMaxAffordableCryptoQuantity,
  gteMoney,
  quoteCryptoBuy,
  quoteCryptoSell,
  toDecimal,
  toMoneyString,
  trimCryptoQuantityString,
} from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { borderWidths, colors, fontFamilies, radii, spacing, typography } from '@/theme';
import { formatAssetPrice, formatMoney } from '@/utils/format';
import { useSafeTopInset } from '@/utils/safeArea';

import { AssetTradeView } from './AssetTradeView';
import { formatCryptoDisplayQuantity, getHoldingDeltaInfo } from './marketFormatters';

type CryptoTradeMode = 'overview' | 'buy' | 'sell';

function sanitizeDecimalInput(raw: string): string {
  const normalized = raw.replace(',', '.').replace(/[^0-9.]/g, '');
  const parts = normalized.split('.');
  if (parts.length <= 1) {
    return normalized;
  }
  const [head, ...rest] = parts;
  return `${head}.${rest.join('').slice(0, 8)}`;
}

export function CryptoDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const safeTop = useSafeTopInset();

  const [tradeMode, setTradeMode] = useState<CryptoTradeMode>('overview');
  const [quantityText, setQuantityText] = useState<string>('1');

  const priceState = useGameStore((s) => (id ? s.gameState.market.crypto[id] : undefined));
  const lastUpdatedAtMs = useGameStore((s) => s.gameState.market.lastUpdatedAtMs);
  const holding = useGameStore((s) =>
    id ? s.gameState.cryptoHoldings.find((h) => h.cryptoId === id) : undefined,
  );
  const balance = useGameStore((s) =>
    tradeMode === 'overview' ? ZERO_MONEY : s.gameState.profile.balance,
  );
  const buyCryptoQuantity = useGameStore((s) => s.buyCryptoQuantity);
  const sellCryptoQuantity = useGameStore((s) => s.sellCryptoQuantity);

  const spec = id ? findCryptoSpec(id) : undefined;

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
    const buyQuote = quoteCryptoBuy(priceState.currentPrice, qtyStrForQuote);
    const sellQuote = quoteCryptoSell(priceState.currentPrice, qtyStrForQuote);
    const feePctText = (Number(buyQuote.feeRate) * 100).toFixed(2);
    const subtotalMoney = isBuy ? buyQuote.grossAmount : sellQuote.grossProceeds;
    const feeMoney = isBuy ? buyQuote.fee : sellQuote.fee;
    const summaryMoney = isBuy ? buyQuote.totalCost : sellQuote.netProceeds;

    const isPositiveQty = parsedQty.greaterThan(0) && toDecimal(subtotalMoney).greaterThan(0);
    const hasBalanceOrHeld = isBuy
      ? gteMoney(balance, buyQuote.totalCost)
      : parsedQty.lessThanOrEqualTo(heldDec);
    const canSubmit = isPositiveQty && hasBalanceOrHeld;

    const handleSubmit = () => {
      if (!canSubmit) return;
      const qtyStr = trimCryptoQuantityString(parsedQty);
      const ok = isBuy ? buyCryptoQuantity(spec.id, qtyStr) : sellCryptoQuantity(spec.id, qtyStr);
      if (ok) {
        setQuantityText('1');
        setTradeMode('overview');
      }
    };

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
        quantityLabel={t('investing.trade.quantity')}
        quantityText={quantityText}
        onChangeQuantityText={(next) => setQuantityText(sanitizeDecimalInput(next))}
        maxLabel={t('investing.trade.max')}
        onPressMax={() => setQuantityText(maxQtyStr)}
        availableLabel={t('investing.trade.coinsAvailable', {
          count: `${maxQtyStr} ${spec.symbol}`,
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
          isBuy && parsedQty.greaterThan(0) && !hasBalanceOrHeld
            ? t('investing.trade.insufficientFunds')
            : null
        }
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
    ? getHoldingDeltaInfo(positionValue, holding.totalCostBasis)
    : null;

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
          kind="crypto"
          size={68}
          fallbackColor={spec.accentColor}
          fallbackLabel={spec.symbol}
        />

        {hasHolding && deltaInfo ? (
          <>
            <Text style={styles.heroQtyTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
              {heldDisplay} {spec.symbol}
            </Text>
            <View style={styles.holdingPill}>
              <Text
                style={styles.holdingPillValue}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.72}
              >
                {formatMoney(positionValue, i18n.language, { compact: false })}
              </Text>
              <Text
                style={[
                  styles.holdingPillDelta,
                  { color: deltaInfo.isUp ? colors.successAccent : colors.dangerAccent },
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                {deltaInfo.arrowChar}{' '}
                {formatMoney(deltaInfo.absDeltaMoney, i18n.language, { compact: false })} (
                {deltaInfo.pctText})
              </Text>
            </View>
          </>
        ) : (
          <Text style={styles.heroQtyTitle} numberOfLines={2}>
            {spec.name}
          </Text>
        )}
      </View>

      <View style={styles.chartWrap}>
        <DetailedPriceChart
          history={priceState.history}
          lastUpdatedAtMs={lastUpdatedAtMs}
          locale={i18n.language}
        />
      </View>

      {hasHolding ? (
        <View style={styles.splitBtnRow}>
          <Pressable
            onPress={() => {
              setQuantityText(heldTrimmed);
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
            const currentBalance = useGameStore.getState().gameState.profile.balance;
            const affordable = getMaxAffordableCryptoQuantity(
              currentBalance,
              priceState.currentPrice,
            );
            setQuantityText(toDecimal(affordable).greaterThan(1) ? '1' : affordable);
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
            {t('investing.cryptoDetail.buy')}
          </Text>
        </Pressable>
      )}

      <Text style={styles.detailsHeading}>{t('investing.trade.details')}</Text>

      <View style={styles.detailsList}>
        <View style={styles.detailBlock}>
          <Text style={styles.detailLabel}>{t('investing.cryptoDetail.currentPrice')}</Text>
          <Text
            style={styles.detailBigValue}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.72}
          >
            {formatAssetPrice(priceState.currentPrice, i18n.language)}
          </Text>
        </View>

        {hasHolding ? (
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>{t('investing.cryptoDetail.heldQty')}</Text>
            <Text style={styles.detailVal}>
              {heldDisplay} {spec.symbol}
            </Text>
          </View>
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
  heroQtyTitle: {
    ...typography.h1,
    fontSize: 28,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  holdingPill: {
    maxWidth: '100%',
    backgroundColor: colors.surfaceElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.sm,
    alignItems: 'center',
    gap: 4,
    marginTop: spacing.xs,
  },
  holdingPillValue: {
    ...typography.h2,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  holdingPillDelta: {
    ...typography.body,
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
