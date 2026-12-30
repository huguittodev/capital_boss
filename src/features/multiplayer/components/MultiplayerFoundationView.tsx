import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, TextInput, View } from 'react-native';

import { resolveMultiplayerConfig } from '@/config/multiplayer';
import {
  formatOwnershipPercent,
  validateDisplayNameInput,
  validateHandleInput,
} from '@/services/multiplayer/contracts/validation';
import { useMultiplayerStore } from '@/stores/useMultiplayerStore';
import { colors } from '@/theme';
import { formatMoney } from '@/utils/format';

import { CoopCompanyDashboard } from './CoopCompanyDashboard';
import { CoopCreateCompanyModal } from './CoopCreateCompanyModal';
import { CoopDiscoveryAndMatchSection } from './CoopDiscoveryAndMatchSection';
import { CoopFriendsSection } from './CoopFriendsSection';
import { coopStyles } from './coopStyles';

type CoopTab = 'home' | 'friends' | 'match';

/**
 * Obsidian cooperative hub screen (Phase 2.1.1 + Phase 2.2).
 * - Never renders when `resolveMultiplayerConfig().enabled === false`.
 * - Zero fake companies or simulated authoritative balances.
 * - Keeps error keys aligned with snake_case entries in `en.json` / `es.json` (fixes FINDING-08).
 */
export function MultiplayerFoundationView() {
  const { t, i18n } = useTranslation();
  const locale = i18n.language.startsWith('es') ? 'es' : 'en';
  const config = resolveMultiplayerConfig();

  const session = useMultiplayerStore((s) => s.session);
  const profile = useMultiplayerStore((s) => s.profile);
  const walletSnapshot = useMultiplayerStore((s) => s.walletSnapshot);
  const connectionStatus = useMultiplayerStore((s) => s.connectionStatus);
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
  const refreshSocial = useMultiplayerStore((s) => s.refreshSocial);
  const createCompany = useMultiplayerStore((s) => s.createCompany);
  const loadCompanyDashboard = useMultiplayerStore((s) => s.loadCompanyDashboard);
  const respondCompanyInvitation = useMultiplayerStore((s) => s.respondCompanyInvitation);
  const signOut = useMultiplayerStore((s) => s.signOut);

  const [tab, setTab] = useState<CoopTab>('home');
  const [createVisible, setCreateVisible] = useState(false);
  const [handleInput, setHandleInput] = useState('');
  const [displayNameInput, setDisplayNameInput] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const isOffline = connectionStatus === 'offline';

  useEffect(() => {
    if (config.enabled && session.status === 'uninitialized') {
      void initialize(config);
    }
  }, [config.enabled, config.isConfigured, config.supabaseUrl, initialize, session.status]);

  useEffect(() => {
    if (session.status === 'signed_in' && profile?.lifecycleStatus === 'active') {
      void refreshCooperativeHub();
      void refreshSocial();
    }
  }, [profile?.id, profile?.lifecycleStatus, refreshCooperativeHub, refreshSocial, session.status]);

  if (!config.enabled) {
    return null;
  }

  const handleSubmitProfile = async () => {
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
    await provisionProfile(hCheck.normalized, displayNameInput.trim(), locale);
  };

  if (!config.isConfigured || session.status === 'configuration_unavailable') {
    return (
      <View style={coopStyles.card}>
        <Text style={coopStyles.title}>{t('multiplayer.title')}</Text>
        <Text style={coopStyles.body}>{t('multiplayer.configUnavailable')}</Text>
      </View>
    );
  }

  if (session.status === 'signed_out' || session.status === 'uninitialized' || session.status === 'recoverable_error') {
    return (
      <View style={coopStyles.card}>
        <Text style={coopStyles.title}>{t('multiplayer.title')}</Text>
        <Text style={coopStyles.body}>{t('multiplayer.soloSafeNote')}</Text>
        {error ? (
          <Text style={coopStyles.errorText}>
            {t(`multiplayer.errors.${error.code}`, { defaultValue: t('multiplayer.errors.unexpected') })}
          </Text>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('multiplayer.signInGoogle')}
          disabled={isBusy}
          style={[coopStyles.primaryButton, isBusy && coopStyles.disabled]}
          onPress={() => void signInWithGoogle()}
        >
          <Text style={coopStyles.primaryButtonText}>{t('multiplayer.signInGoogle')}</Text>
        </Pressable>
      </View>
    );
  }

  if (session.status === 'restricted') {
    return (
      <View style={coopStyles.card}>
        <Text style={coopStyles.title}>{t('multiplayer.accountRestricted')}</Text>
        <Pressable accessibilityRole="button" style={coopStyles.secondaryButton} onPress={() => void signOut()}>
          <Text style={coopStyles.secondaryButtonText}>{t('multiplayer.signOut')}</Text>
        </Pressable>
      </View>
    );
  }

  if (session.status === 'signed_in' && !profile) {
    return (
      <View style={coopStyles.card}>
        <Text style={coopStyles.title}>{t('multiplayer.onboardingTitle')}</Text>
        <TextInput
          value={handleInput}
          onChangeText={setHandleInput}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder={t('multiplayer.handlePlaceholder')}
          placeholderTextColor={colors.textMuted}
          style={coopStyles.input}
          accessibilityLabel={t('multiplayer.handlePlaceholder')}
        />
        <TextInput
          value={displayNameInput}
          onChangeText={setDisplayNameInput}
          placeholder={t('multiplayer.displayNamePlaceholder')}
          placeholderTextColor={colors.textMuted}
          style={coopStyles.input}
          accessibilityLabel={t('multiplayer.displayNamePlaceholder')}
        />
        {localError ? <Text style={coopStyles.errorText}>{localError}</Text> : null}
        {error ? (
          <Text style={coopStyles.errorText}>
            {t(`multiplayer.errors.${error.code}`, { defaultValue: t('multiplayer.errors.unexpected') })}
          </Text>
        ) : null}
        <Pressable
          accessibilityRole="button"
          disabled={isBusy}
          style={[coopStyles.primaryButton, isBusy && coopStyles.disabled]}
          onPress={() => void handleSubmitProfile()}
        >
          <Text style={coopStyles.primaryButtonText}>{t('multiplayer.createProfile')}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View>
      <View style={coopStyles.card}>
        <View style={coopStyles.rowBetween}>
          <View style={{ flex: 1 }}>
            <Text style={coopStyles.title}>{profile ? profile.displayName : t('multiplayer.title')}</Text>
            <Text style={coopStyles.metaText}>
              {profile ? `@${profile.handle}` : ''}
              {walletSnapshot ? ` · ${formatMoney(walletSnapshot.balance, locale)}` : ''}
            </Text>
          </View>
          <Pressable accessibilityRole="button" onPress={() => void signOut()} style={coopStyles.secondaryButton}>
            <Text style={coopStyles.secondaryButtonText}>{t('multiplayer.signOut')}</Text>
          </Pressable>
        </View>

        {isOffline ? <Text style={coopStyles.warningText}>{t('multiplayer.offlineBanner')}</Text> : null}
        {error ? (
          <Text style={coopStyles.errorText}>
            {t(`multiplayer.errors.${error.code}`, { defaultValue: t('multiplayer.errors.unexpected') })}
          </Text>
        ) : null}

        <View style={coopStyles.row}>
          {(['home', 'friends', 'match'] as const).map((key) => (
            <Pressable
              key={key}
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
          isOffline={isOffline}
          onBack={() => useMultiplayerStore.setState({ activeDashboard: null })}
        />
      ) : null}

      {!activeDashboard && tab === 'home' ? (
        <View style={coopStyles.card}>
          <Text style={coopStyles.sectionTitle}>{t('multiplayer.home.myCompanies')}</Text>
          <View style={coopStyles.row}>
            <Pressable
              accessibilityRole="button"
              disabled={isOffline}
              onPress={() => setCreateVisible(true)}
              style={[coopStyles.primaryButton, isOffline && coopStyles.disabled]}
            >
              <Text style={coopStyles.primaryButtonText}>{t('multiplayer.company.createCta')}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={isOffline}
              onPress={() => {
                void refreshAccount();
                void refreshCooperativeHub();
              }}
              style={coopStyles.secondaryButton}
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
                      disabled={isOffline || isBusy}
                      onPress={() => void respondCompanyInvitation(inv.id, true)}
                      style={coopStyles.primaryButton}
                    >
                      <Text style={coopStyles.primaryButtonText}>{t('multiplayer.actions.accept')}</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      disabled={isOffline || isBusy}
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

      {tab === 'friends' ? <CoopFriendsSection isOffline={isOffline} /> : null}
      {tab === 'match' ? (
        <CoopDiscoveryAndMatchSection isOffline={isOffline} onJoinedCompany={() => setTab('home')} />
      ) : null}

      <CoopCreateCompanyModal
        visible={createVisible}
        isBusy={isBusy}
        isOffline={isOffline}
        onClose={() => setCreateVisible(false)}
        onCreate={createCompany}
      />
    </View>
  );
}
