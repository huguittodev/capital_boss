import { useRouter } from 'expo-router';
import { MapPin } from 'lucide-react-native';
import { memo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useCanAfford } from '@/components/LiveBalance';
import { PageHeader } from '@/components/PageHeader';
import { ScreenContainer } from '@/components/ScreenContainer';
import { StableImage } from '@/components/StableImage';
import { findRealEstateSpec } from '@/config/markets';
import {
  getPropertyCurrentMetrics,
  type MoneyString,
  type OwnedProperty,
} from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { borderWidths, colors, fontFamilies, radii, spacing, typography } from '@/theme';
import { formatMoney } from '@/utils/format';

import { getPropertyPhoto } from './propertyPhotos';

const PropertyUpgradeButton = memo(function PropertyUpgradeButton({
  propertyId,
  nextUpgradeCost,
  onUpgrade,
}: {
  readonly propertyId: string;
  readonly nextUpgradeCost: MoneyString | null;
  readonly onUpgrade: (id: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const canUpgrade = useCanAfford(nextUpgradeCost);
  const disabled = nextUpgradeCost === null || !canUpgrade;

  return (
    <Pressable
      onPress={() => onUpgrade(propertyId)}
      disabled={disabled}
      style={[styles.upgradeBtn, disabled && styles.disabledBtn]}
    >
      <Text
        style={styles.upgradeBtnText}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.75}
      >
        {nextUpgradeCost === null
          ? t('common.maxLevel')
          : t('investing.propertyDetail.upgradeBtn', {
              cost: formatMoney(nextUpgradeCost, i18n.language, {
                compact: true,
              }),
            })}
      </Text>
    </Pressable>
  );
});

const OwnedPropertyCard = memo(function OwnedPropertyCard({
  owned,
  onUpgrade,
  onSell,
}: {
  readonly owned: OwnedProperty;
  readonly onUpgrade: (id: string) => void;
  readonly onSell: (id: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const spec = findRealEstateSpec(owned.propertyId);
  const metrics = getPropertyCurrentMetrics(owned);
  if (!spec || !metrics) return null;

  return (
    <View style={styles.card}>
      <StableImage source={getPropertyPhoto(owned.propertyId)} style={styles.cardPhoto} />
      <View style={styles.cardBody}>
        <View style={styles.meta}>
          <Text style={styles.propName}>{t(spec.nameKey)}</Text>
          <View style={styles.cityRow}>
            <MapPin size={14} color={colors.primaryAccent} />
            <Text style={styles.cityText}>
              {t(spec.cityKey)} •{' '}
              {t('investing.propertyDetail.upgradeLevel', {
                level: owned.upgradeLevel,
              })}
            </Text>
          </View>
        </View>

        <Text style={styles.rentHero}>
          {t('investing.propertyDetail.rentPerHour', {
            amount: formatMoney(metrics.hourlyRent, i18n.language, { compact: true }),
          })}
        </Text>

        <View style={styles.actionsRow}>
          <PropertyUpgradeButton
            propertyId={owned.propertyId}
            nextUpgradeCost={metrics.nextUpgradeCost}
            onUpgrade={onUpgrade}
          />

          <Pressable onPress={() => onSell(owned.propertyId)} style={styles.sellBtn}>
            <Text
              style={styles.sellBtnText}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
            >
              {t('investing.propertyDetail.sellBtn', {
                price: formatMoney(metrics.resaleValue, i18n.language, { compact: true }),
              })}
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
});

export function MyPropertiesScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const ownedProperties = useGameStore((s) => s.gameState.ownedProperties);
  const upgradeRealEstateProperty = useGameStore((s) => s.upgradeRealEstateProperty);
  const sellRealEstateProperty = useGameStore((s) => s.sellRealEstateProperty);

  const handleUpgrade = useCallback(
    (propertyId: string) => {
      upgradeRealEstateProperty(propertyId);
    },
    [upgradeRealEstateProperty],
  );

  const handleSell = useCallback(
    (propertyId: string) => {
      sellRealEstateProperty(propertyId);
    },
    [sellRealEstateProperty],
  );

  return (
    <ScreenContainer>
      <PageHeader title={t('investing.myProperties')} />

      {ownedProperties.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyText}>{t('investing.emptyProperties')}</Text>
          <Pressable
            onPress={() => router.replace('/investing/real-estate')}
            style={styles.primaryBtn}
          >
            <Text style={styles.primaryBtnText}>{t('investing.realEstateTitle')}</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.list}>
          {ownedProperties.map((owned) => (
            <OwnedPropertyCard
              key={owned.propertyId}
              owned={owned}
              onUpgrade={handleUpgrade}
              onSell={handleSell}
            />
          ))}
        </View>
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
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
  primaryBtn: {
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    paddingHorizontal: spacing.xl,
    paddingVertical: 12,
  },
  primaryBtnText: {
    ...typography.body,
    color: colors.textOnPrimary,
    fontFamily: fontFamilies.bold,
  },
  list: {
    gap: spacing.md,
  },
  card: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.xl,
    overflow: 'hidden',
  },
  cardPhoto: {
    width: '100%',
    height: 150,
    backgroundColor: colors.surfaceElevated,
  },
  cardBody: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  meta: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  propName: {
    ...typography.h2,
    color: colors.textPrimary,
  },
  cityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  cityText: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  rentHero: {
    ...typography.h2,
    color: colors.successAccent,
    fontVariant: ['tabular-nums'],
  },
  actionsRow: {
    gap: spacing.sm,
  },
  upgradeBtn: {
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    paddingVertical: 12,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
  },
  upgradeBtnText: {
    ...typography.body,
    color: colors.textOnPrimary,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
    width: '100%',
    textAlign: 'center',
  },
  sellBtn: {
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.borderStrong,
    borderWidth: borderWidths.hairline,
    borderRadius: radii.md,
    paddingVertical: 11,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
  },
  sellBtnText: {
    ...typography.body,
    color: colors.textPrimary,
    fontFamily: fontFamilies.semibold,
    fontVariant: ['tabular-nums'],
    width: '100%',
    textAlign: 'center',
  },
  disabledBtn: {
    backgroundColor: colors.surfaceInteractive,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    opacity: 0.68,
  },
});
