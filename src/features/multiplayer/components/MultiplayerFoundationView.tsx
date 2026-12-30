import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { resolveMultiplayerConfig } from '@/config/multiplayer';
import { validateDisplayNameInput, validateHandleInput } from '@/services/multiplayer/contracts/validation';
import { useMultiplayerStore } from '@/stores/useMultiplayerStore';
import { borderWidths, colors, radii, spacing, typography } from '@/theme';

/**
 * Minimal Obsidian development foundation screen for Phase 2.1 Co-op entry.
 * - Never renders when `resolveMultiplayerConfig().enabled === false`.
 * - Zero fake companies or simulated authoritative balances.
 * - Every interactive button executes its real store action or stays clearly disabled.
 */
export function MultiplayerFoundationView() {
  const { t, i18n } = useTranslation();
  const config = resolveMultiplayerConfig();
  const session = useMultiplayerStore((s) => s.session);
  const profile = useMultiplayerStore((s) => s.profile);
  const walletSnapshot = useMultiplayerStore((s) => s.walletSnapshot);
  const connectionStatus = useMultiplayerStore((s) => s.connectionStatus);
  const isBusy = useMultiplayerStore((s) => s.isBusy);
  const error = useMultiplayerStore((s) => s.error);
  const initialize = useMultiplayerStore((s) => s.initialize);
  const signInWithGoogle = useMultiplayerStore((s) => s.signInWithGoogle);
  const provisionProfile = useMultiplayerStore((s) => s.provisionProfile);
  const refreshAccount = useMultiplayerStore((s) => s.refreshAccount);
  const signOut = useMultiplayerStore((s) => s.signOut);

  const [handleInput, setHandleInput] = useState('');
  const [displayNameInput, setDisplayNameInput] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (config.enabled && session.status === 'uninitialized') {
      void initialize(config);
    }
  }, [config, initialize, session.status]);

  if (!config.enabled) {
    return null;
  }

  const handleSubmitProfile = async () => {
    const hCheck = validateHandleInput(handleInput);
    if (!hCheck.ok) {
      setLocalError(
        t(hCheck.reason === 'reserved_handle' ? 'multiplayer.errors.reservedHandle' : 'multiplayer.errors.invalidHandle'),
      );
      return;
    }
    if (!validateDisplayNameInput(displayNameInput)) {
      setLocalError(t('multiplayer.errors.invalidDisplayName'));
      return;
    }
    setLocalError(null);
    const lang = i18n.language.startsWith('es') ? 'es' : 'en';
    await provisionProfile(hCheck.normalized, displayNameInput.trim(), lang);
  };

  if (!config.isConfigured || session.status === 'configuration_unavailable') {
    return (
      <View style={styles.card}>
        <Text style={styles.title}>{t('multiplayer.title')}</Text>
        <Text style={styles.body}>{t('multiplayer.configUnavailable')}</Text>
      </View>
    );
  }

  if (session.status === 'signed_out' || session.status === 'uninitialized' || session.status === 'recoverable_error') {
    return (
      <View style={styles.card}>
        <Text style={styles.title}>{t('multiplayer.title')}</Text>
        <Text style={styles.body}>{t('multiplayer.soloSafeNote')}</Text>
        {error ? <Text style={styles.errorText}>{t(`multiplayer.errors.${error.code}`, { defaultValue: t('multiplayer.errors.unexpected') })}</Text> : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('multiplayer.signInGoogle')}
          disabled={isBusy}
          style={[styles.primaryButton, isBusy && styles.disabled]}
          onPress={() => void signInWithGoogle()}
        >
          <Text style={styles.primaryButtonText}>{t('multiplayer.signInGoogle')}</Text>
        </Pressable>
      </View>
    );
  }

  if (session.status === 'restricted') {
    return (
      <View style={styles.card}>
        <Text style={styles.title}>{t('multiplayer.accountRestricted')}</Text>
        <Pressable
          accessibilityRole="button"
          style={styles.secondaryButton}
          onPress={() => void signOut()}
        >
          <Text style={styles.secondaryButtonText}>{t('multiplayer.signOut')}</Text>
        </Pressable>
      </View>
    );
  }

  if (session.status === 'signed_in' && !profile) {
    return (
      <View style={styles.card}>
        <Text style={styles.title}>{t('multiplayer.onboardingTitle')}</Text>
        <TextInput
          value={handleInput}
          onChangeText={setHandleInput}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder={t('multiplayer.handlePlaceholder')}
          placeholderTextColor={colors.textMuted}
          style={styles.input}
          accessibilityLabel={t('multiplayer.handlePlaceholder')}
        />
        <TextInput
          value={displayNameInput}
          onChangeText={setDisplayNameInput}
          placeholder={t('multiplayer.displayNamePlaceholder')}
          placeholderTextColor={colors.textMuted}
          style={styles.input}
          accessibilityLabel={t('multiplayer.displayNamePlaceholder')}
        />
        {localError ? <Text style={styles.errorText}>{localError}</Text> : null}
        {error ? <Text style={styles.errorText}>{t(`multiplayer.errors.${error.code}`, { defaultValue: t('multiplayer.errors.unexpected') })}</Text> : null}
        <Pressable
          accessibilityRole="button"
          disabled={isBusy}
          style={[styles.primaryButton, isBusy && styles.disabled]}
          onPress={() => void handleSubmitProfile()}
        >
          <Text style={styles.primaryButtonText}>{t('multiplayer.createProfile')}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.card}>
      <Text style={styles.title}>{t('multiplayer.title')}</Text>
      {connectionStatus === 'offline' ? (
        <Text style={styles.warningText}>{t('multiplayer.offlineBanner')}</Text>
      ) : null}
      <Text style={styles.label}>{t('multiplayer.publicProfile')}</Text>
      <Text style={styles.value}>
        {profile ? `${profile.displayName} (@${profile.handle})` : '—'}
      </Text>
      <Text style={styles.label}>{t('multiplayer.onlineWallet')}</Text>
      <Text style={styles.value}>
        {walletSnapshot ? `$${walletSnapshot.balance}` : '—'}
      </Text>
      <Text style={styles.body}>{t('multiplayer.foundationNotice')}</Text>
      <View style={styles.actionsRow}>
        <Pressable
          accessibilityRole="button"
          disabled={isBusy || connectionStatus === 'offline'}
          style={[styles.secondaryButton, (isBusy || connectionStatus === 'offline') && styles.disabled]}
          onPress={() => void refreshAccount()}
        >
          <Text style={styles.secondaryButtonText}>{t('multiplayer.refresh')}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          disabled={isBusy}
          style={[styles.secondaryButton, isBusy && styles.disabled]}
          onPress={() => void signOut()}
        >
          <Text style={styles.secondaryButtonText}>{t('multiplayer.signOut')}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.lg,
    padding: spacing.lg,
    gap: spacing.sm,
    marginHorizontal: spacing.md,
    marginTop: spacing.md,
  },
  title: {
    ...typography.h2,
    color: colors.textPrimary,
  },
  body: {
    ...typography.body,
    color: colors.textSecondary,
  },
  label: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: spacing.xs,
  },
  value: {
    ...typography.cardTitle,
    color: colors.textPrimary,
  },
  input: {
    backgroundColor: colors.surfaceElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderStrong,
    borderRadius: radii.md,
    color: colors.textPrimary,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    minHeight: 44,
  },
  primaryButton: {
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    marginTop: spacing.xs,
  },
  primaryButtonText: {
    ...typography.bodyMedium,
    color: colors.textPrimary,
  },
  secondaryButton: {
    backgroundColor: colors.surfaceElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderStrong,
    borderRadius: radii.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    flex: 1,
  },
  secondaryButtonText: {
    ...typography.bodyMedium,
    color: colors.textSecondary,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  errorText: {
    ...typography.caption,
    color: colors.danger,
  },
  warningText: {
    ...typography.caption,
    color: colors.warning,
  },
  disabled: {
    opacity: 0.5,
  },
});
