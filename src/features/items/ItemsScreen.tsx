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
import {
  borderWidths,
  colors,
  financialStyles,
  fontFamilies,
  opacities,
  radii,
  spacing,
  typography,
} from '@/theme';
import { formatMoney } from '@/utils/format';

import { getCollectionCategoryPhoto, getFacilityPhoto } from './itemPhotos';

const RESIDENCE_GRADIENT_COLORS = ['#181523', '#121216'] as const;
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
          {t('profile.residenceCard.title')}
        </Text>

        <View style={styles.residenceMiniBarsRow}>
          {(['gold', 'silver', 'diamond'] as const).map((chamberId) => {
            const ch = residenceSummary.chambers[chamberId];
            const barColor =
              chamberId === 'gold'
                ? colors.prestige
                : chamberId === 'silver'
                  ? '#CBD5E1'
                  : colors.information;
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
          <ArrowUp size={13} color={colors.textSecondary} />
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
      icon: <Car size={26} strokeWidth={1.8} color={colors.textPrimary} />,
    },
    {
      route: '/items/aircraft_shop' as const,
      label: t('items.shops.aircraft_shop'),
      icon: <Plane size={26} strokeWidth={1.8} color={colors.textPrimary} />,
    },
    {
      route: '/items/yacht_shop' as const,
      label: t('items.shops.yacht_shop'),
      icon: <Ship size={26} strokeWidth={1.8} color={colors.textPrimary} />,
    },
  ];

  return (
    <ScreenContainer>
      <Text style={styles.screenTitle}>{t('items.title')}</Text>

      {/* Top 3 Facilities (Garage, Hangar, Harbor) */}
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
                      ? ['rgba(10, 10, 12, 0.20)', 'rgba(10, 10, 12, 0.72)']
                      : ['rgba(10, 10, 12, 0.44)', 'rgba(10, 10, 12, 0.82)']
                  }
                  style={StyleSheet.absoluteFill}
                />
                {!isOwned ? (
                  <View style={styles.lockCorner}>
                    <Lock size={13} color={colors.textPrimary} />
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
        {shops.map((shop, index) => (
          <Pressable
            key={shop.route}
            onPress={() => router.push(shop.route)}
            style={({ pressed }) => [
              styles.shopCol,
              index < shops.length - 1 && styles.shopColDivider,
              pressed && styles.pressed,
            ]}
          >
            <View style={styles.shopIconBox}>{shop.icon}</View>
            <View style={styles.shopBarItem}>
              <Text
                style={styles.shopBarText}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.74}
              >
                {shop.label}
              </Text>
            </View>
          </Pressable>
        ))}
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
        <Gem size={16} color={colors.primaryAccent} />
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
    height: 112,
    borderRadius: radii.xl,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderStrong,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  lockCorner: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: colors.glassElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderStrong,
    borderRadius: radii.full,
    padding: 4,
  },
  facilityLabel: {
    ...typography.h3,
    color: colors.textPrimary,
    paddingHorizontal: spacing.xs,
    textAlign: 'center',
    textShadowColor: 'rgba(0, 0, 0, 0.72)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
  },
  shopsContainer: {
    flexDirection: 'row',
    borderRadius: radii.xl,
    overflow: 'hidden',
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
  },
  shopCol: {
    flex: 1,
    minWidth: 0,
  },
  shopColDivider: {
    borderRightWidth: borderWidths.hairline,
    borderRightColor: colors.borderSubtle,
  },
  shopIconBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.lg,
  },
  shopBarItem: {
    paddingVertical: 10,
    paddingHorizontal: 4,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceElevated,
    borderTopWidth: borderWidths.hairline,
    borderTopColor: colors.primaryBorder,
  },
  shopBarText: {
    ...typography.caption,
    fontSize: 11,
    lineHeight: 14,
    color: colors.primaryAccent,
    fontFamily: fontFamilies.semibold,
    textAlign: 'center',
    width: '100%',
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
    flexBasis: '47%',
    flexGrow: 1,
    minWidth: 0,
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.xl,
    overflow: 'hidden',
  },
  collectionThumb: {
    width: '100%',
    height: 104,
    backgroundColor: colors.surfaceElevated,
  },
  collectionMeta: {
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    gap: 2,
  },
  collectionName: {
    ...typography.cardTitle,
    color: colors.textPrimary,
  },
  collectionCount: {
    ...typography.caption,
    color: colors.textMuted,
    ...financialStyles.tabularValue,
  },
  resaleBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.primarySubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.primaryBorder,
    borderRadius: radii.lg,
    padding: spacing.md,
  },
  resaleBannerText: {
    ...typography.caption,
    color: colors.primaryAccent,
    flex: 1,
    fontFamily: fontFamilies.semibold,
  },
  pressed: {
    opacity: opacities.pressed,
    transform: [{ scale: 0.988 }],
  },
  residenceCard: {
    flexDirection: 'row',
    height: 132,
    borderRadius: radii.xl,
    borderWidth: borderWidths.hairline,
    borderColor: colors.prestigeBorder,
    overflow: 'hidden',
    backgroundColor: colors.surface,
  },
  residencePhotoWrap: {
    width: '40%',
    height: '100%',
    backgroundColor: colors.surfaceElevated,
  },
  residenceInfoPanel: {
    flex: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  residenceTitle: {
    ...typography.h3,
    color: colors.textPrimary,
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
    backgroundColor: colors.surfaceInteractive,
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
    color: colors.textSecondary,
    ...financialStyles.tabularValue,
  },
  residenceValue: {
    ...typography.metric,
    fontSize: 18,
    color: colors.prestige,
  },
});
