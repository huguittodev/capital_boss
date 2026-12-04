import { LinearGradient } from 'expo-linear-gradient';
import { CheckCircle2, Crown, Gem, Shield } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { PageHeader } from '@/components/PageHeader';
import { ScreenContainer } from '@/components/ScreenContainer';
import {
  ESTATE_CATALOG,
  RESIDENCE_SECURITY_CONFIG,
  VAULT_ASSET_CATALOG,
} from '@/config/livingEconomy';
import {
  getResidenceVaultSummary,
  gteMoney,
  subMoney,
  toDecimal,
  toMoneyString,
} from '@/engine';
import { StickyBalanceFooter } from '@/features/businesses/BusinessesScreen';
import { useGameStore } from '@/stores/useGameStore';
import { colors, radii, spacing, typography } from '@/theme';
import { formatMoney } from '@/utils/format';

export function ResidenceScreen() {
  const { t, i18n } = useTranslation();

  const residence = useGameStore((s) => s.gameState.residence);
  const balance = useGameStore((s) => s.gameState.profile.balance);
  const buyEstate = useGameStore((s) => s.buyEstate);
  const upgradeResidenceSecurity = useGameStore((s) => s.upgradeResidenceSecurity);
  const buyVaultAsset = useGameStore((s) => s.buyVaultAsset);
  const sellVaultAsset = useGameStore((s) => s.sellVaultAsset);

  const summary = getResidenceVaultSummary(residence);
  const currentEstateSpec = residence.estateId
    ? ESTATE_CATALOG.find((e) => e.id === residence.estateId)
    : undefined;

  return (
    <View style={styles.root}>
      <ScreenContainer>
        <PageHeader title={t('residence.title')} />

        {/* Hero Residence & Vault Summary */}
        <LinearGradient colors={[...colors.heroGradient]} style={styles.heroCard}>
          <Text style={styles.heroLabel}>{t('residence.totalValuation')}</Text>
          <Text
            style={styles.heroAmount}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.65}
          >
            {formatMoney(summary.totalValue, i18n.language, { compact: false })}
          </Text>

          <View style={styles.heroStatsRow}>
            <View style={styles.heroStatCell}>
              <Text style={styles.heroStatLabel} numberOfLines={1}>
                {t('residence.vaultCapacityLabel')}
              </Text>
              <Text style={styles.heroStatVal} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.78}>
                {summary.usedSlots}/{summary.maxSlots}
              </Text>
            </View>
            <View style={styles.heroStatCell}>
              <Text style={styles.heroStatLabel} numberOfLines={1}>
                {t('residence.securityLevelLabel')}
              </Text>
              <Text style={styles.heroStatVal} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.78}>
                Lv. {residence.securityLevel}/{RESIDENCE_SECURITY_CONFIG.MAX_SECURITY_LEVEL}
              </Text>
            </View>
          </View>
        </LinearGradient>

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
                    {t('residence.vaultSlotsTag', { slots: spec.vaultCapacity })}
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

        {/* Private Security Upgrades */}
        {currentEstateSpec ? (
          <View style={styles.card}>
            <View style={styles.cardTop}>
              <Shield size={20} color={colors.primary} />
              <View style={styles.flex1}>
                <Text style={styles.cardTitle}>{t('residence.securityCardTitle')}</Text>
                <Text style={styles.mutedText}>{t('residence.securityCardDesc')}</Text>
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

        {/* Bullion & Diamond Vault Reserves */}
        <View style={styles.sectionBlock}>
          <Text style={styles.sectionTitle}>{t('residence.vaultSectionTitle')}</Text>
          <Text style={styles.mutedText}>{t('residence.vaultResaleNote')}</Text>

          {VAULT_ASSET_CATALOG.map((asset) => {
            const ownedCount = residence.vaultAssets[asset.id] ?? 0;
            const cost1 = asset.pricePerUnit;
            const cost5 = toMoneyString(toDecimal(asset.pricePerUnit).times(5));
            const canBuy1 =
              currentEstateSpec !== undefined &&
              summary.usedSlots + 1 <= summary.maxSlots &&
              gteMoney(balance, cost1);
            const canBuy5 =
              currentEstateSpec !== undefined &&
              summary.usedSlots + 5 <= summary.maxSlots &&
              gteMoney(balance, cost5);
            const canSell1 = ownedCount >= 1;

            return (
              <View key={asset.id} style={styles.card}>
                <View style={styles.cardTop}>
                  <Gem size={20} color={asset.accentColor} />
                  <View style={styles.flex1}>
                    <Text style={styles.cardTitle}>{t(asset.nameKey)}</Text>
                    <Text style={styles.mutedText}>{t(asset.descriptionKey)}</Text>
                  </View>
                  <Text style={styles.ownedCountText}>
                    {t('residence.ownedUnits', { count: ownedCount })}
                  </Text>
                </View>

                <View style={styles.vaultActionRow}>
                  <Pressable
                    onPress={() => buyVaultAsset(asset.id, 1)}
                    disabled={!canBuy1}
                    style={[styles.smallPrimaryBtn, styles.vaultBtn, !canBuy1 && styles.disabledBtn]}
                  >
                    <Text
                      style={styles.smallPrimaryText}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.75}
                    >
                      {t('residence.buy1', {
                        cost: formatMoney(cost1, i18n.language, { compact: true }),
                      })}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => buyVaultAsset(asset.id, 5)}
                    disabled={!canBuy5}
                    style={[styles.smallSecondaryBtn, styles.vaultBtn, !canBuy5 && styles.disabledBtn]}
                  >
                    <Text
                      style={styles.smallSecondaryText}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.75}
                    >
                      {t('residence.buy5', {
                        cost: formatMoney(cost5, i18n.language, { compact: true }),
                      })}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => sellVaultAsset(asset.id, 1)}
                    disabled={!canSell1}
                    style={[styles.sellBtn, styles.vaultBtn, !canSell1 && styles.disabledBtn]}
                  >
                    <Text
                      style={styles.sellBtnText}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.75}
                    >
                      {t('residence.sell1')}
                    </Text>
                  </Pressable>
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
  heroCard: {
    borderRadius: radii.xl,
    padding: spacing.xl,
    gap: spacing.sm,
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
  heroStatsRow: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.xs,
  },
  heroStatCell: {
    flex: 1,
    minWidth: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderRadius: radii.md,
    padding: spacing.md,
    gap: 2,
  },
  heroStatLabel: {
    ...typography.caption,
    color: colors.textOnDarkMuted,
  },
  heroStatVal: {
    ...typography.h2,
    color: '#FFFFFF',
    fontVariant: ['tabular-nums'],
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
  smallSecondaryBtn: {
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.borderAccent,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 9,
  },
  smallSecondaryText: {
    ...typography.caption,
    color: colors.primary,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  sellBtn: {
    backgroundColor: colors.dangerSoft,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 9,
  },
  sellBtnText: {
    ...typography.caption,
    color: colors.danger,
    fontWeight: '700',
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
  ownedCountText: {
    ...typography.caption,
    color: colors.emeraldDark,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    flexShrink: 0,
  },
  vaultActionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  vaultBtn: {
    flexGrow: 1,
    alignItems: 'center',
  },
});
