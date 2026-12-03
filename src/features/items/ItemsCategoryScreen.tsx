import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams } from 'expo-router';
import { CheckCircle2, Lock } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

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
} from '@/config/items';
import {
  gteMoney,
  toDecimal,
  toMoneyString,
  type FacilityId,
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

export function ItemsCategoryScreen() {
  const { category = '' } = useLocalSearchParams<{ category: string }>();
  const { t, i18n } = useTranslation();

  const gameState = useGameStore((s) => s.gameState);
  const buyFacility = useGameStore((s) => s.buyFacility);
  const buyVehicleItem = useGameStore((s) => s.buyVehicleItem);
  const sellVehicleItem = useGameStore((s) => s.sellVehicleItem);
  const buyCollectionItem = useGameStore((s) => s.buyCollectionItem);

  const renderBalanceSubheader = () => (
    <Text style={styles.balanceSub}>
      {t('earnings.balanceLabel')}{' '}
      <Text style={styles.balanceVal}>
        {formatMoney(gameState.profile.balance, i18n.language, { compact: false })}
      </Text>
    </Text>
  );

  const renderFacilityInventory = (facilityId: FacilityId) => {
    const spec = FACILITIES_CATALOG[facilityId];
    const isUnlocked = gameState.ownedFacilities.includes(facilityId);
    const canUnlock = gteMoney(gameState.profile.balance, spec.cost);
    const ownedInFacility = gameState.ownedItems.filter(
      (i) => i.category === spec.unlocksCategory,
    );

    return (
      <>
        <PageHeader title={t(spec.nameKey)} />
        {renderBalanceSubheader()}

        <View style={styles.facilityHero}>
          <Image
            source={getFacilityPhoto(facilityId)}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={150}
          />
          <LinearGradient
            colors={['rgba(15, 23, 42, 0.28)', 'rgba(15, 23, 42, 0.72)']}
            style={StyleSheet.absoluteFill}
          />
          <Text style={styles.facilityHeroText}>{t(spec.descriptionKey)}</Text>
        </View>

        {!isUnlocked ? (
          <View style={styles.lockCard}>
            <Lock size={28} color={colors.textSecondary} />
            <Text style={styles.lockTitle}>
              {t('items.detail.unlockFirst', {
                facility: t(spec.nameKey),
                cost: formatMoney(spec.cost, i18n.language, { compact: true }),
              })}
            </Text>
            <Pressable
              onPress={() => buyFacility(facilityId)}
              disabled={!canUnlock}
              style={[styles.primaryBtn, !canUnlock && styles.disabledBtn]}
            >
              <Text style={styles.primaryBtnText}>
                {t('items.detail.unlockBtn', {
                  facility: t(spec.nameKey),
                  cost: formatMoney(spec.cost, i18n.language, { compact: true }),
                })}
              </Text>
            </Pressable>
          </View>
        ) : ownedInFacility.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.subtitle}>
              {t('items.detail.emptyOwned', { facility: t(spec.nameKey) })}
            </Text>
          </View>
        ) : (
          <View style={styles.list}>
            {ownedInFacility.map((owned) => {
              const vehicleSpec = findVehicleSpec(owned.itemId);
              const resale = toMoneyString(
                toDecimal(owned.purchasePrice).times(toDecimal(ECONOMY_CONFIG.ITEM_RESALE_FACTOR)),
              );

              return (
                <View key={owned.id} style={styles.photoCard}>
                  <Image
                    source={getVehiclePhoto(owned.itemId)}
                    style={styles.cardPhoto}
                    contentFit="cover"
                    cachePolicy="memory-disk"
                    transition={150}
                  />
                  <View style={styles.photoCardFooter}>
                    <View style={styles.itemMeta}>
                      <Text style={styles.itemTitle}>{vehicleSpec?.name ?? owned.itemId}</Text>
                      <Text style={styles.itemSubtitle}>
                        {vehicleSpec ? t(vehicleSpec.subtitleKey) : ''}
                      </Text>
                      {vehicleSpec && Number(vehicleSpec.charterHourlyRevenue) > 0 ? (
                        <Text style={styles.emeraldCaption}>
                          {t('items.detail.charterYield', {
                            amount: formatMoney(vehicleSpec.charterHourlyRevenue, i18n.language, {
                              compact: true,
                            }),
                          })}
                        </Text>
                      ) : null}
                    </View>

                    <Pressable
                      onPress={() => sellVehicleItem(owned.id)}
                      style={styles.sellBtn}
                    >
                      <Text style={styles.sellBtnText}>
                        {t('items.detail.sellFor', {
                          price: formatMoney(resale, i18n.language, { compact: true }),
                        })}
                      </Text>
                    </Pressable>
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </>
    );
  };

  const renderVehicleShop = (vehicleCat: VehicleCategory) => {
    const reqFacility: FacilityId =
      vehicleCat === 'car' ? 'garage' : vehicleCat === 'aircraft' ? 'hangar' : 'harbor';
    const facilitySpec = FACILITIES_CATALOG[reqFacility];
    const facilityOwned = gameState.ownedFacilities.includes(reqFacility);
    const canUnlockFacility = gteMoney(gameState.profile.balance, facilitySpec.cost);
    const items = VEHICLE_ITEMS_CATALOG.filter((i) => i.category === vehicleCat);

    const shopTitleKey =
      vehicleCat === 'car'
        ? 'items.shops.car_showroom'
        : vehicleCat === 'aircraft'
          ? 'items.shops.aircraft_shop'
          : 'items.shops.yacht_shop';

    return (
      <>
        <PageHeader title={t(shopTitleKey)} />
        {renderBalanceSubheader()}

        {!facilityOwned ? (
          <View style={styles.lockCard}>
            <Lock size={24} color={colors.gold} />
            <Text style={styles.lockTitle}>
              {t('items.detail.unlockFirst', {
                facility: t(facilitySpec.nameKey),
                cost: formatMoney(facilitySpec.cost, i18n.language, { compact: true }),
              })}
            </Text>
            <Pressable
              onPress={() => buyFacility(reqFacility)}
              disabled={!canUnlockFacility}
              style={[styles.primaryBtn, !canUnlockFacility && styles.disabledBtn]}
            >
              <Text style={styles.primaryBtnText}>
                {t('items.detail.unlockBtn', {
                  facility: t(facilitySpec.nameKey),
                  cost: formatMoney(facilitySpec.cost, i18n.language, { compact: true }),
                })}
              </Text>
            </Pressable>
          </View>
        ) : null}

        <View style={styles.list}>
          {items.map((item) => {
            const canBuy = facilityOwned && gteMoney(gameState.profile.balance, item.price);
            const ownedCount = gameState.ownedItems.filter((o) => o.itemId === item.id).length;

            return (
              <View key={item.id} style={styles.photoCard}>
                <Image
                  source={getVehiclePhoto(item.id)}
                  style={styles.cardPhoto}
                  contentFit="cover"
                  cachePolicy="memory-disk"
                  transition={150}
                />
                <View style={styles.photoCardFooter}>
                  <View style={styles.itemMeta}>
                    <Text style={styles.itemTitle}>{item.name}</Text>
                    <Text style={styles.itemSubtitle}>
                      {t(item.subtitleKey)}
                      {ownedCount > 0 ? ` • ${t('common.owned')}: ${ownedCount}` : ''}
                    </Text>
                    {Number(item.charterHourlyRevenue) > 0 ? (
                      <Text style={styles.emeraldCaption}>
                        {t('items.detail.charterYield', {
                          amount: formatMoney(item.charterHourlyRevenue, i18n.language, {
                            compact: true,
                          }),
                        })}
                      </Text>
                    ) : null}
                  </View>

                  <Pressable
                    onPress={() => buyVehicleItem(item.id)}
                    disabled={!canBuy}
                    style={[styles.buyBtn, !canBuy && styles.disabledBtn]}
                  >
                    <Text style={styles.buyBtnText}>
                      {formatMoney(item.price, i18n.language, { compact: true })}
                    </Text>
                  </Pressable>
                </View>
              </View>
            );
          })}
        </View>
      </>
    );
  };

  const renderCollectionCategory = (collectionCat: CollectionCategoryId) => {
    const meta = COLLECTION_CATEGORIES.find((c) => c.id === collectionCat);
    const items = COLLECTION_ITEMS.filter((i) => i.category === collectionCat);

    return (
      <>
        <PageHeader title={meta ? t(meta.nameKey) : collectionCat} />
        {renderBalanceSubheader()}

        <View style={styles.list}>
          {items.map((item) => {
            const isOwned = gameState.ownedCollectionIds.includes(item.id);
            const canBuy = !isOwned && gteMoney(gameState.profile.balance, item.price);

            return (
              <View key={item.id} style={styles.photoCard}>
                <Image
                  source={getCollectionItemPhoto(item.id)}
                  style={styles.cardPhoto}
                  contentFit="cover"
                  cachePolicy="memory-disk"
                  transition={150}
                />
                <View style={styles.photoCardFooter}>
                  <View style={styles.itemMeta}>
                    <Text style={styles.itemTitle}>{t(item.nameKey)}</Text>
                    <Text style={styles.priceSubtitle}>
                      {formatMoney(item.price, i18n.language, { compact: true })}
                    </Text>
                  </View>

                  {isOwned ? (
                    <View style={styles.ownedPill}>
                      <CheckCircle2 size={14} color={colors.emeraldDark} />
                      <Text style={styles.ownedPillText}>{t('common.owned')}</Text>
                    </View>
                  ) : (
                    <Pressable
                      onPress={() => buyCollectionItem(item.id)}
                      disabled={!canBuy}
                      style={[styles.buyBtn, !canBuy && styles.disabledBtn]}
                    >
                      <Text style={styles.buyBtnText}>{t('common.buy')}</Text>
                    </Pressable>
                  )}
                </View>
              </View>
            );
          })}
        </View>
      </>
    );
  };

  const shopCat = resolveShopCategory(category);

  return (
    <ScreenContainer>
      {isFacilityRoute(category)
        ? renderFacilityInventory(category)
        : shopCat !== null
          ? renderVehicleShop(shopCat)
          : renderCollectionCategory(category as CollectionCategoryId)}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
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
    alignItems: 'center',
  },
  primaryBtnText: {
    ...typography.body,
    color: '#FFFFFF',
    fontWeight: '700',
  },
  list: {
    gap: spacing.lg,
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
