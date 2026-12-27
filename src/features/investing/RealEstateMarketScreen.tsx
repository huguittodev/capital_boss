import { Building2, Crown, Home, MapPin } from '@/components/icons';
import { useRouter } from 'expo-router';
import { memo, useCallback, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { LiveBalanceLine, useCanAfford } from '@/components/LiveBalance';
import { PageHeader } from '@/components/PageHeader';
import { ScreenContainer } from '@/components/ScreenContainer';
import { StableImage } from '@/components/StableImage';
import { REAL_ESTATE_CATALOG, type RealEstateSpec } from '@/config/markets';
import {
  getPropertyEstimatedRentRange,
  gteMoney,
  toDecimal,
  type MoneyString,
  type PropertyArchetypeId,
  type PropertyDemandLevel,
} from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { borderWidths, colors, fontFamilies, radii, spacing, typography } from '@/theme';
import { formatPropertyListPrice, formatRealEstateRentRange } from '@/utils/format';

import {
  PropertyAcquiredModal,
  type PropertyAcquiredModalData,
} from './components/PropertyAcquiredModal';
import { getPropertyPhoto } from './propertyPhotos';

type PropertySortMode = 'cheap_first' | 'expensive_first';

const keyExtractor = (item: RealEstateSpec) => item.id;

function ArchetypeIcon({ archetype }: { readonly archetype: PropertyArchetypeId }) {
  if (archetype === 'commercial') {
    return <Building2 size={12} color={colors.textSecondary} />;
  }
  if (archetype === 'luxury') {
    return <Crown size={12} color={colors.gold} />;
  }
  return <Home size={12} color={colors.textSecondary} />;
}

function getDemandBadgeStyle(demand: PropertyDemandLevel) {
  if (demand === 'high') {
    return styles.demandPillHigh;
  }
  if (demand === 'low') {
    return styles.demandPillLow;
  }
  return styles.demandPillMedium;
}

function getDemandTextStyle(demand: PropertyDemandLevel) {
  if (demand === 'high') {
    return styles.demandTextHigh;
  }
  if (demand === 'low') {
    return styles.demandTextLow;
  }
  return styles.demandTextMedium;
}

const PropertyBuyButton = memo(function PropertyBuyButton({
  propertyId,
  propertyName,
  price,
  priceText,
  onBuy,
  fullWidth,
}: {
  readonly propertyId: string;
  readonly propertyName: string;
  readonly price: MoneyString;
  readonly priceText: string;
  readonly onBuy: (id: string) => void;
  readonly fullWidth: boolean;
}) {
  const { t } = useTranslation();
  const canBuy = useCanAfford(price);

  return (
    <Pressable
      onPress={() => onBuy(propertyId)}
      disabled={!canBuy}
      accessibilityRole="button"
      accessibilityState={{ disabled: !canBuy }}
      accessibilityLabel={t('investing.realEstate.market.buyA11y', {
        name: propertyName,
        price: priceText,
      })}
      style={({ pressed }) => [
        styles.buyBtn,
        fullWidth && styles.actionBtnFull,
        !canBuy && styles.buyBtnDisabled,
        pressed && canBuy && styles.pressed,
      ]}
    >
      <Text
        style={[styles.buyBtnText, !canBuy && styles.buyBtnTextDisabled]}
        maxFontSizeMultiplier={1.3}
      >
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
  previouslyOwned,
  isNarrow,
  onBuy,
}: {
  readonly spec: RealEstateSpec;
  readonly previouslyOwned: boolean;
  readonly isNarrow: boolean;
  readonly onBuy: (id: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const propertyName = t(spec.nameKey);
  const priceText = formatPropertyListPrice(spec.price, i18n.language);
  const range = useMemo(() => getPropertyEstimatedRentRange(spec), [spec]);
  const formattedRange = useMemo(
    () => formatRealEstateRentRange(range.estimatedMinRent, range.estimatedMaxRent, i18n.language),
    [i18n.language, range.estimatedMaxRent, range.estimatedMinRent],
  );

  return (
    <View style={styles.card}>
      <View style={styles.photoWrap}>
        <StableImage source={getPropertyPhoto(spec.id)} style={styles.photo} />
        {!previouslyOwned ? <PropertyNewBadge price={spec.price} /> : null}
      </View>

      <View style={[styles.cardBody, isNarrow && styles.cardBodyStacked]}>
        <View style={styles.cardLeft}>
          <Text style={styles.price} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.78}>
            {priceText}
          </Text>

          <Text style={styles.propName}>{propertyName}</Text>

          <View style={styles.locationRow}>
            <MapPin size={14} color={colors.primaryAccent} />
            <Text style={styles.locationText}>{t(spec.cityKey)}</Text>
          </View>

          <View style={styles.rentEstimateBlock}>
            <Text style={styles.rentEstimateLabel}>
              {t('investing.realEstate.market.estimatedRentLabel')}
            </Text>
            <Text style={styles.rentEstimateValue}>
              {t('investing.realEstate.market.estimatedRentRange', {
                range: formattedRange.rangeText,
              })}
            </Text>
          </View>

          <View style={styles.chipsRow}>
            <View style={styles.archetypePill}>
              <ArchetypeIcon archetype={spec.archetype} />
              <Text style={styles.archetypeText}>
                {t(`investing.realEstate.archetypes.${spec.archetype}`)}
              </Text>
            </View>

            <View style={[styles.demandPill, getDemandBadgeStyle(spec.demand)]}>
              <Text style={[styles.demandText, getDemandTextStyle(spec.demand)]}>
                {t(`investing.realEstate.demand.${spec.demand}`)}
              </Text>
            </View>
          </View>
        </View>

        <PropertyBuyButton
          propertyId={spec.id}
          propertyName={propertyName}
          price={spec.price}
          priceText={priceText}
          onBuy={onBuy}
          fullWidth={isNarrow}
        />
      </View>
    </View>
  );
});

export function RealEstateMarketScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isNarrow = width < 360;
  const [sortMode, setSortMode] = useState<PropertySortMode>('cheap_first');
  const [acquiredData, setAcquiredData] = useState<PropertyAcquiredModalData | null>(null);
  const buyingRef = useRef(false);

  const ownedProperties = useGameStore((s) => s.gameState.ownedProperties);
  const ownedPropertyHistory = useGameStore((s) => s.gameState.ownedPropertyHistory);
  const balance = useGameStore((s) => s.gameState.profile.balance);
  const executeRealEstateBuy = useGameStore((s) => s.executeRealEstateBuy);

  const ownedSet = useMemo(
    () => new Set(ownedProperties.map((p) => p.propertyId)),
    [ownedProperties],
  );
  const historySet = useMemo(
    () => new Set(ownedPropertyHistory ?? []),
    [ownedPropertyHistory],
  );

  const availableCatalog = useMemo(() => {
    const list = REAL_ESTATE_CATALOG.filter((item) => !ownedSet.has(item.id));
    list.sort((a, b) => {
      const pa = toDecimal(a.price);
      const pb = toDecimal(b.price);
      return sortMode === 'expensive_first' ? pb.comparedTo(pa) : pa.comparedTo(pb);
    });
    return list;
  }, [ownedSet, sortMode]);

  const hasAffordableAvailable = useMemo(
    () => availableCatalog.some((item) => gteMoney(balance, item.price)),
    [availableCatalog, balance],
  );

  const handleBuyProperty = useCallback(
    (propertyId: string) => {
      if (buyingRef.current) return;
      buyingRef.current = true;
      try {
        const res = executeRealEstateBuy(propertyId);
        if (res.ok) {
          setAcquiredData({
            propertyId,
            actualHourlyRent: res.actualHourlyRent,
            estimatedMinRent: res.estimatedMinRent,
            estimatedMaxRent: res.estimatedMaxRent,
            totalHourlyRentAfter: res.totalHourlyRentAfter,
          });
        }
      } finally {
        buyingRef.current = false;
      }
    },
    [executeRealEstateBuy],
  );

  const renderItem = useCallback(
    ({ item }: { readonly item: RealEstateSpec }) => (
      <PropertyMarketCard
        spec={item}
        previouslyOwned={historySet.has(item.id)}
        isNarrow={isNarrow}
        onBuy={handleBuyProperty}
      />
    ),
    [handleBuyProperty, historySet, isNarrow],
  );

  const listHeader = useMemo(() => {
    if (availableCatalog.length > 0 && !hasAffordableAvailable) {
      return (
        <View style={styles.infoBanner}>
          <Text style={styles.infoBannerText}>
            {t('investing.realEstate.market.noneAffordableBanner')}
          </Text>
        </View>
      );
    }
    return null;
  }, [availableCatalog.length, hasAffordableAvailable, t]);

  return (
    <ScreenContainer scrollable={false} noPadding>
      <View style={styles.headerWrap}>
        <PageHeader title={t('investing.realEstateTitle')} />
        <LiveBalanceLine style={styles.balanceSub} valueStyle={styles.balanceVal} compact={false} />

        <View style={styles.pillsRow}>
          <Pressable
            onPress={() => setSortMode('expensive_first')}
            accessibilityRole="button"
            accessibilityState={{ selected: sortMode === 'expensive_first' }}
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
            accessibilityRole="button"
            accessibilityState={{ selected: sortMode === 'cheap_first' }}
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

      {availableCatalog.length === 0 ? (
        <View style={styles.emptyWrap}>
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>
              {t('investing.realEstate.market.allOwnedBanner')}
            </Text>
            <Pressable
              onPress={() => router.replace('/investing/my-properties')}
              accessibilityRole="button"
              style={({ pressed }) => [styles.emptyCtaBtn, pressed && styles.pressed]}
            >
              <Text style={styles.emptyCtaText} maxFontSizeMultiplier={1.35}>
                {t('investing.myProperties')}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <FlatList
          data={availableCatalog}
          keyExtractor={keyExtractor}
          renderItem={renderItem}
          ListHeaderComponent={listHeader ?? undefined}
          contentContainerStyle={styles.listContent}
          initialNumToRender={5}
          windowSize={5}
        />
      )}

      <PropertyAcquiredModal data={acquiredData} onClose={() => setAcquiredData(null)} />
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
    minHeight: 38,
    justifyContent: 'center',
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
  infoBanner: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  infoBannerText: {
    ...typography.caption,
    color: colors.textSecondary,
    textAlign: 'center',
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
    height: 196,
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
  cardBodyStacked: {
    flexDirection: 'column',
    alignItems: 'stretch',
  },
  cardLeft: {
    flex: 1,
    minWidth: 0,
    gap: 5,
  },
  price: {
    ...typography.h1,
    fontSize: 23,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  propName: {
    ...typography.bodyMedium,
    color: colors.textPrimary,
    fontFamily: fontFamilies.semibold,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  locationText: {
    ...typography.caption,
    color: colors.textSecondary,
    flex: 1,
  },
  rentEstimateBlock: {
    marginTop: 2,
    gap: 1,
  },
  rentEstimateLabel: {
    ...typography.micro,
    color: colors.textMuted,
  },
  rentEstimateValue: {
    ...typography.bodyMedium,
    color: colors.successAccent,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginTop: 4,
  },
  archetypePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.surfaceElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.full,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  archetypeText: {
    ...typography.micro,
    color: colors.textSecondary,
  },
  demandPill: {
    borderWidth: borderWidths.hairline,
    borderRadius: radii.full,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  demandPillHigh: {
    backgroundColor: colors.successSubtle,
    borderColor: colors.successBorder,
  },
  demandPillMedium: {
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.border,
  },
  demandPillLow: {
    backgroundColor: colors.warningSubtle,
    borderColor: colors.warningBorder,
  },
  demandText: {
    ...typography.micro,
  },
  demandTextHigh: {
    color: colors.successAccent,
  },
  demandTextMedium: {
    color: colors.textSecondary,
  },
  demandTextLow: {
    color: colors.warning,
  },
  buyBtn: {
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    minWidth: 102,
    minHeight: 44,
    flexShrink: 0,
    paddingVertical: 12,
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionBtnFull: {
    width: '100%',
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
  emptyWrap: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  emptyCard: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.xl,
    padding: spacing.xl,
    alignItems: 'center',
    gap: spacing.md,
  },
  emptyText: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  emptyCtaBtn: {
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    minHeight: 44,
    paddingHorizontal: spacing.xl,
    paddingVertical: 12,
    justifyContent: 'center',
  },
  emptyCtaText: {
    ...typography.body,
    color: colors.textOnPrimary,
    fontFamily: fontFamilies.bold,
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.85,
  },
});
