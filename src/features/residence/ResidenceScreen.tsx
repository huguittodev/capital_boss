import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { ArrowRight, CheckCircle2, Crown, Gem, Shield } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { PageHeader } from '@/components/PageHeader';
import { ScreenContainer } from '@/components/ScreenContainer';
import {
  ESTATE_CATALOG,
  RESIDENCE_SECURITY_CONFIG,
  VAULT_COMMODITY_CATALOG,
} from '@/config/livingEconomy';
import {
  getResidenceVaultSummary,
  gteMoney,
  subMoney,
} from '@/engine';
import { StickyBalanceFooter } from '@/features/businesses/BusinessesScreen';
import { useGameStore } from '@/stores/useGameStore';
import { colors, radii, spacing, typography } from '@/theme';
import { formatMoney } from '@/utils/format';

import { getEstatePhoto } from './residencePhotos';

export function ResidenceScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();

  const residence = useGameStore((s) => s.gameState.residence);
  const market = useGameStore((s) => s.gameState.market);
  const balance = useGameStore((s) => s.gameState.profile.balance);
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
        <View style={styles.estatePhotoHero}>
          <Image
            source={getEstatePhoto(residence.estateId)}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={150}
          />
          <LinearGradient
            colors={['rgba(15, 23, 42, 0.15)', 'rgba(15, 23, 42, 0.78)']}
            style={styles.heroOverlay}
          >
            <Text style={styles.heroLabel}>{t('residence.totalValuation')}</Text>
            <Text
              style={styles.heroAmount}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.65}
            >
              {formatMoney(summary.totalValue, i18n.language, { compact: false })}
            </Text>
          </LinearGradient>
        </View>

        {/* Vault Chambers Card ("In the vault") */}
        <LinearGradient colors={['#0F766E', '#155E75', '#1E293B']} style={styles.vaultCard}>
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
                {summary.usedSlots.toLocaleString(i18n.language)}/
                {summary.maxSlots.toLocaleString(i18n.language)}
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
                    {chSummary.ownedUnits.toLocaleString(i18n.language)}/
                    {chSummary.capacityUnits.toLocaleString(i18n.language)}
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
              <Shield size={20} color={colors.primary} />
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
            <Pressable
              onPress={upgradeResidenceSecurity}
              disabled={
                summary.nextSecurityCost === null || !gteMoney(balance, summary.nextSecurityCost)
              }
              style={[
                styles.primaryBtn,
                (summary.nextSecurityCost === null ||
                  !gteMoney(balance, summary.nextSecurityCost)) &&
                  styles.disabledBtn,
              ]}
            >
              <Text
                style={styles.primaryBtnText}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                {summary.nextSecurityCost === null
                  ? t('common.maxLevel')
                  : t('residence.securityUpgradeBtn', {
                      next: residence.securityLevel + 1,
                      cost: formatMoney(summary.nextSecurityCost, i18n.language, {
                        compact: true,
                      }),
                    })}
              </Text>
            </Pressable>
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
            const canBuy = !isOwned && !isLowerTier && gteMoney(balance, purchaseCost);

            return (
              <View key={spec.id} style={styles.card}>
                <View style={styles.cardTop}>
                  <Crown size={20} color={isOwned ? colors.gold : colors.primary} />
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
                      <CheckCircle2 size={14} color={colors.emeraldDark} />
                      <Text style={styles.ownedPillText}>{t('residence.ownedBadge')}</Text>
                    </View>
                  ) : isLowerTier ? (
                    <Text style={styles.mutedText}>{t('residence.lowerTierTag')}</Text>
                  ) : (
                    <Pressable
                      onPress={() => buyEstate(spec.id)}
                      disabled={!canBuy}
                      style={[styles.smallPrimaryBtn, !canBuy && styles.disabledBtn]}
                    >
                      <Text
                        style={styles.smallPrimaryText}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.75}
                      >
                        {currentEstateSpec
                          ? t('residence.upgradeDiffLabel', {
                              cost: formatMoney(purchaseCost, i18n.language, { compact: true }),
                            })
                          : t('residence.buyEstateBtn', {
                              cost: formatMoney(purchaseCost, i18n.language, { compact: true }),
                            })}
                      </Text>
                    </Pressable>
                  )}
                </View>
              </View>
            );
          })}
        </View>
      </ScreenContainer>

      <StickyBalanceFooter balance={balance} />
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
    overflow: 'hidden',
    backgroundColor: '#1E293B',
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
    color: 'rgba(255, 255, 255, 0.78)',
  },
  vaultTotal: {
    ...typography.h1,
    color: '#FFFFFF',
    fontVariant: ['tabular-nums'],
  },
  vaultStatsPill: {
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    paddingHorizontal: spacing.md,
    paddingVertical: 5,
    borderRadius: radii.full,
  },
  vaultStatsText: {
    ...typography.caption,
    color: '#FFFFFF',
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  chamberTile: {
    backgroundColor: 'rgba(15, 23, 42, 0.28)',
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
    fontWeight: '700',
  },
  managePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  managePillText: {
    ...typography.caption,
    color: '#FFFFFF',
    fontWeight: '700',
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
    fontWeight: '700',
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
    color: colors.primary,
    fontWeight: '700',
    flexShrink: 1,
  },
  ownedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    gap: 4,
    backgroundColor: colors.emeraldSoft,
    borderRadius: radii.full,
    paddingHorizontal: spacing.md,
    paddingVertical: 5,
  },
  ownedPillText: {
    ...typography.caption,
    color: colors.emeraldDark,
    fontWeight: '700',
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
    color: '#FFFFFF',
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  smallPrimaryBtn: {
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 9,
  },
  smallPrimaryText: {
    ...typography.caption,
    color: '#FFFFFF',
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  disabledBtn: {
    backgroundColor: colors.borderAccent,
    opacity: 0.65,
  },
  emptyNoticeCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: spacing.md,
  },
  pressed: {
    opacity: 0.88,
  },
});
