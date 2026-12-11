import { useLocalSearchParams, useRouter } from 'expo-router';
import { memo, useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { BrandLogo } from '@/components/BrandLogo';
import { PageHeader } from '@/components/PageHeader';
import { ScreenContainer } from '@/components/ScreenContainer';
import { STOCK_CATALOG, type StockSpec } from '@/config/markets';
import { toDecimal, type MoneyString } from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { borderWidths, colors, fontFamilies, radii, spacing, typography } from '@/theme';
import { formatMoney } from '@/utils/format';

import { formatIntegerCount, getPriceDeltaInfo } from './marketFormatters';

interface StockRowProps {
  readonly spec: StockSpec;
  readonly currentPrice: MoneyString;
  readonly previousPrice: MoneyString;
  readonly ownedShares: number;
  readonly language: string;
  readonly availableLabel: string;
  readonly sharesLabel: string;
  readonly onPress: (stockId: string) => void;
}

const StockRow = memo(function StockRow({
  spec,
  currentPrice,
  previousPrice,
  ownedShares,
  language,
  availableLabel,
  sharesLabel,
  onPress,
}: StockRowProps) {
  const delta = getPriceDeltaInfo(currentPrice, previousPrice);

  return (
    <Pressable
      onPress={() => onPress(spec.id)}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
    >
      <BrandLogo
        id={spec.id}
        kind="stock"
        size={44}
        fallbackColor={spec.accentColor}
        fallbackLabel={spec.ticker}
      />
      <View style={styles.meta}>
        <Text style={styles.name} numberOfLines={1}>
          {spec.name}
        </Text>
        <Text style={styles.subtitle} numberOfLines={1}>
          {ownedShares > 0 ? sharesLabel : availableLabel}
        </Text>
      </View>
      <View style={styles.priceCol}>
        <Text
          style={styles.price}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.75}
        >
          {formatMoney(currentPrice, language, { compact: false })}
        </Text>
        <Text
          style={[
            styles.delta,
            { color: delta.isUp ? colors.successAccent : colors.dangerAccent },
          ]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.75}
        >
          {delta.signChar} {formatMoney(delta.absDeltaMoney, language, { compact: false })} (
          {delta.pctText})
        </Text>
      </View>
    </Pressable>
  );
});

type StockSortMode =
  | 'default'
  | 'highest_dividend'
  | 'lowest_dividend'
  | 'cheap_first'
  | 'expensive_first'
  | 'owned';

function mapInitialFilter(param?: string): StockSortMode {
  switch (param) {
    case 'dividends':
      return 'highest_dividend';
    case 'owned':
      return 'owned';
    case 'growth':
      return 'expensive_first';
    default:
      return 'default';
  }
}

export function StockMarketScreen() {
  const { filter } = useLocalSearchParams<{ filter?: string }>();
  const { t, i18n } = useTranslation();
  const router = useRouter();

  const [sortMode, setSortMode] = useState<StockSortMode>(() => mapInitialFilter(filter));

  const stocks = useGameStore((s) => s.gameState.market.stocks);
  const stockHoldings = useGameStore((s) => s.gameState.stockHoldings);

  const holdingsMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const h of stockHoldings) {
      map.set(h.stockId, h.shares);
    }
    return map;
  }, [stockHoldings]);

  const sortedStocks = useMemo(() => {
    const baseList =
      sortMode === 'owned'
        ? STOCK_CATALOG.filter((s) => (holdingsMap.get(s.id) ?? 0) > 0)
        : [...STOCK_CATALOG];

    if (sortMode === 'highest_dividend') {
      return baseList.sort((a, b) => b.dividendHourlyRate - a.dividendHourlyRate);
    }
    if (sortMode === 'lowest_dividend') {
      return baseList.sort((a, b) => a.dividendHourlyRate - b.dividendHourlyRate);
    }
    if (sortMode === 'cheap_first') {
      return baseList.sort((a, b) => {
        const pa = toDecimal(stocks[a.id]?.currentPrice ?? a.fairPrice);
        const pb = toDecimal(stocks[b.id]?.currentPrice ?? b.fairPrice);
        return pa.comparedTo(pb);
      });
    }
    if (sortMode === 'expensive_first') {
      return baseList.sort((a, b) => {
        const pa = toDecimal(stocks[a.id]?.currentPrice ?? a.fairPrice);
        const pb = toDecimal(stocks[b.id]?.currentPrice ?? b.fairPrice);
        return pb.comparedTo(pa);
      });
    }
    return baseList;
  }, [holdingsMap, sortMode, stocks]);

  const pills: readonly { readonly key: Exclude<StockSortMode, 'default'>; readonly label: string }[] =
    [
      { key: 'highest_dividend', label: t('investing.sorting.highestDividend') },
      { key: 'lowest_dividend', label: t('investing.sorting.lowestDividend') },
      { key: 'cheap_first', label: t('investing.sorting.cheapFirst') },
      { key: 'expensive_first', label: t('investing.sorting.expensiveFirst') },
      { key: 'owned', label: t('investing.sorting.owned') },
    ];

  const handlePressStock = useCallback(
    (stockId: string) => {
      router.push(`/investing/stock/${stockId}`);
    },
    [router],
  );

  const renderItem = useCallback(
    ({ item }: { readonly item: StockSpec }) => {
      const priceState = stocks[item.id];
      const currentPrice = priceState?.currentPrice ?? item.fairPrice;
      const previousPrice = priceState?.previousPrice ?? item.fairPrice;
      const ownedShares = holdingsMap.get(item.id) ?? 0;

      return (
        <StockRow
          spec={item}
          currentPrice={currentPrice}
          previousPrice={previousPrice}
          ownedShares={ownedShares}
          language={i18n.language}
          availableLabel={t('investing.available')}
          sharesLabel={
            ownedShares > 0
              ? t('investing.stockDetail.sharesCount', {
                  count: ownedShares,
                  formattedCount: formatIntegerCount(ownedShares, i18n.language),
                })
              : ''
          }
          onPress={handlePressStock}
        />
      );
    },
    [handlePressStock, holdingsMap, i18n.language, stocks, t],
  );

  return (
    <ScreenContainer scrollable={false} noPadding>
      <View style={styles.topHeader}>
        <PageHeader title={t('investing.stockMarket')} />
      </View>

      <View style={styles.pillsStripWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.pillsStrip}
        >
          {pills.map((pill) => {
            const active = sortMode === pill.key;
            return (
              <Pressable
                key={pill.key}
                onPress={() => setSortMode((prev) => (prev === pill.key ? 'default' : pill.key))}
                style={[styles.pill, active && styles.pillActive]}
              >
                <Text style={[styles.pillText, active && styles.pillTextActive]}>{pill.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <FlatList
        data={sortedStocks}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        ItemSeparatorComponent={Separator}
        contentContainerStyle={styles.listContent}
        initialNumToRender={12}
        windowSize={7}
        ListEmptyComponent={<Text style={styles.empty}>{t('common.empty')}</Text>}
      />
    </ScreenContainer>
  );
}

function Separator() {
  return <View style={styles.separator} />;
}

const styles = StyleSheet.create({
  topHeader: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
  },
  pillsStripWrap: {
    flexGrow: 0,
    paddingVertical: spacing.sm,
  },
  pillsStrip: {
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
    alignItems: 'center',
  },
  pill: {
    backgroundColor: colors.surfaceElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.full,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  pillActive: {
    backgroundColor: colors.primarySubtle,
    borderColor: colors.primaryBorder,
  },
  pillText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontFamily: fontFamilies.semibold,
    fontSize: 13.5,
  },
  pillTextActive: {
    color: colors.primaryAccent,
  },
  listContent: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xl,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    gap: spacing.md,
  },
  rowPressed: {
    opacity: 0.72,
  },
  meta: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  name: {
    ...typography.body,
    fontFamily: fontFamilies.bold,
    color: colors.textPrimary,
    fontSize: 16.5,
  },
  subtitle: {
    ...typography.caption,
    color: colors.textSecondary,
    fontSize: 13.5,
  },
  priceCol: {
    alignItems: 'flex-end',
    flexShrink: 0,
    maxWidth: '48%',
    gap: 2,
  },
  price: {
    ...typography.body,
    fontFamily: fontFamilies.bold,
    color: colors.textPrimary,
    fontSize: 16.5,
    fontVariant: ['tabular-nums'],
  },
  delta: {
    ...typography.caption,
    fontFamily: fontFamilies.semibold,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
  separator: {
    height: 1,
    backgroundColor: colors.border,
  },
  empty: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: spacing.xl,
  },
});
