import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams } from 'expo-router';
import { CheckCircle2, Lock } from 'lucide-react-native';
import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { PageHeader } from '@/components/PageHeader';
import { ScreenContainer } from '@/components/ScreenContainer';
import { ECONOMY_CONFIG } from '@/config/economy';
import {
  COLLECTION_CATEGORIES,
  COLLECTION_ITEMS,
  FACILITIES_CATALOG,
  VEHICLE_ITEMS_CATALOG,
  findVehicleSpec,
  type CollectionCategoryId,
  type CollectionItemSpec,
  type VehicleItemSpec,
} from '@/config/items';
import {
  gteMoney,
  toDecimal,
  toMoneyString,
  type FacilityId,
  type OwnedItemRecord,
  type VehicleCategory,
} from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { colors, radii, spacing, typography } from '@/theme';
import { formatMoney } from '@/utils/format';

import {
  getCollectionItemPhoto,
  getFacilityPhoto,
  getVehiclePhoto,
} from './itemPhotos';

function isFacilityRoute(cat: string): cat is FacilityId {
  return cat === 'garage' || cat === 'hangar' || cat === 'harbor';
}

function resolveShopCategory(cat: string): VehicleCategory | null {
  if (cat === 'car_showroom') return 'car';
  if (cat === 'aircraft_shop') return 'aircraft';
  if (cat === 'yacht_shop') return 'yacht';
  return null;
}

type CategoryRowItem =
  | { readonly kind: 'facility_owned'; readonly key: string; readonly owned: OwnedItemRecord }
  | { readonly kind: 'vehicle_shop'; readonly key: string; readonly spec: VehicleItemSpec }
  | { readonly kind: 'collection'; readonly key: string; readonly spec: CollectionItemSpec };

export function ItemsCategoryScreen() {
  const { category = '' } = useLocalSearchParams<{ category: string }>();
  const { t, i18n } = useTranslation();

  const balance = useGameStore((s) => s.gameState.profile.balance);
  const ownedFacilities = useGameStore((s) => s.gameState.ownedFacilities);
  const ownedItems = useGameStore((s) => s.gameState.ownedItems);
  const ownedCollectionIds = useGameStore((s) => s.gameState.ownedCollectionIds);

  const buyFacility = useGameStore((s) => s.buyFacility);
  const buyVehicleItem = useGameStore((s) => s.buyVehicleItem);
  const sellVehicleItem = useGameStore((s) => s.sellVehicleItem);
  const buyCollectionItem = useGameStore((s) => s.buyCollectionItem);

  const facilityRoute = isFacilityRoute(category) ? category : null;
  const shopCat = resolveShopCategory(category);
  const collectionCat = facilityRoute === null && shopCat === null ? (category as CollectionCategoryId) : null;

  const ownedCountByItemId = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of ownedItems) {
      map.set(item.itemId, (map.get(item.itemId) ?? 0) + 1);
    }
    return map;
  }, [ownedItems]);

  const ownedCollectionsSet = useMemo(
    () => new Set(ownedCollectionIds),
    [ownedCollectionIds],
  );

  const data: readonly CategoryRowItem[] = useMemo(() => {
    if (facilityRoute) {
      const spec = FACILITIES_CATALOG[facilityRoute];
      if (!ownedFacilities.includes(facilityRoute)) {
        return [];
      }
      return ownedItems
        .filter((i) => i.category === spec.unlocksCategory)
        .map((owned) => ({
          kind: 'facility_owned' as const,
          key: owned.id,
          owned,
        }));
    }

    if (shopCat) {
      return VEHICLE_ITEMS_CATALOG.filter((i) => i.category === shopCat).map((spec) => ({
        kind: 'vehicle_shop' as const,
        key: spec.id,
        spec,
      }));
    }

    if (collectionCat) {
      return COLLECTION_ITEMS.filter((i) => i.category === collectionCat).map((spec) => ({
        kind: 'collection' as const,
        key: spec.id,
        spec,
      }));
    }

    return [];
  }, [collectionCat, facilityRoute, ownedFacilities, ownedItems, shopCat]);

  const screenTitle = useMemo(() => {
    if (facilityRoute) {
      return t(FACILITIES_CATALOG[facilityRoute].nameKey);
    }
    if (shopCat) {
      const key =
        shopCat === 'car'
          ? 'items.shops.car_showroom'
          : shopCat === 'aircraft'
            ? 'items.shops.aircraft_shop'
            : 'items.shops.yacht_shop';
      return t(key);
    }
    const meta = COLLECTION_CATEGORIES.find((c) => c.id === collectionCat);
    return meta ? t(meta.nameKey) : category;
  }, [category, collectionCat, facilityRoute, shopCat, t]);

  const requiredFacility: FacilityId | null = facilityRoute
    ? facilityRoute
    : shopCat === 'car'
      ? 'garage'
      : shopCat === 'aircraft'
        ? 'hangar'
        : shopCat === 'yacht'
          ? 'harbor'
          : null;

  const isFacilityUnlocked =
    requiredFacility === null || ownedFacilities.includes(requiredFacility);

  const renderHeader = useCallback(() => {
    const reqSpec = requiredFacility ? FACILITIES_CATALOG[requiredFacility] : null;
    const canUnlock = reqSpec ? gteMoney(balance, reqSpec.cost) : false;

    return (
      <View style={styles.listHeader}>
        <PageHeader title={screenTitle} />
        <Text
          style={styles.balanceSub}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.68}
        >
          {t('earnings.balanceLabel')}{' '}
          <Text style={styles.balanceVal}>
            {formatMoney(balance, i18n.language, { compact: false })}
          </Text>
        </Text>

        {facilityRoute && reqSpec ? (
          <View style={styles.facilityHero}>
            <Image
              source={getFacilityPhoto(facilityRoute)}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              transition={120}
            />
            <LinearGradient
              colors={['rgba(15, 23, 42, 0.28)', 'rgba(15, 23, 42, 0.72)']}
              style={StyleSheet.absoluteFill}
            />
            <Text style={styles.facilityHeroText}>{t(reqSpec.descriptionKey)}</Text>
          </View>
        ) : null}

        {reqSpec && !isFacilityUnlocked ? (
          <View style={styles.lockCard}>
            <Lock size={26} color={facilityRoute ? colors.textSecondary : colors.gold} />
            <Text style={styles.lockTitle}>
              {t('items.detail.unlockFirst', {
                facility: t(reqSpec.nameKey),
                cost: formatMoney(reqSpec.cost, i18n.language, { compact: true }),
              })}
            </Text>
            <Pressable
              onPress={() => buyFacility(reqSpec.id)}
              disabled={!canUnlock}
              style={[styles.primaryBtn, !canUnlock && styles.disabledBtn]}
            >
              <Text
                style={styles.primaryBtnText}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                {t('items.detail.unlockBtn', {
                  facility: t(reqSpec.nameKey),
                  cost: formatMoney(reqSpec.cost, i18n.language, { compact: true }),
                })}
              </Text>
            </Pressable>
          </View>
        ) : null}
      </View>
    );
  }, [
    balance,
    buyFacility,
    facilityRoute,
    i18n.language,
    isFacilityUnlocked,
    requiredFacility,
    screenTitle,
    t,
  ]);

  const renderEmpty = useCallback(() => {
    if (!facilityRoute || !isFacilityUnlocked) {
      return null;
    }
    const spec = FACILITIES_CATALOG[facilityRoute];
    return (
      <View style={styles.emptyCard}>
        <Text style={styles.subtitle}>
          {t('items.detail.emptyOwned', { facility: t(spec.nameKey) })}
        </Text>
      </View>
    );
  }, [facilityRoute, isFacilityUnlocked, t]);

  const renderItem = useCallback(
    ({ item }: { readonly item: CategoryRowItem }) => {
      if (item.kind === 'facility_owned') {
        const vehicleSpec = findVehicleSpec(item.owned.itemId);
        const resale = toMoneyString(
          toDecimal(item.owned.purchasePrice).times(toDecimal(ECONOMY_CONFIG.ITEM_RESALE_FACTOR)),
        );

        return (
          <View style={styles.photoCard}>
            <Image
              source={getVehiclePhoto(item.owned.itemId)}
              style={styles.cardPhoto}
              contentFit="cover"
              cachePolicy="memory-disk"
              transition={120}
            />
            <View style={styles.photoCardFooter}>
              <View style={styles.itemMeta}>
                <Text style={styles.itemTitle}>{vehicleSpec?.name ?? item.owned.itemId}</Text>
                <Text style={styles.itemSubtitle}>
                  {vehicleSpec ? t(vehicleSpec.subtitleKey) : ''}
                </Text>
              </View>

              <Pressable onPress={() => sellVehicleItem(item.owned.id)} style={styles.sellBtn}>
                <Text
                  style={styles.sellBtnText}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.75}
                >
                  {t('items.detail.sellFor', {
                    price: formatMoney(resale, i18n.language, { compact: true }),
                  })}
                </Text>
              </Pressable>
            </View>
          </View>
        );
      }

      if (item.kind === 'vehicle_shop') {
        const canBuy = isFacilityUnlocked && gteMoney(balance, item.spec.price);
        const ownedCount = ownedCountByItemId.get(item.spec.id) ?? 0;

        return (
          <View style={styles.photoCard}>
            <Image
              source={getVehiclePhoto(item.spec.id)}
              style={styles.cardPhoto}
              contentFit="cover"
              cachePolicy="memory-disk"
              transition={120}
            />
            <View style={styles.photoCardFooter}>
              <View style={styles.itemMeta}>
                <Text style={styles.itemTitle}>{item.spec.name}</Text>
                <Text style={styles.itemSubtitle}>
                  {t(item.spec.subtitleKey)}
                  {ownedCount > 0 ? ` • ${t('common.owned')}: ${ownedCount}` : ''}
                </Text>
              </View>

              <Pressable
                onPress={() => buyVehicleItem(item.spec.id)}
                disabled={!canBuy}
                style={[styles.buyBtn, !canBuy && styles.disabledBtn]}
              >
                <Text
                  style={styles.buyBtnText}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.75}
                >
                  {formatMoney(item.spec.price, i18n.language, { compact: true })}
                </Text>
              </Pressable>
            </View>
          </View>
        );
      }

      const isOwned = ownedCollectionsSet.has(item.spec.id);
      const canBuy = !isOwned && gteMoney(balance, item.spec.price);

      return (
        <View style={styles.photoCard}>
          <Image
            source={getCollectionItemPhoto(item.spec.id)}
            style={styles.cardPhoto}
            contentFit="cover"
            cachePolicy="memory-disk"
            transition={120}
          />
          <View style={styles.photoCardFooter}>
            <View style={styles.itemMeta}>
              <Text style={styles.itemTitle}>{t(item.spec.nameKey)}</Text>
              <Text style={styles.priceSubtitle}>
                {formatMoney(item.spec.price, i18n.language, { compact: true })}
              </Text>
            </View>

            {isOwned ? (
              <View style={styles.ownedPill}>
                <CheckCircle2 size={14} color={colors.emeraldDark} />
                <Text style={styles.ownedPillText}>{t('common.owned')}</Text>
              </View>
            ) : (
              <Pressable
                onPress={() => buyCollectionItem(item.spec.id)}
                disabled={!canBuy}
                style={[styles.buyBtn, !canBuy && styles.disabledBtn]}
              >
                <Text
                  style={styles.buyBtnText}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.75}
                >
                  {t('common.buy')}
                </Text>
              </Pressable>
            )}
          </View>
        </View>
      );
    },
    [
      balance,
      buyCollectionItem,
      buyVehicleItem,
      i18n.language,
      isFacilityUnlocked,
      ownedCollectionsSet,
      ownedCountByItemId,
      sellVehicleItem,
      t,
    ],
  );

  return (
    <ScreenContainer scrollable={false} noPadding>
      <FlatList
        data={data}
        keyExtractor={(item) => item.key}
        renderItem={renderItem}
        ListHeaderComponent={renderHeader}
        ListEmptyComponent={renderEmpty}
        contentContainerStyle={styles.listContent}
        initialNumToRender={4}
        maxToRenderPerBatch={4}
        windowSize={5}
        removeClippedSubviews
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  listContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
    paddingBottom: spacing.xl,
    gap: spacing.lg,
  },
  listHeader: {
    gap: spacing.md,
  },
  balanceSub: {
    ...typography.body,
    color: colors.textSecondary,
    paddingLeft: 48,
    marginTop: -spacing.sm,
  },
  balanceVal: {
    color: colors.textPrimary,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  facilityHero: {
    height: 136,
    borderRadius: radii.xl,
    overflow: 'hidden',
    justifyContent: 'flex-end',
    padding: spacing.lg,
    position: 'relative',
  },
  facilityHeroText: {
    ...typography.body,
    color: '#FFFFFF',
    fontWeight: '600',
  },
  subtitle: {
    ...typography.body,
    color: colors.textSecondary,
  },
  lockCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: spacing.xl,
    alignItems: 'center',
    gap: spacing.md,
  },
  emptyCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: spacing.xl,
    alignItems: 'center',
  },
  lockTitle: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '600',
    textAlign: 'center',
  },
  primaryBtn: {
    width: '100%',
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    paddingVertical: 13,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
  },
  primaryBtnText: {
    ...typography.body,
    color: '#FFFFFF',
    fontWeight: '700',
  },
  photoCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    overflow: 'hidden',
  },
  cardPhoto: {
    width: '100%',
    height: 185,
    backgroundColor: '#E2E8F0',
  },
  photoCardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
  },
  itemMeta: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  itemTitle: {
    ...typography.h2,
    fontSize: 17,
    color: colors.textPrimary,
    fontWeight: '700',
  },
  itemSubtitle: {
    ...typography.caption,
    color: colors.textSecondary,
    fontSize: 13,
  },
  priceSubtitle: {
    ...typography.body,
    color: colors.textSecondary,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  emeraldCaption: {
    ...typography.caption,
    color: colors.emeraldDark,
    fontWeight: '700',
  },
  buyBtn: {
    backgroundColor: '#2B7FFF',
    borderRadius: radii.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: 11,
    minWidth: 96,
    flexShrink: 0,
    alignItems: 'center',
  },
  buyBtnText: {
    ...typography.body,
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
    fontVariant: ['tabular-nums'],
  },
  sellBtn: {
    backgroundColor: colors.emeraldSoft,
    borderColor: colors.emerald,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    flexShrink: 0,
  },
  sellBtnText: {
    ...typography.caption,
    color: colors.emeraldDark,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  ownedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    gap: 4,
    backgroundColor: colors.emeraldSoft,
    borderRadius: radii.full,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
  },
  ownedPillText: {
    ...typography.caption,
    color: colors.emeraldDark,
    fontWeight: '700',
  },
  disabledBtn: {
    backgroundColor: '#CBD5E1',
    opacity: 0.72,
  },
});
