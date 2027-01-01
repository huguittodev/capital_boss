import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { ArrowLeft, ArrowUpCircle, Gem, Shield, TrendingDown, TrendingUp } from '@/components/icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { DetailedPriceChart } from '@/components/DetailedPriceChart';
import { ECONOMY_CONFIG } from '@/config/economy';
import {
  VAULT_EXPANSION_PACKAGES,
  findVaultCommoditySpec,
} from '@/config/livingEconomy';
import {
  getVaultChamberSummary,
  getVaultLiquidationFactor,
  gteMoney,
  toDecimal,
  toMoneyString,
  type VaultAssetId,
} from '@/engine';
import { StickyBalanceFooter } from '@/features/businesses/BusinessesScreen';
import { useGameStore } from '@/stores/useGameStore';
import { borderWidths, colors, fontFamilies, radii, spacing, typography } from '@/theme';
import { formatInteger, formatMoney, formatPercent } from '@/utils/format';
import { useSafeTopInset } from '@/utils/safeArea';

import { VaultBlockGrid } from './components/VaultBlockGrid';

interface VaultChamberScreenProps {
  readonly assetId: VaultAssetId;
}

export function VaultChamberScreen({ assetId }: VaultChamberScreenProps) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const safeTop = useSafeTopInset();

  const residence = useGameStore((s) => s.gameState.residence);
  const market = useGameStore((s) => s.gameState.market);
  const balance = useGameStore((s) => s.gameState.profile.balance);
  const buyVaultAsset = useGameStore((s) => s.buyVaultAsset);
  const sellVaultAsset = useGameStore((s) => s.sellVaultAsset);
  const expandVaultChamber = useGameStore((s) => s.expandVaultChamber);

  const [tradeMode, setTradeMode] = useState<'buy' | 'sell'>('buy');
  const [quantityText, setQuantityText] = useState<string>('1');

  const spec = findVaultCommoditySpec(assetId);
  const summary = getVaultChamberSummary(residence, assetId, market);
  const packages = VAULT_EXPANSION_PACKAGES[assetId];
  const hasEstate = residence.estateId !== null;
  const availableSlots = Math.max(0, summary.capacityUnits - summary.ownedUnits);

  const liquidationFactorStr = getVaultLiquidationFactor(residence.securityLevel);
  const liquidationFactor = Number(liquidationFactorStr);
  const liquidationPct = Math.round(liquidationFactor * 10000) / 100;

  const parsedQty = Math.max(0, Math.floor(Number(quantityText) || 0));
  const estimatedTradeMoney =
    tradeMode === 'buy'
      ? toMoneyString(toDecimal(summary.currentPrice).times(parsedQty))
      : toMoneyString(
          toDecimal(summary.currentPrice)
            .times(parsedQty)
            .times(toDecimal(liquidationFactorStr)),
        );

  const canExecuteTrade =
    tradeMode === 'buy'
      ? hasEstate &&
        parsedQty > 0 &&
        parsedQty <= availableSlots &&
        gteMoney(balance, estimatedTradeMoney)
      : parsedQty > 0 && parsedQty <= summary.ownedUnits;

  const applyBuyPreset = (delta: number) => {
    const maxAffordable = toDecimal(balance)
      .dividedBy(toDecimal(summary.currentPrice))
      .floor()
      .toNumber();
    const maxAllowed = Math.max(0, Math.min(availableSlots, maxAffordable));
    const target = Math.min(maxAllowed, parsedQty + delta);
    setQuantityText(String(Math.max(1, target)));
  };

  const applyMaxBuy = () => {
    const maxAffordable = toDecimal(balance)
      .dividedBy(toDecimal(summary.currentPrice))
      .floor()
      .toNumber();
    const target = Math.max(0, Math.min(availableSlots, maxAffordable));
    setQuantityText(String(target));
  };

  const applySellFraction = (fraction: number) => {
    const target = Math.max(1, Math.floor(summary.ownedUnits * fraction));
    setQuantityText(String(Math.min(summary.ownedUnits, target)));
  };

  const handleSubmitTrade = () => {
    if (!canExecuteTrade) {
      return;
    }
    if (tradeMode === 'buy') {
      buyVaultAsset(assetId, parsedQty);
    } else {
      sellVaultAsset(assetId, parsedQty);
    }
  };

  const isPnlPositive = summary.unrealizedPnlPct >= 0;

  return (
    <View style={styles.root}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          style={styles.flex}
          contentContainerStyle={{ paddingBottom: spacing.xl }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Thematic Chamber Hero Header */}
          <LinearGradient
            colors={[spec.gradientColors[0], spec.gradientColors[1]]}
            style={[styles.hero, { paddingTop: safeTop + spacing.sm }]}
          >
            <View style={styles.heroNavRow}>
              <Pressable onPress={() => router.back()} hitSlop={12} style={styles.backBtn}>
                <ArrowLeft size={22} color="#FFFFFF" />
              </Pressable>
              <Text style={styles.heroTitle}>{t(spec.nameKey)}</Text>
              <Gem size={20} color="#FFFFFF" />
            </View>

            <Text
              style={styles.heroValue}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.62}
            >
              {formatMoney(summary.totalValue, i18n.language, { compact: false })}
            </Text>

            <View style={styles.pnlRow}>
              {isPnlPositive ? (
                <TrendingUp size={15} color="#DCFCE7" />
              ) : (
                <TrendingDown size={15} color="#FEE2E2" />
              )}
              <Text style={[styles.pnlText, !isPnlPositive && styles.pnlNegText]}>
                {formatPercent(summary.unrealizedPnlPct, i18n.language, { decimals: 2, showSign: true })} (
                {formatMoney(summary.unrealizedPnl, i18n.language, { compact: true })})
              </Text>
            </View>

            <View style={styles.heroPriceStrip}>
              <View style={styles.heroPriceCell}>
                <Text style={styles.heroPriceLabel}>{t('residence.chamber.spotPrice')}</Text>
                <Text
                  style={styles.heroPriceVal}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.78}
                >
                  {formatMoney(summary.currentPrice, i18n.language, { compact: false })}
                </Text>
              </View>
              <View style={styles.heroPriceCell}>
                <Text style={styles.heroPriceLabel}>{t('residence.chamber.avgBuyPrice')}</Text>
                <Text
                  style={styles.heroPriceVal}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.78}
                >
                  {summary.ownedUnits > 0
                    ? formatMoney(summary.averageBuyPrice, i18n.language, { compact: false })
                    : '—'}
                </Text>
              </View>
            </View>
          </LinearGradient>

          <View style={styles.body}>
            {/* Reused Live Commodity Price Chart */}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>{t('residence.chamber.priceHistoryTitle')}</Text>
              <DetailedPriceChart
                history={summary.history}
                lastUpdatedAtMs={market.lastUpdatedAtMs}
                tickIntervalMs={ECONOMY_CONFIG.MARKET_TICK_INTERVAL_MS}
                height={205}
                accentColor={spec.accentColor}
                locale={i18n.language}
              />
            </View>

            {/* Quick Buy / Sell Panel */}
            <View style={styles.card}>
              <View style={styles.modeToggleRow}>
                <Pressable
                  onPress={() => {
                    setTradeMode('buy');
                    setQuantityText('1');
                  }}
                  style={[
                    styles.modePill,
                    tradeMode === 'buy' && { backgroundColor: spec.accentColor },
                  ]}
                >
                  <Text
                    style={[
                      styles.modePillText,
                      tradeMode === 'buy' && styles.modePillTextActive,
                    ]}
                  >
                    {t('residence.chamber.buyTab')}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    setTradeMode('sell');
                    setQuantityText(summary.ownedUnits > 0 ? '1' : '0');
                  }}
                  style={[
                    styles.modePill,
                    tradeMode === 'sell' && styles.modePillDarkActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.modePillText,
                      tradeMode === 'sell' && styles.modePillTextActive,
                    ]}
                  >
                    {t('residence.chamber.sellTab')}
                  </Text>
                </Pressable>
              </View>

              <View style={styles.inputRow}>
                <TextInput
                  value={quantityText}
                  onChangeText={(txt) => setQuantityText(txt.replace(/[^0-9]/g, ''))}
                  keyboardType="number-pad"
                  style={styles.qtyInput}
                  placeholder="0"
                  placeholderTextColor={colors.textMuted}
                />
                <View style={styles.presetRow}>
                  {tradeMode === 'buy' ? (
                    <>
                      <Pressable onPress={() => applyBuyPreset(1)} style={styles.presetChip}>
                        <Text style={styles.presetText}>+1</Text>
                      </Pressable>
                      <Pressable onPress={() => applyBuyPreset(10)} style={styles.presetChip}>
                        <Text style={styles.presetText}>+10</Text>
                      </Pressable>
                      <Pressable onPress={() => applyBuyPreset(100)} style={styles.presetChip}>
                        <Text style={styles.presetText}>+100</Text>
                      </Pressable>
                      <Pressable onPress={applyMaxBuy} style={styles.presetChip}>
                        <Text style={styles.presetText}>{t('residence.chamber.maxBtn')}</Text>
                      </Pressable>
                    </>
                  ) : (
                    <>
                      <Pressable onPress={() => applySellFraction(0.25)} style={styles.presetChip}>
                        <Text style={styles.presetText}>25%</Text>
                      </Pressable>
                      <Pressable onPress={() => applySellFraction(0.5)} style={styles.presetChip}>
                        <Text style={styles.presetText}>50%</Text>
                      </Pressable>
                      <Pressable onPress={() => applySellFraction(1)} style={styles.presetChip}>
                        <Text style={styles.presetText}>{t('residence.chamber.maxBtn')}</Text>
                      </Pressable>
                    </>
                  )}
                </View>
              </View>

              <View style={styles.tradeMetaRow}>
                <Text style={styles.mutedText} numberOfLines={1}>
                  {tradeMode === 'buy'
                    ? t('residence.chamber.freeSpace', { count: availableSlots })
                    : t('residence.chamber.liquidationRate', { rate: liquidationPct })}
                </Text>
                <Text
                  style={styles.tradeEstimate}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.72}
                >
                  {formatMoney(estimatedTradeMoney, i18n.language, {
                    compact: toDecimal(estimatedTradeMoney).abs().gte('1000000000000'),
                  })}
                </Text>
              </View>

              <Pressable
                onPress={handleSubmitTrade}
                disabled={!canExecuteTrade}
                style={[
                  styles.tradeCta,
                  { backgroundColor: tradeMode === 'buy' ? spec.accentColor : colors.primary },
                  !canExecuteTrade && styles.disabledBtn,
                ]}
              >
                <Text
                  style={styles.tradeCtaText}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                >
                  {!hasEstate && tradeMode === 'buy'
                    ? t('residence.noEstateOwned')
                    : tradeMode === 'buy'
                      ? t('residence.chamber.confirmBuy', { count: parsedQty })
                      : t('residence.chamber.confirmSell', { count: parsedQty })}
                </Text>
              </Pressable>
            </View>

            {/* Independent Chamber Expansions */}
            <View style={styles.card}>
              <View style={styles.rowBetween}>
                <View style={styles.cardTitleRow}>
                  <ArrowUpCircle size={20} color={spec.accentColor} />
                  <Text style={styles.cardTitle}>{t('residence.chamber.expansionTitle')}</Text>
                </View>
                <View style={styles.tierBadge}>
                  <Shield size={13} color={colors.primaryAccent} />
                  <Text style={styles.tierBadgeText}>Lv.{summary.expansionTier}</Text>
                </View>
              </View>

              {packages.map((pkg) => {
                const atCeiling = !hasEstate || summary.capacityUnits >= summary.maxCapacityUnits;
                const canExpand = !atCeiling && gteMoney(balance, pkg.cost);
                return (
                  <Pressable
                    key={pkg.id}
                    onPress={() => expandVaultChamber(assetId, pkg.id)}
                    disabled={!canExpand}
                    style={[styles.expansionRow, !canExpand && styles.expansionDisabled]}
                  >
                    <View style={styles.flex1}>
                      <Text style={styles.expansionUnits}>
                        +{formatInteger(pkg.addedUnits, i18n.language)} {t(spec.unitKey)}
                      </Text>
                      <Text style={styles.mutedText}>
                        {t(`residence.chamber.package.${pkg.id}`)}
                      </Text>
                    </View>
                    <View style={styles.expansionCostPill}>
                      <Text style={[styles.expansionCostText, { color: spec.accentColor }]}>
                        {formatMoney(pkg.cost, i18n.language, { compact: true })}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}

              <View style={styles.maxCapRow}>
                <Text style={styles.mutedText}>{t('residence.chamber.maxChamberCapacity')}</Text>
                <Text style={styles.maxCapValue}>
                  {formatInteger(summary.maxCapacityUnits, i18n.language)} {t(spec.unitKey)}
                </Text>
              </View>
            </View>

            {/* Vault Visualization (120-block grid) */}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>{t('residence.chamber.visualizationTitle')}</Text>
              <Text style={[styles.vizPct, { color: spec.accentColor }]}>
                {formatPercent(summary.fillPct, i18n.language, { decimals: 2 })}
              </Text>
              <View style={styles.progressTrack}>
                <View
                  style={[
                    styles.progressFill,
                    {
                      width: `${Math.min(100, Math.max(0, summary.fillPct))}%`,
                      backgroundColor: spec.accentColor,
                    },
                  ]}
                />
              </View>
              <Text style={styles.vizUnits}>
                {t('residence.chamber.unitsOfCapacity', {
                  owned: formatInteger(summary.ownedUnits, i18n.language),
                  capacity: formatInteger(summary.capacityUnits, i18n.language),
                  unit: t(spec.unitKey),
                })}
              </Text>

              <VaultBlockGrid
                fillRatio={summary.fillRatio}
                ownedUnits={summary.ownedUnits}
                accentColor={spec.accentColor}
              />
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
      <StickyBalanceFooter balance={balance} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  flex: {
    flex: 1,
  },
  flex1: {
    flex: 1,
    minWidth: 0,
  },
  hero: {
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.lg,
    gap: spacing.sm,
    borderBottomLeftRadius: radii.xl,
    borderBottomRightRadius: radii.xl,
  },
  heroNavRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backBtn: {
    padding: 4,
  },
  heroTitle: {
    ...typography.h2,
    color: '#FFFFFF',
    fontFamily: fontFamilies.bold,
  },
  heroValue: {
    ...typography.display,
    color: '#FFFFFF',
    fontSize: 34,
    textAlign: 'center',
    marginTop: spacing.xs,
    fontVariant: ['tabular-nums'],
  },
  pnlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  pnlText: {
    ...typography.caption,
    color: '#DCFCE7',
    fontFamily: fontFamilies.bold,
  },
  pnlNegText: {
    color: '#FEE2E2',
  },
  heroPriceStrip: {
    flexDirection: 'row',
    backgroundColor: colors.glassSurface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderSubtle,
    borderRadius: radii.lg,
    padding: spacing.sm,
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  heroPriceCell: {
    flex: 1,
    alignItems: 'center',
    minWidth: 0,
  },
  heroPriceLabel: {
    ...typography.caption,
    color: 'rgba(255, 255, 255, 0.8)',
  },
  heroPriceVal: {
    ...typography.body,
    color: '#FFFFFF',
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
  },
  body: {
    padding: spacing.md,
    gap: spacing.md,
  },
  card: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.xl,
    padding: spacing.md,
    gap: spacing.sm,
  },
  cardTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flex: 1,
    minWidth: 0,
  },
  cardTitle: {
    ...typography.h2,
    fontSize: 17,
    color: colors.textPrimary,
    flexShrink: 1,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    minWidth: 0,
  },
  tierBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primarySubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.primaryBorder,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.full,
  },
  tierBadgeText: {
    ...typography.caption,
    fontFamily: fontFamilies.bold,
    color: colors.primaryAccent,
  },
  modeToggleRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: spacing.xs,
  },
  modePill: {
    flex: 1,
    minHeight: 40,
    paddingVertical: 9,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.lg,
    backgroundColor: colors.surfaceElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modePillDarkActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primaryBorder,
  },
  modePillText: {
    ...typography.body,
    fontFamily: fontFamilies.bold,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  modePillTextActive: {
    color: '#FFFFFF',
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  qtyInput: {
    width: 92,
    backgroundColor: colors.surfaceElevated,
    borderRadius: radii.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: 10,
    ...typography.body,
    fontFamily: fontFamilies.bold,
    fontSize: 16,
    color: colors.textPrimary,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  presetRow: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    justifyContent: 'flex-end',
  },
  presetChip: {
    backgroundColor: colors.surfaceElevated,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: radii.md,
  },
  presetText: {
    ...typography.caption,
    fontFamily: fontFamilies.bold,
    color: colors.textPrimary,
  },
  tradeMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  tradeEstimate: {
    ...typography.body,
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
    maxWidth: '58%',
    textAlign: 'right',
  },
  tradeCta: {
    borderRadius: radii.lg,
    paddingVertical: 12,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
  },
  tradeCtaText: {
    ...typography.body,
    color: '#FFFFFF',
    fontFamily: fontFamilies.bold,
    width: '100%',
    textAlign: 'center',
  },
  disabledBtn: {
    opacity: 0.45,
  },
  mutedText: {
    ...typography.caption,
    color: colors.textSecondary,
    flexShrink: 1,
  },
  expansionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  expansionDisabled: {
    opacity: 0.45,
  },
  expansionUnits: {
    ...typography.body,
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
  },
  expansionCostPill: {
    backgroundColor: colors.surfaceElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.full,
  },
  expansionCostText: {
    ...typography.caption,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
  },
  maxCapRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
    paddingTop: 4,
  },
  maxCapValue: {
    ...typography.caption,
    fontFamily: fontFamilies.bold,
    color: colors.textPrimary,
  },
  vizPct: {
    ...typography.h2,
    textAlign: 'center',
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
  },
  progressTrack: {
    height: 10,
    borderRadius: radii.full,
    backgroundColor: colors.surfaceElevated,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: radii.full,
  },
  vizUnits: {
    ...typography.caption,
    color: colors.textSecondary,
    textAlign: 'center',
  },
});
