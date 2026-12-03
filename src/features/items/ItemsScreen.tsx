import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import {
  Anchor,
  Car,
  Coins,
  Crown,
  Gem,
  Lock,
  Palette,
  Palmtree,
  Plane,
  Ship,
  Warehouse,
} from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ScreenContainer } from '@/components/ScreenContainer';
import {
  COLLECTION_CATEGORIES,
  COLLECTION_ITEMS,
  FACILITIES_LIST,
  type CollectionCategoryId,
} from '@/config/items';
import type { FacilityId } from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { colors, radii, spacing, typography } from '@/theme';

function FacilityIcon({ id }: { readonly id: FacilityId }) {
  switch (id) {
    case 'garage':
      return <Car size={26} color="#FFFFFF" />;
    case 'hangar':
      return <Warehouse size={26} color="#FFFFFF" />;
    case 'harbor':
      return <Anchor size={26} color="#FFFFFF" />;
  }
}

function CollectionIcon({ id, color }: { readonly id: CollectionCategoryId; readonly color: string }) {
  switch (id) {
    case 'coins':
      return <Coins size={28} color={color} />;
    case 'paintings':
      return <Palette size={28} color={color} />;
    case 'retro_cars':
      return <Car size={28} color={color} />;
    case 'jewelry':
      return <Crown size={28} color={color} />;
    case 'islands':
      return <Palmtree size={28} color={color} />;
  }
}

export function ItemsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const gameState = useGameStore((s) => s.gameState);

  const shops = [
    {
      route: '/items/car_showroom' as const,
      label: t('items.shops.car_showroom'),
      icon: <Car size={28} color={colors.textPrimary} />,
    },
    {
      route: '/items/aircraft_shop' as const,
      label: t('items.shops.aircraft_shop'),
      icon: <Plane size={28} color={colors.textPrimary} />,
    },
    {
      route: '/items/yacht_shop' as const,
      label: t('items.shops.yacht_shop'),
      icon: <Ship size={28} color={colors.textPrimary} />,
    },
  ];

  return (
    <ScreenContainer>
      <Text style={styles.screenTitle}>{t('items.title')}</Text>

      {/* Top 3 Facilities (Garage, Hangar, Harbor) */}
      <View style={styles.facilitiesRow}>
        {FACILITIES_LIST.map((fac) => {
          const isOwned = gameState.ownedFacilities.includes(fac.id);
          return (
            <Pressable
              key={fac.id}
              onPress={() => router.push(`/items/${fac.id}`)}
              style={({ pressed }) => [styles.facilityTileWrap, pressed && styles.pressed]}
            >
              <LinearGradient
                colors={isOwned ? [fac.accentColor, '#0F172A'] : ['#475569', '#1E293B']}
                style={styles.facilityTile}
              >
                <View style={styles.facilityTop}>
                  <FacilityIcon id={fac.id} />
                  {!isOwned ? <Lock size={14} color="#CBD5E1" /> : null}
                </View>
                <Text style={styles.facilityLabel}>{t(fac.nameKey)}</Text>
              </LinearGradient>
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
              <View style={styles.shopBlueBar}>
                <Text style={styles.shopBarText} numberOfLines={1}>
                  {shop.label}
                </Text>
              </View>
            </Pressable>
          ))}
        </View>
      </View>

      {/* Collections Grid */}
      <Text style={styles.sectionTitle}>{t('items.collectionsTitle')}</Text>
      <View style={styles.collectionsGrid}>
        {COLLECTION_CATEGORIES.map((cat) => {
          const totalInCat = COLLECTION_ITEMS.filter((i) => i.category === cat.id);
          const ownedInCat = totalInCat.filter((i) =>
            gameState.ownedCollectionIds.includes(i.id),
          ).length;

          return (
            <Pressable
              key={cat.id}
              onPress={() => router.push(`/items/${cat.id}`)}
              style={({ pressed }) => [styles.collectionCard, pressed && styles.pressed]}
            >
              <View style={[styles.collectionIconCircle, { backgroundColor: `${cat.accentColor}1A` }]}>
                <CollectionIcon id={cat.id} color={cat.accentColor} />
              </View>
              <Text style={styles.collectionName}>{t(cat.nameKey)}</Text>
              <Text style={styles.collectionCount}>
                {t('items.collectionsCount', { owned: ownedInCat, total: totalInCat.length })}
              </Text>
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
    height: 106,
    borderRadius: radii.xl,
    padding: spacing.md,
    justifyContent: 'space-between',
  },
  facilityTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  facilityLabel: {
    ...typography.body,
    color: '#FFFFFF',
    fontWeight: '700',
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
  shopBlueBar: {
    backgroundColor: colors.primary,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
    alignItems: 'center',
  },
  shopBarText: {
    ...typography.caption,
    color: '#FFFFFF',
    fontWeight: '700',
  },
  sectionTitle: {
    ...typography.h2,
    color: colors.textPrimary,
    marginTop: spacing.xs,
  },
  collectionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  collectionCard: {
    width: '48%',
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: spacing.lg,
    alignItems: 'center',
    gap: spacing.xs,
  },
  collectionIconCircle: {
    width: 56,
    height: 56,
    borderRadius: radii.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  collectionName: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '700',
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
    fontWeight: '500',
  },
  pressed: {
    opacity: 0.82,
  },
});
