import { Image } from 'expo-image';
import { MapPin } from 'lucide-react-native';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { PageHeader } from '@/components/PageHeader';
import { ScreenContainer } from '@/components/ScreenContainer';
import { REAL_ESTATE_CATALOG, type RealEstateSpec } from '@/config/markets';
import { gteMoney, toDecimal } from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { colors, radii, spacing, typography } from '@/theme';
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

export function RealEstateMarketScreen() {
  const { t, i18n } = useTranslation();
  const [sortMode, setSortMode] = useState<PropertySortMode>('cheap_first');

  const balance = useGameStore((s) => s.gameState.profile.balance);
  const ownedProperties = useGameStore((s) => s.gameState.ownedProperties);
  const buyRealEstateProperty = useGameStore((s) => s.buyRealEstateProperty);

  const ownedSet = useMemo(
    () => new Set(ownedProperties.map((p) => p.propertyId)),
    [ownedProperties],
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

  const renderItem = useCallback(
    ({ item }: { readonly item: RealEstateSpec }) => {
      const isOwned = ownedSet.has(item.id);
      const canBuy = !isOwned && gteMoney(balance, item.price);

      return (
        <View style={styles.card}>
          <Image
            source={getPropertyPhoto(item.id)}
            style={styles.photo}
            contentFit="cover"
            transition={150}
          />

          <View style={styles.cardBody}>
            <View style={styles.cardLeft}>
              <Text style={styles.price}>{formatPropertyPrice(item.price, i18n.language)}</Text>
              <View style={styles.locationRow}>
                <MapPin size={15} color="#2B7FFF" />
                <Text style={styles.locationText} numberOfLines={2}>
                  {t(item.cityKey)}
                </Text>
              </View>
              <Text style={styles.rentBadge}>
                {t(item.nameKey)} •{' '}
                {t('investing.propertyDetail.rentPerHour', {
                  amount: formatMoney(item.baseHourlyRent, i18n.language, { compact: true }),
                })}
              </Text>
            </View>

            {isOwned ? (
              <View style={styles.ownedBadge}>
                <Text
                  style={styles.ownedBadgeText}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.78}
                >
                  {t('common.owned')}
                </Text>
              </View>
            ) : (
              <Pressable
                onPress={() => buyRealEstateProperty(item.id)}
                disabled={!canBuy}
                style={({ pressed }) => [
                  styles.buyBtn,
                  !canBuy && styles.buyBtnDisabled,
                  pressed && canBuy && styles.pressed,
                ]}
              >
                <Text
                  style={[styles.buyBtnText, !canBuy && styles.buyBtnTextDisabled]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.78}
                >
                  {t('common.buy')}
                </Text>
              </Pressable>
            )}
          </View>
        </View>
      );
    },
    [balance, buyRealEstateProperty, i18n.language, ownedSet, t],
  );

  return (
    <ScreenContainer scrollable={false} noPadding>
      <View style={styles.headerWrap}>
        <PageHeader title={t('investing.realEstateTitle')} />
        <Text
          style={styles.balanceSub}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.65}
        >
          {t('earnings.balanceLabel')}{' '}
          <Text style={styles.balanceVal}>
            {formatMoney(balance, i18n.language, { compact: false })}
          </Text>
        </Text>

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
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.78}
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
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.78}
            >
              {t('investing.sorting.cheapFirst')}
            </Text>
          </Pressable>
        </View>
      </View>

      <FlatList
        data={sortedCatalog}
        keyExtractor={(item) => item.id}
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
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  pillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  pill: {
    backgroundColor: '#E5E7EB',
    borderRadius: radii.full,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  pillActive: {
    backgroundColor: '#2B7FFF',
  },
  pillText: {
    ...typography.caption,
    color: colors.textPrimary,
    fontWeight: '600',
    fontSize: 13.5,
  },
  pillTextActive: {
    color: '#FFFFFF',
  },
  listContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
    paddingBottom: spacing.xl,
    gap: spacing.lg,
  },
  card: {
    backgroundColor: '#F3F6FA',
    borderRadius: radii.xl,
    overflow: 'hidden',
  },
  photo: {
    width: '100%',
    height: 205,
    backgroundColor: '#E2E8F0',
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
    color: colors.emeraldDark,
    fontWeight: '600',
    marginTop: 2,
  },
  buyBtn: {
    backgroundColor: '#2B7FFF',
    borderRadius: radii.md,
    minWidth: 108,
    flexShrink: 0,
    paddingVertical: 14,
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buyBtnDisabled: {
    backgroundColor: '#E5E7EB',
  },
  buyBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 15,
  },
  buyBtnTextDisabled: {
    color: '#9CA3AF',
  },
  ownedBadge: {
    backgroundColor: colors.emeraldSoft,
    borderRadius: radii.md,
    minWidth: 108,
    flexShrink: 0,
    paddingVertical: 14,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
  },
  ownedBadgeText: {
    color: colors.emeraldDark,
    fontWeight: '700',
    fontSize: 14,
  },
  pressed: {
    opacity: 0.85,
  },
});
