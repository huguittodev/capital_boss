import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, AppState, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import {
  AlertTriangle,
  BarChart3,
  ChevronRight,
  Clock,
  Handshake,
  Plus,
  RefreshCw,
  UserCircle2,
  Users,
  Wallet,
  X,
} from '@/components/icons';
import { BottomSheet, EmptyState, ProgressBar } from '@/components/ui';
import { resolveMultiplayerConfig } from '@/config/multiplayer';
import {
  MAX_COOP_COMPANIES,
  computeCompanyActionableCount,
  computeCoopPortfolioSummary,
  isOperationalCompanyStatus,
} from '@/features/multiplayer/coopPortfolioMetrics';
import {
  formatCountdownCompact,
  projectLiveCompanySnapshot,
} from '@/features/multiplayer/liveEarningsProjection';
import { CoopSectorBadgeIcon } from '@/features/multiplayer/coopVisuals';
import { toDecimal, toMoneyString } from '@/engine/money';
import { formatRpcErrorDiagnostic } from '@/services/multiplayer/api/multiplayerApi';
import type { MultiplayerAvatarId } from '@/services/multiplayer/contracts/types';
import {
  createOperationId,
  formatOwnershipPercent,
  validateDisplayNameInput,
  validateHandleInput,
} from '@/services/multiplayer/contracts/validation';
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

import { CoopFriendsSection } from './CoopFriendsSection';
import { coopStyles } from './coopStyles';

const AVATAR_OPTIONS: readonly MultiplayerAvatarId[] = [
  'default_01',
  'founder_01',
  'founder_02',
  'strategist_01',
  'ops_01',
  'finance_01',
  'marketing_01',
  'builder_01',
];

/**
 * Unified Cooperative Business Portfolio view (Phase 2.3.6).
 * - Matches Solo BusinessesScreen visual language, hierarchy, icons, and spacing 1:1.
 * - Strictly isolates online multiplayer wallet cash, company operating cash, and
 *   ownership-adjusted estimated profit (never summed as spendable personal cash).
 * - Preserves validated private Realtime broadcast synchronization coordinator.
 */
export interface MultiplayerFoundationViewProps {
  readonly soloBalance?: string;
  readonly onApplySoloContribution?: (operationId: string, amount: string) => boolean;
}

export function MultiplayerFoundationView({
  soloBalance = '0.00',
  onApplySoloContribution,
}: MultiplayerFoundationViewProps = {}) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const locale = i18n.language.startsWith('es') ? 'es' : 'en';
  const config = useMemo(() => resolveMultiplayerConfig(), []);

  const session = useMultiplayerStore((s) => s.session);
  const authUiPhase = useMultiplayerStore((s) => s.authUiPhase);
  const authNotice = useMultiplayerStore((s) => s.authNotice);
  const lastAuthDiag = useMultiplayerStore((s) => s.lastAuthDiag);
  const profile = useMultiplayerStore((s) => s.profile);
  const walletSnapshot = useMultiplayerStore((s) => s.walletSnapshot);
  const connectionStatus = useMultiplayerStore((s) => s.connectionStatus);
  const syncStatus = useMultiplayerStore((s) => s.syncStatus);
  const isBusy = useMultiplayerStore((s) => s.isBusy);
  const error = useMultiplayerStore((s) => s.error);
  const myCompanies = useMultiplayerStore((s) => s.myCompanies);
  const companyOverviewsById = useMultiplayerStore((s) => s.companyOverviewsById);
  const snapshotReceivedAtMsByCompanyId = useMultiplayerStore((s) => s.snapshotReceivedAtMsByCompanyId);
  const starterOrder = useMultiplayerStore((s) => s.starterOrder);
  const seedFundingStatus = useMultiplayerStore((s) => s.seedFundingStatus);
  const lastSyncCredited = useMultiplayerStore((s) => s.lastSyncCredited);
  const nextPortfolioAutoPayoutAt = useMultiplayerStore((s) => s.nextPortfolioAutoPayoutAt);
  const myInvitations = useMultiplayerStore((s) => s.myInvitations);
  const social = useMultiplayerStore((s) => s.social);
  const activeDashboard = useMultiplayerStore((s) => s.activeDashboard);

  const initialize = useMultiplayerStore((s) => s.initialize);
  const signInWithGoogle = useMultiplayerStore((s) => s.signInWithGoogle);
  const provisionProfile = useMultiplayerStore((s) => s.provisionProfile);
  const refreshAccount = useMultiplayerStore((s) => s.refreshAccount);
  const refreshCooperativeHub = useMultiplayerStore((s) => s.refreshCooperativeHub);
  const refreshActiveBusiness = useMultiplayerStore((s) => s.refreshActiveBusiness);
  const refreshSocial = useMultiplayerStore((s) => s.refreshSocial);
  const loadCompanyDashboard = useMultiplayerStore((s) => s.loadCompanyDashboard);
  const respondCompanyInvitation = useMultiplayerStore((s) => s.respondCompanyInvitation);
  const startStarterWorkOrder = useMultiplayerStore((s) => s.startStarterWorkOrder);
  const claimStarterWorkOrder = useMultiplayerStore((s) => s.claimStarterWorkOrder);
  const loadStarterWorkOrder = useMultiplayerStore((s) => s.loadStarterWorkOrder);
  const loadCoopSeedFundingStatus = useMultiplayerStore((s) => s.loadCoopSeedFundingStatus);
  const fundCoopWalletFromSolo = useMultiplayerStore((s) => s.fundCoopWalletFromSolo);
  const startBackupGig = useMultiplayerStore((s) => s.startBackupGig);
  const claimBackupGig = useMultiplayerStore((s) => s.claimBackupGig);
  const withdrawCoopToSolo = useMultiplayerStore((s) => s.withdrawCoopToSolo);
  const signOut = useMultiplayerStore((s) => s.signOut);

  const [partnersSheetVisible, setPartnersSheetVisible] = useState(false);
  const [payoutInfoVisible, setPayoutInfoVisible] = useState(false);
  const [withdrawingKey, setWithdrawingKey] = useState<'half' | 'all' | null>(null);
  const [withdrawNotice, setWithdrawNotice] = useState<string | null>(null);
  const [seedFundingBusy, setSeedFundingBusy] = useState(false);
  const [seedFundingNotice, setSeedFundingNotice] = useState<string | null>(null);
  const [tickNowMs, setTickNowMs] = useState(() => Date.now());
  const [handleInput, setHandleInput] = useState('');
  const [displayNameInput, setDisplayNameInput] = useState('');
  const [avatarId, setAvatarId] = useState<MultiplayerAvatarId>('default_01');
  const [localError, setLocalError] = useState<string | null>(null);
  const [isForeground, setIsForeground] = useState<boolean>(
    AppState.currentState === 'active' || AppState.currentState == null,
  );

  const isDisconnected = connectionStatus === 'offline' || connectionStatus === 'backend_unavailable';
  const showDevDiag = config.appEnv === 'development' && lastAuthDiag !== null;
  const activeCompanyId = activeDashboard?.company.id ?? null;

  const portfolio = useMemo(
    () =>
      computeCoopPortfolioSummary(
        myCompanies,
        companyOverviewsById,
        walletSnapshot?.balance,
        session.userId,
      ),
    [myCompanies, companyOverviewsById, walletSnapshot?.balance, session.userId],
  );

  const pendingPartnerBadge =
    social.incomingRequests.length + myInvitations.incoming.length;
  const isSlotsFull = myCompanies.length >= MAX_COOP_COMPANIES;
  const effectiveCap = portfolio.effectiveDisplayCap;
  const hasCreditedSinceVisit = toDecimal(lastSyncCredited).gt(0);
  const nextPayoutIso = nextPortfolioAutoPayoutAt ?? portfolio.nextAutoPayoutAt;
  const nextPayoutInMs = nextPayoutIso ? Math.max(0, Date.parse(nextPayoutIso) - tickNowMs) : null;

  useEffect(() => {
    if (!withdrawNotice) return;
    const timer = setTimeout(() => {
      setWithdrawNotice(null);
    }, 6000);
    return () => clearTimeout(timer);
  }, [withdrawNotice]);

  useEffect(() => {
    if (!seedFundingNotice) return;
    const timer = setTimeout(() => {
      setSeedFundingNotice(null);
    }, 6000);
    return () => clearTimeout(timer);
  }, [seedFundingNotice]);

  useEffect(() => {
    if (!isForeground || isDisconnected) return;
    if (authUiPhase !== 'authenticated_ready') return;
    const hasTimerTarget =
      Boolean(nextPayoutIso) ||
      starterOrder?.order?.status === 'in_progress' ||
      seedFundingStatus?.backupGig.activeGig?.status === 'in_progress' ||
      myCompanies.some((c) => isOperationalCompanyStatus(c.status));
    if (!hasTimerTarget) return;
    const id = setInterval(() => {
      setTickNowMs(Date.now());
    }, 1000);
    return () => clearInterval(id);
  }, [
    authUiPhase,
    isDisconnected,
    isForeground,
    myCompanies,
    nextPayoutIso,
    seedFundingStatus?.backupGig.activeGig?.status,
    starterOrder?.order?.status,
  ]);

  useEffect(() => {
    if (!starterOrder?.order || starterOrder.order.status !== 'in_progress') return;
    const completesMs = Date.parse(starterOrder.order.completesAt);
    if (Number.isFinite(completesMs) && tickNowMs >= completesMs && !starterOrder.order.isReady) {
      void loadStarterWorkOrder();
    }
  }, [loadStarterWorkOrder, starterOrder?.order, tickNowMs]);

  useEffect(() => {
    const activeGig = seedFundingStatus?.backupGig.activeGig;
    if (!activeGig || activeGig.status !== 'in_progress') return;
    const completesMs = Date.parse(activeGig.completesAt);
    if (Number.isFinite(completesMs) && tickNowMs >= completesMs && !activeGig.isReady) {
      void loadCoopSeedFundingStatus();
    }
  }, [loadCoopSeedFundingStatus, seedFundingStatus?.backupGig.activeGig, tickNowMs]);

  const handleRecoveryRefresh = () => {
    if (isBusy) return;
    void refreshAccount();
    void refreshCooperativeHub();
    if (activeCompanyId) {
      void refreshActiveBusiness(activeCompanyId);
    }
    getMultiplayerSyncCoordinator().forceResync();
  };

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      setIsForeground(nextState === 'active');
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    const coordinator = getMultiplayerSyncCoordinator();
    const shouldSync =
      config.enabled &&
      session.status === 'signed_in' &&
      authUiPhase === 'authenticated_ready' &&
      profile?.lifecycleStatus === 'active';
    coordinator.configure({
      enabled: shouldSync,
      userId: shouldSync ? session.userId : null,
      sessionGeneration: session.sessionGeneration,
      activeCompanyId,
      activeTab: partnersSheetVisible ? 'friends' : 'home',
      isForeground,
    });
  }, [
    activeCompanyId,
    authUiPhase,
    config.enabled,
    isForeground,
    partnersSheetVisible,
    profile?.lifecycleStatus,
    session.sessionGeneration,
    session.status,
    session.userId,
  ]);

  useEffect(() => {
    return () => {
      getMultiplayerSyncCoordinator().stop();
    };
  }, []);

  useEffect(() => {
    if (config.enabled && session.status === 'uninitialized') {
      void initialize(config);
    }
  }, [config, initialize, session.status]);

  useEffect(() => {
    if (
      session.status === 'signed_in' &&
      authUiPhase === 'authenticated_ready' &&
      profile?.lifecycleStatus === 'active'
    ) {
      void refreshCooperativeHub();
      void refreshSocial();
    }
  }, [
    authUiPhase,
    profile?.id,
    profile?.lifecycleStatus,
    refreshCooperativeHub,
    refreshSocial,
    session.status,
  ]);

  if (!config.enabled) {
    return null;
  }

  const handleSubmitProfile = async () => {
    if (isBusy) return;
    const hCheck = validateHandleInput(handleInput);
    if (!hCheck.ok) {
      setLocalError(t(`multiplayer.errors.${hCheck.reason}`));
      return;
    }
    if (!validateDisplayNameInput(displayNameInput)) {
      setLocalError(t('multiplayer.errors.invalid_display_name'));
      return;
    }
    setLocalError(null);
    await provisionProfile(hCheck.normalized, displayNameInput.trim(), locale, avatarId);
  };

  const renderEnvBadge = () => {
    if (config.multiplayerEnv === 'production') return null;
    const key =
      config.multiplayerEnv === 'staging'
        ? 'multiplayer.envBadge.staging'
        : 'multiplayer.envBadge.local';
    return (
      <View style={styles.compactEnvBadge} testID="coop-env-badge">
        <Text style={styles.compactEnvBadgeText}>{t(key)}</Text>
      </View>
    );
  };

  const renderSyncPill = () => {
    if (isDisconnected || syncStatus === 'idle' || syncStatus === 'connecting') return null;
    const labelKey =
      syncStatus === 'live'
        ? 'multiplayer.sync.live'
        : syncStatus === 'syncing'
          ? 'multiplayer.sync.syncing'
          : syncStatus === 'reconnecting'
            ? 'multiplayer.sync.reconnecting'
            : syncStatus === 'offline'
              ? 'multiplayer.sync.offline'
              : 'multiplayer.sync.fallback';
    const dotColor =
      syncStatus === 'live'
        ? colors.successAccent
        : syncStatus === 'reconnecting' || syncStatus === 'offline'
          ? colors.warning
          : colors.primaryAccent;
    return (
      <View style={styles.syncDotRow} testID="coop-sync-badge">
        <View style={[styles.syncDot, { backgroundColor: dotColor }]} />
        <Text style={styles.syncDotText}>{t(labelKey)}</Text>
      </View>
    );
  };

  const renderDevDiagNote = () => {
    if (!showDevDiag || !lastAuthDiag) return null;
    const parts: string[] = [lastAuthDiag.stage];
    if (lastAuthDiag.operation) parts.push(lastAuthDiag.operation);
    if (lastAuthDiag.method && lastAuthDiag.path) parts.push(`${lastAuthDiag.method} ${lastAuthDiag.path}`);
    if (lastAuthDiag.httpStatus) parts.push(`HTTP ${lastAuthDiag.httpStatus}`);
    parts.push(`${lastAuthDiag.elapsedMs}ms`);
    if (lastAuthDiag.errorCode) parts.push(lastAuthDiag.errorCode);
    return <Text style={coopStyles.label}>{t('multiplayer.devDiagnostic', { info: parts.join(' · ') })}</Text>;
  };

  const renderRpcErrorDiag = () => {
    if (config.appEnv !== 'development' || !error) return null;
    if (!error.operation && !error.sqlState && !error.httpStatus && !error.correlationId) return null;
    return (
      <Text style={coopStyles.label} testID="coop-rpc-diag">
        {t('multiplayer.rpcDiagnostic', { info: formatRpcErrorDiagnostic(error) })}
      </Text>
    );
  };

  if (
    !config.isConfigured ||
    session.status === 'configuration_unavailable' ||
    authUiPhase === 'configuration_unavailable'
  ) {
    return (
      <View style={coopStyles.card}>
        <Text style={coopStyles.title}>{t('multiplayer.title')}</Text>
        <Text style={coopStyles.body}>{t('multiplayer.configUnavailable')}</Text>
      </View>
    );
  }

  if (
    authUiPhase === 'initializing' ||
    authUiPhase === 'restoring_session' ||
    authUiPhase === 'opening_google_selector' ||
    authUiPhase === 'authenticating_with_server' ||
    authUiPhase === 'loading_profile' ||
    authUiPhase === 'signing_out'
  ) {
    const labelKey =
      authUiPhase === 'restoring_session'
        ? 'multiplayer.authStates.restoringSession'
        : authUiPhase === 'opening_google_selector'
          ? 'multiplayer.authStates.openingGoogle'
          : authUiPhase === 'authenticating_with_server'
            ? 'multiplayer.authStates.authenticatingServer'
            : authUiPhase === 'loading_profile'
              ? 'multiplayer.authStates.loadingProfile'
              : authUiPhase === 'signing_out'
                ? 'multiplayer.authStates.signingOut'
                : 'multiplayer.authStates.initializing';

    return (
      <View style={coopStyles.card}>
        <View style={coopStyles.row}>
          <ActivityIndicator size="small" color={colors.primaryAccent} />
          <Text style={coopStyles.sectionTitle}>{t(labelKey)}</Text>
        </View>
        <Text style={coopStyles.metaText}>{t('multiplayer.soloSafeNote')}</Text>
        {renderDevDiagNote()}
      </View>
    );
  }

  if (session.status === 'restricted' || authUiPhase === 'restricted') {
    return (
      <View style={coopStyles.card}>
        <Text style={coopStyles.title}>{t('multiplayer.accountRestricted')}</Text>
        <Pressable accessibilityRole="button" style={coopStyles.secondaryButton} onPress={() => void signOut()}>
          <Text style={coopStyles.secondaryButtonText}>{t('multiplayer.signOut')}</Text>
        </Pressable>
      </View>
    );
  }

  if (
    session.status === 'signed_in' &&
    !profile &&
    (authUiPhase === 'recoverable_error' || authUiPhase === 'network_unavailable')
  ) {
    return (
      <View style={coopStyles.card}>
        <Text style={coopStyles.title}>{t('multiplayer.title')}</Text>
        <Text style={coopStyles.errorText}>
          {t(
            `multiplayer.errors.${error?.code ?? (authUiPhase === 'network_unavailable' ? 'network_unavailable' : 'backend_unavailable')}`,
            { defaultValue: t('multiplayer.errors.unexpected') },
          )}
        </Text>
        {renderDevDiagNote()}
        <View style={coopStyles.row}>
          <Pressable
            testID="coop-retry-btn"
            accessibilityRole="button"
            disabled={isBusy}
            style={[coopStyles.primaryButton, isBusy && coopStyles.disabled]}
            onPress={() => void refreshAccount()}
          >
            <Text style={coopStyles.primaryButtonText}>{t('multiplayer.retry')}</Text>
          </Pressable>
          <Pressable
            testID="coop-signout-btn"
            accessibilityRole="button"
            disabled={isBusy}
            style={[coopStyles.secondaryButton, isBusy && coopStyles.disabled]}
            onPress={() => void signOut()}
          >
            <Text style={coopStyles.secondaryButtonText}>{t('multiplayer.signOut')}</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  if (
    session.status === 'signed_out' ||
    session.status === 'uninitialized' ||
    session.status === 'recoverable_error' ||
    authUiPhase === 'signed_out'
  ) {
    const isErrorState = error !== null;
    const isCancelledNotice = !isErrorState && authNotice === 'user_cancelled';
    return (
      <View style={coopStyles.card} testID="coop-root">
        <View style={coopStyles.rowBetween}>
          <View style={styles.authHeroTitleRow}>
            <Handshake size={22} color={colors.primaryAccent} />
            <Text style={coopStyles.title}>{t('multiplayer.title')}</Text>
          </View>
          {renderEnvBadge()}
        </View>
        <Text style={coopStyles.body}>{t('multiplayer.soloSafeNote')}</Text>
        {isCancelledNotice ? (
          <Text style={coopStyles.metaText}>{t('multiplayer.errors.user_cancelled')}</Text>
        ) : null}
        {isErrorState ? (
          <Text style={coopStyles.errorText} testID="coop-auth-error">
            {t(`multiplayer.errors.${error.code}`, { defaultValue: t('multiplayer.errors.unexpected') })}
          </Text>
        ) : null}
        {renderDevDiagNote()}
        <Pressable
          testID="coop-signin-btn"
          accessibilityRole="button"
          accessibilityLabel={isErrorState ? t('multiplayer.retrySignIn') : t('multiplayer.signInGoogle')}
          disabled={isBusy}
          style={[coopStyles.primaryButton, isBusy && coopStyles.disabled]}
          onPress={() => void signInWithGoogle()}
        >
          {isBusy ? (
            <View style={coopStyles.row}>
              <ActivityIndicator size="small" color={colors.textOnPrimary} />
              <Text style={coopStyles.primaryButtonText}>{t('multiplayer.authStates.openingGoogle')}</Text>
            </View>
          ) : (
            <Text style={coopStyles.primaryButtonText}>
              {isErrorState ? t('multiplayer.retrySignIn') : t('multiplayer.signInGoogle')}
            </Text>
          )}
        </Pressable>
      </View>
    );
  }

  if (session.status === 'signed_in' && (!profile || authUiPhase === 'profile_setup_required')) {
    return (
      <View style={coopStyles.card} testID="coop-onboarding">
        <View style={coopStyles.rowBetween}>
          <View style={styles.authHeroTitleRow}>
            <UserCircle2 size={22} color={colors.primaryAccent} />
            <Text style={coopStyles.title}>{t('multiplayer.onboardingTitle')}</Text>
          </View>
          {renderEnvBadge()}
        </View>
        <Text style={coopStyles.body}>{t('multiplayer.onboardingSubtitle')}</Text>

        <Text style={coopStyles.label}>{t('multiplayer.handleLabel')}</Text>
        <TextInput
          testID="coop-onboarding-handle"
          value={handleInput}
          onChangeText={(val) => {
            setHandleInput(val);
            if (localError) setLocalError(null);
          }}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={20}
          placeholder={t('multiplayer.handlePlaceholder')}
          placeholderTextColor={colors.textMuted}
          style={coopStyles.input}
          accessibilityLabel={t('multiplayer.handlePlaceholder')}
        />
        <Text style={coopStyles.metaText}>{t('multiplayer.handleHelper')}</Text>

        <Text style={coopStyles.label}>{t('multiplayer.displayNameLabel')}</Text>
        <TextInput
          testID="coop-onboarding-displayname"
          value={displayNameInput}
          onChangeText={(val) => {
            setDisplayNameInput(val);
            if (localError) setLocalError(null);
          }}
          maxLength={32}
          placeholder={t('multiplayer.displayNamePlaceholder')}
          placeholderTextColor={colors.textMuted}
          style={coopStyles.input}
          accessibilityLabel={t('multiplayer.displayNamePlaceholder')}
        />

        <Text style={coopStyles.label}>{t('multiplayer.avatarLabel')}</Text>
        <View style={coopStyles.row}>
          {AVATAR_OPTIONS.map((opt) => (
            <Pressable
              key={opt}
              accessibilityRole="button"
              accessibilityState={{ selected: avatarId === opt }}
              disabled={isBusy}
              onPress={() => setAvatarId(opt)}
              style={[coopStyles.chip, avatarId === opt && coopStyles.chipActive]}
            >
              <Text style={[coopStyles.chipText, avatarId === opt && coopStyles.chipTextActive]}>
                {t(`multiplayer.avatars.${opt}`)}
              </Text>
            </Pressable>
          ))}
        </View>

        {localError ? <Text style={coopStyles.errorText}>{localError}</Text> : null}
        {error ? (
          <Text style={coopStyles.errorText}>
            {t(`multiplayer.errors.${error.code}`, { defaultValue: t('multiplayer.errors.unexpected') })}
          </Text>
        ) : null}
        {renderDevDiagNote()}

        <Pressable
          testID="coop-onboarding-submit"
          accessibilityRole="button"
          disabled={isBusy}
          style={[coopStyles.primaryButton, isBusy && coopStyles.disabled]}
          onPress={() => void handleSubmitProfile()}
        >
          {isBusy ? (
            <View style={coopStyles.row}>
              <ActivityIndicator size="small" color={colors.textOnPrimary} />
              <Text style={coopStyles.primaryButtonText}>{t('multiplayer.creatingProfile')}</Text>
            </View>
          ) : (
            <Text style={coopStyles.primaryButtonText}>{t('multiplayer.createProfile')}</Text>
          )}
        </Pressable>

        <Pressable
          accessibilityRole="button"
          disabled={isBusy}
          style={[coopStyles.secondaryButton, isBusy && coopStyles.disabled]}
          onPress={() => void signOut()}
        >
          <Text style={coopStyles.secondaryButtonText}>{t('multiplayer.signOut')}</Text>
        </Pressable>
      </View>
    );
  }

  const shareHourlyNegative = toDecimal(portfolio.estimatedShareHourlyNet).isNegative();

  const handleOpenCompany = (companyId: string) => {
    void loadCompanyDashboard(companyId);
    router.push(`/business/coop/${companyId}`);
  };

  return (
    <View style={styles.root} testID="coop-root">
      {/* Unified Obsidian Co-op Hero Card — Spendable Wallet FIRST (Phase 2.3.7) */}
      <View style={styles.incomeHeroCard}>
        <View style={styles.incomeHeroTop}>
          <View style={styles.heroLabelRow}>
            <Text style={[styles.incomeHeroSubtitle, styles.emeraldText]} numberOfLines={1}>
              {t('multiplayer.portfolio.walletFirstLabel')}
            </Text>
            {renderSyncPill()}
          </View>
          <Text
            style={styles.incomeHeroAmount}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.65}
          >
            {formatMoney(portfolio.personalWalletBalance, locale, { compact: false })}
          </Text>
          <View style={styles.heroMetaRow}>
            <Text
              style={[
                styles.heroMetaItem,
                shareHourlyNegative ? styles.dangerText : null,
              ]}
              numberOfLines={2}
            >
              {portfolio.hasAutoPayoutCompany
                ? t('multiplayer.portfolio.expectedPayoutMeta', {
                    amount: formatMoney(portfolio.expectedPersonalHourlyPayout, locale, { compact: true }),
                  })
                : t('multiplayer.portfolio.manualPayoutOnly')}
            </Text>
            {nextPayoutInMs !== null && portfolio.hasAutoPayoutCompany ? (
              <>
                <Text style={styles.heroMetaDot}>·</Text>
                <Text style={styles.heroMetaItem} numberOfLines={1}>
                  {t('multiplayer.portfolio.nextPayoutMeta', {
                    time: formatCountdownCompact(nextPayoutInMs),
                  })}
                </Text>
              </>
            ) : null}
          </View>
          {hasCreditedSinceVisit ? (
            <Text style={styles.creditedBadge} numberOfLines={1}>
              {t('multiplayer.portfolio.creditedSinceVisit', {
                amount: formatMoney(lastSyncCredited, locale, { compact: false }),
              })}
            </Text>
          ) : null}

          {/* Hybrid Wallet 1:1 Co-op -> Solo Withdrawal Inset Box */}
          {(() => {
            const walletDec = toDecimal(portfolio.personalWalletBalance);
            const canWithdraw = walletDec.gte('0.01') && !isDisconnected && !isBusy;
            const handleWithdraw = async (mode: 'half' | 'all') => {
              if (!canWithdraw) return;
              const rawAmt = mode === 'half' ? walletDec.div(2) : walletDec;
              const amtStr = toMoneyString(rawAmt);
              if (!toDecimal(amtStr).gte('0.01')) return;
              setWithdrawingKey(mode);
              setWithdrawNotice(null);
              try {
                const ok = await withdrawCoopToSolo(amtStr);
                if (ok) {
                  setWithdrawNotice(
                    t('multiplayer.portfolio.withdrawSuccess', {
                      amount: formatMoney(amtStr, locale, { compact: false }),
                    }),
                  );
                }
              } finally {
                setWithdrawingKey(null);
              }
            };
            return (
              <>
                <View style={styles.withdrawBox}>
                  <View style={styles.withdrawLeft}>
                    <Wallet
                      size={14}
                      color={canWithdraw ? colors.successAccent : colors.textMuted}
                    />
                    <Text style={styles.withdrawLabel} numberOfLines={1}>
                      {t('multiplayer.portfolio.withdrawToSoloTitle')}
                    </Text>
                  </View>
                  <View style={styles.withdrawBtns}>
                    <Pressable
                      testID="coop-withdraw-half-btn"
                      accessibilityRole="button"
                      disabled={!canWithdraw || withdrawingKey !== null}
                      onPress={() => void handleWithdraw('half')}
                      style={({ pressed }) => [
                        styles.withdrawPill,
                        (!canWithdraw || withdrawingKey !== null) && coopStyles.disabled,
                        pressed && styles.pressed,
                      ]}
                    >
                      {withdrawingKey === 'half' ? (
                        <ActivityIndicator size="small" color={colors.successAccent} />
                      ) : (
                        <Text style={styles.withdrawPillText} numberOfLines={1}>
                          {t('multiplayer.portfolio.withdraw50Cta')}
                        </Text>
                      )}
                    </Pressable>
                    <Pressable
                      testID="coop-withdraw-all-btn"
                      accessibilityRole="button"
                      disabled={!canWithdraw || withdrawingKey !== null}
                      onPress={() => void handleWithdraw('all')}
                      style={({ pressed }) => [
                        styles.withdrawPill,
                        styles.withdrawPillPrimary,
                        (!canWithdraw || withdrawingKey !== null) && coopStyles.disabled,
                        pressed && styles.pressed,
                      ]}
                    >
                      {withdrawingKey === 'all' ? (
                        <ActivityIndicator size="small" color={colors.successAccent} />
                      ) : (
                        <Text style={[styles.withdrawPillText, styles.withdrawPillTextPrimary]} numberOfLines={1}>
                          {t('multiplayer.portfolio.withdrawAllCta')}
                        </Text>
                      )}
                    </Pressable>
                  </View>
                </View>
                {withdrawNotice ? (
                  <View style={styles.withdrawNoticePill}>
                    <Text style={styles.withdrawNoticeText} numberOfLines={2}>
                      {withdrawNotice}
                    </Text>
                  </View>
                ) : null}
              </>
            );
          })()}
        </View>

        {/* Bottom strip — 2 clean rows so handle, env badge, actions, and payout link never collide on 320/360/412 dp */}
        <View style={styles.heroBottomBar}>
          <View style={styles.heroBottomTopRow}>
            <View style={styles.heroIdentityRow}>
              <Text
                style={styles.handleText}
                numberOfLines={1}
                ellipsizeMode="tail"
              >
                {profile ? `@${profile.handle}` : ''}
              </Text>
              {renderEnvBadge()}
            </View>
            <View style={styles.heroBottomActions}>
              <Pressable
                testID="coop-refresh-btn"
                disabled={isBusy}
                accessibilityRole="button"
                accessibilityLabel={t('multiplayer.refresh')}
                onPress={handleRecoveryRefresh}
                hitSlop={6}
                style={({ pressed }) => [styles.iconStripBtn, pressed && styles.pressed, isBusy && coopStyles.disabled]}
              >
                <RefreshCw size={14} color={colors.textSecondary} />
              </Pressable>
              <Pressable
                testID="coop-signout-btn"
                accessibilityRole="button"
                onPress={() => void signOut()}
                hitSlop={6}
                style={({ pressed }) => [styles.signOutStripBtn, pressed && styles.pressed]}
              >
                <Text style={styles.signOutStripText} numberOfLines={1}>
                  {t('multiplayer.signOut')}
                </Text>
              </Pressable>
            </View>
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() => setPayoutInfoVisible(true)}
            style={({ pressed }) => [styles.heroExplainRow, pressed && styles.pressed]}
          >
            <Text style={styles.explainLink} numberOfLines={1}>
              {t('multiplayer.portfolio.explainBtn')}
            </Text>
            <ChevronRight size={13} color={colors.primaryAccent} />
          </Pressable>
        </View>
      </View>

      {/* Dual 50/50 Action Row (mirrors Solo Start Business + Holdings) */}
      <View style={styles.actionRow}>
        <Pressable
          testID="coop-create-company-btn"
          accessibilityRole="button"
          disabled={isDisconnected}
          onPress={() => router.push('/business/coop/new')}
          style={({ pressed }) => [
            styles.primaryBtn,
            isDisconnected && styles.disabledBtn,
            pressed && !isDisconnected && styles.pressed,
          ]}
        >
          <View style={styles.actionBtnContent}>
            <Plus size={15} color={colors.textOnPrimary} strokeWidth={2.5} />
            <Text
              style={styles.primaryBtnText}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.78}
            >
              {isSlotsFull
                ? t('multiplayer.portfolio.joinOrFullCta', { max: MAX_COOP_COMPANIES })
                : t('multiplayer.portfolio.startCoopCta')}
            </Text>
          </View>
        </Pressable>

        <Pressable
          testID="coop-social-btn"
          accessibilityRole="button"
          onPress={() => setPartnersSheetVisible(true)}
          style={({ pressed }) => [styles.secondaryBtn, pressed && styles.pressed]}
        >
          {pendingPartnerBadge > 0 ? (
            <View style={styles.actionCornerBadge}>
              <Text style={styles.actionCornerBadgeText}>
                {pendingPartnerBadge > 9 ? '9+' : String(pendingPartnerBadge)}
              </Text>
            </View>
          ) : null}
          <View style={styles.actionBtnContent}>
            <Users size={15} color={colors.textSecondary} />
            <Text
              style={styles.secondaryBtnText}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.78}
            >
              {t('multiplayer.portfolio.partnersBtn')}
            </Text>
          </View>
        </Pressable>
      </View>

      {/* Contextual Single-Line Alert Strips */}
      {isDisconnected ? (
        <View style={styles.alertStrip} testID="coop-stale-banner">
          <View style={styles.alertStripLeft}>
            <AlertTriangle size={15} color={colors.warning} />
            <Text style={styles.alertStripTitle} numberOfLines={2}>
              {connectionStatus === 'offline'
                ? t('multiplayer.offlineBanner')
                : t('multiplayer.staleUnavailableBanner')}
            </Text>
          </View>
          <Pressable
            testID="coop-reconnect-btn"
            accessibilityRole="button"
            disabled={isBusy}
            onPress={handleRecoveryRefresh}
            style={({ pressed }) => [styles.alertStripBtn, isBusy && coopStyles.disabled, pressed && styles.pressed]}
          >
            <Text style={styles.alertStripCta}>{t('multiplayer.reconnect')}</Text>
          </Pressable>
        </View>
      ) : null}

      {error ? (
        <View style={styles.errorBox}>
          <Text style={coopStyles.errorText} testID="coop-error-text">
            {t(`multiplayer.errors.${error.code}`, { defaultValue: t('multiplayer.errors.unexpected') })}
          </Text>
          {renderRpcErrorDiag()}
        </View>
      ) : null}

      {myInvitations.incoming.length > 0 ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => setPartnersSheetVisible(true)}
          style={({ pressed }) => [styles.alertStrip, pressed && styles.pressed]}
        >
          <View style={styles.alertStripLeft}>
            <Handshake size={15} color={colors.primaryAccent} />
            <Text style={styles.inviteStripTitle} numberOfLines={1}>
              {t('multiplayer.invitations.incomingTitle', { count: myInvitations.incoming.length })}
            </Text>
          </View>
          <ChevronRight size={16} color={colors.primaryAccent} />
        </Pressable>
      ) : null}

      {/* Pre-Business Starter Paid Work Order ($1,250 once, available before launching an operational company) */}
      {starterOrder?.eligible ? (
        <View style={coopStyles.card} testID="coop-starter-order-card">
          <Text style={coopStyles.sectionTitle}>{t('multiplayer.starterOrder.title')}</Text>
          <Text style={coopStyles.metaText}>
            {t('multiplayer.starterOrder.subtitle', {
              amount: formatMoney(starterOrder.rewardAmount, locale, { compact: false }),
            })}
          </Text>
          {starterOrder.order?.status === 'in_progress' ? (
            (() => {
              const remMs = Math.max(0, Date.parse(starterOrder.order.completesAt) - tickNowMs);
              const ready = starterOrder.order.isReady || remMs <= 0;
              return (
                <Pressable
                  testID="coop-starter-claim-btn"
                  accessibilityRole="button"
                  disabled={isDisconnected || isBusy || !ready}
                  onPress={() => void claimStarterWorkOrder()}
                  style={[coopStyles.primaryButton, (isDisconnected || isBusy || !ready) && coopStyles.disabled]}
                >
                  <Text style={coopStyles.primaryButtonText}>
                    {ready
                      ? t('multiplayer.starterOrder.claimCta', {
                          amount: formatMoney(starterOrder.order.rewardAmount, locale, { compact: true }),
                        })
                      : t('multiplayer.starterOrder.inProgress', {
                          time: formatCountdownCompact(remMs),
                        })}
                  </Text>
                </Pressable>
              );
            })()
          ) : (
            <Pressable
              testID="coop-starter-start-btn"
              accessibilityRole="button"
              disabled={isDisconnected || isBusy}
              onPress={() => void startStarterWorkOrder()}
              style={[coopStyles.primaryButton, (isDisconnected || isBusy) && coopStyles.disabled]}
            >
              <Text style={coopStyles.primaryButtonText}>
                {t('multiplayer.starterOrder.startCta', {
                  amount: formatMoney(starterOrder.rewardAmount, locale, { compact: true }),
                })}
              </Text>
            </Pressable>
          )}
          <Text style={coopStyles.metaText}>{t('multiplayer.starterOrder.earnedNote')}</Text>
        </View>
      ) : null}

      {/* Launch Seed Funding & Anti-Soft-Lock Backup Dispatch (Option 1) */}
      {!starterOrder?.eligible &&
      seedFundingStatus &&
      (seedFundingStatus.starterClaimed || seedFundingStatus.hasOperationalCompany) ? (() => {
        const minDec = toDecimal(seedFundingStatus.minAmount);
        const walletDec = toDecimal(seedFundingStatus.walletBalance);
        const ceilingDec = toDecimal(seedFundingStatus.walletCeiling);
        const maxFundDec = toDecimal(seedFundingStatus.maxFundable);
        const soloDec = toDecimal(soloBalance);
        const showSoloSeed = seedFundingStatus.enabled && maxFundDec.gte(minDec);
        const bg = seedFundingStatus.backupGig;
        const activeGig = bg.activeGig;
        const showBackupGig = bg.enabled && (bg.eligible || activeGig !== null);
        if (!showSoloSeed && !showBackupGig) {
          return null;
        }
        const rawTransfer = maxFundDec.lt(soloDec) ? maxFundDec : soloDec;
        const transferAmount = toMoneyString(rawTransfer);
        const canTransfer =
          showSoloSeed &&
          !isDisconnected &&
          !isBusy &&
          !seedFundingBusy &&
          rawTransfer.gte(minDec);
        const progressRatio = ceilingDec.gt(0)
          ? Math.max(0, Math.min(1, walletDec.div(ceilingDec).toNumber()))
          : 0;

        const handleSeedTransfer = async () => {
          if (!canTransfer) return;
          setSeedFundingBusy(true);
          setSeedFundingNotice(null);
          const opId = createOperationId();
          try {
            const res = await fundCoopWalletFromSolo(transferAmount, opId);
            if (res.ok) {
              const applied = res.amount ?? transferAmount;
              if (onApplySoloContribution) {
                onApplySoloContribution(opId, applied);
              }
              setSeedFundingNotice(
                t('multiplayer.seedFunding.topUpSuccess', {
                  amount: formatMoney(applied, locale, { compact: false }),
                }),
              );
            }
          } finally {
            setSeedFundingBusy(false);
          }
        };

        return (
          <View style={coopStyles.card} testID="coop-seed-funding-card">
            <View style={styles.seedHeaderRow}>
              <View style={styles.seedTitleGroup}>
                <Wallet size={16} color={colors.primaryAccent} />
                <Text style={styles.seedTitle} numberOfLines={1}>
                  {t('multiplayer.seedFunding.title')}
                </Text>
              </View>
              <Text style={styles.seedProgressValue} numberOfLines={1}>
                {`${formatMoney(seedFundingStatus.walletBalance, locale, { compact: true })} / ${formatMoney(seedFundingStatus.walletCeiling, locale, { compact: true })}`}
              </Text>
            </View>
            <ProgressBar ratio={progressRatio} tone={progressRatio >= 1 ? 'success' : 'primary'} height={6} />
            <Text style={styles.seedSubtitle}>
              {t('multiplayer.seedFunding.subtitle', {
                ceiling: formatMoney(seedFundingStatus.walletCeiling, locale, { compact: true }),
              })}
            </Text>

            {showSoloSeed ? (
              <View style={styles.seedSectionBox}>
                <View style={styles.seedHeaderRow}>
                  <Text style={styles.seedSectionLabel} numberOfLines={1}>
                    {t('multiplayer.seedFunding.soloTopUpTitle')}
                  </Text>
                  <Text style={styles.seedCapMeta} numberOfLines={1}>
                    {t('multiplayer.seedFunding.dailyRemaining', {
                      amount: formatMoney(seedFundingStatus.dailyRemaining, locale, { compact: true }),
                    })}
                  </Text>
                </View>
                <Pressable
                  testID="coop-seed-transfer-btn"
                  accessibilityRole="button"
                  disabled={!canTransfer}
                  onPress={() => void handleSeedTransfer()}
                  style={({ pressed }) => [
                    styles.seedPrimaryBtn,
                    !canTransfer && coopStyles.disabled,
                    pressed && canTransfer && styles.pressed,
                  ]}
                >
                  {seedFundingBusy ? (
                    <ActivityIndicator size="small" color={colors.textOnPrimary} />
                  ) : (
                    <Text style={styles.seedPrimaryBtnText} numberOfLines={1}>
                      {rawTransfer.gte(minDec)
                        ? t('multiplayer.seedFunding.topUpCta', {
                            amount: formatMoney(transferAmount, locale, { compact: false }),
                          })
                        : t('multiplayer.seedFunding.topUpUnavailable')}
                    </Text>
                  )}
                </Pressable>
                {soloDec.lt(minDec) ? (
                  <Text style={styles.seedHintText}>
                    {t('multiplayer.seedFunding.soloBalanceLow')}
                  </Text>
                ) : null}
              </View>
            ) : null}

            {showBackupGig ? (
              <View style={styles.seedSectionBox} testID="coop-backup-gig-box">
                <View style={styles.seedHeaderRow}>
                  <Text style={styles.seedSectionLabel} numberOfLines={1}>
                    {t('multiplayer.seedFunding.backupGigTitle')}
                  </Text>
                  <Text style={styles.seedCapMeta} numberOfLines={1}>
                    {t('multiplayer.seedFunding.backupGigQuota', {
                      done: bg.claimedToday,
                      cap: bg.dailyCapCount,
                    })}
                  </Text>
                </View>
                {activeGig && activeGig.status === 'in_progress' ? (
                  (() => {
                    const remMs = Math.max(0, Date.parse(activeGig.completesAt) - tickNowMs);
                    const ready = activeGig.isReady || remMs <= 0;
                    return (
                      <Pressable
                        testID="coop-backup-gig-claim-btn"
                        accessibilityRole="button"
                        disabled={isDisconnected || isBusy || !ready}
                        onPress={() => void claimBackupGig()}
                        style={({ pressed }) => [
                          styles.seedSecondaryBtn,
                          ready && styles.seedClaimReadyBtn,
                          (isDisconnected || isBusy || !ready) && coopStyles.disabled,
                          pressed && ready && styles.pressed,
                        ]}
                      >
                        <Text
                          style={[styles.seedSecondaryBtnText, ready && styles.seedClaimReadyText]}
                          numberOfLines={1}
                        >
                          {ready
                            ? t('multiplayer.seedFunding.backupGigClaimCta', {
                                amount: formatMoney(activeGig.rewardAmount, locale, { compact: false }),
                              })
                            : t('multiplayer.seedFunding.backupGigInProgress', {
                                time: formatCountdownCompact(remMs),
                              })}
                        </Text>
                      </Pressable>
                    );
                  })()
                ) : (
                  <Pressable
                    testID="coop-backup-gig-start-btn"
                    accessibilityRole="button"
                    disabled={isDisconnected || isBusy || !bg.eligible}
                    onPress={() => void startBackupGig()}
                    style={({ pressed }) => [
                      styles.seedSecondaryBtn,
                      (isDisconnected || isBusy || !bg.eligible) && coopStyles.disabled,
                      pressed && bg.eligible && styles.pressed,
                    ]}
                  >
                    <Text style={styles.seedSecondaryBtnText} numberOfLines={1}>
                      {t('multiplayer.seedFunding.backupGigStartCta', {
                        amount: formatMoney(bg.rewardAmount, locale, { compact: false }),
                        seconds: bg.durationSeconds,
                      })}
                    </Text>
                  </Pressable>
                )}
              </View>
            ) : null}
          </View>
        );
      })() : null}

      {seedFundingNotice ? (
        <View style={styles.withdrawNoticePill} testID="coop-seed-notice-pill">
          <Text style={styles.withdrawNoticeText} numberOfLines={2}>
            {seedFundingNotice}
          </Text>
        </View>
      ) : null}

      {/* My Cooperative Companies Header + X/2 Slot Counter (grandfathers legacy 3) */}
      <View style={styles.companiesHeader}>
        <Text style={styles.sectionTitle}>{t('multiplayer.home.myCompanies')}</Text>
        <Text style={styles.slotCounter}>
          {`${myCompanies.length}/${effectiveCap}`}
        </Text>
      </View>

      {/* Cooperative Business Cards (1:1 visual parity with Solo CompanyRowCard) */}
      {myCompanies.length === 0 ? (
        <EmptyState
          icon={<Handshake size={28} color={colors.primaryAccent} />}
          title={t('multiplayer.portfolio.emptyTitle')}
          description={t('multiplayer.portfolio.emptyDesc')}
        />
      ) : (
        <View style={styles.list}>
          {myCompanies.map((c) => {
            const ov = companyOverviewsById[c.id];
            const isOp = isOperationalCompanyStatus(c.status);
            const liveProj =
              isOp && ov
                ? projectLiveCompanySnapshot(
                    ov,
                    null,
                    snapshotReceivedAtMsByCompanyId[c.id] ?? tickNowMs,
                    tickNowMs,
                  )
                : null;
            const cardCash = liveProj?.operatingBalance ?? ov?.operatingBalance ?? '0.00';
            const actionableCount = computeCompanyActionableCount(c, ov, session.userId);
            const netNeg = ov ? toDecimal(ov.hourlyNet).isNegative() : false;
            const sharePct = formatOwnershipPercent(c.myOwnershipBps, locale);
            const nextChip = (() => {
              if (c.status === 'ready') return t('multiplayer.portfolio.nextActionLaunch');
              if (!isOp || !ov) return t(`multiplayer.status.${c.status}`);
              if (ov.distressMode) return t('multiplayer.portfolio.nextActionDistress');
              if (ov.proposals.some((p) => (p.status === 'open' && p.myVote === null) || p.status === 'approved')) {
                return t('multiplayer.portfolio.nextActionVote');
              }
              if (ov.capacityUnits > 0 && ov.effectiveDemand < ov.capacityUnits * 0.85 && !ov.activeCampaignCode) {
                return t('multiplayer.portfolio.nextActionDemand');
              }
              if (ov.capacityUnits > 0 && ov.effectiveDemand > ov.capacityUnits * 1.15) {
                return t('multiplayer.portfolio.nextActionCapacity');
              }
              return t('multiplayer.portfolio.nextActionOk');
            })();

            return (
              <Pressable
                key={c.id}
                testID={`coop-company-card-${c.id}`}
                accessibilityRole="button"
                onPress={() => handleOpenCompany(c.id)}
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
                  <CoopSectorBadgeIcon sectorId={c.sectorId} size={18} circleSize={38} />
                  <View style={styles.companyMeta}>
                    <Text style={styles.companyName} numberOfLines={1}>
                      {c.name}
                    </Text>
                    <Text style={styles.companySector} numberOfLines={1}>
                      {`${t(`multiplayer.sectors.${c.sectorId}`)} · ${t(`multiplayer.status.${c.status}`)} · ${c.memberCount}/${c.maxMembers}`}
                    </Text>
                  </View>
                  <ChevronRight size={17} color={colors.textMuted} />
                </View>

                <View style={styles.companyFooterRow}>
                  <View style={styles.companyFooterLeft}>
                    {isOp && ov ? (
                      <View style={styles.stageSummaryRow}>
                        <BarChart3 size={13} color={colors.textMuted} />
                        <Text
                          style={styles.stageSummaryText}
                          numberOfLines={1}
                          ellipsizeMode="tail"
                        >
                          {t('multiplayer.portfolio.cardMetaActive', {
                            level: ov.companyLevel,
                            share: sharePct,
                            cash: formatMoney(cardCash, locale, { compact: true }),
                          })}
                          {` · ${nextChip}`}
                        </Text>
                      </View>
                    ) : (
                      <View style={styles.cardPendingPill}>
                        <Clock size={12} color={colors.primaryAccent} />
                        <Text style={styles.cardPendingText} numberOfLines={1}>
                          {`${t(`multiplayer.status.${c.status}`)} · ${sharePct}`}
                        </Text>
                      </View>
                    )}
                  </View>
                  <Text
                    style={[
                      styles.companyNet,
                      !isOp
                        ? styles.mutedNetText
                        : netNeg
                          ? styles.dangerText
                          : styles.emeraldText,
                    ]}
                    numberOfLines={1}
                  >
                    {isOp && ov
                      ? `${formatMoney(ov.hourlyNet, locale, { compact: true })}${t('common.perHour')}`
                      : `${c.memberCount}/${c.maxMembers}`}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      )}

      {/* Partners & Company Invitations Bottom Sheet (keeps social secondary) */}
      <BottomSheet
        visible={partnersSheetVisible}
        onRequestClose={() => setPartnersSheetVisible(false)}
      >
        <View style={coopStyles.rowBetween}>
          <Text style={coopStyles.title}>{t('multiplayer.portfolio.partnersBtn')}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => setPartnersSheetVisible(false)}
            hitSlop={10}
            style={styles.sheetCloseBtn}
          >
            <X size={18} color={colors.textSecondary} />
          </Pressable>
        </View>

        {myInvitations.incoming.length > 0 ? (
          <View style={coopStyles.subCard}>
            <Text style={coopStyles.sectionTitle}>
              {t('multiplayer.invitations.incomingTitle', { count: myInvitations.incoming.length })}
            </Text>
            {myInvitations.incoming.map((inv) => (
              <View key={inv.id} style={styles.inviteRowCard}>
                <Text style={coopStyles.value}>{inv.companyName ?? '—'}</Text>
                <Text style={coopStyles.metaText}>
                  {t('multiplayer.invitations.offerMeta', {
                    from: inv.inviterHandle ?? '—',
                    share: formatOwnershipPercent(inv.offeredOwnershipBps, locale),
                  })}
                </Text>
                <View style={coopStyles.row}>
                  <Pressable
                    accessibilityRole="button"
                    disabled={isDisconnected || isBusy}
                    onPress={async () => {
                      const ok = await respondCompanyInvitation(inv.id, true);
                      if (ok) setPartnersSheetVisible(false);
                    }}
                    style={[coopStyles.primaryButton, { flex: 1 }, (isDisconnected || isBusy) && coopStyles.disabled]}
                  >
                    <Text style={coopStyles.primaryButtonText}>{t('multiplayer.actions.accept')}</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    disabled={isDisconnected || isBusy}
                    onPress={() => void respondCompanyInvitation(inv.id, false)}
                    style={[coopStyles.secondaryButton, (isDisconnected || isBusy) && coopStyles.disabled]}
                  >
                    <Text style={coopStyles.secondaryButtonText}>{t('multiplayer.actions.decline')}</Text>
                  </Pressable>
                </View>
              </View>
            ))}
          </View>
        ) : null}

        <CoopFriendsSection isOffline={isDisconnected} />
      </BottomSheet>

      {/* Payout Explanation Bottom Sheet */}
      <BottomSheet
        visible={payoutInfoVisible}
        onRequestClose={() => setPayoutInfoVisible(false)}
      >
        <View style={coopStyles.rowBetween}>
          <Text style={coopStyles.title}>{t('multiplayer.portfolio.explainTitle')}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => setPayoutInfoVisible(false)}
            hitSlop={10}
            style={styles.sheetCloseBtn}
          >
            <X size={18} color={colors.textSecondary} />
          </Pressable>
        </View>
        <View style={{ gap: spacing.sm }}>
          <Text style={coopStyles.body}>{t('multiplayer.portfolio.explainWallet')}</Text>
          <Text style={coopStyles.body}>{t('multiplayer.portfolio.explainCompany')}</Text>
          <Text style={coopStyles.body}>{t('multiplayer.portfolio.explainAuto')}</Text>
          <Text style={coopStyles.metaText}>{t('multiplayer.portfolio.explainEstimate')}</Text>
        </View>
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: 10,
  },
  authHeroTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flex: 1,
    minWidth: 0,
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
  heroLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  incomeHeroSubtitle: {
    ...typography.micro,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    flexShrink: 1,
  },
  incomeHeroAmount: {
    fontFamily: typography.display.fontFamily,
    fontSize: 28,
    lineHeight: 34,
    letterSpacing: -0.5,
    color: colors.textPrimary,
    ...financialStyles.tabularValue,
  },
  heroMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  heroMetaItem: {
    ...typography.caption,
    color: colors.textMuted,
    ...financialStyles.tabularValue,
    flexShrink: 1,
  },
  heroMetaDot: {
    ...typography.caption,
    color: colors.textMuted,
  },
  heroBottomBar: {
    flexDirection: 'column',
    gap: 6,
    backgroundColor: colors.surfaceElevated,
    borderTopWidth: borderWidths.hairline,
    borderTopColor: colors.borderSubtle,
    paddingVertical: 8,
    paddingHorizontal: spacing.md,
  },
  heroBottomTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  heroIdentityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    flex: 1,
    minWidth: 0,
  },
  heroExplainRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
    paddingTop: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderSubtle,
  },
  handleText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontFamily: fontFamilies.semibold,
    flexShrink: 1,
  },
  explainLink: {
    ...typography.micro,
    color: colors.primaryAccent,
    flex: 1,
    flexShrink: 1,
  },
  creditedBadge: {
    ...typography.micro,
    color: colors.successAccent,
    fontFamily: fontFamilies.bold,
  },
  compactEnvBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radii.xs,
    backgroundColor: colors.primarySubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.primaryBorder,
  },
  compactEnvBadgeText: {
    ...typography.micro,
    fontSize: 10,
    color: colors.primaryAccent,
  },
  syncDotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 0,
  },
  syncDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  syncDotText: {
    ...typography.micro,
    fontSize: 10.5,
    color: colors.textSecondary,
  },
  heroBottomActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flexShrink: 0,
  },
  iconStripBtn: {
    width: 30,
    height: 30,
    borderRadius: radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
  },
  signOutStripBtn: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 5,
    borderRadius: radii.sm,
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
  },
  signOutStripText: {
    ...typography.micro,
    color: colors.textSecondary,
  },
  withdrawBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderSubtle,
  },
  withdrawLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    minWidth: 0,
  },
  withdrawLabel: {
    ...typography.caption,
    color: colors.textSecondary,
    fontFamily: fontFamilies.medium,
    flexShrink: 1,
  },
  withdrawBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  withdrawPill: {
    minWidth: 52,
    minHeight: 34,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.sm,
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  withdrawPillPrimary: {
    backgroundColor: colors.successSubtle,
    borderColor: colors.successBorder,
  },
  withdrawPillText: {
    ...typography.micro,
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
  },
  withdrawPillTextPrimary: {
    color: colors.successAccent,
  },
  withdrawNoticePill: {
    marginTop: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    borderRadius: radii.sm,
    backgroundColor: colors.successSubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.successBorder,
  },
  withdrawNoticeText: {
    ...typography.caption,
    color: colors.successAccent,
    fontFamily: fontFamilies.medium,
    textAlign: 'center',
  },
  seedHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  seedTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    minWidth: 0,
  },
  seedTitle: {
    ...typography.cardTitle,
    fontSize: 15,
    color: colors.textPrimary,
    flexShrink: 1,
  },
  seedProgressValue: {
    ...typography.caption,
    color: colors.primaryAccent,
    fontFamily: fontFamilies.bold,
    ...financialStyles.tabularValue,
    flexShrink: 0,
  },
  seedSubtitle: {
    ...typography.caption,
    color: colors.textMuted,
  },
  seedSectionBox: {
    gap: spacing.xs,
    padding: spacing.sm,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderSubtle,
  },
  seedSectionLabel: {
    ...typography.caption,
    color: colors.textPrimary,
    fontFamily: fontFamilies.semibold,
    flex: 1,
    minWidth: 0,
  },
  seedCapMeta: {
    ...typography.micro,
    color: colors.textMuted,
    ...financialStyles.tabularValue,
    flexShrink: 0,
  },
  seedPrimaryBtn: {
    minHeight: 40,
    borderRadius: radii.md,
    backgroundColor: colors.primary,
    borderWidth: borderWidths.hairline,
    borderColor: colors.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: 9,
  },
  seedPrimaryBtnText: {
    ...typography.caption,
    fontSize: 13.5,
    color: colors.textOnPrimary,
    fontFamily: fontFamilies.semibold,
  },
  seedSecondaryBtn: {
    minHeight: 40,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: 9,
  },
  seedSecondaryBtnText: {
    ...typography.caption,
    fontSize: 13.5,
    color: colors.textPrimary,
    fontFamily: fontFamilies.semibold,
  },
  seedClaimReadyBtn: {
    backgroundColor: colors.successSubtle,
    borderColor: colors.successBorder,
  },
  seedClaimReadyText: {
    color: colors.successAccent,
  },
  seedHintText: {
    ...typography.micro,
    color: colors.textMuted,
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
    backgroundColor: colors.primary,
    borderWidth: borderWidths.hairline,
    borderColor: colors.primaryBorder,
    borderRadius: radii.md,
    paddingVertical: 11,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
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
    position: 'relative',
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
  actionCornerBadge: {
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
  actionCornerBadgeText: {
    color: colors.textPrimary,
    fontSize: 10.5,
    fontFamily: fontFamilies.bold,
  },
  disabledBtn: {
    backgroundColor: colors.surfaceInteractive,
    borderColor: colors.border,
    opacity: opacities.disabled,
  },
  alertStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderSubtle,
    borderLeftWidth: 2.5,
    borderLeftColor: colors.warning,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
  },
  alertStripLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flex: 1,
    minWidth: 0,
  },
  alertStripTitle: {
    ...typography.secondary,
    fontSize: 12.5,
    color: colors.textPrimary,
    fontFamily: fontFamilies.medium,
    flex: 1,
    minWidth: 0,
  },
  inviteStripTitle: {
    ...typography.secondary,
    fontSize: 13,
    color: colors.primaryAccent,
    fontFamily: fontFamilies.semibold,
    flex: 1,
    minWidth: 0,
  },
  alertStripBtn: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    borderRadius: radii.sm,
    backgroundColor: colors.warningSubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.warningBorder,
  },
  alertStripCta: {
    ...typography.caption,
    color: colors.warning,
    fontFamily: fontFamilies.semibold,
  },
  errorBox: {
    backgroundColor: colors.dangerSubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.dangerBorder,
    borderRadius: radii.md,
    padding: spacing.sm,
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
    color: colors.textMuted,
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
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  stageSummaryText: {
    ...typography.caption,
    color: colors.textMuted,
    ...financialStyles.tabularValue,
    flex: 1,
    flexShrink: 1,
  },
  cardPendingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    maxWidth: '100%',
    flexShrink: 1,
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
    flexShrink: 1,
  },
  companyNet: {
    ...typography.bodyMedium,
    fontSize: 14.5,
    fontFamily: fontFamilies.bold,
    ...financialStyles.tabularValue,
    flexShrink: 0,
  },
  mutedNetText: {
    color: colors.textSecondary,
  },
  emeraldText: {
    color: colors.successAccent,
  },
  dangerText: {
    color: colors.dangerAccent,
  },
  sheetCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
  },
  inviteRowCard: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.md,
    padding: spacing.md,
    gap: spacing.xs,
  },
  pressed: {
    opacity: opacities.pressed,
    transform: [{ scale: 0.988 }],
  },
});
