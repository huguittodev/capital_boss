import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { Car, Gem, Lock, Plane, Ship } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ScreenContainer } from '@/components/ScreenContainer';
import {
  COLLECTION_CATEGORIES,
  COLLECTION_ITEMS,
  FACILITIES_LIST,
} from '@/config/items';
import { useGameStore } from '@/stores/useGameStore';
import { colors, radii, spacing, typography } from '@/theme';

import { getCollectionCategoryPhoto, getFacilityPhoto } from './itemPhotos';

export function ItemsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const ownedFacilities = useGameStore((s) => s.gameState.ownedFacilities);
  const ownedCollectionIds = useGameStore((s) => s.gameState.ownedCollectionIds);

  const shops = [
    {
      route: '/items/car_showroom' as const,
      label: t('items.shops.car_showroom'),
      icon: <Car size={32} color={colors.textPrimary} />,
    },
    {
      route: '/items/aircraft_shop' as const,
      label: t('items.shops.aircraft_shop'),
      icon: <Plane size={32} color={colors.textPrimary} />,
    },
    {
      route: '/items/yacht_shop' as const,
      label: t('items.shops.yacht_shop'),
      icon: <Ship size={32} color={colors.textPrimary} />,
    },
  ];

  return (
    <ScreenContainer>
      <Text style={styles.screenTitle}>{t('items.title')}</Text>

      {/* Top 3 Facilities (Garage, Hangar, Harbor) with real photos */}
      <View style={styles.facilitiesRow}>
        {FACILITIES_LIST.map((fac) => {
          const isOwned = ownedFacilities.includes(fac.id);
          return (
            <Pressable
              key={fac.id}
              onPress={() => router.push(`/items/${fac.id}`)}
              style={({ pressed }) => [styles.facilityTileWrap, pressed && styles.pressed]}
            >
              <View style={styles.facilityTile}>
                <Image
                  source={getFacilityPhoto(fac.id)}
                  style={StyleSheet.absoluteFill}
                  contentFit="cover"
                  transition={150}
                />
                <LinearGradient
                  colors={
                    isOwned
                      ? ['rgba(15, 23, 42, 0.25)', 'rgba(15, 23, 42, 0.52)']
                      : ['rgba(15, 23, 42, 0.45)', 'rgba(15, 23, 42, 0.72)']
                  }
                  style={StyleSheet.absoluteFill}
                />
                {!isOwned ? (
                  <View style={styles.lockCorner}>
                    <Lock size={14} color="#F8FAFC" />
                  </View>
                ) : null}
                <Text
                  style={styles.facilityLabel}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.75}
                >
                  {t(fac.nameKey)}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>

      {/* 3-Column Shop Strip */}
      <View style={styles.shopsContainer}>
        <View style={styles.shopsIconsRow}>
          {shops.map((shop) => (
            <Pressable
              key={shop.route}
              onPress={() => router.push(shop.route)}
              style={({ pressed }) => [styles.shopCol, pressed && styles.pressed]}
            >
              <View style={styles.shopIconBox}>{shop.icon}</View>
            </Pressable>
          ))}
        </View>
        <LinearGradient
          colors={['#1E293B', '#2563EB', '#3B82F6']}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={styles.shopBottomGradientBar}
        >
          {shops.map((shop) => (
            <Pressable
              key={shop.route}
              onPress={() => router.push(shop.route)}
              style={styles.shopBarItem}
            >
              <Text
                style={styles.shopBarText}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                {shop.label}
              </Text>
            </Pressable>
          ))}
        </LinearGradient>
      </View>

      {/* Collections Grid with real thumbnails */}
      <Text style={styles.sectionTitle}>{t('items.collectionsTitle')}</Text>
      <View style={styles.collectionsGrid}>
        {COLLECTION_CATEGORIES.map((cat) => {
          const totalInCat = COLLECTION_ITEMS.filter((i) => i.category === cat.id);
          const ownedInCat = totalInCat.filter((i) =>
            ownedCollectionIds.includes(i.id),
          ).length;

          return (
            <Pressable
              key={cat.id}
              onPress={() => router.push(`/items/${cat.id}`)}
              style={({ pressed }) => [styles.collectionCard, pressed && styles.pressed]}
            >
              <Image
                source={getCollectionCategoryPhoto(cat.id)}
                style={styles.collectionThumb}
                contentFit="cover"
                transition={150}
              />
              <View style={styles.collectionMeta}>
                <Text
                  style={styles.collectionName}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.78}
                >
                  {t(cat.nameKey)}
                </Text>
                <Text style={styles.collectionCount} numberOfLines={1}>
                  {t('items.collectionsCount', { owned: ownedInCat, total: totalInCat.length })}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.resaleBanner}>
        <Gem size={16} color={colors.primary} />
        <Text style={styles.resaleBannerText}>{t('items.detail.resaleNote')}</Text>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  screenTitle: {
    ...typography.h1,
    fontSize: 30,
    color: colors.textPrimary,
  },
  facilitiesRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  facilityTileWrap: {
    flex: 1,
  },
  facilityTile: {
    height: 112,
    borderRadius: radii.xl,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  lockCorner: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    borderRadius: radii.full,
    padding: 4,
  },
  facilityLabel: {
    ...typography.h2,
    fontSize: 19,
    color: '#FFFFFF',
    fontWeight: '700',
    paddingHorizontal: spacing.xs,
    textAlign: 'center',
    textShadowColor: 'rgba(0, 0, 0, 0.5)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  shopsContainer: {
    borderRadius: radii.xl,
    overflow: 'hidden',
    backgroundColor: colors.surface,
  },
  shopsIconsRow: {
    flexDirection: 'row',
  },
  shopCol: {
    flex: 1,
  },
  shopIconBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.lg,
  },
  shopBottomGradientBar: {
    flexDirection: 'row',
    paddingVertical: 10,
  },
  shopBarItem: {
    flex: 1,
    paddingHorizontal: spacing.xs,
    alignItems: 'center',
  },
  shopBarText: {
    ...typography.caption,
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 12.5,
  },
  sectionTitle: {
    ...typography.h2,
    fontSize: 22,
    color: colors.textPrimary,
    marginTop: spacing.xs,
  },
  collectionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  collectionCard: {
    flexBasis: '47%',
    flexGrow: 1,
    minWidth: 0,
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    overflow: 'hidden',
  },
  collectionThumb: {
    width: '100%',
    height: 102,
    backgroundColor: '#E2E8F0',
  },
  collectionMeta: {
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    gap: 2,
  },
  collectionName: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '700',
    fontSize: 16,
  },
  collectionCount: {
    ...typography.caption,
    color: colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  resaleBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.primarySoft,
    borderRadius: radii.lg,
    padding: spacing.md,
  },
  resaleBannerText: {
    ...typography.caption,
    color: colors.primary,
    flex: 1,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.88,
    transform: [{ scale: 0.985 }],
  },
});
