import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, AppState, Pressable, Text, TextInput, View } from 'react-native';

import { resolveMultiplayerConfig } from '@/config/multiplayer';
import { formatRpcErrorDiagnostic } from '@/services/multiplayer/api/multiplayerApi';
import type { MultiplayerAvatarId } from '@/services/multiplayer/contracts/types';
import {
  formatOwnershipPercent,
  validateDisplayNameInput,
  validateHandleInput,
} from '@/services/multiplayer/contracts/validation';
import {
  getMultiplayerSyncCoordinator,
  useMultiplayerStore,
} from '@/stores/useMultiplayerStore';
import { colors } from '@/theme';
import { formatMoney } from '@/utils/format';

import { CoopCompanyDashboard } from './CoopCompanyDashboard';
import { CoopCreateCompanyModal } from './CoopCreateCompanyModal';
import { CoopDiscoveryAndMatchSection } from './CoopDiscoveryAndMatchSection';
import { CoopFriendsSection } from './CoopFriendsSection';
import { coopStyles } from './coopStyles';

type CoopTab = 'home' | 'friends' | 'match';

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
 * Obsidian cooperative hub screen (Phase 2.1.1 – Phase 2.3.1.3).
 * - Never renders when `resolveMultiplayerConfig().enabled === false`.
 * - Zero fake companies or simulated authoritative balances.
 * - Explicit authentication state screens with immediate loading indicators,
 *   graceful cancellation notice, localized retry actions, and welcome onboarding.
 */
export function MultiplayerFoundationView() {
  const { t, i18n } = useTranslation();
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
  const myInvitations = useMultiplayerStore((s) => s.myInvitations);
  const activeDashboard = useMultiplayerStore((s) => s.activeDashboard);

  const initialize = useMultiplayerStore((s) => s.initialize);
  const signInWithGoogle = useMultiplayerStore((s) => s.signInWithGoogle);
  const provisionProfile = useMultiplayerStore((s) => s.provisionProfile);
  const refreshAccount = useMultiplayerStore((s) => s.refreshAccount);
  const refreshCooperativeHub = useMultiplayerStore((s) => s.refreshCooperativeHub);
  const refreshActiveBusiness = useMultiplayerStore((s) => s.refreshActiveBusiness);
  const refreshSocial = useMultiplayerStore((s) => s.refreshSocial);
  const createCompany = useMultiplayerStore((s) => s.createCompany);
  const loadCompanyDashboard = useMultiplayerStore((s) => s.loadCompanyDashboard);
  const respondCompanyInvitation = useMultiplayerStore((s) => s.respondCompanyInvitation);
  const signOut = useMultiplayerStore((s) => s.signOut);

  const [tab, setTab] = useState<CoopTab>('home');
  const [createVisible, setCreateVisible] = useState(false);
  const [handleInput, setHandleInput] = useState('');
  const [displayNameInput, setDisplayNameInput] = useState('');
  const [avatarId, setAvatarId] = useState<MultiplayerAvatarId>('default_01');
  const [localError, setLocalError] = useState<string | null>(null);
  const [isForeground, setIsForeground] = useState<boolean>(AppState.currentState === 'active' || AppState.currentState == null);

  const isDisconnected = connectionStatus === 'offline' || connectionStatus === 'backend_unavailable';
  const showDevDiag = config.appEnv === 'development' && lastAuthDiag !== null;
  const activeCompanyId = activeDashboard?.company.id ?? null;

  const handleRecoveryRefresh = () => {
    if (isBusy) return;
    void refreshAccount();
    void refreshCooperativeHub();
    if (activeCompanyId) {
      void refreshActiveBusiness(activeCompanyId);
    }
    getMultiplayerSyncCoordinator().forceResync();
  };

  const renderEnvBadge = () => {
    if (config.multiplayerEnv === 'production') return null;
    const key = config.multiplayerEnv === 'staging' ? 'multiplayer.envBadge.staging' : 'multiplayer.envBadge.local';
    return (
      <View style={coopStyles.badge} testID="coop-env-badge">
        <Text style={coopStyles.badgeText}>{t(key)}</Text>
      </View>
    );
  };

  const renderSyncBadge = () => {
    if (isDisconnected) return null;
    if (syncStatus === 'idle' || syncStatus === 'connecting') return null;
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
    const textStyle =
      syncStatus === 'live'
        ? coopStyles.successText
        : syncStatus === 'reconnecting' || syncStatus === 'offline'
          ? coopStyles.warningText
          : coopStyles.metaText;
    return (
      <View style={coopStyles.badge} testID="coop-sync-badge">
        <Text style={[coopStyles.badgeText, textStyle]}>{t(labelKey)}</Text>
      </View>
    );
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
      activeCompanyId: tab === 'home' ? activeCompanyId : null,
      activeTab: tab,
      isForeground,
    });
  }, [
    activeCompanyId,
    authUiPhase,
    config.enabled,
    isForeground,
    profile?.lifecycleStatus,
    session.sessionGeneration,
    session.status,
    session.userId,
    tab,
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

  if (!config.isConfigured || session.status === 'configuration_unavailable' || authUiPhase === 'configuration_unavailable') {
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
        <Text style={coopStyles.title}>{t('multiplayer.title')}</Text>
        <View style={coopStyles.row}>
          <ActivityIndicator size="small" color={colors.primaryAccent} />
          <Text style={coopStyles.body}>{t(labelKey)}</Text>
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

  if (session.status === 'signed_in' && !profile && (authUiPhase === 'recoverable_error' || authUiPhase === 'network_unavailable')) {
    return (
      <View style={coopStyles.card}>
        <Text style={coopStyles.title}>{t('multiplayer.title')}</Text>
        <Text style={coopStyles.errorText}>
          {t(`multiplayer.errors.${error?.code ?? (authUiPhase === 'network_unavailable' ? 'network_unavailable' : 'backend_unavailable')}`, {
            defaultValue: t('multiplayer.errors.unexpected'),
          })}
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
          <Text style={coopStyles.title}>{t('multiplayer.title')}</Text>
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
              <ActivityIndicator size="small" color={colors.textPrimary} />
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
          <Text style={coopStyles.title}>{t('multiplayer.onboardingTitle')}</Text>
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
          <View>
            <Text style={coopStyles.errorText} testID="coop-error-text">
              {t(`multiplayer.errors.${error.code}`, { defaultValue: t('multiplayer.errors.unexpected') })}
            </Text>
            {renderRpcErrorDiag()}
          </View>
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
              <ActivityIndicator size="small" color={colors.textPrimary} />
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

  return (
    <View testID="coop-root">
      <View style={coopStyles.card}>
        <View style={coopStyles.rowBetween}>
          <View style={{ flex: 1, gap: 4 }}>
            <View style={coopStyles.row}>
              <Text style={coopStyles.title}>{profile ? profile.displayName : t('multiplayer.title')}</Text>
              {renderEnvBadge()}
              {renderSyncBadge()}
            </View>
            <Text style={coopStyles.metaText}>
              {profile ? `@${profile.handle}` : ''}
              {walletSnapshot ? ` · ${formatMoney(walletSnapshot.balance, locale)}` : ''}
            </Text>
          </View>
          <Pressable testID="coop-signout-btn" accessibilityRole="button" onPress={() => void signOut()} style={coopStyles.secondaryButton}>
            <Text style={coopStyles.secondaryButtonText}>{t('multiplayer.signOut')}</Text>
          </Pressable>
        </View>

        {isDisconnected ? (
          <View style={coopStyles.rowBetween} testID="coop-stale-banner">
            <Text style={[coopStyles.warningText, { flex: 1 }]}>
              {connectionStatus === 'offline'
                ? t('multiplayer.offlineBanner')
                : t('multiplayer.staleUnavailableBanner')}
            </Text>
            <Pressable
              testID="coop-reconnect-btn"
              accessibilityRole="button"
              disabled={isBusy}
              onPress={handleRecoveryRefresh}
              style={[coopStyles.secondaryButton, isBusy && coopStyles.disabled]}
            >
              <Text style={coopStyles.secondaryButtonText}>{t('multiplayer.reconnect')}</Text>
            </Pressable>
          </View>
        ) : null}
        {error ? (
          <View>
            <Text style={coopStyles.errorText} testID="coop-error-text">
              {t(`multiplayer.errors.${error.code}`, { defaultValue: t('multiplayer.errors.unexpected') })}
            </Text>
            {renderRpcErrorDiag()}
          </View>
        ) : null}

        <View style={coopStyles.row}>
          {(['home', 'friends', 'match'] as const).map((key) => (
            <Pressable
              key={key}
              testID={`coop-tab-${key}`}
              accessibilityRole="button"
              onPress={() => setTab(key)}
              style={[coopStyles.chip, tab === key && coopStyles.chipActive]}
            >
              <Text style={[coopStyles.chipText, tab === key && coopStyles.chipTextActive]}>
                {t(`multiplayer.tabs.${key}`)}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      {activeDashboard && tab === 'home' ? (
        <CoopCompanyDashboard
          isOffline={isDisconnected}
          onBack={() => useMultiplayerStore.setState({ activeDashboard: null })}
        />
      ) : null}

      {!activeDashboard && tab === 'home' ? (
        <View style={coopStyles.card}>
          <Text style={coopStyles.sectionTitle}>{t('multiplayer.home.myCompanies')}</Text>
          <View style={coopStyles.row}>
            <Pressable
              testID="coop-create-company-btn"
              accessibilityRole="button"
              disabled={isDisconnected}
              onPress={() => setCreateVisible(true)}
              style={[coopStyles.primaryButton, isDisconnected && coopStyles.disabled]}
            >
              <Text style={coopStyles.primaryButtonText}>{t('multiplayer.company.createCta')}</Text>
            </Pressable>
            <Pressable
              testID="coop-refresh-btn"
              accessibilityRole="button"
              disabled={isBusy}
              onPress={handleRecoveryRefresh}
              style={[coopStyles.secondaryButton, isBusy && coopStyles.disabled]}
            >
              <Text style={coopStyles.secondaryButtonText}>{t('multiplayer.refresh')}</Text>
            </Pressable>
          </View>

          {myCompanies.length === 0 ? (
            <Text style={coopStyles.body}>{t('multiplayer.home.noCompanies')}</Text>
          ) : (
            myCompanies.map((c) => (
              <Pressable
                key={c.id}
                accessibilityRole="button"
                onPress={() => void loadCompanyDashboard(c.id)}
                style={coopStyles.subCard}
              >
                <View style={coopStyles.rowBetween}>
                  <Text style={coopStyles.value}>{c.name}</Text>
                  <Text style={coopStyles.value}>{formatOwnershipPercent(c.myOwnershipBps, locale)}</Text>
                </View>
                <Text style={coopStyles.metaText}>
                  {`${t(`multiplayer.sectors.${c.sectorId}`)} · ${t(`multiplayer.status.${c.status}`)} · ${c.memberCount}/${c.maxMembers}`}
                </Text>
              </Pressable>
            ))
          )}

          {myInvitations.incoming.length > 0 ? (
            <View style={coopStyles.subCard}>
              <Text style={coopStyles.sectionTitle}>
                {t('multiplayer.invitations.incomingTitle', { count: myInvitations.incoming.length })}
              </Text>
              {myInvitations.incoming.map((inv) => (
                <View key={inv.id} style={coopStyles.subCard}>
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
                      onPress={() => void respondCompanyInvitation(inv.id, true)}
                      style={coopStyles.primaryButton}
                    >
                      <Text style={coopStyles.primaryButtonText}>{t('multiplayer.actions.accept')}</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      disabled={isDisconnected || isBusy}
                      onPress={() => void respondCompanyInvitation(inv.id, false)}
                      style={coopStyles.secondaryButton}
                    >
                      <Text style={coopStyles.secondaryButtonText}>{t('multiplayer.actions.decline')}</Text>
                    </Pressable>
                  </View>
                </View>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}

      {tab === 'friends' ? <CoopFriendsSection isOffline={isDisconnected} /> : null}
      {tab === 'match' ? (
        <CoopDiscoveryAndMatchSection isOffline={isDisconnected} onJoinedCompany={() => setTab('home')} />
      ) : null}

      <CoopCreateCompanyModal
        visible={createVisible}
        isBusy={isBusy}
        isOffline={isDisconnected}
        onClose={() => setCreateVisible(false)}
        onCreate={createCompany}
      />
    </View>
  );
}
