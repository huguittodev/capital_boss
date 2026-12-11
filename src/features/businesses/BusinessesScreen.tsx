import { useRouter } from 'expo-router';
import {
  AlertTriangle,
  ArrowUpDown,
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
  Plus,
  Shirt,
  Store,
  Trophy,
  Wallet,
} from '@/components/icons';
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
  getSaasMetrics,
  getSectorOpeningPreview,
  getTotalFleetCount,
  gteMoney,
  hasAffordableNewBusiness,
  isNegative,
  subMoney,
  toDecimal,
  type BusinessEntity,
  type BusinessHourlyNumbers,
  type SectorId,
} from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import {
  borderWidths,
  colors,
  financialStyles,
  fontFamilies,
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
      case 'street_stand':
        return <Store size={size} color={accent} />;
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
  const actionableCount = useGameStore((s) =>
    getBusinessActionableCount(
      biz,
      s.gameState.profile.balance,
      s.gameState.economy.lastUpdatedAtMs,
    ),
  );
  const pendingRemainingSec = useGameStore((s) =>
    biz.pendingUpgrade
      ? Math.max(
          0,
          Math.ceil((biz.pendingUpgrade.completesAtMs - s.gameState.economy.lastUpdatedAtMs) / 1000),
        )
      : 0,
  );
  const stageProgress = getBusinessStageProgress(biz);
  const neg = isNegative(hourly.hourlyNetProfit);
  const saasOverloaded =
    biz.sectorId === 'saas_startup' && biz.saasState
      ? getSaasMetrics(biz.saasState).isOverloaded
      : false;

  const renderLeftSummary = () => {
    if (pendingRemainingSec > 0) {
      return (
        <View style={styles.cardPendingPill}>
          <Clock size={12} color={colors.primaryAccent} />
          <Text style={styles.cardPendingText}>{formatDuration(pendingRemainingSec * 1000)}</Text>
        </View>
      );
    }
    if (saasOverloaded) {
      return (
        <Text style={styles.warningTag} numberOfLines={1}>
          {t('businesses.detail.overloadTag')}
        </Text>
      );
    }
    if (biz.sectorId === 'game_studio' && biz.gameStudioState?.activeProject) {
      return (
        <Text style={styles.activeProjectTag} numberOfLines={1}>
          {t('businesses.detail.inDevTag')}
        </Text>
      );
    }
    if (biz.sectorId === 'esports_club' && biz.esportsState?.activeTournament) {
      return (
        <Text style={styles.activeProjectTag} numberOfLines={1}>
          {t('businesses.detail.competingTag')}
        </Text>
      );
    }
    if (biz.mergerId && biz.mergerOps?.activeOperation) {
      return (
        <Text style={styles.activeProjectTag} numberOfLines={1}>
          {t('businesses.detail.mergerOps.runningCardTag')}
        </Text>
      );
    }
    if (biz.sectorId === 'ev_automaker' && biz.evState) {
      return (
        <Text style={styles.subMetric} numberOfLines={1}>
          {t(`businesses.detail.evModels.${biz.evState.activeModelId}.name`)}
        </Text>
      );
    }
    if (biz.sectorId === 'global_airline' && biz.airlineState) {
      return (
        <Text style={styles.subMetric} numberOfLines={1}>
          {t('businesses.cardSummary.airline', {
            routes: biz.airlineState.activeRoutes.length,
            planes: getTotalFleetCount(biz.airlineState.ownedFleet),
          })}
        </Text>
      );
    }
    if (biz.sectorId === 'neobank' && biz.neobankState) {
      return (
        <Text style={styles.subMetric} numberOfLines={1}>
          {t('businesses.cardSummary.neobank', {
            deposits: formatMoney(biz.neobankState.customerDeposits, language, { compact: true }),
          })}
        </Text>
      );
    }
    if (biz.sectorId === 'auction_house' && biz.auctionState) {
      return (
        <Text style={styles.subMetric} numberOfLines={1}>
          {t('businesses.cardSummary.auction', {
            used: biz.auctionState.inventory.length,
            max: getAuctionBayCapacity(biz.auctionState.showroomLevel),
          })}
        </Text>
      );
    }
    if (biz.sectorId === 'property_developer' && biz.propertyDeveloperState) {
      return (
        <Text style={styles.subMetric} numberOfLines={1}>
          {t('businesses.cardSummary.developer', {
            built: biz.propertyDeveloperState.completedProjects,
          })}
        </Text>
      );
    }
    if (biz.sectorId === 'fashion_house' && biz.fashionState) {
      return (
        <Text style={styles.subMetric} numberOfLines={1}>
          {t('businesses.cardSummary.fashion', {
            prestige: biz.fashionState.prestige,
          })}
        </Text>
      );
    }
    if (biz.sectorId === 'ai_lab' && biz.aiLabState) {
      return (
        <Text style={styles.subMetric} numberOfLines={1}>
          {t('businesses.cardSummary.ai', {
            models: biz.aiLabState.unlockedModels.length,
          })}
        </Text>
      );
    }
    return (
      <View style={styles.stageSummaryRow}>
        <BarChart3 size={13} color={colors.textMuted} />
        <Text style={styles.stageSummaryText} numberOfLines={1}>
          {t('businesses.stageOfMax', {
            current: stageProgress.current,
            max: stageProgress.max,
          })}
        </Text>
      </View>
    );
  };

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

      <View style={styles.companyTopRow}>
        <SectorBadgeIcon sectorId={biz.sectorId} size={18} />

        <View style={styles.companyMeta}>
          <Text style={styles.companyName} numberOfLines={1}>
            {displayName}
          </Text>
          <Text style={styles.companySector} numberOfLines={1}>
            {sectorLabel}
          </Text>
        </View>

        <ChevronRight size={17} color={colors.textMuted} />
      </View>

      <View style={styles.companyFooterRow}>
        <View style={styles.companyFooterLeft}>{renderLeftSummary()}</View>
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
      </View>
    </Pressable>
  );
});

export function StickyBalanceFooter({ balance }: { readonly balance: string }) {
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();

  const useCompact = toDecimal(balance).abs().gte('1000000000000');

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
        {formatMoney(balance, i18n.language, { compact: useCompact })}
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
  const showNew = useGameStore((s) =>
    hasAffordableNewBusiness(s.gameState.businesses, s.gameState.profile.balance, maxBusinessSlots),
  );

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
      <View style={styles.actionBtnContent}>
        {!isFull ? <Plus size={15} color={colors.textOnPrimary} strokeWidth={2.5} /> : null}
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
      </View>
    </Pressable>
  );
});

const StarterBusinessGoalSection = memo(function StarterBusinessGoalSection({
  language,
  onExplore,
}: {
  readonly language: string;
  readonly onExplore: () => void;
}) {
  const { t } = useTranslation();
  const balance = useGameStore((s) => s.gameState.profile.balance);
  const economy = useGameStore((s) => s.gameState.economy);

  const starterSectors = useMemo(
    () =>
      (['street_stand', 'coffee_chain'] as const).map((sectorId) => {
        const meta = BUSINESS_CATEGORIES.find((c) => c.sectorId === sectorId)!;
        const preview = getSectorOpeningPreview(sectorId, economy, economy.lastUpdatedAtMs);
        return { meta, preview };
      }),
    [economy],
  );

  return (
    <View style={styles.starterSection}>
      <Text style={styles.starterHint}>{t('businesses.emptyCompanies')}</Text>
      {starterSectors.map(({ meta, preview }) => {
        const canAfford = gteMoney(balance, preview.cost);
        const remaining = canAfford ? '0.00' : subMoney(preview.cost, balance);
        const progressRatio = Math.max(
          0,
          Math.min(1, toDecimal(balance).dividedBy(toDecimal(preview.cost)).toNumber()),
        );
        const progressPct = Math.round(progressRatio * 100);

        return (
          <Pressable
            key={meta.sectorId}
            onPress={onExplore}
            style={({ pressed }) => [
              styles.starterCard,
              canAfford && styles.starterCardReady,
              pressed && styles.pressed,
            ]}
          >
            <View style={styles.starterCardTop}>
              <SectorBadgeIcon sectorId={meta.sectorId} size={20} />
              <View style={styles.companyMeta}>
                <Text style={styles.companyName} numberOfLines={1}>
                  {t(meta.nameKey)}
                </Text>
                <Text style={styles.companySector} numberOfLines={1}>
                  {t('businesses.fromPrice', {
                    price: formatMoney(preview.cost, language, { compact: true }),
                  })}
                </Text>
              </View>
              <View style={[styles.starterStatusPill, canAfford && styles.starterStatusPillReady]}>
                <Text
                  style={[styles.starterStatusText, canAfford && styles.starterStatusTextReady]}
                  numberOfLines={1}
                >
                  {canAfford
                    ? t('businesses.preview.readyBadge')
                    : t('businesses.preview.remainingShort', {
                        amount: formatMoney(remaining, language, { compact: true }),
                      })}
                </Text>
              </View>
            </View>

            <View style={styles.starterProgressWrap}>
              <View style={styles.starterProgressTrack}>
                <View
                  style={[
                    styles.starterProgressFill,
                    canAfford && styles.starterProgressFillReady,
                    { width: `${progressPct}%` },
                  ]}
                />
              </View>
              <Text style={styles.starterProgressPct}>{progressPct}%</Text>
            </View>

            <View style={styles.starterStatsRow}>
              <View style={styles.starterStatCell}>
                <Text style={styles.starterStatLabel} numberOfLines={1}>
                  {t('businesses.preview.revenueShort')}
                </Text>
                <Text style={styles.starterStatValue} numberOfLines={1}>
                  {formatMoney(preview.hourlyRevenue, language, { compact: true })}
                  {t('common.perHour')}
                </Text>
              </View>
              <View style={styles.starterStatCell}>
                <Text style={styles.starterStatLabel} numberOfLines={1}>
                  {t('businesses.preview.expenseShort')}
                </Text>
                <Text style={styles.starterStatExpense} numberOfLines={1}>
                  -{formatMoney(preview.hourlyExpense, language, { compact: true })}
                  {t('common.perHour')}
                </Text>
              </View>
              <View style={styles.starterStatCell}>
                <Text style={styles.starterStatLabel} numberOfLines={1}>
                  {t('businesses.preview.netShort')}
                </Text>
                <Text style={styles.starterStatNet} numberOfLines={1}>
                  +{formatMoney(preview.hourlyNetProfit, language, { compact: true })}
                  {t('common.perHour')}
                </Text>
              </View>
            </View>
          </Pressable>
        );
      })}
    </View>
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

type CompanyFilterMode = 'all' | 'actionable' | 'holdings';
type CompanySortMode = 'profit' | 'actions' | 'level';

const NEXT_SORT_MODE: Record<CompanySortMode, CompanySortMode> = {
  profit: 'actions',
  actions: 'level',
  level: 'profit',
};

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
  const [filterMode, setFilterMode] = useState<CompanyFilterMode>('all');
  const [sortMode, setSortMode] = useState<CompanySortMode>('profit');

  const needsActionableBalance = filterMode === 'actionable' || sortMode === 'actions';
  const actionableBalance = useGameStore((s) =>
    needsActionableBalance ? s.gameState.profile.balance : '',
  );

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

  const visibleBusinesses = useMemo(() => {
    const filtered =
      filterMode === 'holdings'
        ? businesses.filter((b) => Boolean(b.mergerId))
        : filterMode === 'actionable'
          ? businesses.filter(
              (b) =>
                getBusinessActionableCount(b, actionableBalance, economy.lastUpdatedAtMs) > 0,
            )
          : [...businesses];

    filtered.sort((a, b) => {
      if (sortMode === 'level') {
        return (b.mergerStage ?? b.level) - (a.mergerStage ?? a.level);
      }
      if (sortMode === 'actions') {
        const acB = getBusinessActionableCount(b, actionableBalance, economy.lastUpdatedAtMs);
        const acA = getBusinessActionableCount(a, actionableBalance, economy.lastUpdatedAtMs);
        if (acB !== acA) {
          return acB - acA;
        }
      }
      const netA = toDecimal((hourlyBundle.byId.get(a.id) ?? EMPTY_HOURLY).hourlyNetProfit);
      const netB = toDecimal((hourlyBundle.byId.get(b.id) ?? EMPTY_HOURLY).hourlyNetProfit);
      return netB.comparedTo(netA);
    });

    return filtered;
  }, [
    businesses,
    filterMode,
    sortMode,
    actionableBalance,
    economy.lastUpdatedAtMs,
    hourlyBundle.byId,
  ]);

  const filterChips: readonly { readonly key: CompanyFilterMode; readonly label: string }[] = [
    { key: 'all', label: t('businesses.filters.all') },
    { key: 'actionable', label: t('businesses.filters.actionable') },
    { key: 'holdings', label: t('businesses.filters.holdings') },
  ];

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
    <ScreenContainer contentStyle={styles.screenContent}>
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

      {/* Net Profit Per Hour Obsidian Card with +30% 4h Rewarded Ad Bar */}
      <View style={styles.incomeHeroCard}>
        <View style={styles.incomeHeroTop}>
          <Text
            style={[
              styles.incomeHeroSubtitle,
              totalNegative ? styles.dangerText : styles.emeraldText,
            ]}
          >
            {t('businesses.totalIncomePerHour')}
          </Text>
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
          <View style={styles.actionBtnContent}>
            <Layers size={15} color={colors.textSecondary} />
            <Text
              style={styles.secondaryBtnText}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.78}
            >
              {t('businesses.mergersBtn')}
            </Text>
          </View>
        </Pressable>
      </View>

      {/* Live Capital Chronicle & Macro Cycle Ticker (2 clean lines) */}
      <Pressable
        onPress={() => router.push('/newspaper')}
        style={({ pressed }) => [styles.newspaperTicker, pressed && styles.pressed]}
      >
        <View style={styles.tickerLeft}>
          <Newspaper size={17} color={colors.primaryAccent} />
          <View style={styles.companyMeta}>
            <Text style={styles.tickerPhase} numberOfLines={1}>
              {t(`economy.cycles.${economy.cyclePhase}.name`)}
            </Text>
            <Text style={styles.tickerImpact} numberOfLines={1}>
              {t(`economy.cycles.${economy.cyclePhase}.impact`)}
            </Text>
          </View>
        </View>
        <View style={styles.tickerRight}>
          {economy.activeEvents.length > 0 ? (
            <View style={styles.eventCountBadge}>
              <Text style={styles.eventCountText}>{economy.activeEvents.length}</Text>
            </View>
          ) : null}
          <ChevronRight size={17} color={colors.textMuted} />
        </View>
      </Pressable>

      {/* Pending Executive Crisis Alert (Obsidian surface + 3px warning left accent) */}
      {pendingCrisis ? (
        <Pressable
          onPress={() => setCrisisModalVisible(true)}
          style={({ pressed }) => [styles.crisisAlertCard, pressed && styles.pressed]}
        >
          <View style={styles.tickerLeft}>
            <AlertTriangle size={17} color={colors.warning} />
            <View style={styles.companyMeta}>
              <Text style={styles.crisisAlertTitle} numberOfLines={1}>
                {t('newspaper.crisisBannerTitle')}
              </Text>
              <Text style={styles.companySector} numberOfLines={1}>
                {t(pendingCrisis.titleKey)}
              </Text>
            </View>
          </View>
          <Text style={styles.crisisAlertCta}>{t('newspaper.crisisBannerAction')}</Text>
        </Pressable>
      ) : null}

      {/* My Companies Header + Filter/Sort Strip */}
      <View style={styles.companiesHeader}>
        <Text style={styles.sectionTitle}>{t('businesses.myCompanies')}</Text>
        <Text style={styles.slotCounter}>
          {businesses.length}/{maxBusinessSlots}
        </Text>
      </View>

      {businesses.length > 0 ? (
        <View style={styles.filterSortRow}>
          <View style={styles.filterChipsGroup}>
            {filterChips.map((chip) => {
              const active = filterMode === chip.key;
              return (
                <Pressable
                  key={chip.key}
                  onPress={() => setFilterMode(chip.key)}
                  style={[styles.filterChip, active && styles.filterChipActive]}
                >
                  <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                    {chip.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Pressable
            onPress={() => setSortMode((prev) => NEXT_SORT_MODE[prev])}
            style={({ pressed }) => [styles.sortCycleBtn, pressed && styles.pressed]}
          >
            <ArrowUpDown size={12} color={colors.primaryAccent} />
            <Text style={styles.sortCycleText}>{t(`businesses.sort.${sortMode}`)}</Text>
          </Pressable>
        </View>
      ) : null}

      {/* Companies List */}
      {businesses.length === 0 ? (
        <StarterBusinessGoalSection
          language={i18n.language}
          onExplore={() => router.push('/business/new')}
        />
      ) : visibleBusinesses.length === 0 ? (
        <Text style={styles.emptyText}>{t('businesses.emptyFiltered')}</Text>
      ) : (
        <View style={styles.list}>
          {visibleBusinesses.map((biz) => {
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
  screenContent: {
    gap: 10,
  },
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
    gap: 5,
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.sm,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  balancePillText: {
    ...typography.secondary,
    ...financialStyles.positiveText,
    fontFamily: fontFamilies.bold,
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
    fontFamily: fontFamilies.semibold,
  },
  stickyBalanceValue: {
    ...typography.bodyMedium,
    ...financialStyles.positiveText,
    fontFamily: fontFamilies.bold,
    flexShrink: 1,
  },
  incomeHeroCard: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.lg,
    overflow: 'hidden',
  },
  incomeHeroTop: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    gap: 2,
  },
  incomeAdBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surfaceElevated,
    borderTopWidth: borderWidths.hairline,
    borderTopColor: colors.borderSubtle,
    paddingVertical: 8,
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
    fontFamily: fontFamilies.bold,
  },
  incomeAdLabelActive: {
    color: colors.successAccent,
  },
  incomeAdDivider: {
    width: 1,
    height: 14,
    backgroundColor: colors.borderStrong,
  },
  incomeAdText: {
    ...typography.caption,
    color: colors.primaryAccent,
    fontFamily: fontFamilies.semibold,
    flexShrink: 1,
  },
  incomeAdTextActive: {
    color: colors.successAccent,
  },
  incomeHeroAmount: {
    fontFamily: typography.display.fontFamily,
    fontSize: 28,
    lineHeight: 34,
    letterSpacing: -0.5,
    color: colors.textPrimary,
    ...financialStyles.tabularValue,
  },
  incomeHeroSubtitle: {
    ...typography.micro,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  emeraldText: {
    color: colors.successAccent,
  },
  dangerText: {
    color: colors.dangerAccent,
  },
  actionRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  actionBtnContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  primaryBtn: {
    flex: 1,
    minHeight: 44,
    position: 'relative',
    backgroundColor: colors.primary,
    borderWidth: borderWidths.hairline,
    borderColor: colors.primaryBorder,
    borderRadius: radii.md,
    paddingVertical: 11,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  newStartBadge: {
    position: 'absolute',
    top: -7,
    right: 6,
    backgroundColor: colors.primaryGlow,
    borderRadius: radii.xs,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderWidth: 1.5,
    borderColor: colors.background,
    zIndex: 2,
  },
  newStartBadgeText: {
    color: colors.textOnPrimary,
    fontSize: 9.5,
    fontFamily: fontFamilies.bold,
  },
  primaryBtnText: {
    ...typography.bodyMedium,
    fontSize: 14,
    color: colors.textOnPrimary,
    fontFamily: fontFamilies.semibold,
    flexShrink: 1,
  },
  secondaryBtn: {
    flex: 1,
    minHeight: 44,
    backgroundColor: colors.surfaceElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderStrong,
    borderRadius: radii.md,
    paddingVertical: 11,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    ...typography.bodyMedium,
    fontSize: 14,
    color: colors.textPrimary,
    fontFamily: fontFamilies.semibold,
    flexShrink: 1,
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
    marginTop: 2,
  },
  sectionTitle: {
    ...typography.h3,
    color: colors.textPrimary,
    flex: 1,
    minWidth: 0,
  },
  slotCounter: {
    ...typography.secondary,
    color: colors.textMuted,
    fontFamily: fontFamilies.bold,
    ...financialStyles.tabularValue,
    flexShrink: 0,
  },
  filterSortRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  filterChipsGroup: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
    minWidth: 0,
  },
  filterChip: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.full,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  filterChipActive: {
    backgroundColor: colors.primarySubtle,
    borderColor: colors.primaryBorder,
  },
  filterChipText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontFamily: fontFamilies.semibold,
  },
  filterChipTextActive: {
    color: colors.primaryAccent,
  },
  sortCycleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    gap: 4,
    backgroundColor: colors.surfaceElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.full,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  sortCycleText: {
    ...typography.caption,
    color: colors.primaryAccent,
    fontFamily: fontFamilies.semibold,
  },
  emptyText: {
    ...typography.secondary,
    color: colors.textSecondary,
  },
  list: {
    gap: spacing.sm,
  },
  companyCard: {
    position: 'relative',
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
  },
  cardActionBadge: {
    position: 'absolute',
    top: -6,
    right: -4,
    minWidth: 20,
    height: 20,
    borderRadius: radii.full,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
    borderWidth: 1.5,
    borderColor: colors.background,
    zIndex: 3,
  },
  cardActionBadgeText: {
    color: colors.textPrimary,
    fontSize: 10.5,
    fontFamily: fontFamilies.bold,
  },
  companyTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  companyFooterRow: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderSubtle,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  companyFooterLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
  },
  stageSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  stageSummaryText: {
    ...typography.caption,
    color: colors.textSecondary,
    ...financialStyles.tabularValue,
  },
  cardPendingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primarySubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.primaryBorder,
    borderRadius: radii.xs,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  cardPendingText: {
    ...typography.micro,
    fontSize: 11,
    color: colors.primaryAccent,
    ...financialStyles.tabularValue,
  },
  sectorIconCircle: {
    width: 38,
    height: 38,
    borderRadius: radii.md,
    borderWidth: borderWidths.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  companyMeta: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  companyName: {
    ...typography.cardTitle,
    fontSize: 15.5,
    color: colors.textPrimary,
  },
  companySector: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  companyNet: {
    ...typography.bodyMedium,
    fontSize: 14.5,
    fontFamily: fontFamilies.bold,
    ...financialStyles.tabularValue,
    flexShrink: 0,
  },
  subMetric: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  activeProjectTag: {
    ...typography.caption,
    color: colors.primaryAccent,
    fontFamily: fontFamilies.semibold,
  },
  warningTag: {
    ...typography.caption,
    color: colors.dangerAccent,
    fontFamily: fontFamilies.semibold,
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
    paddingVertical: 9,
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
    fontSize: 13.5,
    color: colors.textPrimary,
    fontFamily: fontFamilies.semibold,
  },
  tickerImpact: {
    ...typography.caption,
    color: colors.textSecondary,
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
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderLeftWidth: 3,
    borderLeftColor: colors.warning,
    borderRadius: radii.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: 9,
  },
  crisisAlertTitle: {
    ...typography.secondary,
    fontSize: 13.5,
    color: colors.textPrimary,
    fontFamily: fontFamilies.semibold,
  },
  crisisAlertCta: {
    ...typography.caption,
    color: colors.warning,
    fontFamily: fontFamilies.bold,
    flexShrink: 0,
  },
  starterSection: {
    gap: spacing.sm,
  },
  starterHint: {
    ...typography.caption,
    color: colors.textSecondary,
    lineHeight: 18,
  },
  starterCard: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  starterCardReady: {
    borderColor: colors.successBorder,
    backgroundColor: colors.surfaceElevated,
  },
  starterCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  starterStatusPill: {
    backgroundColor: colors.surfaceInteractive,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    flexShrink: 0,
  },
  starterStatusPillReady: {
    backgroundColor: colors.successSubtle,
    borderColor: colors.successBorder,
  },
  starterStatusText: {
    ...typography.micro,
    color: colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  starterStatusTextReady: {
    color: colors.successAccent,
    fontFamily: fontFamilies.bold,
  },
  starterProgressWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  starterProgressTrack: {
    flex: 1,
    height: 6,
    borderRadius: radii.full,
    backgroundColor: colors.surfaceInteractive,
    overflow: 'hidden',
  },
  starterProgressFill: {
    height: '100%',
    borderRadius: radii.full,
    backgroundColor: colors.primaryAccent,
  },
  starterProgressFillReady: {
    backgroundColor: colors.successAccent,
  },
  starterProgressPct: {
    ...typography.micro,
    color: colors.textMuted,
    fontVariant: ['tabular-nums'],
    minWidth: 32,
    textAlign: 'right',
  },
  starterStatsRow: {
    flexDirection: 'row',
    gap: spacing.xs,
    borderTopWidth: borderWidths.hairline,
    borderTopColor: colors.borderSubtle,
    paddingTop: spacing.xs,
  },
  starterStatCell: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  starterStatLabel: {
    ...typography.micro,
    color: colors.textMuted,
  },
  starterStatValue: {
    ...typography.caption,
    color: colors.textPrimary,
    fontFamily: fontFamilies.semibold,
    fontVariant: ['tabular-nums'],
  },
  starterStatExpense: {
    ...typography.caption,
    color: colors.textSecondary,
    fontFamily: fontFamilies.semibold,
    fontVariant: ['tabular-nums'],
  },
  starterStatNet: {
    ...typography.caption,
    color: colors.successAccent,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
  },
});
