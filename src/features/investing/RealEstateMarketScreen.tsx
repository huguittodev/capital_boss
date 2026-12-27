import { MapPin } from '@/components/icons';
import { memo, useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { LiveBalanceLine, useCanAfford } from '@/components/LiveBalance';
import { PageHeader } from '@/components/PageHeader';
import { ScreenContainer } from '@/components/ScreenContainer';
import { StableImage } from '@/components/StableImage';
import { REAL_ESTATE_CATALOG, type RealEstateSpec } from '@/config/markets';
import { toDecimal, type MoneyString } from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { borderWidths, colors, fontFamilies, radii, spacing, typography } from '@/theme';
import { formatInteger, formatMoney } from '@/utils/format';

import { getPropertyPhoto } from './propertyPhotos';

type PropertySortMode = 'cheap_first' | 'expensive_first';

function formatPropertyPrice(price: string, language: string): string {
  const num = toDecimal(price).toNumber();
  if (Number.isFinite(num) && num < 1_000_000) {
    const locale = language.startsWith('es') ? 'es-ES' : 'en-US';
    return `$ ${formatInteger(num, locale)}`;
  }
  return formatMoney(price, language);
}

const keyExtractor = (item: RealEstateSpec) => item.id;

const PropertyBuyButton = memo(function PropertyBuyButton({
  propertyId,
  price,
  onBuy,
}: {
  readonly propertyId: string;
  readonly price: MoneyString;
  readonly onBuy: (id: string) => void;
}) {
  const { t } = useTranslation();
  const canBuy = useCanAfford(price);

  return (
    <Pressable
      onPress={() => onBuy(propertyId)}
      disabled={!canBuy}
      style={({ pressed }) => [
        styles.buyBtn,
        !canBuy && styles.buyBtnDisabled,
        pressed && canBuy && styles.pressed,
      ]}
    >
      <Text style={[styles.buyBtnText, !canBuy && styles.buyBtnTextDisabled]}>
        {t('common.buy')}
      </Text>
    </Pressable>
  );
});

const PropertyNewBadge = memo(function PropertyNewBadge({
  price,
}: {
  readonly price: MoneyString;
}) {
  const { t } = useTranslation();
  const canAfford = useCanAfford(price);
  if (!canAfford) return null;
  return (
    <View style={styles.newCardBadge}>
      <Text style={styles.newCardBadgeText} numberOfLines={1}>
        {t('common.newBadge')}
      </Text>
    </View>
  );
});

const PropertyMarketCard = memo(function PropertyMarketCard({
  spec,
  isOwned,
  previouslyOwned,
  onBuy,
}: {
  readonly spec: RealEstateSpec;
  readonly isOwned: boolean;
  readonly previouslyOwned: boolean;
  readonly onBuy: (id: string) => void;
}) {
  const { t, i18n } = useTranslation();

  return (
    <View style={styles.card}>
      <View style={styles.photoWrap}>
        <StableImage source={getPropertyPhoto(spec.id)} style={styles.photo} />
        {!isOwned && !previouslyOwned ? <PropertyNewBadge price={spec.price} /> : null}
      </View>

      <View style={styles.cardBody}>
        <View style={styles.cardLeft}>
          <Text style={styles.price}>{formatPropertyPrice(spec.price, i18n.language)}</Text>
          <View style={styles.locationRow}>
            <MapPin size={15} color={colors.primaryAccent} />
            <Text style={styles.locationText} numberOfLines={2}>
              {t(spec.cityKey)}
            </Text>
          </View>
          <Text style={styles.rentBadge}>
            {t(spec.nameKey)} •{' '}
            {t('investing.propertyDetail.rentPerHour', {
              amount: formatMoney(spec.baseHourlyRent, i18n.language, { compact: true }),
            })}
          </Text>
        </View>

        {isOwned ? (
          <View style={styles.ownedBadge}>
            <Text style={styles.ownedBadgeText}>{t('common.owned')}</Text>
          </View>
        ) : (
          <PropertyBuyButton propertyId={spec.id} price={spec.price} onBuy={onBuy} />
        )}
      </View>
    </View>
  );
});

export function RealEstateMarketScreen() {
  const { t } = useTranslation();
  const [sortMode, setSortMode] = useState<PropertySortMode>('cheap_first');

  const ownedProperties = useGameStore((s) => s.gameState.ownedProperties);
  const ownedPropertyHistory = useGameStore((s) => s.gameState.ownedPropertyHistory);
  const buyRealEstateProperty = useGameStore((s) => s.buyRealEstateProperty);

  const ownedSet = useMemo(
    () => new Set(ownedProperties.map((p) => p.propertyId)),
    [ownedProperties],
  );
  const historySet = useMemo(
    () => new Set(ownedPropertyHistory ?? []),
    [ownedPropertyHistory],
  );

  const sortedCatalog = useMemo(() => {
    const list = [...REAL_ESTATE_CATALOG];
    list.sort((a, b) => {
      const pa = toDecimal(a.price);
      const pb = toDecimal(b.price);
      return sortMode === 'expensive_first' ? pb.comparedTo(pa) : pa.comparedTo(pb);
    });
    return list;
  }, [sortMode]);

  const handleBuyProperty = useCallback(
    (propertyId: string) => {
      buyRealEstateProperty(propertyId);
    },
    [buyRealEstateProperty],
  );

  const renderItem = useCallback(
    ({ item }: { readonly item: RealEstateSpec }) => (
      <PropertyMarketCard
        spec={item}
        isOwned={ownedSet.has(item.id)}
        previouslyOwned={historySet.has(item.id)}
        onBuy={handleBuyProperty}
      />
    ),
    [handleBuyProperty, historySet, ownedSet],
  );

  return (
    <ScreenContainer scrollable={false} noPadding>
      <View style={styles.headerWrap}>
        <PageHeader title={t('investing.realEstateTitle')} />
        <LiveBalanceLine style={styles.balanceSub} valueStyle={styles.balanceVal} compact={false} />

        <View style={styles.pillsRow}>
          <Pressable
            onPress={() => setSortMode('expensive_first')}
            style={[styles.pill, sortMode === 'expensive_first' && styles.pillActive]}
          >
            <Text
              style={[
                styles.pillText,
                sortMode === 'expensive_first' && styles.pillTextActive,
              ]}
            >
              {t('investing.sorting.expensiveFirst')}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setSortMode('cheap_first')}
            style={[styles.pill, sortMode === 'cheap_first' && styles.pillActive]}
          >
            <Text
              style={[
                styles.pillText,
                sortMode === 'cheap_first' && styles.pillTextActive,
              ]}
            >
              {t('investing.sorting.cheapFirst')}
            </Text>
          </Pressable>
        </View>
      </View>

      <FlatList
        data={sortedCatalog}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        contentContainerStyle={styles.listContent}
        initialNumToRender={5}
        windowSize={5}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  headerWrap: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
    paddingBottom: spacing.sm,
    gap: spacing.xs,
  },
  balanceSub: {
    ...typography.body,
    color: colors.textSecondary,
    paddingLeft: 48,
    marginTop: -4,
  },
  balanceVal: {
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
  },
  pillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.xs,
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
    textAlign: 'center',
  },
  pillTextActive: {
    color: colors.primaryAccent,
  },
  listContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
    paddingBottom: spacing.xl,
    gap: spacing.lg,
  },
  card: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.xl,
    overflow: 'hidden',
  },
  photoWrap: {
    position: 'relative',
  },
  photo: {
    width: '100%',
    height: 205,
    backgroundColor: colors.surfaceElevated,
  },
  newCardBadge: {
    position: 'absolute',
    top: spacing.sm,
    right: spacing.sm,
    backgroundColor: colors.primary,
    borderRadius: radii.xs,
    paddingHorizontal: 8,
    paddingVertical: 4,
    zIndex: 2,
  },
  newCardBadgeText: {
    ...typography.caption,
    fontSize: 11,
    color: colors.textOnPrimary,
    fontFamily: fontFamilies.bold,
  },
  cardBody: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.lg,
    gap: spacing.md,
  },
  cardLeft: {
    flex: 1,
    minWidth: 0,
    gap: 5,
  },
  price: {
    ...typography.h1,
    fontSize: 24,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  locationText: {
    ...typography.body,
    color: colors.textPrimary,
    fontSize: 14.5,
    flex: 1,
  },
  rentBadge: {
    ...typography.caption,
    color: colors.successAccent,
    fontFamily: fontFamilies.semibold,
    marginTop: 2,
  },
  buyBtn: {
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    minWidth: 108,
    flexShrink: 0,
    paddingVertical: 14,
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buyBtnDisabled: {
    backgroundColor: colors.surfaceInteractive,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
  },
  buyBtnText: {
    color: colors.textOnPrimary,
    fontFamily: fontFamilies.bold,
    fontSize: 15,
    textAlign: 'center',
  },
  buyBtnTextDisabled: {
    color: colors.textDisabled,
  },
  ownedBadge: {
    backgroundColor: colors.successSubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.successBorder,
    borderRadius: radii.md,
    minWidth: 108,
    flexShrink: 0,
    paddingVertical: 14,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
  },
  ownedBadgeText: {
    color: colors.successAccent,
    fontFamily: fontFamilies.bold,
    fontSize: 14,
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.85,
  },
});
