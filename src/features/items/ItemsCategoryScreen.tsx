import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams } from 'expo-router';
import { CheckCircle2, Lock } from 'lucide-react-native';
import { memo, useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { LiveBalanceLine, useCanAfford } from '@/components/LiveBalance';
import { PageHeader } from '@/components/PageHeader';
import { ScreenContainer } from '@/components/ScreenContainer';
import { StableImage } from '@/components/StableImage';
import { ECONOMY_CONFIG } from '@/config/economy';
import {
  COLLECTION_CATEGORIES,
  COLLECTION_ITEMS,
  FACILITIES_CATALOG,
  VEHICLE_ITEMS_CATALOG,
  findVehicleSpec,
  type CollectionCategoryId,
  type CollectionItemSpec,
  type FacilitySpec,
  type VehicleItemSpec,
} from '@/config/items';
import {
  toDecimal,
  toMoneyString,
  type FacilityId,
  type MoneyString,
  type OwnedItemRecord,
  type VehicleCategory,
} from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { borderWidths, colors, fontFamilies, radii, spacing, typography } from '@/theme';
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

type CollectionTab = 'shop' | 'owned';

type CategoryRowItem =
  | { readonly kind: 'facility_owned'; readonly key: string; readonly owned: OwnedItemRecord }
  | { readonly kind: 'vehicle_shop'; readonly key: string; readonly spec: VehicleItemSpec }
  | {
      readonly kind: 'collection';
      readonly key: string;
      readonly spec: CollectionItemSpec;
      readonly isOwned: boolean;
    };

const GRADIENT_OVERLAY_COLORS = ['rgba(3, 3, 3, 0.25)', 'rgba(3, 3, 3, 0.85)'] as const;

const keyExtractor = (item: CategoryRowItem) => item.key;

const FacilityUnlockCard = memo(function FacilityUnlockCard({
  spec,
  isFacilityRouteView,
  onBuyFacility,
}: {
  readonly spec: FacilitySpec;
  readonly isFacilityRouteView: boolean;
  readonly onBuyFacility: (facilityId: FacilityId) => void;
}) {
  const { t, i18n } = useTranslation();
  const canUnlock = useCanAfford(spec.cost);

  return (
    <View style={styles.lockCard}>
      <Lock size={26} color={isFacilityRouteView ? colors.textSecondary : colors.prestige} />
      <Text style={styles.lockTitle}>
        {t('items.detail.unlockFirst', {
          facility: t(spec.nameKey),
          cost: formatMoney(spec.cost, i18n.language, { compact: true }),
        })}
      </Text>
      <Pressable
        onPress={() => onBuyFacility(spec.id)}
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
            facility: t(spec.nameKey),
            cost: formatMoney(spec.cost, i18n.language, { compact: true }),
          })}
        </Text>
      </Pressable>
    </View>
  );
});

const CategoryListHeader = memo(function CategoryListHeader({
  screenTitle,
  facilityRoute,
  requiredFacility,
  isFacilityUnlocked,
  showCollectionTabs,
  collectionTab,
  availableCollectionCount,
  ownedCollectionCount,
  onSelectCollectionTab,
  onBuyFacility,
}: {
  readonly screenTitle: string;
  readonly facilityRoute: FacilityId | null;
  readonly requiredFacility: FacilityId | null;
  readonly isFacilityUnlocked: boolean;
  readonly showCollectionTabs: boolean;
  readonly collectionTab: CollectionTab;
  readonly availableCollectionCount: number;
  readonly ownedCollectionCount: number;
  readonly onSelectCollectionTab: (tab: CollectionTab) => void;
  readonly onBuyFacility: (facilityId: FacilityId) => void;
}) {
  const { t } = useTranslation();
  const reqSpec = requiredFacility ? FACILITIES_CATALOG[requiredFacility] : null;

  return (
    <View style={styles.listHeader}>
      <PageHeader title={screenTitle} />
      <LiveBalanceLine style={styles.balanceSub} valueStyle={styles.balanceVal} compact={false} />

      {facilityRoute && reqSpec ? (
        <View style={styles.facilityHero}>
          <StableImage source={getFacilityPhoto(facilityRoute)} style={StyleSheet.absoluteFill} />
          <LinearGradient colors={GRADIENT_OVERLAY_COLORS} style={StyleSheet.absoluteFill} />
          <Text style={styles.facilityHeroText}>{t(reqSpec.descriptionKey)}</Text>
        </View>
      ) : null}

      {reqSpec && !isFacilityUnlocked ? (
        <FacilityUnlockCard
          spec={reqSpec}
          isFacilityRouteView={facilityRoute !== null}
          onBuyFacility={onBuyFacility}
        />
      ) : null}

      {showCollectionTabs ? (
        <View style={styles.collectionTabsRow}>
          <Pressable
            onPress={() => onSelectCollectionTab('shop')}
            style={[
              styles.collectionTabPill,
              collectionTab === 'shop' && styles.collectionTabPillActive,
            ]}
          >
            <Text
              style={[
                styles.collectionTabText,
                collectionTab === 'shop' && styles.collectionTabTextActive,
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.78}
            >
              {t('items.detail.collectionTabShop', { count: availableCollectionCount })}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => onSelectCollectionTab('owned')}
            style={[
              styles.collectionTabPill,
              collectionTab === 'owned' && styles.collectionTabPillActive,
            ]}
          >
            <Text
              style={[
                styles.collectionTabText,
                collectionTab === 'owned' && styles.collectionTabTextActive,
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.78}
            >
              {t('items.detail.collectionTabOwned', { count: ownedCollectionCount })}
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
});

const FacilityOwnedCard = memo(function FacilityOwnedCard({
  owned,
  onSell,
}: {
  readonly owned: OwnedItemRecord;
  readonly onSell: (ownedItemId: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const vehicleSpec = findVehicleSpec(owned.itemId);
  const resale = toMoneyString(
    toDecimal(owned.purchasePrice).times(toDecimal(ECONOMY_CONFIG.ITEM_RESALE_FACTOR)),
  );

  return (
    <View style={styles.photoCard}>
      <StableImage source={getVehiclePhoto(owned.itemId)} style={styles.cardPhoto} />
      <View style={styles.photoCardFooter}>
        <View style={styles.itemMeta}>
          <Text style={styles.itemTitle}>{vehicleSpec?.name ?? owned.itemId}</Text>
          <Text style={styles.itemSubtitle}>
            {vehicleSpec ? t(vehicleSpec.subtitleKey) : ''}
          </Text>
        </View>

        <Pressable onPress={() => onSell(owned.id)} style={styles.sellBtn}>
          <Text style={styles.sellBtnLabel}>{t('common.sell')}</Text>
          <Text style={styles.sellBtnPrice}>
            {formatMoney(resale, i18n.language, { compact: true })}
          </Text>
        </Pressable>
      </View>
    </View>
  );
});

const VehicleBuyButton = memo(function VehicleBuyButton({
  itemId,
  price,
  isFacilityUnlocked,
  onBuy,
}: {
  readonly itemId: string;
  readonly price: MoneyString;
  readonly isFacilityUnlocked: boolean;
  readonly onBuy: (id: string) => void;
}) {
  const { i18n } = useTranslation();
  const hasFunds = useCanAfford(price);
  const canBuy = isFacilityUnlocked && hasFunds;

  return (
    <Pressable
      onPress={() => onBuy(itemId)}
      disabled={!canBuy}
      style={[styles.buyBtn, !canBuy && styles.disabledBtn]}
    >
      <Text style={styles.buyBtnText}>
        {formatMoney(price, i18n.language, { compact: true })}
      </Text>
    </Pressable>
  );
});

const VehicleShopCard = memo(function VehicleShopCard({
  spec,
  isFacilityUnlocked,
  onBuy,
}: {
  readonly spec: VehicleItemSpec;
  readonly isFacilityUnlocked: boolean;
  readonly onBuy: (id: string) => void;
}) {
  const { t } = useTranslation();

  return (
    <View style={styles.photoCard}>
      <StableImage source={getVehiclePhoto(spec.id)} style={styles.cardPhoto} />
      <View style={styles.photoCardFooter}>
        <View style={styles.itemMeta}>
          <Text style={styles.itemTitle}>{spec.name}</Text>
          <Text style={styles.itemSubtitle}>{t(spec.subtitleKey)}</Text>
        </View>

        <VehicleBuyButton
          itemId={spec.id}
          price={spec.price}
          isFacilityUnlocked={isFacilityUnlocked}
          onBuy={onBuy}
        />
      </View>
    </View>
  );
});

const CollectionBuyButton = memo(function CollectionBuyButton({
  itemId,
  price,
  onBuy,
}: {
  readonly itemId: string;
  readonly price: MoneyString;
  readonly onBuy: (id: string) => void;
}) {
  const { t } = useTranslation();
  const canBuy = useCanAfford(price);

  return (
    <Pressable
      onPress={() => onBuy(itemId)}
      disabled={!canBuy}
      style={[styles.buyBtn, !canBuy && styles.disabledBtn]}
    >
      <Text style={styles.buyBtnText}>{t('common.buy')}</Text>
    </Pressable>
  );
});

const CollectionItemCard = memo(function CollectionItemCard({
  spec,
  isOwned,
  onBuy,
}: {
  readonly spec: CollectionItemSpec;
  readonly isOwned: boolean;
  readonly onBuy: (id: string) => void;
}) {
  const { t, i18n } = useTranslation();

  return (
    <View style={styles.photoCard}>
      <StableImage source={getCollectionItemPhoto(spec.id)} style={styles.cardPhoto} />
      <View style={styles.photoCardFooter}>
        <View style={styles.itemMeta}>
          <Text style={styles.itemTitle}>{t(spec.nameKey)}</Text>
          <Text style={styles.priceSubtitle}>
            {formatMoney(spec.price, i18n.language, { compact: true })}
          </Text>
        </View>

        {isOwned ? (
          <View style={styles.ownedPill}>
            <CheckCircle2 size={14} color={colors.successAccent} />
            <Text style={styles.ownedPillText}>{t('common.owned')}</Text>
          </View>
        ) : (
          <CollectionBuyButton itemId={spec.id} price={spec.price} onBuy={onBuy} />
        )}
      </View>
    </View>
  );
});

export function ItemsCategoryScreen() {
  const { category = '' } = useLocalSearchParams<{ category: string }>();
  const { t } = useTranslation();

  const ownedFacilities = useGameStore((s) => s.gameState.ownedFacilities);
  const ownedItems = useGameStore((s) => s.gameState.ownedItems);
  const ownedCollectionIds = useGameStore((s) => s.gameState.ownedCollectionIds);

  const buyFacility = useGameStore((s) => s.buyFacility);
  const buyVehicleItem = useGameStore((s) => s.buyVehicleItem);
  const sellVehicleItem = useGameStore((s) => s.sellVehicleItem);
  const buyCollectionItem = useGameStore((s) => s.buyCollectionItem);

  const [collectionTabState, setCollectionTabState] = useState<{
    readonly category: string;
    readonly tab: CollectionTab;
  }>({ category, tab: 'shop' });
  const collectionTab: CollectionTab =
    collectionTabState.category === category ? collectionTabState.tab : 'shop';

  const handleSelectCollectionTab = useCallback(
    (tab: CollectionTab) => {
      setCollectionTabState({ category, tab });
    },
    [category],
  );

  const facilityRoute = isFacilityRoute(category) ? category : null;
  const shopCat = resolveShopCategory(category);
  const collectionCat =
    facilityRoute === null && shopCat === null ? (category as CollectionCategoryId) : null;

  const ownedVehicleItemIds = useMemo(
    () => new Set(ownedItems.map((item) => item.itemId)),
    [ownedItems],
  );

  const ownedCollectionsSet = useMemo(
    () => new Set(ownedCollectionIds),
    [ownedCollectionIds],
  );

  const collectionCounts = useMemo(() => {
    if (!collectionCat) {
      return { available: 0, owned: 0 };
    }
    let available = 0;
    let owned = 0;
    for (const item of COLLECTION_ITEMS) {
      if (item.category !== collectionCat) continue;
      if (ownedCollectionsSet.has(item.id)) {
        owned += 1;
      } else {
        available += 1;
      }
    }
    return { available, owned };
  }, [collectionCat, ownedCollectionsSet]);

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
      return VEHICLE_ITEMS_CATALOG.filter(
        (i) => i.category === shopCat && !ownedVehicleItemIds.has(i.id),
      ).map((spec) => ({
        kind: 'vehicle_shop' as const,
        key: spec.id,
        spec,
      }));
    }

    if (collectionCat) {
      return COLLECTION_ITEMS.filter((i) => {
        if (i.category !== collectionCat) return false;
        const isOwned = ownedCollectionsSet.has(i.id);
        return collectionTab === 'owned' ? isOwned : !isOwned;
      }).map((spec) => ({
        kind: 'collection' as const,
        key: spec.id,
        spec,
        isOwned: ownedCollectionsSet.has(spec.id),
      }));
    }

    return [];
  }, [
    collectionCat,
    collectionTab,
    facilityRoute,
    ownedCollectionsSet,
    ownedFacilities,
    ownedItems,
    ownedVehicleItemIds,
    shopCat,
  ]);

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

  const handleBuyFacility = useCallback(
    (facilityId: FacilityId) => {
      buyFacility(facilityId);
    },
    [buyFacility],
  );

  const handleBuyVehicle = useCallback(
    (itemId: string) => {
      buyVehicleItem(itemId);
    },
    [buyVehicleItem],
  );

  const handleSellVehicle = useCallback(
    (ownedItemId: string) => {
      sellVehicleItem(ownedItemId);
    },
    [sellVehicleItem],
  );

  const handleBuyCollection = useCallback(
    (itemId: string) => {
      buyCollectionItem(itemId);
    },
    [buyCollectionItem],
  );

  const headerElement = useMemo(
    () => (
      <CategoryListHeader
        screenTitle={screenTitle}
        facilityRoute={facilityRoute}
        requiredFacility={requiredFacility}
        isFacilityUnlocked={isFacilityUnlocked}
        showCollectionTabs={collectionCat !== null}
        collectionTab={collectionTab}
        availableCollectionCount={collectionCounts.available}
        ownedCollectionCount={collectionCounts.owned}
        onSelectCollectionTab={handleSelectCollectionTab}
        onBuyFacility={handleBuyFacility}
      />
    ),
    [
      collectionCat,
      collectionCounts.available,
      collectionCounts.owned,
      collectionTab,
      facilityRoute,
      handleBuyFacility,
      handleSelectCollectionTab,
      isFacilityUnlocked,
      requiredFacility,
      screenTitle,
    ],
  );

  const emptyElement = useMemo(() => {
    if (facilityRoute && isFacilityUnlocked) {
      const spec = FACILITIES_CATALOG[facilityRoute];
      return (
        <View style={styles.emptyCard}>
          <Text style={styles.subtitle}>
            {t('items.detail.emptyOwned', { facility: t(spec.nameKey) })}
          </Text>
        </View>
      );
    }

    if (shopCat && requiredFacility) {
      const spec = FACILITIES_CATALOG[requiredFacility];
      return (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyText}>
            {t('items.detail.allShopOwned', { facility: t(spec.nameKey) })}
          </Text>
        </View>
      );
    }

    if (collectionCat) {
      return (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyText}>
            {collectionTab === 'shop'
              ? t('items.detail.allCollectionOwned')
              : t('items.detail.emptyCollectionOwned')}
          </Text>
        </View>
      );
    }

    return undefined;
  }, [collectionCat, collectionTab, facilityRoute, isFacilityUnlocked, requiredFacility, shopCat, t]);

  const renderItem = useCallback(
    ({ item }: { readonly item: CategoryRowItem }) => {
      if (item.kind === 'facility_owned') {
        return <FacilityOwnedCard owned={item.owned} onSell={handleSellVehicle} />;
      }
      if (item.kind === 'vehicle_shop') {
        return (
          <VehicleShopCard
            spec={item.spec}
            isFacilityUnlocked={isFacilityUnlocked}
            onBuy={handleBuyVehicle}
          />
        );
      }
      return (
        <CollectionItemCard
          spec={item.spec}
          isOwned={item.isOwned}
          onBuy={handleBuyCollection}
        />
      );
    },
    [handleBuyCollection, handleBuyVehicle, handleSellVehicle, isFacilityUnlocked],
  );

  return (
    <ScreenContainer scrollable={false} noPadding>
      <FlatList
        data={data}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        ListHeaderComponent={headerElement}
        ListEmptyComponent={emptyElement}
        contentContainerStyle={styles.listContent}
        initialNumToRender={4}
        maxToRenderPerBatch={4}
        windowSize={5}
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
    fontFamily: fontFamilies.bold,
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
    fontFamily: fontFamilies.semibold,
  },
  collectionTabsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  collectionTabPill: {
    flex: 1,
    minWidth: 0,
    backgroundColor: colors.surfaceElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.full,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  collectionTabPillActive: {
    backgroundColor: colors.primarySubtle,
    borderColor: colors.primaryBorder,
  },
  collectionTabText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontFamily: fontFamilies.bold,
    fontSize: 13.5,
    width: '100%',
    textAlign: 'center',
  },
  collectionTabTextActive: {
    color: colors.primaryAccent,
  },
  subtitle: {
    ...typography.body,
    color: colors.textSecondary,
  },
  emptyText: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  lockCard: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.xl,
    padding: spacing.xl,
    alignItems: 'center',
    gap: spacing.md,
  },
  emptyCard: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.xl,
    padding: spacing.xl,
    alignItems: 'center',
  },
  lockTitle: {
    ...typography.body,
    color: colors.textPrimary,
    fontFamily: fontFamilies.semibold,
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
    fontFamily: fontFamilies.bold,
    width: '100%',
    textAlign: 'center',
  },
  photoCard: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.xl,
    overflow: 'hidden',
  },
  cardPhoto: {
    width: '100%',
    height: 185,
    backgroundColor: colors.surfaceElevated,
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
    fontFamily: fontFamilies.bold,
  },
  itemSubtitle: {
    ...typography.caption,
    color: colors.textSecondary,
    fontSize: 13,
  },
  priceSubtitle: {
    ...typography.body,
    color: colors.textSecondary,
    fontFamily: fontFamilies.semibold,
    fontVariant: ['tabular-nums'],
  },
  buyBtn: {
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: 11,
    minWidth: 96,
    flexShrink: 0,
    alignItems: 'center',
  },
  buyBtnText: {
    ...typography.body,
    color: colors.textOnPrimary,
    fontFamily: fontFamilies.bold,
    fontSize: 14,
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  sellBtn: {
    backgroundColor: colors.successSubtle,
    borderColor: colors.successBorder,
    borderWidth: borderWidths.hairline,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    minWidth: 96,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
    flexShrink: 0,
  },
  sellBtnLabel: {
    ...typography.caption,
    fontSize: 11.5,
    color: colors.successAccent,
    fontFamily: fontFamilies.semibold,
    textAlign: 'center',
  },
  sellBtnPrice: {
    ...typography.body,
    fontSize: 14,
    color: colors.successAccent,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  ownedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    gap: 4,
    backgroundColor: colors.successSubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.successBorder,
    borderRadius: radii.full,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
  },
  ownedPillText: {
    ...typography.caption,
    color: colors.successAccent,
    fontFamily: fontFamilies.bold,
  },
  disabledBtn: {
    backgroundColor: colors.surfaceInteractive,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    opacity: 0.56,
  },
});
