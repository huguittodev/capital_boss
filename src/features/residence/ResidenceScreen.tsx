import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { ArrowRight, CheckCircle2, Crown, Gem, Shield } from '@/components/icons';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { LiveStickyBalanceFooter, useCanAfford } from '@/components/LiveBalance';
import { PageHeader } from '@/components/PageHeader';
import { ScreenContainer } from '@/components/ScreenContainer';
import { StableImage } from '@/components/StableImage';
import {
  ESTATE_CATALOG,
  RESIDENCE_SECURITY_CONFIG,
  VAULT_COMMODITY_CATALOG,
} from '@/config/livingEconomy';
import {
  getResidenceVaultSummary,
  subMoney,
  type EstateId,
  type MoneyString,
} from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { borderWidths, colors, fontFamilies, radii, spacing, typography } from '@/theme';
import { formatInteger, formatMoney } from '@/utils/format';

import { getEstatePhoto } from './residencePhotos';

const HERO_OVERLAY_COLORS = ['rgba(3, 3, 3, 0.20)', 'rgba(3, 3, 3, 0.86)'] as const;

const EstateHeroCard = memo(function EstateHeroCard({
  estateId,
  totalValue,
}: {
  readonly estateId: EstateId | null;
  readonly totalValue: MoneyString;
}) {
  const { t, i18n } = useTranslation();

  return (
    <View style={styles.estatePhotoHero}>
      <StableImage source={getEstatePhoto(estateId)} style={StyleSheet.absoluteFill} />
      <LinearGradient colors={HERO_OVERLAY_COLORS} style={styles.heroOverlay}>
        <Text style={styles.heroLabel}>{t('residence.totalValuation')}</Text>
        <Text
          style={styles.heroAmount}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.65}
        >
          {formatMoney(totalValue, i18n.language, { compact: false })}
        </Text>
      </LinearGradient>
    </View>
  );
});

const SecurityUpgradeButton = memo(function SecurityUpgradeButton({
  nextCost,
  nextLevel,
  onUpgrade,
}: {
  readonly nextCost: MoneyString | null;
  readonly nextLevel: number;
  readonly onUpgrade: () => void;
}) {
  const { t, i18n } = useTranslation();
  const canAfford = useCanAfford(nextCost);
  const disabled = nextCost === null || !canAfford;

  return (
    <Pressable
      onPress={onUpgrade}
      disabled={disabled}
      style={[styles.primaryBtn, disabled && styles.disabledBtn]}
    >
      <Text
        style={styles.primaryBtnText}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.75}
      >
        {nextCost === null
          ? t('common.maxLevel')
          : t('residence.securityUpgradeBtn', {
              next: nextLevel,
              cost: formatMoney(nextCost, i18n.language, { compact: true }),
            })}
      </Text>
    </Pressable>
  );
});

const EstateBuyButton = memo(function EstateBuyButton({
  estateId,
  purchaseCost,
  isUpgrade,
  onBuy,
}: {
  readonly estateId: EstateId;
  readonly purchaseCost: MoneyString;
  readonly isUpgrade: boolean;
  readonly onBuy: (id: EstateId) => void;
}) {
  const { t, i18n } = useTranslation();
  const canBuy = useCanAfford(purchaseCost);

  return (
    <Pressable
      onPress={() => onBuy(estateId)}
      disabled={!canBuy}
      style={[styles.smallPrimaryBtn, !canBuy && styles.disabledBtn]}
    >
      <Text style={styles.smallPrimaryText}>
        {isUpgrade
          ? t('residence.upgradeDiffLabel', {
              cost: formatMoney(purchaseCost, i18n.language, { compact: true }),
            })
          : t('residence.buyEstateBtn', {
              cost: formatMoney(purchaseCost, i18n.language, { compact: true }),
            })}
      </Text>
    </Pressable>
  );
});

export function ResidenceScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();

  const residence = useGameStore((s) => s.gameState.residence);
  const market = useGameStore((s) => s.gameState.market);
  const buyEstate = useGameStore((s) => s.buyEstate);
  const upgradeResidenceSecurity = useGameStore((s) => s.upgradeResidenceSecurity);

  const summary = getResidenceVaultSummary(residence, market);
  const currentEstateSpec = residence.estateId
    ? ESTATE_CATALOG.find((e) => e.id === residence.estateId)
    : undefined;
  const liquidationPct = Math.round(Number(summary.liquidationFactor) * 10000) / 100;

  return (
    <View style={styles.root}>
      <ScreenContainer>
        <PageHeader title={t('residence.title')} />

        {/* Photographic Residence Hero & Valuation */}
        <EstateHeroCard estateId={residence.estateId} totalValue={summary.totalValue} />

        {/* Vault Chambers Card ("In the vault") */}
        <LinearGradient colors={['#121216', '#1C1C21', '#242429']} style={styles.vaultCard}>
          <View style={styles.vaultHeaderRow}>
            <View style={styles.flex1}>
              <Text style={styles.vaultCaption}>{t('residence.inTheVault')}</Text>
              <Text
                style={styles.vaultTotal}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.72}
              >
                {formatMoney(summary.vaultValue, i18n.language, { compact: false })}
              </Text>
            </View>
            <View style={styles.vaultStatsPill}>
              <Text style={styles.vaultStatsText}>
                {formatInteger(summary.usedSlots, i18n.language)}/
                {formatInteger(summary.maxSlots, i18n.language)}
              </Text>
            </View>
          </View>

          {VAULT_COMMODITY_CATALOG.map((spec) => {
            const chSummary = summary.chambers[spec.id];
            return (
              <Pressable
                key={spec.id}
                onPress={() => router.push(`/residence/${spec.id}`)}
                style={({ pressed }) => [styles.chamberTile, pressed && styles.pressed]}
              >
                <View style={styles.chamberTopRow}>
                  <View style={styles.chamberNameWrap}>
                    <Gem size={17} color={spec.accentColor} />
                    <Text style={styles.chamberName}>{t(spec.nameKey)}</Text>
                  </View>
                  <View style={styles.managePill}>
                    <Text style={styles.managePillText}>{t('residence.manageBtn')}</Text>
                    <ArrowRight size={13} color="#FFFFFF" />
                  </View>
                </View>

                <View style={styles.chamberMetricsRow}>
                  <Text
                    style={styles.chamberValue}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.75}
                  >
                    {formatMoney(chSummary.totalValue, i18n.language, { compact: false })}
                  </Text>
                  <Text style={styles.chamberFillText}>
                    {formatInteger(chSummary.ownedUnits, i18n.language)}/
                    {formatInteger(chSummary.capacityUnits, i18n.language)}
                  </Text>
                </View>

                <View style={styles.chamberProgressTrack}>
                  <View
                    style={[
                      styles.chamberProgressFill,
                      {
                        width: `${Math.min(100, Math.max(0, chSummary.fillPct))}%`,
                        backgroundColor: spec.accentColor,
                      },
                    ]}
                  />
                </View>
              </Pressable>
            );
          })}
        </LinearGradient>

        {/* Private Security Upgrades */}
        {currentEstateSpec ? (
          <View style={styles.card}>
            <View style={styles.cardTop}>
              <Shield size={20} color={colors.primaryAccent} />
              <View style={styles.flex1}>
                <Text style={styles.cardTitle}>
                  {t('residence.securityCardTitle')} (Lv. {residence.securityLevel}/
                  {RESIDENCE_SECURITY_CONFIG.MAX_SECURITY_LEVEL})
                </Text>
                <Text style={styles.mutedText}>
                  {t('residence.securityCardDesc')} ({liquidationPct}%)
                </Text>
              </View>
            </View>
            <SecurityUpgradeButton
              nextCost={summary.nextSecurityCost}
              nextLevel={residence.securityLevel + 1}
              onUpgrade={upgradeResidenceSecurity}
            />
          </View>
        ) : (
          <View style={styles.emptyNoticeCard}>
            <Text style={styles.mutedText}>{t('residence.noEstateOwned')}</Text>
          </View>
        )}

        {/* Luxury Estates Catalog */}
        <View style={styles.sectionBlock}>
          <Text style={styles.sectionTitle}>{t('residence.estatesSectionTitle')}</Text>

          {ESTATE_CATALOG.map((spec) => {
            const isOwned = residence.estateId === spec.id;
            const isLowerTier =
              currentEstateSpec !== undefined && spec.tierOrder < currentEstateSpec.tierOrder;
            const purchaseCost = currentEstateSpec
              ? subMoney(spec.price, currentEstateSpec.price)
              : spec.price;

            return (
              <View key={spec.id} style={styles.card}>
                <View style={styles.cardTop}>
                  <Crown size={20} color={isOwned ? colors.prestige : colors.primaryAccent} />
                  <View style={styles.flex1}>
                    <Text style={styles.cardTitle}>{t(spec.nameKey)}</Text>
                    <Text style={styles.mutedText}>{t(spec.descriptionKey)}</Text>
                  </View>
                </View>

                <View style={styles.rowBetween}>
                  <Text style={styles.slotsBadge}>
                    {t('residence.chamberMaxTag', {
                      gold: spec.maxChamberCapacity.gold,
                      silver: spec.maxChamberCapacity.silver,
                      diamond: spec.maxChamberCapacity.diamond,
                    })}
                  </Text>

                  {isOwned ? (
                    <View style={styles.ownedPill}>
                      <CheckCircle2 size={14} color={colors.successAccent} />
                      <Text style={styles.ownedPillText}>{t('residence.ownedBadge')}</Text>
                    </View>
                  ) : isLowerTier ? (
                    <Text style={styles.mutedText}>{t('residence.lowerTierTag')}</Text>
                  ) : (
                    <EstateBuyButton
                      estateId={spec.id}
                      purchaseCost={purchaseCost}
                      isUpgrade={currentEstateSpec !== undefined}
                      onBuy={buyEstate}
                    />
                  )}
                </View>
              </View>
            );
          })}
        </View>
      </ScreenContainer>

      <LiveStickyBalanceFooter />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  estatePhotoHero: {
    height: 168,
    borderRadius: radii.xl,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderStrong,
    overflow: 'hidden',
    backgroundColor: colors.surfaceElevated,
  },
  heroOverlay: {
    flex: 1,
    padding: spacing.lg,
    justifyContent: 'flex-end',
    gap: 4,
  },
  heroLabel: {
    ...typography.caption,
    color: colors.textOnDarkMuted,
  },
  heroAmount: {
    ...typography.display,
    color: '#FFFFFF',
    fontVariant: ['tabular-nums'],
  },
  vaultCard: {
    borderRadius: radii.xl,
    borderWidth: borderWidths.hairline,
    borderColor: colors.primaryBorder,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  vaultHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.xs,
  },
  vaultCaption: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  vaultTotal: {
    ...typography.h1,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  vaultStatsPill: {
    backgroundColor: colors.primarySubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.primaryBorder,
    paddingHorizontal: spacing.md,
    paddingVertical: 5,
    borderRadius: radii.full,
  },
  vaultStatsText: {
    ...typography.caption,
    color: colors.primaryAccent,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
  },
  chamberTile: {
    backgroundColor: colors.glassSurface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderSubtle,
    borderRadius: radii.lg,
    padding: spacing.md,
    gap: spacing.xs,
  },
  chamberTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  chamberNameWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  chamberName: {
    ...typography.body,
    color: '#FFFFFF',
    fontFamily: fontFamilies.bold,
  },
  managePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  managePillText: {
    ...typography.caption,
    color: '#FFFFFF',
    fontFamily: fontFamilies.bold,
  },
  chamberMetricsRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  chamberValue: {
    ...typography.h2,
    color: '#FFFFFF',
    fontVariant: ['tabular-nums'],
    flex: 1,
  },
  chamberFillText: {
    ...typography.caption,
    color: 'rgba(255,255,255,0.75)',
    fontVariant: ['tabular-nums'],
  },
  chamberProgressTrack: {
    height: 6,
    borderRadius: radii.full,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    overflow: 'hidden',
  },
  chamberProgressFill: {
    height: '100%',
    borderRadius: radii.full,
  },
  sectionBlock: {
    gap: spacing.sm,
  },
  sectionTitle: {
    ...typography.h2,
    color: colors.textPrimary,
  },
  card: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.xl,
    padding: spacing.lg,
    gap: spacing.md,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  flex1: {
    flex: 1,
    minWidth: 0,
  },
  cardTitle: {
    ...typography.body,
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
  },
  mutedText: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  rowBetween: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  slotsBadge: {
    ...typography.caption,
    color: colors.primaryAccent,
    fontFamily: fontFamilies.bold,
    flexShrink: 1,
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
    paddingVertical: 5,
  },
  ownedPillText: {
    ...typography.caption,
    color: colors.successAccent,
    fontFamily: fontFamilies.bold,
  },
  primaryBtn: {
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    paddingVertical: 13,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
  },
  primaryBtnText: {
    ...typography.body,
    color: colors.textOnPrimary,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
    width: '100%',
    textAlign: 'center',
  },
  smallPrimaryBtn: {
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 9,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  smallPrimaryText: {
    ...typography.caption,
    color: colors.textOnPrimary,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  disabledBtn: {
    backgroundColor: colors.surfaceInteractive,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    opacity: 0.65,
  },
  emptyNoticeCard: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.lg,
    padding: spacing.md,
  },
  pressed: {
    opacity: 0.88,
  },
});
