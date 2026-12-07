import { useRouter } from 'expo-router';
import {
  AlertTriangle,
  BarChart3,
  Brain,
  Building2,
  CarFront,
  ChevronRight,
  Clock,
  Cloud,
  Coffee,
  Crown,
  Gamepad2,
  Gavel,
  HardHat,
  Landmark,
  Layers,
  Newspaper,
  Plane,
  PlaySquare,
  Shirt,
  Trophy,
  Wallet,
} from 'lucide-react-native';
import { memo, useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ExecutiveCrisisModal } from '@/components/ExecutiveCrisisModal';
import { ScreenContainer } from '@/components/ScreenContainer';
import { getAuctionBayCapacity } from '@/config/auctionHouse';
import {
  BUSINESS_CATEGORIES,
  MERGER_BLUEPRINTS,
} from '@/config/businesses';
import { findEmpireRankSpec } from '@/config/ranks';
import {
  computeAllBusinessesHourly,
  getActiveIncomeBoostRatio,
  getBusinessActionableCount,
  getBusinessStageProgress,
  getNeobankMetrics,
  getSaasMetrics,
  getTotalFleetCount,
  hasAffordableNewBusiness,
  isNegative,
  type BusinessEntity,
  type BusinessHourlyNumbers,
  type SectorId,
} from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import {
  borderWidths,
  colors,
  financialStyles,
  opacities,
  radii,
  spacing,
  typography,
} from '@/theme';
import { formatDuration, formatMoney } from '@/utils/format';

export const SectorBadgeIcon = memo(function SectorBadgeIcon({
  sectorId,
  size = 20,
}: {
  readonly sectorId: SectorId;
  readonly size?: number;
}) {
  const meta = BUSINESS_CATEGORIES.find((c) => c.sectorId === sectorId);
  const mergerMeta = MERGER_BLUEPRINTS.find((m) => m.resultSectorId === sectorId);
  const accent = meta?.accentColor ?? mergerMeta?.accentColor ?? colors.primaryAccent;

  const renderIcon = () => {
    switch (sectorId) {
      case 'coffee_chain':
        return <Coffee size={size} color={accent} />;
      case 'game_studio':
        return <Gamepad2 size={size} color={accent} />;
      case 'saas_startup':
        return <Cloud size={size} color={accent} />;
      case 'ev_automaker':
        return <CarFront size={size} color={accent} />;
      case 'esports_club':
        return <Trophy size={size} color={accent} />;
      case 'auction_house':
        return <Gavel size={size} color={accent} />;
      case 'global_airline':
        return <Plane size={size} color={accent} />;
      case 'neobank':
        return <Landmark size={size} color={accent} />;
      case 'property_developer':
        return <HardHat size={size} color={accent} />;
      case 'fashion_house':
        return <Shirt size={size} color={accent} />;
      case 'ai_lab':
        return <Brain size={size} color={accent} />;
      case 'entertainment_holding':
      case 'tech_holding':
        return <Crown size={size} color={accent} />;
      case 'mobility_holding':
        return <Layers size={size} color={accent} />;
      default:
        return <Building2 size={size} color={accent} />;
    }
  };

  return (
    <View
      style={[
        styles.sectorIconCircle,
        { backgroundColor: colors.surfaceElevated, borderColor: `${accent}44` },
      ]}
    >
      {renderIcon()}
    </View>
  );
});

const HeaderBalancePill = memo(function HeaderBalancePill({ locale }: { readonly locale: string }) {
  const balance = useGameStore((s) => s.gameState.profile.balance);
  return (
    <View style={styles.balancePill}>
      <Wallet size={14} color={colors.successAccent} />
      <Text style={styles.balancePillText}>
        {formatMoney(balance, locale, { compact: true })}
      </Text>
    </View>
  );
});

const EMPTY_HOURLY: BusinessHourlyNumbers = {
  hourlyRevenue: '0.00',
  hourlyExpense: '0.00',
  hourlyNetProfit: '0.00',
};

const CompanyRowCard = memo(function CompanyRowCard({
  biz,
  hourly,
  displayName,
  sectorLabel,
  language,
  onOpen,
}: {
  readonly biz: BusinessEntity;
  readonly hourly: BusinessHourlyNumbers;
  readonly displayName: string;
  readonly sectorLabel: string;
  readonly language: string;
  readonly onOpen: (businessId: string) => void;
}) {
  const { t } = useTranslation();
  const balance = useGameStore((s) => s.gameState.profile.balance);
  const nowMs = useGameStore((s) => s.gameState.economy.lastUpdatedAtMs);
  const actionableCount = getBusinessActionableCount(biz, balance, nowMs);
  const stageProgress = getBusinessStageProgress(biz);
  const neg = isNegative(hourly.hourlyNetProfit);
  const saasOverloaded =
    biz.sectorId === 'saas_startup' && biz.saasState
      ? getSaasMetrics(biz.saasState).isOverloaded
      : false;
  const pendingRemainingMs = biz.pendingUpgrade
    ? Math.max(0, biz.pendingUpgrade.completesAtMs - nowMs)
    : 0;

  return (
    <Pressable
      onPress={() => onOpen(biz.id)}
      style={({ pressed }) => [styles.companyCard, pressed && styles.pressed]}
    >
      {actionableCount > 0 ? (
        <View style={styles.cardActionBadge}>
          <Text style={styles.cardActionBadgeText}>
            {actionableCount > 9 ? '9+' : String(actionableCount)}
          </Text>
        </View>
      ) : null}

      <View style={styles.companyTop}>
        <SectorBadgeIcon sectorId={biz.sectorId} />
        <View style={styles.companyMeta}>
          <Text style={styles.companyName} numberOfLines={1}>
            {displayName}
          </Text>
          <Text style={styles.companySector}>
            {sectorLabel} •{' '}
            {biz.mergerId
              ? t('businesses.mergers.stageTag', { stage: biz.mergerStage ?? 1 })
              : t('common.levelShort', { level: biz.level })}
          </Text>
        </View>
        <ChevronRight size={18} color={colors.textMuted} />
      </View>

      <View style={styles.cardProgressRow}>
        <View style={styles.cardStageWrap}>
          <BarChart3 size={13} color={colors.textMuted} />
          <Text style={styles.cardStageText}>
            {t('businesses.stageOfMax', {
              current: stageProgress.current,
              max: stageProgress.max,
            })}
          </Text>
        </View>
        {biz.pendingUpgrade ? (
          <View style={styles.cardPendingPill}>
            <Clock size={12} color={colors.primaryAccent} />
            <Text style={styles.cardPendingText}>{formatDuration(pendingRemainingMs)}</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.companyBottom}>
        <Text
          style={[
            styles.companyNet,
            neg ? styles.dangerText : styles.emeraldText,
          ]}
          numberOfLines={1}
        >
          {formatMoney(hourly.hourlyNetProfit, language, { compact: true })}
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
        {biz.sectorId === 'auction_house' && biz.auctionState ? (
          <Text style={styles.subMetric} numberOfLines={1}>
            {t('businesses.detail.auctionTag', {
              used: biz.auctionState.inventory.length,
              max: getAuctionBayCapacity(biz.auctionState.showroomLevel),
              sold: biz.auctionState.lotsSold,
            })}
          </Text>
        ) : null}
        {biz.sectorId === 'global_airline' && biz.airlineState ? (
          <Text style={styles.subMetric} numberOfLines={1}>
            {t('businesses.detail.airlineTag', {
              routes: biz.airlineState.activeRoutes.length,
              planes: getTotalFleetCount(biz.airlineState.ownedFleet),
            })}
          </Text>
        ) : null}
        {biz.sectorId === 'neobank' && biz.neobankState ? (
          <Text style={styles.subMetric} numberOfLines={1}>
            {t('businesses.detail.neobankTag', {
              deposits: formatMoney(biz.neobankState.customerDeposits, language),
              spread: getNeobankMetrics(biz.neobankState).netSpreadPct.toFixed(1),
            })}
          </Text>
        ) : null}
        {biz.sectorId === 'property_developer' && biz.propertyDeveloperState ? (
          <Text style={styles.subMetric} numberOfLines={1}>
            {t('businesses.detail.developerTag', {
              held: biz.propertyDeveloperState.heldUnitsCount,
              built: biz.propertyDeveloperState.completedProjects,
            })}
          </Text>
        ) : null}
        {biz.sectorId === 'fashion_house' && biz.fashionState ? (
          <Text style={styles.subMetric} numberOfLines={1}>
            {t('businesses.detail.fashionTag', {
              prestige: biz.fashionState.prestige,
              drops: biz.fashionState.collectionsLaunched,
            })}
          </Text>
        ) : null}
        {biz.sectorId === 'ai_lab' && biz.aiLabState ? (
          <Text style={styles.subMetric} numberOfLines={1}>
            {t('businesses.detail.aiTag', {
              models: biz.aiLabState.unlockedModels.length,
              bonus: biz.aiLabState.researchBonusPct,
            })}
          </Text>
        ) : null}
        {biz.mergerId && biz.mergerOps?.activeOperation ? (
          <Text style={styles.activeProjectTag} numberOfLines={1}>
            {t('businesses.detail.mergerOps.runningCardTag')}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
});

export function StickyBalanceFooter({ balance }: { readonly balance: string }) {
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.stickyBalanceBar, { paddingBottom: Math.max(spacing.md, insets.bottom) }]}>
      <View style={styles.stickyBalanceLeft}>
        <Wallet size={16} color={colors.successAccent} />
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

const StartBusinessActionBtn = memo(function StartBusinessActionBtn({
  maxBusinessSlots,
  isFull,
  onPress,
}: {
  readonly maxBusinessSlots: number;
  readonly isFull: boolean;
  readonly onPress: () => void;
}) {
  const { t } = useTranslation();
  const businesses = useGameStore((s) => s.gameState.businesses);
  const balance = useGameStore((s) => s.gameState.profile.balance);
  const showNew = hasAffordableNewBusiness(businesses, balance, maxBusinessSlots);

  return (
    <Pressable
      onPress={onPress}
      disabled={isFull}
      style={({ pressed }) => [
        styles.primaryBtn,
        isFull && styles.disabledBtn,
        pressed && !isFull && styles.pressed,
      ]}
    >
      {showNew ? (
        <View style={styles.newStartBadge}>
          <Text style={styles.newStartBadgeText} numberOfLines={1}>
            {t('common.newBadge')}
          </Text>
        </View>
      ) : null}
      <Text
        style={styles.primaryBtnText}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.78}
      >
        {isFull
          ? t('businesses.slotsFullCount', { max: maxBusinessSlots })
          : t('businesses.startBusiness')}
      </Text>
    </Pressable>
  );
});

const IncomeBoostBar = memo(function IncomeBoostBar() {
  const { t } = useTranslation();
  const adBoosts = useGameStore((s) => s.gameState.adBoosts);
  const lastTickAtMs = useGameStore((s) => s.gameState.lastTickAtMs);
  const adWatchingPlacement = useGameStore((s) => s.adWatchingPlacement);
  const watchAdForBusinessIncomeBoost = useGameStore((s) => s.watchAdForBusinessIncomeBoost);

  const active = Boolean(adBoosts && lastTickAtMs < adBoosts.incomeBoostEndsAtMs);
  const remainingMs = active && adBoosts ? Math.max(0, adBoosts.incomeBoostEndsAtMs - lastTickAtMs) : 0;

  return (
    <Pressable
      onPress={() => {
        void watchAdForBusinessIncomeBoost();
      }}
      disabled={adWatchingPlacement !== null}
      style={({ pressed }) => [
        styles.incomeAdBar,
        active && styles.incomeAdBarActive,
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.incomeAdLeft}>
        <PlaySquare size={15} color={active ? colors.successAccent : colors.primaryAccent} />
        <Text style={[styles.incomeAdLabel, active && styles.incomeAdLabelActive]}>
          {t('ads.adLabel')}
        </Text>
      </View>
      <View style={styles.incomeAdDivider} />
      <Text
        style={[styles.incomeAdText, active && styles.incomeAdTextActive]}
        numberOfLines={1}
      >
        {adWatchingPlacement === 'income_boost_30pct_4h'
          ? t('ads.loadingAd')
          : active
            ? t('businesses.incomeBoostActive', { duration: formatDuration(remainingMs) })
            : t('businesses.raiseIncomeAd')}
      </Text>
    </Pressable>
  );
});

export function BusinessesScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();

  const businesses = useGameStore((s) => s.gameState.businesses);
  const holdings = useGameStore((s) => s.gameState.holdings);
  const ecosystemLinks = useGameStore((s) => s.gameState.ecosystemLinks);
  const economy = useGameStore((s) => s.gameState.economy);
  const adBoosts = useGameStore((s) => s.gameState.adBoosts);
  const pendingCrisis = useGameStore((s) => s.gameState.pendingCrisis);
  const empireProgression = useGameStore((s) => s.gameState.empireProgression);

  const [crisisModalVisible, setCrisisModalVisible] = useState(false);

  const activeBoostRatio = getActiveIncomeBoostRatio(adBoosts, economy.lastUpdatedAtMs);
  const hourlyBundle = useMemo(
    () =>
      computeAllBusinessesHourly(
        businesses,
        economy,
        economy.lastUpdatedAtMs,
        holdings,
        ecosystemLinks,
        activeBoostRatio,
      ),
    [businesses, economy, holdings, ecosystemLinks, activeBoostRatio],
  );
  const totalHourlyNet = hourlyBundle.totalNet;
  const maxBusinessSlots = useMemo(() => {
    const rankSlots = empireProgression
      ? Math.max(
          findEmpireRankSpec(empireProgression.unlockedRankId).maxBusinessSlots,
          empireProgression.preservedSlotCapacity,
        )
      : findEmpireRankSpec('entrepreneur').maxBusinessSlots;
    return Math.max(rankSlots, businesses.length);
  }, [empireProgression, businesses.length]);
  const totalNegative = isNegative(totalHourlyNet);
  const isFull = businesses.length >= maxBusinessSlots;
  const handleOpenBusiness = useCallback(
    (businessId: string) => router.push(`/business/${businessId}`),
    [router],
  );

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
        <HeaderBalancePill locale={i18n.language} />
      </View>

      {/* Total Income Per Hour Obsidian Card with +30% 4h Rewarded Ad Bar */}
      <View style={styles.incomeHeroCard}>
        <View style={styles.incomeHeroTop}>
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
        <IncomeBoostBar />
      </View>

      {/* Dual Action Buttons */}
      <View style={styles.actionRow}>
        <StartBusinessActionBtn
          maxBusinessSlots={maxBusinessSlots}
          isFull={isFull}
          onPress={() => router.push('/business/new')}
        />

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

      {/* Live Capital Chronicle & Macro Cycle Ticker */}
      <Pressable
        onPress={() => router.push('/newspaper')}
        style={({ pressed }) => [styles.newspaperTicker, pressed && styles.pressed]}
      >
        <View style={styles.tickerLeft}>
          <Newspaper size={18} color={colors.primaryAccent} />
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
          <ChevronRight size={18} color={colors.textMuted} />
        </View>
      </Pressable>

      {/* Pending Executive Crisis Alert */}
      {pendingCrisis ? (
        <Pressable
          onPress={() => setCrisisModalVisible(true)}
          style={({ pressed }) => [styles.crisisAlertCard, pressed && styles.pressed]}
        >
          <View style={styles.tickerLeft}>
            <AlertTriangle size={20} color={colors.warning} />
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

      {/* My Companies Header */}
      <View style={styles.companiesHeader}>
        <Text style={styles.sectionTitle}>{t('businesses.myCompanies')}</Text>
        <Text style={styles.slotCounter}>
          {businesses.length}/{maxBusinessSlots}
        </Text>
      </View>

      {/* Companies List */}
      {businesses.length === 0 ? (
        <Text style={styles.emptyText}>{t('businesses.emptyCompanies')}</Text>
      ) : (
        <View style={styles.list}>
          {businesses.map((biz) => {
            const hourly = hourlyBundle.byId.get(biz.id) ?? EMPTY_HOURLY;
            const displayName = resolveBusinessName(biz.sectorId, biz.name, biz.mergerId);
            const sectorLabel = resolveSectorLabel(biz.sectorId);
            return (
              <CompanyRowCard
                key={biz.id}
                biz={biz}
                hourly={hourly}
                displayName={displayName}
                sectorLabel={sectorLabel}
                language={i18n.language}
                onOpen={handleOpenBusiness}
              />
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
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderStrong,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 7,
  },
  balancePillText: {
    ...typography.secondary,
    ...financialStyles.positiveText,
    fontWeight: '700',
    flexShrink: 1,
  },
  stickyBalanceBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: colors.glassSurface,
    borderTopWidth: borderWidths.hairline,
    borderTopColor: colors.borderSubtle,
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
    ...typography.bodyMedium,
    ...financialStyles.positiveText,
    fontWeight: '700',
    flexShrink: 1,
  },
  incomeHeroCard: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.xl,
    overflow: 'hidden',
  },
  incomeHeroTop: {
    padding: spacing.xl,
    paddingBottom: spacing.lg,
    gap: spacing.xs,
  },
  incomeAdBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surfaceElevated,
    borderTopWidth: borderWidths.hairline,
    borderTopColor: colors.borderSubtle,
    paddingVertical: 11,
    paddingHorizontal: spacing.md,
  },
  incomeAdBarActive: {
    backgroundColor: colors.successSubtle,
    borderTopColor: colors.successBorder,
  },
  incomeAdLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  incomeAdLabel: {
    ...typography.caption,
    color: colors.primaryAccent,
    fontWeight: '700',
  },
  incomeAdLabelActive: {
    color: colors.successAccent,
  },
  incomeAdDivider: {
    width: 1,
    height: 15,
    backgroundColor: colors.borderStrong,
  },
  incomeAdText: {
    ...typography.caption,
    color: colors.primaryAccent,
    fontWeight: '600',
    flexShrink: 1,
  },
  incomeAdTextActive: {
    color: colors.successAccent,
  },
  incomeHeroAmount: {
    ...typography.display,
    color: colors.textPrimary,
    ...financialStyles.tabularValue,
  },
  incomeHeroSubtitle: {
    ...typography.secondary,
    fontWeight: '500',
  },
  emeraldText: {
    color: colors.successAccent,
  },
  dangerText: {
    color: colors.dangerAccent,
  },
  actionRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  primaryBtn: {
    flex: 1,
    minHeight: 48,
    position: 'relative',
    backgroundColor: colors.primary,
    borderWidth: borderWidths.hairline,
    borderColor: colors.primaryBorder,
    borderRadius: radii.lg,
    paddingVertical: 14,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  newStartBadge: {
    position: 'absolute',
    top: -8,
    right: -4,
    backgroundColor: colors.primaryGlow,
    borderRadius: radii.xs,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderWidth: 1.5,
    borderColor: colors.background,
    zIndex: 2,
  },
  newStartBadgeText: {
    color: colors.textOnPrimary,
    fontSize: 10,
    fontWeight: '700',
  },
  primaryBtnText: {
    ...typography.bodyMedium,
    color: colors.textOnPrimary,
    fontWeight: '600',
    width: '100%',
    textAlign: 'center',
  },
  secondaryBtn: {
    flex: 1,
    minHeight: 48,
    backgroundColor: colors.surfaceElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderStrong,
    borderRadius: radii.lg,
    paddingVertical: 14,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    ...typography.bodyMedium,
    color: colors.textPrimary,
    fontWeight: '600',
    width: '100%',
    textAlign: 'center',
  },
  disabledBtn: {
    backgroundColor: colors.surfaceInteractive,
    borderColor: colors.border,
    opacity: opacities.disabled,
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
    ...typography.h3,
    color: colors.textMuted,
    ...financialStyles.tabularValue,
    flexShrink: 0,
  },
  emptyText: {
    ...typography.secondary,
    color: colors.textSecondary,
  },
  list: {
    gap: spacing.md,
  },
  companyCard: {
    position: 'relative',
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.xl,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  cardActionBadge: {
    position: 'absolute',
    top: -7,
    right: -5,
    minWidth: 23,
    height: 23,
    borderRadius: radii.full,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
    borderWidth: 2,
    borderColor: colors.background,
    zIndex: 3,
  },
  cardActionBadgeText: {
    color: colors.textPrimary,
    fontSize: 11,
    fontWeight: '700',
  },
  cardProgressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingLeft: 54,
  },
  cardStageWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  cardStageText: {
    ...typography.caption,
    color: colors.textMuted,
    ...financialStyles.tabularValue,
  },
  cardPendingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primarySubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.primaryBorder,
    borderRadius: radii.sm,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  cardPendingText: {
    ...typography.micro,
    color: colors.primaryAccent,
    ...financialStyles.tabularValue,
  },
  companyTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  sectorIconCircle: {
    width: 42,
    height: 42,
    borderRadius: radii.md,
    borderWidth: borderWidths.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  companyMeta: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  companyName: {
    ...typography.cardTitle,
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
    ...typography.bodyMedium,
    fontWeight: '700',
    ...financialStyles.tabularValue,
    flexShrink: 0,
  },
  subMetric: {
    ...typography.caption,
    color: colors.textSecondary,
    flex: 1,
    minWidth: 0,
    textAlign: 'right',
  },
  activeProjectTag: {
    ...typography.caption,
    color: colors.primaryAccent,
    fontWeight: '600',
    flex: 1,
    minWidth: 0,
    textAlign: 'right',
  },
  warningTag: {
    ...typography.caption,
    color: colors.dangerAccent,
    fontWeight: '600',
    flex: 1,
    minWidth: 0,
    textAlign: 'right',
  },
  pressed: {
    opacity: opacities.pressed,
    transform: [{ scale: 0.988 }],
  },
  newspaperTicker: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  tickerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flex: 1,
    minWidth: 0,
  },
  tickerPhase: {
    ...typography.secondary,
    color: colors.textPrimary,
    fontWeight: '600',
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
    ...typography.micro,
    color: colors.textOnPrimary,
  },
  crisisAlertCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    backgroundColor: colors.warningSubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.warningBorder,
    borderRadius: radii.xl,
    padding: spacing.md,
  },
  crisisAlertTitle: {
    ...typography.bodyMedium,
    color: colors.textPrimary,
    fontWeight: '600',
  },
  crisisAlertCta: {
    ...typography.caption,
    color: colors.warning,
    fontWeight: '700',
    flexShrink: 0,
  },
});
