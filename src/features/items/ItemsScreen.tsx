import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { ArrowUp, Car, Gem, Lock, Plane, Ship } from 'lucide-react-native';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ScreenContainer } from '@/components/ScreenContainer';
import { StableImage } from '@/components/StableImage';
import {
  COLLECTION_CATEGORIES,
  COLLECTION_ITEMS,
  FACILITIES_LIST,
} from '@/config/items';
import { getResidenceVaultSummary } from '@/engine';
import { getEstatePhoto } from '@/features/residence/residencePhotos';
import { useGameStore } from '@/stores/useGameStore';
import { colors, radii, spacing, typography } from '@/theme';
import { formatMoney } from '@/utils/format';

import { getCollectionCategoryPhoto, getFacilityPhoto } from './itemPhotos';

const RESIDENCE_GRADIENT_COLORS = ['#0F766E', '#0E7490', '#1E293B'] as const;
const GRADIENT_START = { x: 0, y: 0 } as const;
const GRADIENT_END = { x: 1, y: 1 } as const;

const ResidenceHubCard = memo(function ResidenceHubCard() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const residence = useGameStore((s) => s.gameState.residence);
  const market = useGameStore((s) => s.gameState.market);
  const residenceSummary = getResidenceVaultSummary(residence, market);

  return (
    <Pressable
      onPress={() => router.push('/residence')}
      style={({ pressed }) => [styles.residenceCard, pressed && styles.pressed]}
    >
      <View style={styles.residencePhotoWrap}>
        <StableImage source={getEstatePhoto(residence.estateId)} style={StyleSheet.absoluteFill} />
      </View>
      <LinearGradient
        colors={RESIDENCE_GRADIENT_COLORS}
        start={GRADIENT_START}
        end={GRADIENT_END}
        style={styles.residenceInfoPanel}
      >
        <Text style={styles.residenceTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
          {t('items.residenceCard.title')}
        </Text>

        <View style={styles.residenceMiniBarsRow}>
          {(['gold', 'silver', 'diamond'] as const).map((chamberId) => {
            const ch = residenceSummary.chambers[chamberId];
            const barColor =
              chamberId === 'gold'
                ? '#F59E0B'
                : chamberId === 'silver'
                  ? '#CBD5E1'
                  : '#38BDF8';
            return (
              <View key={chamberId} style={styles.residenceMiniTrack}>
                <View
                  style={[
                    styles.residenceMiniFill,
                    {
                      width: `${Math.min(100, Math.max(0, ch.fillPct))}%`,
                      backgroundColor: barColor,
                    },
                  ]}
                />
              </View>
            );
          })}
        </View>

        <View style={styles.residenceUpgradesRow}>
          <ArrowUp size={13} color="rgba(255,255,255,0.85)" />
          <Text style={styles.residenceUpgradesText}>
            {residenceSummary.totalExpansionsCount}
          </Text>
        </View>

        <Text
          style={styles.residenceValue}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.72}
        >
          {formatMoney(residenceSummary.totalValue, i18n.language, { compact: true })}
        </Text>
      </LinearGradient>
    </Pressable>
  );
});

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
                <StableImage source={getFacilityPhoto(fac.id)} style={StyleSheet.absoluteFill} />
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

      {/* Residence & Vault Split Hub Card */}
      <ResidenceHubCard />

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
              <StableImage
                source={getCollectionCategoryPhoto(cat.id)}
                style={styles.collectionThumb}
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
  residenceCard: {
    flexDirection: 'row',
    height: 132,
    borderRadius: radii.xl,
    overflow: 'hidden',
    backgroundColor: colors.surface,
  },
  residencePhotoWrap: {
    width: '40%',
    height: '100%',
    backgroundColor: '#CBD5E1',
  },
  residenceInfoPanel: {
    flex: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  residenceTitle: {
    ...typography.h2,
    fontSize: 18,
    color: '#FFFFFF',
    fontWeight: '700',
  },
  residenceMiniBarsRow: {
    width: '100%',
    flexDirection: 'row',
    gap: 6,
  },
  residenceMiniTrack: {
    flex: 1,
    height: 5,
    borderRadius: radii.full,
    backgroundColor: 'rgba(255,255,255,0.22)',
    overflow: 'hidden',
  },
  residenceMiniFill: {
    height: '100%',
    borderRadius: radii.full,
  },
  residenceUpgradesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  residenceUpgradesText: {
    ...typography.caption,
    color: 'rgba(255,255,255,0.9)',
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  residenceValue: {
    ...typography.h2,
    fontSize: 19,
    color: '#FFFFFF',
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
});
