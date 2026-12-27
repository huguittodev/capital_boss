import { CreditCard, Lock, Scale, ShieldCheck } from '@/components/icons';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { NEOBANK_CONFIG, findNeobankCreditTierSpec } from '@/config/neobank';
import { getNeobankMetrics, gteMoney, isNegative, toDecimal } from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { colors, fontFamilies, radii, spacing, typography } from '@/theme';
import { formatDecimalNumber, formatMoney, formatPercent } from '@/utils/format';

import { PrimaryExpansionCard } from '../components/PrimaryExpansionCard';
import { businessDetailStyles as styles } from '../components/businessDetailStyles';
import type { SectorDetailViewProps } from './types';

export function NeobankSectorView({
  business,
  balance,
  activeTab,
  accentColor,
  upgradeCost,
  expectedGrowth,
  canUpgrade,
  showPositiveGrowth,
  onUpgrade,
}: SectorDetailViewProps) {
  const { t, i18n } = useTranslation();

  const economy = useGameStore((s) => s.gameState.economy);
  const setNeobankRates = useGameStore((s) => s.setNeobankRates);
  const setNeobankCreditTier = useGameStore((s) => s.setNeobankCreditTier);
  const unlockNeobankProduct = useGameStore((s) => s.unlockNeobankProduct);

  const nb = business.neobankState;
  if (!nb) return null;

  const metrics = getNeobankMetrics(nb, economy.cyclePhase);
  const activeTierSpec = findNeobankCreditTierSpec(nb.creditRiskTier);
  const depositFillPct = toDecimal(metrics.maxDepositCap).gt(0)
    ? Math.min(
        100,
        Math.max(
          0,
          Math.round(
            toDecimal(metrics.customerDeposits)
              .dividedBy(metrics.maxDepositCap)
              .times(100)
              .toNumber(),
          ),
        ),
      )
    : 0;

  if (activeTab === 'overview') {
    return (
      <>
        <PrimaryExpansionCard
          sectorId={business.sectorId}
          accentColor={accentColor}
          actionTitle={t('businesses.detail.neobankCharterAction', {
            level: nb.charterLevel,
            max: NEOBANK_CONFIG.MAX_CHARTER_LEVEL,
          })}
          upgradeCost={upgradeCost}
          expectedGrowth={expectedGrowth}
          canUpgrade={canUpgrade}
          showPositiveGrowth={showPositiveGrowth}
          onUpgrade={onUpgrade}
        />

        <View style={styles.elevatedCard}>
          <View style={styles.rowBetween}>
            <View style={[localStyles.titleRow, styles.flexTitle]}>
              <Scale size={18} color={accentColor} />
              <Text style={[styles.cardTitle, styles.flexTitle]} numberOfLines={2}>
                {t('businesses.detail.neobankBalanceSheetTitle')}
              </Text>
            </View>
            <View
              style={[
                localStyles.badgePill,
                styles.noShrink,
                { backgroundColor: `${accentColor}1A` },
              ]}
            >
              <Text style={[localStyles.badgePillText, { color: accentColor }]}>
                {t('businesses.detail.neobankReserveBadge', {
                  pct: formatDecimalNumber(metrics.reserveRatioPct, i18n.language, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
                })}
              </Text>
            </View>
          </View>

          <View style={localStyles.capProgressBlock}>
            <View style={localStyles.capHeaderRow}>
              <Text style={[styles.mutedText, styles.flexTitle]} numberOfLines={2}>
                {t('businesses.detail.neobankCustomerDeposits')}
              </Text>
              <Text
                style={[localStyles.capAmountText, styles.noShrink]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.78}
              >
                {formatMoney(metrics.customerDeposits, i18n.language, { compact: true })} /{' '}
                {formatMoney(metrics.maxDepositCap, i18n.language, { compact: true })}
              </Text>
            </View>
            <View style={localStyles.progressTrack}>
              <View
                style={[
                  localStyles.progressFill,
                  { width: `${depositFillPct}%`, backgroundColor: accentColor },
                ]}
              />
            </View>
          </View>

          <View style={styles.statsStrip}>
            <View style={styles.statCell}>
              <Text style={styles.statLabel} numberOfLines={2}>
                {t('businesses.detail.neobankActiveLoans')}
              </Text>
              <Text
                style={styles.statValue}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.72}
              >
                {formatMoney(metrics.activeLoans, i18n.language)}
              </Text>
            </View>
            <View style={styles.statCell}>
              <Text style={styles.statLabel} numberOfLines={2}>
                {t('businesses.detail.neobankBankEquity')}
              </Text>
              <Text
                style={styles.statValue}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.72}
              >
                {formatMoney(metrics.bankEquity, i18n.language)}
              </Text>
            </View>
          </View>

          <Text style={styles.mutedText}>
            {t('businesses.detail.neobankSimpleHint')}
          </Text>
        </View>
      </>
    );
  }

  return (
    <>
      <View style={styles.elevatedCard}>
        <View style={styles.rowBetween}>
          <Text style={[styles.cardTitle, styles.flexTitle]} numberOfLines={2}>
            {t('businesses.detail.neobankRatesTitle')}
          </Text>
          <View
            style={[
              localStyles.badgePill,
              styles.noShrink,
              {
                backgroundColor:
                  metrics.netSpreadPct >= 0 ? colors.successSubtle : colors.dangerSubtle,
              },
            ]}
          >
            <Text
              style={[
                localStyles.badgePillText,
                metrics.netSpreadPct >= 0 ? styles.emeraldText : styles.dangerText,
              ]}
            >
              {metrics.netSpreadPct >= 0 ? '+' : ''}
              {formatPercent(metrics.netSpreadPct, i18n.language, { decimals: 2 })}
            </Text>
          </View>
        </View>

        <View style={localStyles.controlSection}>
          <Text style={styles.subTitle}>
            {t('businesses.detail.neobankDepositRateLabel')}
          </Text>
          <View style={localStyles.equalRow}>
            {NEOBANK_CONFIG.DEPOSIT_RATE_OPTIONS.map((rate) => {
              const selected = nb.depositRatePct === rate;
              return (
                <Pressable
                  key={rate}
                  onPress={() => setNeobankRates(business.id, rate, nb.loanRatePct)}
                  style={[
                    localStyles.equalPill,
                    selected && {
                      backgroundColor: accentColor,
                      borderColor: accentColor,
                    },
                  ]}
                >
                  <Text
                    style={[
                      localStyles.equalPillText,
                      selected && localStyles.equalPillTextActive,
                    ]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.72}
                  >
                    {formatPercent(rate, i18n.language, { decimals: 1 })}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={localStyles.controlSection}>
          <Text style={styles.subTitle}>
            {t('businesses.detail.neobankLoanRateLabel')}
          </Text>
          <View style={localStyles.equalRow}>
            {NEOBANK_CONFIG.LOAN_RATE_OPTIONS.map((rate) => {
              const selected = nb.loanRatePct === rate;
              return (
                <Pressable
                  key={rate}
                  onPress={() => setNeobankRates(business.id, nb.depositRatePct, rate)}
                  style={[
                    localStyles.equalPill,
                    selected && {
                      backgroundColor: accentColor,
                      borderColor: accentColor,
                    },
                  ]}
                >
                  <Text
                    style={[
                      localStyles.equalPillText,
                      selected && localStyles.equalPillTextActive,
                    ]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.72}
                  >
                    {formatPercent(rate, i18n.language, { decimals: 1 })}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={localStyles.controlSection}>
          <Text style={styles.subTitle}>
            {t('businesses.detail.neobankCreditTierLabel')}
          </Text>
          <View style={localStyles.equalRow}>
            {NEOBANK_CONFIG.CREDIT_TIERS.map((tier) => {
              const selected = nb.creditRiskTier === tier.id;
              return (
                <Pressable
                  key={tier.id}
                  onPress={() => setNeobankCreditTier(business.id, tier.id)}
                  style={[
                    localStyles.equalPill,
                    selected && {
                      backgroundColor: tier.accentColor,
                      borderColor: tier.accentColor,
                    },
                  ]}
                >
                  <Text
                    style={[
                      localStyles.equalPillText,
                      selected && localStyles.equalPillTextActive,
                    ]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.72}
                  >
                    {t(`businesses.detail.neobankTiers.${tier.id}.shortName`)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={styles.mutedText}>
            {t('businesses.detail.neobankRiskSummary', {
              usage: Math.round(activeTierSpec.utilizationRatio * 100),
              default: formatDecimalNumber(metrics.effectiveDefaultRatePct, i18n.language, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
            })}
          </Text>
        </View>

        {isNegative(metrics.hourlyNetProfit) ? (
          <Text style={localStyles.warningNote}>
            {t('businesses.detail.neobankNegativeSpreadWarning')}
          </Text>
        ) : null}
      </View>

      <View style={styles.elevatedCard}>
        <View style={styles.rowBetween}>
          <View style={[localStyles.titleRow, styles.flexTitle]}>
            <CreditCard size={18} color={accentColor} />
            <Text style={[styles.cardTitle, styles.flexTitle]} numberOfLines={2}>
              {t('businesses.detail.neobankProductsTitle')}
            </Text>
          </View>
          <View
            style={[
              localStyles.badgePill,
              styles.noShrink,
              { backgroundColor: `${accentColor}1A` },
            ]}
          >
            <Text style={[localStyles.badgePillText, { color: accentColor }]}>
              {formatPercent(metrics.productFeeRatePct, i18n.language, { decimals: 2, showSign: true })}
            </Text>
          </View>
        </View>

        {NEOBANK_CONFIG.PRODUCTS.map((product) => {
          const unlocked = nb.unlockedProducts.includes(product.id);
          const meetsCharter = nb.charterLevel >= product.minCharterLevel;
          const canUnlock =
            !unlocked && meetsCharter && gteMoney(balance, product.unlockCost);

          return (
            <View key={product.id} style={styles.stackedListItem}>
              <View style={styles.rowBetween}>
                <Text style={[styles.subTitle, styles.flexTitle]} numberOfLines={2}>
                  {t(product.nameKey)}
                </Text>
                {unlocked ? (
                  <View style={[localStyles.activeBadge, styles.noShrink]}>
                    <ShieldCheck size={14} color={colors.emeraldDark} />
                    <Text style={localStyles.activeBadgeText}>
                      {t('businesses.detail.neobankProductActive')}
                    </Text>
                  </View>
                ) : !meetsCharter ? (
                  <View style={[localStyles.lockedBadge, styles.noShrink]}>
                    <Lock size={13} color={colors.textMuted} />
                    <Text style={localStyles.lockedBadgeText}>
                      {t('businesses.detail.neobankRequiresCharter', {
                        level: product.minCharterLevel,
                      })}
                    </Text>
                  </View>
                ) : null}
              </View>

              <Text style={styles.emeraldCaption}>
                {t('businesses.detail.neobankProductPerks', {
                  fee: formatDecimalNumber(product.feeRatePct, i18n.language, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
                  cap: Math.round(product.depositCapBonusRatio * 100),
                })}
              </Text>

              {!unlocked && meetsCharter ? (
                <Pressable
                  onPress={() => unlockNeobankProduct(business.id, product.id)}
                  disabled={!canUnlock}
                  style={[
                    styles.primaryBtn,
                    canUnlock ? { backgroundColor: accentColor } : styles.disabledBtn,
                  ]}
                >
                  <Text style={styles.primaryBtnText}>
                    {t('businesses.detail.neobankUnlockProductBtn', {
                      cost: formatMoney(product.unlockCost, i18n.language),
                    })}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          );
        })}
      </View>
    </>
  );
}

const localStyles = StyleSheet.create({
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    minWidth: 0,
  },
  badgePill: {
    borderRadius: radii.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
  },
  badgePillText: {
    ...typography.caption,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
  },
  capProgressBlock: {
    gap: 6,
  },
  capHeaderRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  capAmountText: {
    ...typography.caption,
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
  },
  progressTrack: {
    height: 8,
    borderRadius: radii.full,
    backgroundColor: colors.surfaceInteractive,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: radii.full,
  },
  controlSection: {
    gap: spacing.xs,
  },
  equalRow: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  equalPill: {
    flex: 1,
    minWidth: 0,
    minHeight: 40,
    paddingVertical: 10,
    paddingHorizontal: spacing.xs,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.borderAccent,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  equalPillText: {
    ...typography.caption,
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
    width: '100%',
    textAlign: 'center',
  },
  equalPillTextActive: {
    color: '#FFFFFF',
  },
  warningNote: {
    ...typography.caption,
    color: colors.danger,
    fontFamily: fontFamilies.semibold,
  },
  activeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.emeraldSoft,
    borderRadius: radii.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
  },
  activeBadgeText: {
    ...typography.caption,
    color: colors.emeraldDark,
    fontFamily: fontFamilies.bold,
  },
  lockedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.surfaceInteractive,
    borderRadius: radii.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
  },
  lockedBadgeText: {
    ...typography.caption,
    color: colors.textMuted,
    fontFamily: fontFamilies.semibold,
  },
});
