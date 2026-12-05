import { useRouter } from 'expo-router';
import {
  AlertTriangle,
  Building2,
  CarFront,
  ChevronRight,
  Cloud,
  Coffee,
  Crown,
  Gamepad2,
  Layers,
  Link2,
  Newspaper,
  Sparkles,
  Trophy,
  Wallet,
} from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ExecutiveCrisisModal } from '@/components/ExecutiveCrisisModal';
import { ScreenContainer } from '@/components/ScreenContainer';
import {
  BUSINESS_CATEGORIES,
  MERGER_BLUEPRINTS,
} from '@/config/businesses';
import {
  findHoldingForBusiness,
  getActiveHoldingSynergies,
  getBusinessEcosystemModifiers,
  getBusinessHourlyNumbers,
  getBusinessesHourlyNetProfit,
  getEmpireRankProgress,
  getSaasMetrics,
  isNegative,
  type SectorId,
} from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { colors, radii, spacing, typography } from '@/theme';
import { formatMoney } from '@/utils/format';

export function SectorBadgeIcon({
  sectorId,
  size = 20,
}: {
  readonly sectorId: SectorId;
  readonly size?: number;
}) {
  const meta = BUSINESS_CATEGORIES.find((c) => c.sectorId === sectorId);
  const mergerMeta = MERGER_BLUEPRINTS.find((m) => m.resultSectorId === sectorId);
  const bg = meta?.accentColor ?? mergerMeta?.accentColor ?? colors.primary;

  const renderIcon = () => {
    switch (sectorId) {
      case 'coffee_chain':
        return <Coffee size={size} color="#FFFFFF" />;
      case 'game_studio':
        return <Gamepad2 size={size} color="#FFFFFF" />;
      case 'saas_startup':
        return <Cloud size={size} color="#FFFFFF" />;
      case 'ev_automaker':
        return <CarFront size={size} color="#FFFFFF" />;
      case 'esports_club':
        return <Trophy size={size} color="#FFFFFF" />;
      case 'entertainment_holding':
      case 'tech_holding':
        return <Crown size={size} color="#FFFFFF" />;
      case 'mobility_holding':
        return <Layers size={size} color="#FFFFFF" />;
      default:
        return <Building2 size={size} color="#FFFFFF" />;
    }
  };

  return (
    <View style={[styles.sectorIconCircle, { backgroundColor: bg }]}>{renderIcon()}</View>
  );
}

export function StickyBalanceFooter({ balance }: { readonly balance: string }) {
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.stickyBalanceBar, { paddingBottom: Math.max(spacing.md, insets.bottom) }]}>
      <View style={styles.stickyBalanceLeft}>
        <Wallet size={16} color={colors.emeraldDark} />
        <Text style={styles.stickyBalanceLabel} numberOfLines={1}>
          {t('businesses.balanceLabel')}:
        </Text>
      </View>
      <Text
        style={styles.stickyBalanceValue}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.62}
      >
        {formatMoney(balance, i18n.language, { compact: false })}
      </Text>
    </View>
  );
}

export function BusinessesScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();

  const gameState = useGameStore((s) => s.gameState);
  const {
    profile: { balance },
    businesses,
    holdings,
    ecosystemLinks,
    economy,
    pendingCrisis,
    lastTickAtMs,
  } = gameState;

  const [crisisModalVisible, setCrisisModalVisible] = useState(false);

  const totalHourlyNet = useMemo(
    () => getBusinessesHourlyNetProfit(gameState, lastTickAtMs),
    [gameState, lastTickAtMs],
  );
  const rankProgress = useMemo(() => getEmpireRankProgress(gameState), [gameState]);
  const activeSynergies = useMemo(() => getActiveHoldingSynergies(businesses), [businesses]);
  const totalNegative = isNegative(totalHourlyNet);
  const isFull = rankProgress.isSlotsFull;

  const resolveBusinessName = (
    sectorId: SectorId,
    storedName: string,
    mergerId?: string,
  ) => {
    if (mergerId && storedName === sectorId) {
      const bp = MERGER_BLUEPRINTS.find((m) => m.id === mergerId);
      if (bp) return t(bp.defaultMergedNameKey);
    }
    if (storedName === sectorId) {
      const cat = BUSINESS_CATEGORIES.find((c) => c.sectorId === sectorId);
      if (cat) {
        return t(cat.defaultBusinessNameKey);
      }
    }
    return storedName;
  };

  const resolveSectorLabel = (sectorId: SectorId) => {
    const cat = BUSINESS_CATEGORIES.find((c) => c.sectorId === sectorId);
    if (cat) return t(cat.nameKey);
    return t(`businesses.sectors.${sectorId}.name`, { defaultValue: sectorId });
  };

  return (
    <ScreenContainer>
      <View style={styles.headerRow}>
        <Text
          style={styles.screenTitle}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.8}
        >
          {t('businesses.title')}
        </Text>
        <View style={styles.balancePill}>
          <Wallet size={14} color={colors.emeraldDark} />
          <Text style={styles.balancePillText}>
            {formatMoney(balance, i18n.language, { compact: true })}
          </Text>
        </View>
      </View>

      {/* Total Income Per Hour Box (Screenshot 4) */}
      <View style={styles.incomeHeroCard}>
        <Text
          style={[
            styles.incomeHeroAmount,
            totalNegative ? styles.dangerText : null,
          ]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.65}
        >
          {formatMoney(totalHourlyNet, i18n.language, { compact: false })}
        </Text>
        <Text
          style={[
            styles.incomeHeroSubtitle,
            totalNegative ? styles.dangerText : styles.emeraldText,
          ]}
        >
          {t('businesses.totalIncomePerHour')}
        </Text>
      </View>

      {/* Dual Action Buttons (Screenshot 4) */}
      <View style={styles.actionRow}>
        <Pressable
          onPress={() => router.push('/business/new')}
          disabled={isFull}
          style={({ pressed }) => [
            styles.primaryBtn,
            isFull && styles.disabledBtn,
            pressed && !isFull && styles.pressed,
          ]}
        >
          <Text
            style={styles.primaryBtnText}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.78}
          >
            {isFull
              ? t('businesses.slotsFullCount', { max: rankProgress.maxBusinessSlots })
              : t('businesses.startBusiness')}
          </Text>
        </Pressable>

        <Pressable
          onPress={() => router.push('/business/mergers')}
          style={({ pressed }) => [styles.secondaryBtn, pressed && styles.pressed]}
        >
          <Text
            style={styles.secondaryBtnText}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.78}
          >
            {t('businesses.mergersBtn')}
          </Text>
        </Pressable>
      </View>

      {/* Living Economy / Newspaper Ticker */}
      <Pressable
        onPress={() => router.push('/newspaper')}
        style={({ pressed }) => [styles.newspaperTicker, pressed && styles.pressed]}
      >
        <View style={styles.tickerLeft}>
          <Newspaper size={16} color={colors.primary} />
          <Text style={styles.tickerPhase} numberOfLines={1}>
            {t(`economy.cycles.${economy.cyclePhase}.name`)} •{' '}
            {t(`economy.cycles.${economy.cyclePhase}.impact`)}
          </Text>
        </View>
        <View style={styles.tickerRight}>
          {economy.activeEvents.length > 0 ? (
            <View style={styles.eventCountBadge}>
              <Text style={styles.eventCountText}>{economy.activeEvents.length}</Text>
            </View>
          ) : null}
          <ChevronRight size={16} color={colors.textMuted} />
        </View>
      </Pressable>

      {/* Pending Executive Crisis Decision */}
      {pendingCrisis ? (
        <Pressable
          onPress={() => setCrisisModalVisible(true)}
          style={({ pressed }) => [styles.crisisAlertCard, pressed && styles.pressed]}
        >
          <View style={styles.tickerLeft}>
            <AlertTriangle size={18} color={colors.gold} />
            <View style={styles.companyMeta}>
              <Text style={styles.crisisAlertTitle}>{t('newspaper.crisisBannerTitle')}</Text>
              <Text style={styles.companySector} numberOfLines={1}>
                {t(pendingCrisis.titleKey)}
              </Text>
            </View>
          </View>
          <Text style={styles.crisisAlertCta}>{t('newspaper.crisisBannerAction')}</Text>
        </Pressable>
      ) : null}

      {/* Active Vertical Holding Synergies */}
      {activeSynergies.length > 0 ? (
        <View style={styles.synergyBanner}>
          <View style={styles.synergyBannerHeader}>
            <Sparkles size={16} color={colors.emeraldDark} />
            <Text style={styles.synergyBannerTitle}>{t('businesses.synergies.activeTitle')}</Text>
          </View>
          <View style={styles.synergyChips}>
            {activeSynergies.map((syn) => (
              <View key={syn.id} style={styles.synergyChip}>
                <Text style={styles.synergyChipText}>{t(syn.nameKey)}</Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      {/* Empire Rank & Progressive Slots Card */}
      <View style={styles.rankCard}>
        <View style={styles.rankTopRow}>
          <View style={styles.rankBadgeWrap}>
            <Crown size={15} color={rankProgress.currentRank.accentColor} />
            <Text style={styles.rankTitle}>{t(rankProgress.currentRank.nameKey)}</Text>
          </View>
          <Text style={styles.rankSlotsPill}>
            {t('ranks.slotsCounter', {
              used: rankProgress.usedBusinessSlots,
              max: rankProgress.maxBusinessSlots,
            })}
          </Text>
        </View>
        <View style={styles.rankTrack}>
          <View
            style={[
              styles.rankFill,
              {
                width: `${Math.round(rankProgress.progressToNextRatio * 100)}%`,
                backgroundColor: rankProgress.currentRank.accentColor,
              },
            ]}
          />
        </View>
        <Text style={styles.rankSub}>
          {rankProgress.nextRank
            ? t('ranks.nextTarget', {
                rank: t(rankProgress.nextRank.nameKey),
                fortune: formatMoney(rankProgress.nextRank.requiredFortune, i18n.language, {
                  compact: true,
                }),
                slots: rankProgress.nextRank.maxBusinessSlots,
              })
            : t('ranks.maxReached', { slots: rankProgress.maxBusinessSlots })}
        </Text>
      </View>

      {/* My Companies Header */}
      <View style={styles.companiesHeader}>
        <Text style={styles.sectionTitle}>{t('businesses.myCompanies')}</Text>
        <Text style={styles.slotCounter}>
          {businesses.length}/{rankProgress.maxBusinessSlots}
        </Text>
      </View>

      {/* Companies List */}
      {businesses.length === 0 ? (
        <Text style={styles.emptyText}>{t('businesses.emptyCompanies')}</Text>
      ) : (
        <View style={styles.list}>
          {businesses.map((biz) => {
            const hourly = getBusinessHourlyNumbers(
              biz,
              economy,
              lastTickAtMs,
              businesses,
              holdings,
              ecosystemLinks,
            );
            const memberHolding = findHoldingForBusiness(holdings, biz.id);
            const ecoLinksCount = getBusinessEcosystemModifiers(
              biz.id,
              biz.sectorId,
              ecosystemLinks,
            ).activeLinks.length;
            const neg = isNegative(hourly.hourlyNetProfit);
            const saasOverloaded =
              biz.sectorId === 'saas_startup' && biz.saasState
                ? getSaasMetrics(biz.saasState).isOverloaded
                : false;

            return (
              <Pressable
                key={biz.id}
                onPress={() => router.push(`/business/${biz.id}`)}
                style={({ pressed }) => [styles.companyCard, pressed && styles.pressed]}
              >
                <View style={styles.companyTop}>
                  <SectorBadgeIcon sectorId={biz.sectorId} />
                  <View style={styles.companyMeta}>
                    <Text style={styles.companyName} numberOfLines={1}>
                      {resolveBusinessName(biz.sectorId, biz.name, biz.mergerId)}
                    </Text>
                    <Text style={styles.companySector}>
                      {resolveSectorLabel(biz.sectorId)} •{' '}
                      {biz.mergerId
                        ? t('businesses.mergers.stageTag', { stage: biz.mergerStage ?? 1 })
                        : t('common.levelShort', { level: biz.level })}
                    </Text>
                  </View>
                  <ChevronRight size={20} color={colors.textMuted} />
                </View>

                <View style={styles.companyBottom}>
                  <Text
                    style={[
                      styles.companyNet,
                      neg ? styles.dangerText : styles.emeraldText,
                    ]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.8}
                  >
                    {formatMoney(hourly.hourlyNetProfit, i18n.language, { compact: true })}
                    {t('common.perHour')}
                  </Text>
                  {biz.sectorId === 'coffee_chain' && biz.coffeeState ? (
                    <Text style={styles.subMetric} numberOfLines={1}>
                      {t('businesses.detail.branchTag', { count: biz.coffeeState.branches })}
                    </Text>
                  ) : null}
                  {biz.sectorId === 'game_studio' && biz.gameStudioState?.activeProject ? (
                    <Text style={styles.activeProjectTag} numberOfLines={1}>
                      {t('businesses.detail.inDevTag')}
                    </Text>
                  ) : null}
                  {saasOverloaded ? (
                    <Text style={styles.warningTag} numberOfLines={1}>
                      {t('businesses.detail.overloadTag')}
                    </Text>
                  ) : null}
                  {biz.sectorId === 'ev_automaker' && biz.evState ? (
                    <Text style={styles.subMetric} numberOfLines={1}>
                      {t(`businesses.detail.evModels.${biz.evState.activeModelId}.name`)}
                    </Text>
                  ) : null}
                  {biz.sectorId === 'esports_club' && biz.esportsState?.activeTournament ? (
                    <Text style={styles.activeProjectTag} numberOfLines={1}>
                      {t('businesses.detail.competingTag')}
                    </Text>
                  ) : null}
                </View>
                {memberHolding || ecoLinksCount > 0 ? (
                  <View style={styles.companyTagsRow}>
                    {memberHolding ? (
                      <View style={styles.holdingTagPill}>
                        <Crown size={11} color={colors.primary} />
                        <Text style={styles.holdingTagText} numberOfLines={1}>
                          {t('businesses.detail.holdingTag', { name: memberHolding.name })}
                        </Text>
                      </View>
                    ) : null}
                    {ecoLinksCount > 0 ? (
                      <View style={styles.ecoTagPill}>
                        <Link2 size={11} color={colors.emeraldDark} />
                        <Text style={styles.ecoTagText}>
                          {t('businesses.detail.ecosystemTag', { count: ecoLinksCount })}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      )}

      <ExecutiveCrisisModal
        visible={crisisModalVisible}
        onClose={() => setCrisisModalVisible(false)}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  screenTitle: {
    ...typography.h1,
    color: colors.textPrimary,
    flexShrink: 1,
    minWidth: 0,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  balancePill: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    maxWidth: '48%',
    gap: 6,
    backgroundColor: colors.emeraldSoft,
    borderRadius: radii.full,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
  },
  balancePillText: {
    ...typography.body,
    color: colors.emeraldDark,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  stickyBalanceBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: colors.background,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  stickyBalanceLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    gap: 6,
  },
  stickyBalanceLabel: {
    ...typography.body,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  stickyBalanceValue: {
    ...typography.body,
    color: colors.emeraldDark,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  incomeHeroCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: spacing.xl,
    gap: spacing.xs,
  },
  incomeHeroAmount: {
    ...typography.display,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  incomeHeroSubtitle: {
    ...typography.body,
    fontWeight: '500',
  },
  emeraldText: {
    color: colors.emeraldDark,
  },
  dangerText: {
    color: colors.danger,
  },
  actionRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  primaryBtn: {
    flex: 1,
    backgroundColor: colors.primary,
    borderRadius: radii.lg,
    paddingVertical: 15,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    ...typography.body,
    color: '#FFFFFF',
    fontWeight: '700',
    width: '100%',
    textAlign: 'center',
  },
  secondaryBtn: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    paddingVertical: 15,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    ...typography.body,
    color: colors.primary,
    fontWeight: '600',
    width: '100%',
    textAlign: 'center',
  },
  disabledBtn: {
    backgroundColor: colors.borderAccent,
  },
  rankCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: spacing.md,
    gap: spacing.xs,
  },
  rankTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  rankBadgeWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    minWidth: 0,
  },
  rankTitle: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '700',
  },
  rankSlotsPill: {
    ...typography.caption,
    color: colors.primary,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    flexShrink: 0,
  },
  rankTrack: {
    height: 6,
    borderRadius: radii.full,
    backgroundColor: colors.border,
    overflow: 'hidden',
  },
  rankFill: {
    height: '100%',
    borderRadius: radii.full,
  },
  rankSub: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  companyTagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginTop: 2,
  },
  holdingTagPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primarySoft,
    borderRadius: radii.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
  },
  holdingTagText: {
    ...typography.caption,
    color: colors.primary,
    fontWeight: '700',
    fontSize: 11.5,
  },
  ecoTagPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.emeraldSoft,
    borderRadius: radii.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
  },
  ecoTagText: {
    ...typography.caption,
    color: colors.emeraldDark,
    fontWeight: '700',
    fontSize: 11.5,
  },
  companiesHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  sectionTitle: {
    ...typography.h2,
    color: colors.textPrimary,
    flex: 1,
    minWidth: 0,
  },
  slotCounter: {
    ...typography.h2,
    color: colors.textMuted,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    flexShrink: 0,
  },
  emptyText: {
    ...typography.body,
    color: colors.textSecondary,
  },
  list: {
    gap: spacing.md,
  },
  companyCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  companyTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  sectorIconCircle: {
    width: 42,
    height: 42,
    borderRadius: radii.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  companyMeta: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  companyName: {
    ...typography.h2,
    color: colors.textPrimary,
  },
  companySector: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  companyBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
    paddingLeft: 54,
  },
  companyNet: {
    ...typography.body,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    flexShrink: 0,
  },
  subMetric: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: '600',
    flex: 1,
    minWidth: 0,
    textAlign: 'right',
  },
  activeProjectTag: {
    ...typography.caption,
    color: colors.primary,
    fontWeight: '700',
    flex: 1,
    minWidth: 0,
    textAlign: 'right',
  },
  warningTag: {
    ...typography.caption,
    color: colors.danger,
    fontWeight: '700',
    flex: 1,
    minWidth: 0,
    textAlign: 'right',
  },
  synergyBanner: {
    backgroundColor: colors.emeraldSoft,
    borderRadius: radii.lg,
    padding: spacing.md,
    gap: spacing.xs,
  },
  synergyBannerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  synergyBannerTitle: {
    ...typography.caption,
    color: colors.emeraldDark,
    fontWeight: '700',
  },
  synergyChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  synergyChip: {
    backgroundColor: '#FFFFFF',
    borderRadius: radii.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
  },
  synergyChipText: {
    ...typography.caption,
    color: colors.emeraldDark,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.82,
  },
  newspaperTicker: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  tickerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flex: 1,
    minWidth: 0,
  },
  tickerPhase: {
    ...typography.caption,
    color: colors.textPrimary,
    fontWeight: '700',
    flex: 1,
    minWidth: 0,
  },
  tickerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    gap: 6,
  },
  eventCountBadge: {
    backgroundColor: colors.primary,
    borderRadius: radii.full,
    minWidth: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  eventCountText: {
    ...typography.caption,
    color: '#FFFFFF',
    fontWeight: '700',
  },
  crisisAlertCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    backgroundColor: colors.goldSoft,
    borderWidth: 1,
    borderColor: colors.gold,
    borderRadius: radii.xl,
    padding: spacing.md,
  },
  crisisAlertTitle: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '700',
  },
  crisisAlertCta: {
    ...typography.caption,
    color: colors.gold,
    fontWeight: '700',
    flexShrink: 0,
  },
});
