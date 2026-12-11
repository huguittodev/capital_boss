import { useRouter } from 'expo-router';
import { memo, useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { BrandLogo } from '@/components/BrandLogo';
import { PageHeader } from '@/components/PageHeader';
import { ScreenContainer } from '@/components/ScreenContainer';
import { CRYPTO_CATALOG, type CryptoSpec } from '@/config/markets';
import { toDecimal, type MoneyString } from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { borderWidths, colors, fontFamilies, radii, spacing, typography } from '@/theme';
import { formatMoney } from '@/utils/format';

import { formatCryptoDisplayQuantity, getPriceDeltaInfo } from './marketFormatters';

interface CryptoRowProps {
  readonly spec: CryptoSpec;
  readonly currentPrice: MoneyString;
  readonly previousPrice: MoneyString;
  readonly subtitle: string;
  readonly language: string;
  readonly onPress: (cryptoId: string) => void;
}

const CryptoRow = memo(function CryptoRow({
  spec,
  currentPrice,
  previousPrice,
  subtitle,
  language,
  onPress,
}: CryptoRowProps) {
  const delta = getPriceDeltaInfo(currentPrice, previousPrice);

  return (
    <Pressable
      onPress={() => onPress(spec.id)}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
    >
      <BrandLogo
        id={spec.id}
        kind="crypto"
        size={44}
        fallbackColor={spec.accentColor}
        fallbackLabel={spec.symbol}
      />
      <View style={styles.meta}>
        <Text style={styles.name} numberOfLines={1}>
          {spec.name}
        </Text>
        <Text style={styles.subtitle} numberOfLines={1}>
          {subtitle}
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
          {delta.arrowChar} {delta.pctText}
        </Text>
      </View>
    </Pressable>
  );
});

type CryptoSortMode = 'default' | 'expensive_first' | 'cheap_first' | 'owned';

export function CryptoExchangeScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const [sortMode, setSortMode] = useState<CryptoSortMode>('default');

  const cryptoMarket = useGameStore((s) => s.gameState.market.crypto);
  const cryptoHoldings = useGameStore((s) => s.gameState.cryptoHoldings);

  const holdingsMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const h of cryptoHoldings) {
      map.set(h.cryptoId, h.quantity);
    }
    return map;
  }, [cryptoHoldings]);

  const sortedCryptos = useMemo(() => {
    const base =
      sortMode === 'owned'
        ? CRYPTO_CATALOG.filter((c) => toDecimal(holdingsMap.get(c.id) ?? '0').greaterThan(0))
        : [...CRYPTO_CATALOG];

    if (sortMode === 'expensive_first') {
      return base.sort((a, b) => {
        const pa = toDecimal(cryptoMarket[a.id]?.currentPrice ?? a.fairPrice);
        const pb = toDecimal(cryptoMarket[b.id]?.currentPrice ?? b.fairPrice);
        return pb.comparedTo(pa);
      });
    }
    if (sortMode === 'cheap_first') {
      return base.sort((a, b) => {
        const pa = toDecimal(cryptoMarket[a.id]?.currentPrice ?? a.fairPrice);
        const pb = toDecimal(cryptoMarket[b.id]?.currentPrice ?? b.fairPrice);
        return pa.comparedTo(pb);
      });
    }
    return base;
  }, [cryptoMarket, holdingsMap, sortMode]);

  const pills: readonly { readonly key: Exclude<CryptoSortMode, 'default'>; readonly label: string }[] =
    [
      { key: 'expensive_first', label: t('investing.sorting.expensiveFirst') },
      { key: 'cheap_first', label: t('investing.sorting.cheapFirst') },
      { key: 'owned', label: t('investing.sorting.owned') },
    ];

  const handlePressCrypto = useCallback(
    (cryptoId: string) => {
      router.push(`/investing/crypto/${cryptoId}`);
    },
    [router],
  );

  const renderItem = useCallback(
    ({ item }: { readonly item: CryptoSpec }) => {
      const priceState = cryptoMarket[item.id];
      const currentPrice = priceState?.currentPrice ?? item.fairPrice;
      const previousPrice = priceState?.previousPrice ?? item.fairPrice;
      const heldRaw = holdingsMap.get(item.id);
      const heldDec = heldRaw ? toDecimal(heldRaw) : toDecimal(0);
      const subtitle = heldDec.greaterThan(0)
        ? `${formatCryptoDisplayQuantity(heldRaw ?? '0', i18n.language)} ${item.symbol}`
        : t('investing.available');

      return (
        <CryptoRow
          spec={item}
          currentPrice={currentPrice}
          previousPrice={previousPrice}
          subtitle={subtitle}
          language={i18n.language}
          onPress={handlePressCrypto}
        />
      );
    },
    [cryptoMarket, handlePressCrypto, holdingsMap, i18n.language, t],
  );

  return (
    <ScreenContainer scrollable={false} noPadding>
      <View style={styles.topHeader}>
        <PageHeader title={t('investing.cryptoExchange')} />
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
        data={sortedCryptos}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        ItemSeparatorComponent={Separator}
        contentContainerStyle={styles.listContent}
        initialNumToRender={10}
        windowSize={5}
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
