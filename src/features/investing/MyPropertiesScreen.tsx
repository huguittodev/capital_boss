import { useRouter } from 'expo-router';
import { Building2, CheckCircle2, Crown, Home, MapPin } from '@/components/icons';
import { memo, useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { PageHeader } from '@/components/PageHeader';
import { ScreenContainer } from '@/components/ScreenContainer';
import { StableImage } from '@/components/StableImage';
import { ECONOMY_CONFIG } from '@/config/economy';
import { findRealEstateSpec } from '@/config/markets';
import {
  getPropertyCurrentMetrics,
  getRealEstateSummary,
  type OwnedProperty,
  type PropertyArchetypeId,
  type PropertyRenovationTrack,
} from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { borderWidths, colors, fontFamilies, radii, spacing, typography } from '@/theme';
import { formatMoney } from '@/utils/format';

import { PropertyRenovationModal } from './components/PropertyRenovationModal';
import { PropertySaleConfirmModal } from './components/PropertySaleConfirmModal';
import { getPropertyPhoto } from './propertyPhotos';

function ArchetypeIcon({ archetype }: { readonly archetype: PropertyArchetypeId }) {
  if (archetype === 'commercial') {
    return <Building2 size={12} color={colors.textSecondary} />;
  }
  if (archetype === 'luxury') {
    return <Crown size={12} color={colors.gold} />;
  }
  return <Home size={12} color={colors.textSecondary} />;
}

const OwnedPropertyCard = memo(function OwnedPropertyCard({
  owned,
  onOpenRenovate,
  onOpenSell,
}: {
  readonly owned: OwnedProperty;
  readonly onOpenRenovate: (id: string) => void;
  readonly onOpenSell: (id: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const spec = findRealEstateSpec(owned.propertyId);
  const metrics = getPropertyCurrentMetrics(owned);
  if (!spec || !metrics) return null;

  const isMaxLevel = owned.upgradeLevel >= ECONOMY_CONFIG.REAL_ESTATE_MAX_UPGRADES;

  const renovationParts: string[] = [];
  if (metrics.legacyUpgradeCount > 0) {
    renovationParts.push(
      t('investing.realEstate.portfolio.legacyCount', { count: metrics.legacyUpgradeCount }),
    );
  }
  if (metrics.rentalUpgradeCount > 0) {
    renovationParts.push(
      t('investing.realEstate.portfolio.rentalCount', { count: metrics.rentalUpgradeCount }),
    );
  }
  if (metrics.valueUpgradeCount > 0) {
    renovationParts.push(
      t('investing.realEstate.portfolio.valueCount', { count: metrics.valueUpgradeCount }),
    );
  }

  return (
    <View style={styles.card}>
      <StableImage source={getPropertyPhoto(owned.propertyId)} style={styles.cardPhoto} />
      <View style={styles.cardBody}>
        <View style={styles.meta}>
          <Text style={styles.propName}>{t(spec.nameKey)}</Text>
          <View style={styles.cityRow}>
            <MapPin size={13} color={colors.primaryAccent} />
            <Text style={styles.cityText}>{t(spec.cityKey)}</Text>
          </View>
          <View style={styles.chipsRow}>
            <View style={styles.archetypePill}>
              <ArchetypeIcon archetype={metrics.archetype} />
              <Text style={styles.archetypeText}>
                {t(`investing.realEstate.archetypes.${metrics.archetype}`)}
              </Text>
            </View>
            <View style={styles.levelPill}>
              <Text style={styles.levelText}>
                {t('investing.realEstate.portfolio.renovationsCount', {
                  level: owned.upgradeLevel,
                  max: ECONOMY_CONFIG.REAL_ESTATE_MAX_UPGRADES,
                })}
              </Text>
            </View>
          </View>
        </View>

        <Text style={styles.rentHero}>
          {t('investing.propertyDetail.rentPerHour', {
            amount: formatMoney(metrics.hourlyRent, i18n.language, { compact: true }),
          })}
        </Text>

        {renovationParts.length > 0 ? (
          <Text style={styles.renovationBreakdown}>{renovationParts.join(' • ')}</Text>
        ) : null}

        <View style={styles.actionsRow}>
          <Pressable
            onPress={() => onOpenRenovate(owned.propertyId)}
            disabled={isMaxLevel}
            accessibilityRole="button"
            accessibilityState={{ disabled: isMaxLevel }}
            style={({ pressed }) => [
              styles.upgradeBtn,
              isMaxLevel && styles.disabledBtn,
              pressed && !isMaxLevel && styles.pressed,
            ]}
          >
            <Text
              style={[styles.upgradeBtnText, isMaxLevel && styles.disabledBtnText]}
              maxFontSizeMultiplier={1.3}
            >
              {isMaxLevel
                ? t('investing.realEstate.portfolio.maxLevelCta')
                : t('investing.realEstate.portfolio.renovateCta')}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => onOpenSell(owned.propertyId)}
            accessibilityRole="button"
            style={({ pressed }) => [styles.sellBtn, pressed && styles.pressed]}
          >
            <Text style={styles.sellBtnText} maxFontSizeMultiplier={1.3}>
              {t('investing.realEstate.portfolio.sellCta', {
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
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const ownedProperties = useGameStore((s) => s.gameState.ownedProperties);
  const gameState = useGameStore((s) => s.gameState);
  const executeRealEstateRenovate = useGameStore((s) => s.executeRealEstateRenovate);
  const executeRealEstateSell = useGameStore((s) => s.executeRealEstateSell);

  const [renovatingId, setRenovatingId] = useState<string | null>(null);
  const [sellingId, setSellingId] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<{
    readonly title: string;
    readonly subtitle?: string;
  } | null>(null);

  const summary = useMemo(
    () => getRealEstateSummary(gameState),
    [gameState],
  );

  const handleConfirmRenovate = useCallback(
    (propertyId: string, track: PropertyRenovationTrack) => {
      const spec = findRealEstateSpec(propertyId);
      const res = executeRealEstateRenovate(propertyId, track);
      setRenovatingId(null);
      if (res.ok && spec) {
        setFeedbackBanner({
          title: t('investing.realEstate.renovation.successSummary', {
            name: t(spec.nameKey),
            level: res.property.upgradeLevel,
            max: ECONOMY_CONFIG.REAL_ESTATE_MAX_UPGRADES,
            addedRent: formatMoney(res.addedHourlyRent, i18n.language, { compact: true }),
          }),
          subtitle: t('investing.realEstate.renovation.successResaleNote', {
            value: formatMoney(res.newResaleValue, i18n.language, { compact: true }),
          }),
        });
      }
    },
    [executeRealEstateRenovate, i18n.language, t],
  );

  const handleConfirmSell = useCallback(
    (propertyId: string) => {
      const spec = findRealEstateSpec(propertyId);
      const res = executeRealEstateSell(propertyId);
      setSellingId(null);
      if (res.ok && spec) {
        setFeedbackBanner({
          title: t('investing.realEstate.sale.successSummary', {
            name: t(spec.nameKey),
            price: formatMoney(res.resaleValue, i18n.language, { compact: true }),
          }),
        });
      }
    },
    [executeRealEstateSell, i18n.language, t],
  );

  return (
    <ScreenContainer>
      <PageHeader title={t('investing.myProperties')} />

      {feedbackBanner ? (
        <Pressable
          onPress={() => setFeedbackBanner(null)}
          accessibilityRole="button"
          style={styles.feedbackBanner}
        >
          <CheckCircle2 size={16} color={colors.successAccent} />
          <View style={styles.feedbackTextCol}>
            <Text style={styles.feedbackTitle}>{feedbackBanner.title}</Text>
            {feedbackBanner.subtitle ? (
              <Text style={styles.feedbackSubtitle}>{feedbackBanner.subtitle}</Text>
            ) : null}
          </View>
        </Pressable>
      ) : null}

      {ownedProperties.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>{t('investing.emptyProperties')}</Text>
          <Text style={styles.emptyHint}>{t('investing.realEstate.portfolio.emptyHint')}</Text>
          <Pressable
            onPress={() => router.replace('/investing/real-estate')}
            style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressed]}
          >
            <Text style={styles.primaryBtnText} maxFontSizeMultiplier={1.35}>
              {t('investing.realEstate.portfolio.browseMarketCta')}
            </Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.list}>
          <View style={styles.summaryCard}>
            <View style={styles.summaryHeader}>
              <Text style={styles.summaryTitle}>
                {t('investing.realEstate.portfolio.summaryTitle')}
              </Text>
              <View style={styles.countPill}>
                <Text style={styles.countPillText}>{summary.ownedCount}</Text>
              </View>
            </View>

            <View style={styles.summaryStatsRow}>
              <View style={styles.summaryStat}>
                <Text style={styles.summaryStatLabel}>
                  {t('investing.realEstate.portfolio.totalRentLabel')}
                </Text>
                <Text
                  style={styles.summaryRentVal}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.78}
                >
                  {formatMoney(summary.totalHourlyRent, i18n.language, { compact: true })}
                </Text>
              </View>

              <View style={styles.summaryStat}>
                <Text style={styles.summaryStatLabel}>
                  {t('investing.realEstate.portfolio.saleValueLabel')}
                </Text>
                <Text
                  style={styles.summaryValueVal}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.78}
                >
                  {formatMoney(summary.totalResaleValue, i18n.language, { compact: true })}
                </Text>
              </View>
            </View>

            <Text style={styles.summaryHint}>
              {t('investing.realEstate.portfolio.saleValueHint')}
            </Text>
          </View>

          {ownedProperties.map((owned) => (
            <OwnedPropertyCard
              key={owned.propertyId}
              owned={owned}
              onOpenRenovate={setRenovatingId}
              onOpenSell={setSellingId}
            />
          ))}
        </View>
      )}

      <PropertyRenovationModal
        key={renovatingId ?? 'closed'}
        propertyId={renovatingId}
        onClose={() => setRenovatingId(null)}
        onConfirm={handleConfirmRenovate}
      />

      <PropertySaleConfirmModal
        propertyId={sellingId}
        onClose={() => setSellingId(null)}
        onConfirm={handleConfirmSell}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  feedbackBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.successSubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.successBorder,
    borderRadius: radii.lg,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  feedbackTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  feedbackTitle: {
    ...typography.caption,
    color: colors.successAccent,
    fontFamily: fontFamilies.bold,
  },
  feedbackSubtitle: {
    ...typography.micro,
    color: colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  emptyCard: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.xl,
    padding: spacing.xl,
    alignItems: 'center',
    gap: spacing.sm,
  },
  emptyTitle: {
    ...typography.h2,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  emptyHint: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: spacing.xs,
  },
  primaryBtn: {
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    minHeight: 44,
    paddingHorizontal: spacing.xl,
    paddingVertical: 12,
    justifyContent: 'center',
  },
  primaryBtnText: {
    ...typography.body,
    color: colors.textOnPrimary,
    fontFamily: fontFamilies.bold,
    textAlign: 'center',
  },
  summaryCard: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderStrong,
    borderRadius: radii.xl,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  summaryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  summaryTitle: {
    ...typography.h2,
    color: colors.textPrimary,
    flexShrink: 1,
  },
  countPill: {
    backgroundColor: colors.primarySubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.primaryBorder,
    borderRadius: radii.full,
    paddingHorizontal: 10,
    paddingVertical: 2,
  },
  countPillText: {
    ...typography.caption,
    color: colors.primaryAccent,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
  },
  summaryStatsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  summaryStat: {
    flex: 1,
    minWidth: 120,
    gap: 2,
  },
  summaryStatLabel: {
    ...typography.micro,
    color: colors.textMuted,
  },
  summaryRentVal: {
    ...typography.h2,
    color: colors.successAccent,
    fontVariant: ['tabular-nums'],
  },
  summaryValueVal: {
    ...typography.h2,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  summaryHint: {
    ...typography.micro,
    color: colors.textMuted,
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
    gap: spacing.sm,
  },
  meta: {
    minWidth: 0,
    gap: 4,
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
    flex: 1,
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginTop: 2,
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
  levelPill: {
    backgroundColor: colors.primarySubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.primaryBorder,
    borderRadius: radii.full,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  levelText: {
    ...typography.micro,
    color: colors.primaryAccent,
    fontVariant: ['tabular-nums'],
  },
  rentHero: {
    ...typography.h2,
    color: colors.successAccent,
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  renovationBreakdown: {
    ...typography.caption,
    color: colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  actionsRow: {
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  upgradeBtn: {
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    minHeight: 44,
    paddingVertical: 12,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  upgradeBtnText: {
    ...typography.body,
    color: colors.textOnPrimary,
    fontFamily: fontFamilies.bold,
    textAlign: 'center',
  },
  sellBtn: {
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.borderStrong,
    borderWidth: borderWidths.hairline,
    borderRadius: radii.md,
    minHeight: 44,
    paddingVertical: 11,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sellBtnText: {
    ...typography.body,
    color: colors.textPrimary,
    fontFamily: fontFamilies.semibold,
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  disabledBtn: {
    backgroundColor: colors.surfaceInteractive,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
  },
  disabledBtnText: {
    color: colors.textDisabled,
  },
  pressed: {
    opacity: 0.85,
  },
});
