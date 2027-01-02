import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import {
  Activity,
  ArrowLeft,
  BarChart3,
  ChevronDown,
  ChevronUp,
  MessageSquare,
  RefreshCw,
  Sparkles,
  Tag,
  Trash2,
  UserCircle2,
  Users,
} from '@/components/icons';
import { ProgressBar, SegmentedControl } from '@/components/ui';
import { toDecimal } from '@/engine/money';
import { StickyBalanceFooter } from '@/features/businesses/BusinessesScreen';
import { businessDetailStyles as detailStyles } from '@/features/businesses/components/businessDetailStyles';
import { getBusinessAdvisorInsight } from '@/features/multiplayer/businessAdvisor';
import {
  computeCompanyShareHourlyNet,
  isOperationalCompanyStatus,
} from '@/features/multiplayer/coopPortfolioMetrics';
import {
  COOP_DESK_COLORS,
  COOP_SECTOR_VISUALS,
  CoopDeskIcon,
  CoopSectorBadgeIcon,
} from '@/features/multiplayer/coopVisuals';
import { projectLiveCompanySnapshot } from '@/features/multiplayer/liveEarningsProjection';
import type {
  CooperativeDesk,
  StructuredMessageCode,
} from '@/services/multiplayer/contracts/types';
import { formatOwnershipPercent } from '@/services/multiplayer/contracts/validation';
import {
  getMultiplayerSyncCoordinator,
  useMultiplayerStore,
} from '@/stores/useMultiplayerStore';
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
import { formatMoney } from '@/utils/format';
import { useSafeTopInset } from '@/utils/safeArea';

import { CoopActivationPanel } from './CoopActivationPanel';
import { CoopContractsPanel } from './CoopContractsPanel';
import { CoopDepartmentsPanel } from './CoopDepartmentsPanel';
import { CoopFinanceGovernancePanel } from './CoopFinanceGovernancePanel';
import { MaritimeFleetCoopView } from './MaritimeFleetCoopView';
import { coopStyles } from './coopStyles';

type DashboardSubTab = 'overview' | 'departments' | 'contracts' | 'finance';

const DESKS: readonly CooperativeDesk[] = ['ceo', 'operations', 'marketing', 'finance'];
const QUICK_MESSAGES: readonly StructuredMessageCode[] = [
  'ready_to_start',
  'focus_production',
  'focus_sales',
  'check_contract',
  'review_proposal',
  'reinvest_profits',
  'increase_capacity',
  'good_work',
  'away_temporarily',
];

export function CoopCompanyDashboard({
  isOffline,
  soloBalance,
  onApplySoloContribution,
  onBack,
}: {
  isOffline: boolean;
  soloBalance?: string;
  onApplySoloContribution?: (operationId: string, amount: string) => boolean;
  onBack: () => void;
}) {
  const { t, i18n } = useTranslation();
  const safeTop = useSafeTopInset();
  const locale = i18n.language.startsWith('es') ? 'es' : 'en';
  const [subTab, setSubTab] = useState<DashboardSubTab>('overview');
  const [preferredDesk, setPreferredDesk] = useState<CooperativeDesk>('operations');
  const [showManagement, setShowManagement] = useState(false);
  const [tickNowMs, setTickNowMs] = useState(() => Date.now());
  const reconciledBoundaryRef = useRef<string | null>(null);

  const dashboard = useMultiplayerStore((s) => s.activeDashboard);
  const myUserId = useMultiplayerStore((s) => s.session.userId);
  const syncStatus = useMultiplayerStore((s) => s.syncStatus);
  const isBusy = useMultiplayerStore((s) => s.isBusy);
  const error = useMultiplayerStore((s) => s.error);
  const overview = useMultiplayerStore((s) => s.activeBusinessOverview);
  const contracts = useMultiplayerStore((s) => s.activeContracts);
  const snapshotReceivedAtMs = useMultiplayerStore((s) =>
    s.activeDashboard ? s.snapshotReceivedAtMsByCompanyId[s.activeDashboard.company.id] : undefined,
  );
  const lastActionResult = useMultiplayerStore((s) => s.lastActionResult);
  const clearLastActionResult = useMultiplayerStore((s) => s.clearLastActionResult);
  const lastCreatedCode = useMultiplayerStore((s) => s.lastCreatedInviteCode);
  const loadBusinessOverview = useMultiplayerStore((s) => s.loadBusinessOverview);
  const loadCompanyContracts = useMultiplayerStore((s) => s.loadCompanyContracts);
  const loadCapitalBridgeStatus = useMultiplayerStore((s) => s.loadCapitalBridgeStatus);
  const refreshActiveBusiness = useMultiplayerStore((s) => s.refreshActiveBusiness);
  const assignCompanyDesks = useMultiplayerStore((s) => s.assignCompanyDesks);
  const createInviteCode = useMultiplayerStore((s) => s.createInviteCode);
  const revokeInviteCode = useMultiplayerStore((s) => s.revokeInviteCode);
  const sendStructuredMessage = useMultiplayerStore((s) => s.sendStructuredMessage);
  const leaveRecruitingCompany = useMultiplayerStore((s) => s.leaveRecruitingCompany);
  const clearLastCreatedCode = useMultiplayerStore((s) => s.clearLastCreatedInviteCode);

  const companyId = dashboard?.company.id;
  const companyStatus = dashboard?.company.status;

  useEffect(() => {
    if (!companyId || isOffline) return;
    void loadBusinessOverview(companyId);
    if (companyStatus === 'active' || companyStatus === 'expanding') {
      void loadCompanyContracts(companyId);
      void loadCapitalBridgeStatus(companyId);
    }
  }, [companyId, companyStatus, isOffline, loadBusinessOverview, loadCompanyContracts, loadCapitalBridgeStatus]);

  const isOpEffect = companyStatus === 'active' || companyStatus === 'expanding';
  useEffect(() => {
    if (!companyId || !isOpEffect || isOffline) return;
    const id = setInterval(() => {
      setTickNowMs(Date.now());
    }, 1000);
    return () => clearInterval(id);
  }, [companyId, isOpEffect, isOffline]);

  const liveProjection =
    overview && isOpEffect
      ? projectLiveCompanySnapshot(
          overview,
          contracts?.active ?? null,
          snapshotReceivedAtMs ?? tickNowMs,
          tickNowMs,
        )
      : null;

  useEffect(() => {
    if (!companyId || isOffline || !liveProjection?.crossedBoundary || !liveProjection.boundaryKey) {
      return;
    }
    if (reconciledBoundaryRef.current === liveProjection.boundaryKey) return;
    reconciledBoundaryRef.current = liveProjection.boundaryKey;
    void refreshActiveBusiness(companyId, { silent: true });
  }, [companyId, isOffline, liveProjection?.boundaryKey, liveProjection?.crossedBoundary, refreshActiveBusiness]);

  if (!dashboard) {
    return null;
  }

  const { company, members, activeInviteCodes, activity, messages } = dashboard;
  const isOperational = isOperationalCompanyStatus(company.status);
  const theme = COOP_SECTOR_VISUALS[company.sectorId];
  const me = members.find((m) => m.userId === myUserId);
  const myShareBps = me?.ownershipBps ?? 0;
  const mySharePct = formatOwnershipPercent(myShareBps, locale);
  const estMyHourly = overview ? computeCompanyShareHourlyNet(overview.hourlyNet, myShareBps) : '0.00';
  const hourlyNegative = overview ? toDecimal(overview.hourlyNet).isNegative() : false;
  const insight = overview
    ? getBusinessAdvisorInsight(
        overview,
        contracts?.active ?? null,
        liveProjection?.estimatedServerNowMs,
      )
    : null;
  const liveCash = liveProjection?.operatingBalance ?? overview?.operatingBalance ?? company.operatingBalance;
  const liveDist = liveProjection?.distributableEarnings ?? overview?.distributableEarnings;
  const utilRatio = overview ? Math.min(1, Math.max(0, overview.utilizationBps / 10_000)) : 0;

  const toggleDesk = (
    userId: string,
    currentDesks: readonly CooperativeDesk[],
    desk: CooperativeDesk,
  ) => {
    const next = currentDesks.includes(desk)
      ? currentDesks.filter((d) => d !== desk)
      : [...currentDesks, desk];
    void assignCompanyDesks(company.id, userId, next);
  };

  const confirmLeave = () => {
    Alert.alert(
      t('multiplayer.company.leaveTitle'),
      t('multiplayer.company.leaveBody'),
      [
        { text: t('multiplayer.actions.cancel'), style: 'cancel' },
        {
          text: t('multiplayer.actions.leave'),
          style: 'destructive',
          onPress: async () => {
            const ok = await leaveRecruitingCompany(company.id);
            if (ok) onBack();
          },
        },
      ],
    );
  };

  const handleAdvisorPress = () => {
    if (!insight) return;
    setPreferredDesk(insight.recommendedDesk);
    setSubTab('departments');
  };

  return (
    <View style={detailStyles.root}>
      <ScrollView
        style={detailStyles.scroll}
        contentContainerStyle={detailStyles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Edge-to-Edge Sector Colored Gradient Hero (mirrors Solo BusinessDetailScreen) */}
        <LinearGradient
          colors={[...theme.heroGradient]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[detailStyles.heroGradient, { paddingTop: safeTop + spacing.sm }]}
        >
          <View style={detailStyles.heroNavRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('multiplayer.actions.back')}
              onPress={onBack}
              hitSlop={12}
              style={({ pressed }) => [detailStyles.heroIconBtn, pressed && styles.pressed]}
            >
              <ArrowLeft size={22} color="#FFFFFF" />
            </Pressable>

            <View style={styles.heroRightActions}>
              {syncStatus === 'live' && !isOffline ? (
                <View style={styles.heroLivePill}>
                  <View style={styles.liveDot} />
                  <Text style={styles.heroLiveText}>{t('multiplayer.sync.live')}</Text>
                </View>
              ) : null}
              <Pressable
                testID="coop-dashboard-refresh-btn"
                disabled={isBusy}
                accessibilityRole="button"
                accessibilityLabel={t('multiplayer.refresh')}
                onPress={() => {
                  void refreshActiveBusiness(company.id);
                  getMultiplayerSyncCoordinator().forceResync();
                }}
                style={({ pressed }) => [
                  detailStyles.heroIconBtn,
                  isBusy && coopStyles.disabled,
                  pressed && styles.pressed,
                ]}
              >
                <RefreshCw size={18} color="#FFFFFF" />
              </Pressable>
            </View>
          </View>

          <View style={detailStyles.heroIdentity}>
            <CoopSectorBadgeIcon sectorId={company.sectorId} size={28} circleSize={56} />
            <Text style={detailStyles.heroTitle} numberOfLines={2}>
              {company.name}
            </Text>
          </View>
        </LinearGradient>

        {/* Floating Overlapping Income Card (mirrors Solo floatingIncomeCard) */}
        <View style={detailStyles.floatingIncomeCard}>
          <View style={detailStyles.floatingIncomeBody}>
            <Text
              style={[
                detailStyles.floatingIncomeAmount,
                !isOperational
                  ? styles.textPrimary
                  : hourlyNegative
                    ? detailStyles.dangerText
                    : styles.textPrimary,
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.62}
            >
              {isOperational && overview
                ? formatMoney(overview.hourlyNet, locale, { compact: false })
                : t(`multiplayer.status.${company.status}`)}
            </Text>
            <Text style={detailStyles.floatingIncomeCaption}>
              {isOperational
                ? t('multiplayer.detail.companyIncomePerHour')
                : t('multiplayer.company.recruitingOnlyNotice')}
            </Text>
          </View>

          {isOperational && overview ? (
            <View style={detailStyles.holdingFooter}>
              <Sparkles size={13} color={colors.primaryAccent} />
              <Text style={detailStyles.holdingFooterText} numberOfLines={1}>
                {t('multiplayer.detail.myShareFooter', {
                  pct: mySharePct,
                  amount: formatMoney(estMyHourly, locale, { compact: true }),
                })}
              </Text>
            </View>
          ) : null}
        </View>

        {/* Compact 2-Column KPI Tiles (mirrors Solo kpiRow) */}
        <View style={detailStyles.kpiRow}>
          <View style={detailStyles.kpiTileSmall}>
            <BarChart3 size={20} color={colors.textSecondary} />
            <Text
              style={detailStyles.kpiValue}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
            >
              {isOperational && overview
                ? `${overview.companyLevel}`
                : `${company.memberCount}/${company.maxMembers}`}
            </Text>
            <Text style={detailStyles.kpiLabel} numberOfLines={1}>
              {isOperational
                ? t('multiplayer.detail.levelLabel')
                : t('multiplayer.detail.partnersLabel')}
            </Text>
          </View>

          <View style={detailStyles.kpiTileWide}>
            <Users size={20} color={theme.accentColor} />
            <Text
              style={detailStyles.kpiValue}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.72}
            >
              {t(`multiplayer.sectors.${company.sectorId}`)}
            </Text>
            <Text
              style={detailStyles.kpiLabel}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.78}
            >
              {isOperational && overview
                ? t('multiplayer.detail.kpiSubActive', {
                    members: `${company.memberCount}/${company.maxMembers}`,
                    share: mySharePct,
                    util: Math.round(overview.utilizationBps / 100),
                  })
                : t('multiplayer.detail.kpiSubPrelaunch', {
                    status: t(`multiplayer.status.${company.status}`),
                    share: mySharePct,
                  })}
            </Text>
          </View>
        </View>

        {/* Error strip if last action failed */}
        {error ? (
          <View style={styles.errorWrap}>
            <Text style={coopStyles.errorText}>
              {t(`multiplayer.errors.${error.code}`, {
                defaultValue: t('multiplayer.errors.unexpected'),
              })}
            </Text>
          </View>
        ) : null}

        {/* Advisor actionable tip (tap jumps directly to recommended desk) */}
        {isOperational && insight ? (
          <Pressable
            accessibilityRole="button"
            onPress={handleAdvisorPress}
            style={({ pressed }) => [
              styles.advisorStrip,
              insight.severity === 'danger' && styles.advisorDanger,
              insight.severity === 'warning' && styles.advisorWarning,
              pressed && styles.pressed,
            ]}
          >
            <Sparkles
              size={15}
              color={
                insight.severity === 'danger'
                  ? colors.dangerAccent
                  : insight.severity === 'warning'
                    ? colors.warning
                    : colors.successAccent
              }
            />
            <Text
              style={[
                styles.advisorText,
                insight.severity === 'danger'
                  ? coopStyles.errorText
                  : insight.severity === 'warning'
                    ? coopStyles.warningText
                    : coopStyles.successText,
              ]}
              numberOfLines={2}
            >
              {t(`multiplayer.advisor.${insight.code}`)}
            </Text>
          </Pressable>
        ) : null}

        {/* Single-Line 4-Tab SegmentedControl (hidden for bespoke Maritime Fleet) */}
        {isOperational && company.sectorId !== 'maritime_fleet' ? (
          <View style={styles.tabsWrap}>
            <SegmentedControl
              options={[
                { value: 'overview', label: t('multiplayer.detail.tabsShort.overview') },
                { value: 'departments', label: t('multiplayer.detail.tabsShort.departments') },
                { value: 'contracts', label: t('multiplayer.detail.tabsShort.contracts') },
                { value: 'finance', label: t('multiplayer.detail.tabsShort.finance') },
              ]}
              value={subTab}
              onChange={(next) => setSubTab(next)}
            />
          </View>
        ) : null}

        <View style={detailStyles.contentColumn}>
          {isOperational && overview && company.sectorId === 'maritime_fleet' ? (
            <MaritimeFleetCoopView
              dashboard={dashboard}
              overview={overview}
              liveOperatingBalance={liveCash}
              liveDistributableEarnings={liveDist}
              nextAutoPayoutInMs={liveProjection?.nextAutoPayoutInMs}
              soloBalance={soloBalance}
              onApplySoloContribution={onApplySoloContribution}
              isOffline={isOffline}
            />
          ) : (
            <>
          {lastActionResult &&
          lastActionResult.beforeOrders !== undefined &&
          lastActionResult.afterOrders !== undefined ? (
            <Pressable
              accessibilityRole="button"
              onPress={clearLastActionResult}
              style={styles.beforeAfterBanner}
            >
              <Sparkles size={14} color={colors.successAccent} />
              <Text style={[coopStyles.successText, { flex: 1 }]}>
                {t('multiplayer.detail.beforeAfterBanner', {
                  before: Math.round(lastActionResult.beforeOrders),
                  after: Math.round(lastActionResult.afterOrders),
                  netBefore: formatMoney(lastActionResult.beforeHourlyNet ?? '0.00', locale, { compact: true }),
                  netAfter: formatMoney(lastActionResult.afterHourlyNet ?? '0.00', locale, { compact: true }),
                })}
              </Text>
            </Pressable>
          ) : null}

          {isOperational && overview && subTab === 'departments' ? (
            <CoopDepartmentsPanel
              dashboard={dashboard}
              overview={overview}
              liveOperatingBalance={liveCash}
              estimatedServerNowMs={liveProjection?.estimatedServerNowMs}
              isOffline={isOffline}
              initialDesk={preferredDesk}
            />
          ) : isOperational && overview && subTab === 'contracts' ? (
            <CoopContractsPanel
              dashboard={dashboard}
              overview={overview}
              contracts={contracts}
              liveProgressUnits={liveProjection?.contractProgressUnits}
              liveProgressRevenue={liveProjection?.contractProgressRevenue}
              contractExpiresInMs={liveProjection?.contractExpiresInMs}
              isOffline={isOffline}
              onJumpToDesk={(desk) => {
                setPreferredDesk(desk);
                setSubTab('departments');
              }}
            />
          ) : isOperational && overview && subTab === 'finance' ? (
            <CoopFinanceGovernancePanel
              dashboard={dashboard}
              overview={overview}
              liveOperatingBalance={liveCash}
              liveDistributableEarnings={liveDist}
              nextAutoPayoutInMs={liveProjection?.nextAutoPayoutInMs}
              soloBalance={soloBalance}
              onApplySoloContribution={onApplySoloContribution}
              isOffline={isOffline}
            />
          ) : (
            <>
              {/* Activation Panel when Ready */}
              {company.status === 'ready' && overview ? (
                <CoopActivationPanel
                  dashboard={dashboard}
                  overview={overview}
                  isOffline={isOffline}
                />
              ) : null}

              {/* Sector Decision-First Card (Café Rush / Tech Studio Recurring Support) */}
              {isOperational && overview ? (
                <View style={coopStyles.card}>
                  <Text style={coopStyles.sectionTitle}>
                    {company.sectorId === 'artisan_roastery'
                      ? t('multiplayer.detail.cafeRushLine', {
                          demand: Math.round(overview.effectiveDemand),
                          cap: Math.round(overview.capacityUnits),
                        })
                      : company.sectorId === 'tech_studio'
                        ? t('multiplayer.detail.techSupportLine', {
                            amount: formatMoney(overview.hourlyNet, locale, { compact: true }),
                          })
                        : t('multiplayer.detail.performanceTitle')}
                  </Text>
                  <View style={detailStyles.statsStrip}>
                    <View style={detailStyles.statCell}>
                      <Text style={detailStyles.statLabel} numberOfLines={1}>
                        {t('multiplayer.detail.revenueShort')}
                      </Text>
                      <Text
                        style={[detailStyles.statValue, styles.emeraldText]}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.72}
                      >
                        {`${formatMoney(overview.hourlyRevenue, locale, { compact: true })}/h`}
                      </Text>
                    </View>
                    <View style={detailStyles.statCell}>
                      <Text style={detailStyles.statLabel} numberOfLines={1}>
                        {t('multiplayer.detail.costsShort')}
                      </Text>
                      <Text
                        style={[detailStyles.statValue, styles.dangerText]}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.72}
                      >
                        {`${formatMoney(
                          toDecimal(overview.hourlyVarCost).plus(toDecimal(overview.hourlyFixedCost)).toFixed(2),
                          locale,
                          { compact: true },
                        )}/h`}
                      </Text>
                    </View>
                    <View style={detailStyles.statCell}>
                      <Text style={detailStyles.statLabel} numberOfLines={1}>
                        {t('multiplayer.detail.utilizationShort')}
                      </Text>
                      <Text
                        style={detailStyles.statValue}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.72}
                      >
                        {`${Math.round(overview.utilizationBps / 100)}%`}
                      </Text>
                    </View>
                  </View>
                  <ProgressBar ratio={utilRatio} tone="primary" height={6} />
                  <View style={coopStyles.rowBetween}>
                      <Text style={coopStyles.metaText}>
                        {t('multiplayer.detail.qualityEffLine', {
                          quality: Math.round(overview.qualityScore),
                          efficiency: Math.round(overview.efficiencyScore),
                          reputation: Math.round(overview.reputationScore),
                        })}
                      </Text>
                    </View>
                  {company.sectorId === 'tech_studio' ? (
                    <View style={styles.milestoneRow}>
                      <Text style={coopStyles.metaText}>
                        {t('multiplayer.detail.techStaffLine', {
                          count: overview.staffCount ?? 1 + overview.levels.opsCap,
                        })}
                      </Text>
                      <Text style={toDecimal(overview.maintenanceRetainerHourly ?? '0.00').gt(0) ? coopStyles.successText : coopStyles.metaText}>
                        {t('multiplayer.detail.techRetainerLine', {
                          current: formatMoney(overview.maintenanceRetainerHourly ?? '0.00', locale, { compact: false }),
                          cap: formatMoney(overview.maintenanceRetainerCapHourly ?? '250.00', locale, { compact: true }),
                        })}
                      </Text>
                    </View>
                  ) : company.sectorId === 'artisan_roastery' ? (
                    <View style={styles.milestoneRow}>
                      <Text style={coopStyles.metaText}>
                        {t('multiplayer.detail.cafeStaffLine', {
                          count: overview.staffCount ?? 1 + overview.levels.opsCap,
                        })}
                      </Text>
                      <Text style={coopStyles.metaText}>{t('multiplayer.detail.milestonesTitle')}</Text>
                      <Text style={overview.levels.opsCap >= 1 ? coopStyles.successText : coopStyles.metaText}>
                        {`• ${t('multiplayer.detail.milestoneMachine')}`}
                      </Text>
                      <Text style={overview.expansionTier >= 2 ? coopStyles.successText : coopStyles.metaText}>
                        {`• ${t('multiplayer.detail.milestoneCounter')}`}
                      </Text>
                    </View>
                  ) : null}
                </View>
              ) : null}

              {/* Collapsible Management & Partner Tools */}
              <Pressable
                accessibilityRole="button"
                onPress={() => setShowManagement((v) => !v)}
                style={coopStyles.card}
              >
                <View style={coopStyles.rowBetween}>
                  <View style={[coopStyles.row, { flex: 1, minWidth: 0, flexWrap: 'nowrap' }]}>
                    <Users size={16} color={colors.primaryAccent} />
                    <Text style={[coopStyles.sectionTitle, { flexShrink: 1 }]} numberOfLines={1}>
                      {t('multiplayer.detail.managementToggle')}
                    </Text>
                  </View>
                  {showManagement ? (
                    <ChevronUp size={18} color={colors.textSecondary} />
                  ) : (
                    <ChevronDown size={18} color={colors.textSecondary} />
                  )}
                </View>
              </Pressable>

              {(!isOperational || showManagement) ? (
                <>

              {/* Partners & Roles Card */}
              <View style={coopStyles.card}>
                <View style={coopStyles.row}>
                  <Users size={16} color={colors.primaryAccent} />
                  <Text style={coopStyles.sectionTitle}>
                    {t('multiplayer.company.membersTitle', {
                      count: members.length,
                      max: company.maxMembers,
                    })}
                  </Text>
                </View>

                {members.map((m) => (
                  <View key={m.userId} style={coopStyles.subCard}>
                    <View style={coopStyles.rowBetween}>
                      <View style={[coopStyles.row, { flex: 1, minWidth: 0, flexWrap: 'nowrap' }]}>
                        <UserCircle2 size={20} color={m.isFounder ? colors.prestige : colors.textSecondary} />
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={coopStyles.value} numberOfLines={1}>
                            {`${m.displayName}${m.isFounder ? ' ★' : ''}`}
                          </Text>
                          <Text style={coopStyles.metaText} numberOfLines={1}>{`@${m.handle}`}</Text>
                        </View>
                      </View>
                      <Text style={[styles.shareText, { flexShrink: 0 }]}>
                        {formatOwnershipPercent(m.ownershipBps, locale)}
                      </Text>
                    </View>
                    <View style={coopStyles.row}>
                      {DESKS.map((desk) => {
                        const active = m.leadDesks.includes(desk);
                        if (!company.canManage && !active) return null;
                        const dColor = COOP_DESK_COLORS[desk];
                        return (
                          <Pressable
                            key={desk}
                            accessibilityRole="button"
                            disabled={!company.canManage || isOffline}
                            onPress={() => toggleDesk(m.userId, m.leadDesks, desk)}
                            style={[
                              coopStyles.chip,
                              active && { backgroundColor: `${dColor}22`, borderColor: dColor },
                            ]}
                          >
                            <CoopDeskIcon
                              desk={desk}
                              size={12}
                              color={active ? dColor : colors.textMuted}
                            />
                            <Text
                              style={[
                                coopStyles.chipText,
                                active && { color: colors.textPrimary },
                              ]}
                            >
                              {t(`multiplayer.desksShort.${desk}`)}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                ))}
              </View>

              {/* Invite Codes while Recruiting / Ready */}
              {company.canManage && (company.status === 'recruiting' || company.status === 'ready') ? (
                <View style={coopStyles.card}>
                  <View style={coopStyles.row}>
                    <Tag size={16} color={colors.primaryAccent} />
                    <Text style={coopStyles.sectionTitle}>
                      {t('multiplayer.invitations.codesTitle')}
                    </Text>
                  </View>
                  {lastCreatedCode ? (
                    <View style={coopStyles.subCard}>
                      <Text style={coopStyles.value} selectable>
                        {lastCreatedCode.inviteCode}
                      </Text>
                      <Text style={coopStyles.metaText}>
                        {t('multiplayer.invitations.codeShownOnce')}
                      </Text>
                      <Pressable
                        accessibilityRole="button"
                        onPress={clearLastCreatedCode}
                        style={coopStyles.secondaryButton}
                      >
                        <Text style={coopStyles.secondaryButtonText}>
                          {t('multiplayer.actions.dismiss')}
                        </Text>
                      </Pressable>
                    </View>
                  ) : null}
                  <Pressable
                    accessibilityRole="button"
                    disabled={isOffline}
                    onPress={() => void createInviteCode(company.id, 1)}
                    style={[coopStyles.primaryButton, isOffline && coopStyles.disabled]}
                  >
                    <Text style={coopStyles.primaryButtonText}>
                      {t('multiplayer.invitations.generateCode')}
                    </Text>
                  </Pressable>
                  {activeInviteCodes.map((ic) => (
                    <View key={ic.id} style={coopStyles.rowBetween}>
                      <Text style={coopStyles.metaText}>
                        {`••••-${ic.codeHint} (${ic.usesCount}/${ic.maxUses})`}
                      </Text>
                      <Pressable
                        accessibilityRole="button"
                        disabled={isOffline}
                        onPress={() => void revokeInviteCode(ic.id, company.id)}
                        style={coopStyles.dangerButton}
                      >
                        <Text style={coopStyles.dangerButtonText}>
                          {t('multiplayer.actions.revoke')}
                        </Text>
                      </Pressable>
                    </View>
                  ))}
                </View>
              ) : null}

              {/* Quick Partner Signals */}
              <View style={coopStyles.card}>
                <View style={coopStyles.row}>
                  <MessageSquare size={16} color={colors.textSecondary} />
                  <Text style={coopStyles.sectionTitle}>{t('multiplayer.messages.title')}</Text>
                </View>
                <View style={coopStyles.row}>
                  {QUICK_MESSAGES.map((code) => (
                    <Pressable
                      key={code}
                      accessibilityRole="button"
                      disabled={isOffline}
                      onPress={() => void sendStructuredMessage(company.id, code)}
                      style={coopStyles.chip}
                    >
                      <Text style={coopStyles.chipText}>
                        {t(`multiplayer.messages.codes.${code}`)}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                {messages.slice(0, 5).map((msg) => (
                  <Text key={msg.id} style={coopStyles.metaText}>
                    {`@${msg.senderHandle}: ${t(`multiplayer.messages.codes.${msg.messageCode}`)}`}
                  </Text>
                ))}
              </View>

              {/* Recent Partner Activity */}
              {activity.length > 0 ? (
                <View style={coopStyles.card}>
                  <View style={coopStyles.row}>
                    <Activity size={16} color={colors.textSecondary} />
                    <Text style={coopStyles.sectionTitle}>{t('multiplayer.activity.title')}</Text>
                  </View>
                  {activity.slice(0, 6).map((a) => (
                    <Text key={a.id} style={coopStyles.metaText}>
                      {`${a.actorHandle ? `@${a.actorHandle} · ` : ''}${t(`multiplayer.activity.events.${a.eventCode}`)}`}
                    </Text>
                  ))}
                </View>
              ) : null}

              {/* Leave Company (pre-launch only) */}
              {(company.status === 'recruiting' || company.status === 'ready') &&
              !company.ownershipFinalized ? (
                <Pressable
                  accessibilityRole="button"
                  disabled={isOffline}
                  onPress={confirmLeave}
                  style={coopStyles.dangerButton}
                >
                  <Trash2 size={15} color={colors.dangerAccent} />
                  <Text style={coopStyles.dangerButtonText}>
                    {t('multiplayer.company.leaveAction')}
                  </Text>
                </Pressable>
              ) : null}
                </>
              ) : null}
            </>
          )}
            </>
          )}
        </View>
      </ScrollView>

      {/* Opaque top safe-area scrim so scrolled content never bleeds behind Android status bar */}
      {safeTop > 0 ? (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            height: safeTop,
            backgroundColor: 'rgba(11, 13, 18, 0.9)',
            zIndex: 20,
          }}
        />
      ) : null}

      {/* Pinned Company Operating Cash Footer (explicitly distinguished from personal cash) */}
      <StickyBalanceFooter
        balance={liveCash}
        label={t('multiplayer.detail.companyCashFooterLabel')}
        tone="success"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  heroRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  heroLivePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    borderRadius: radii.full,
    backgroundColor: colors.glassElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.successBorder,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.successAccent,
  },
  heroLiveText: {
    ...typography.micro,
    color: colors.successAccent,
  },
  textPrimary: {
    color: colors.textPrimary,
  },
  emeraldText: {
    color: colors.successAccent,
  },
  dangerText: {
    color: colors.dangerAccent,
  },
  shareText: {
    ...typography.bodyMedium,
    color: colors.primaryAccent,
    fontFamily: fontFamilies.bold,
    ...financialStyles.tabularValue,
  },
  tabsWrap: {
    marginHorizontal: spacing.lg,
  },
  errorWrap: {
    marginHorizontal: spacing.lg,
    backgroundColor: colors.dangerSubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.dangerBorder,
    borderRadius: radii.md,
    padding: spacing.sm,
  },
  advisorStrip: {
    marginHorizontal: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.successSubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.successBorder,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  advisorWarning: {
    backgroundColor: colors.warningSubtle,
    borderColor: colors.warningBorder,
  },
  advisorDanger: {
    backgroundColor: colors.dangerSubtle,
    borderColor: colors.dangerBorder,
  },
  advisorText: {
    flex: 1,
    minWidth: 0,
  },
  pressed: {
    opacity: opacities.pressed,
  },
  beforeAfterBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.successSubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.successBorder,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  milestoneRow: {
    gap: 2,
    paddingTop: spacing.xs,
  },
});
