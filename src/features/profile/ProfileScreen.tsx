import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import {
  Award,
  BookOpen,
  CalendarCheck2,
  ChevronRight,
  Crown,
  ExternalLink,
  FileText,
  Gamepad2,
  Globe,
  Landmark,
  MessageSquare,
  Minus,
  Music,
  Plus,
  RotateCcw,
  Shield,
  Smartphone,
  Sparkles,
  Trophy,
  UserCircle2,
  Volume2,
  VolumeX,
} from '@/components/icons';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Alert,
  Linking,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';

import { ACHIEVEMENTS_CATALOG } from '@/config/achievements';
import { ScreenContainer } from '@/components/ScreenContainer';
import { LEGAL_CONFIG } from '@/config/legal';
import { REAL_ESTATE_CATALOG, STOCK_CATALOG } from '@/config/markets';
import {
  getDailyContractsActionableCount,
  getEmpireRankProgress,
  getForbsLeaderboard,
  getFortuneBreakdown,
  getResidenceVaultSummary,
  getStockPortfolioSummary,
  resolvePlayGamesOwnershipStatus,
  toDecimal,
} from '@/engine';
import { showAdPrivacyOptionsForm } from '@/services/adConsent';
import { refreshAdsIfNeeded } from '@/services/ads';
import { playGamesSyncCoordinator } from '@/services/playGamesSyncCoordinator';
import { soundService } from '@/services/sound';
import { useGameStore } from '@/stores/useGameStore';
import { usePlayGamesAuthStore } from '@/stores/usePlayGamesAuthStore';
import { usePlayGamesSyncStore } from '@/stores/usePlayGamesSyncStore';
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

const VOLUME_SEGMENTS = [0.2, 0.4, 0.6, 0.8, 1.0] as const;

function VolumeControlRow({
  label,
  value,
  disabled,
  accentColor,
  onChange,
}: {
  readonly label: string;
  readonly value: number;
  readonly disabled?: boolean;
  readonly accentColor: string;
  readonly onChange: (next: number) => void;
}) {
  const { t } = useTranslation();
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100);
  const stepDown = () => {
    const next = Math.max(0, Math.round((value - 0.05) * 100) / 100);
    onChange(next);
  };
  const stepUp = () => {
    const next = Math.min(1, Math.round((value + 0.05) * 100) / 100);
    onChange(next);
  };

  return (
    <View style={[styles.volumeBlock, disabled && styles.volumeBlockDisabled]}>
      <View style={styles.volumeHeaderRow}>
        <Text style={styles.volumeLabel}>{label}</Text>
        <Text style={styles.volumeValue}>{pct}%</Text>
      </View>
      <View style={styles.volumeControlsRow}>
        <Pressable
          onPress={stepDown}
          disabled={disabled || pct <= 0}
          hitSlop={6}
          accessibilityLabel={t('profile.volumeDecrease', { label })}
          style={({ pressed }) => [styles.stepBtn, pressed && styles.pressed]}
        >
          <Minus size={14} color={colors.textPrimary} />
        </Pressable>

        <View style={styles.volumeSegments}>
          {VOLUME_SEGMENTS.map((threshold) => {
            const active = value + 0.001 >= threshold;
            const segPct = Math.round(threshold * 100);
            return (
              <Pressable
                key={threshold}
                onPress={() => onChange(threshold)}
                disabled={disabled}
                accessibilityLabel={t('profile.volumeSet', { label, percent: segPct })}
                style={[
                  styles.volumeSegment,
                  active && { backgroundColor: accentColor, borderColor: accentColor },
                ]}
              />
            );
          })}
        </View>

        <Pressable
          onPress={stepUp}
          disabled={disabled || pct >= 100}
          hitSlop={6}
          accessibilityLabel={t('profile.volumeIncrease', { label })}
          style={({ pressed }) => [styles.stepBtn, pressed && styles.pressed]}
        >
          <Plus size={14} color={colors.textPrimary} />
        </Pressable>
      </View>
    </View>
  );
}

export function ProfileScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();

  const gameState = useGameStore((s) => s.gameState);
  const preferences = useGameStore((s) => s.preferences);
  const updatePreferences = useGameStore((s) => s.updatePreferences);
  const openFeedbackModal = useGameStore((s) => s.openFeedbackModal);
  const resetProgress = useGameStore((s) => s.resetProgress);

  const pgStatus = usePlayGamesAuthStore((s) => s.status);
  const pgAvailable = usePlayGamesAuthStore((s) => s.available);
  const pgSignedIn = usePlayGamesAuthStore((s) => s.signedIn);
  const pgPlayerId = usePlayGamesAuthStore((s) => s.playerId);
  const pgDisplayName = usePlayGamesAuthStore((s) => s.displayName);
  const pgErrorCode = usePlayGamesAuthStore((s) => s.lastErrorCode);
  const pgAccountSwitched = usePlayGamesAuthStore((s) => s.accountSwitched);
  const pgCheckSignInStatus = usePlayGamesAuthStore((s) => s.checkSignInStatus);
  const pgSignIn = usePlayGamesAuthStore((s) => s.signIn);
  const pgDismissAccountSwitch = usePlayGamesAuthStore((s) => s.dismissAccountSwitchNotice);

  const pgSyncState = usePlayGamesSyncStore((s) => s.syncState);
  const pgPendingCount = usePlayGamesSyncStore((s) => s.pendingCount);
  const pgBindingInProgress = usePlayGamesSyncStore((s) => s.bindingInProgress);
  const pgOpeningUi = usePlayGamesSyncStore((s) => s.openingUi);

  const [privacyOpening, setPrivacyOpening] = useState(false);

  const localUnlockedCount = gameState.achievements?.unlocked.length ?? 0;
  const pgBusy = pgStatus === 'checking' || pgStatus === 'signing_in';
  const pgOwnershipStatus = resolvePlayGamesOwnershipStatus(
    gameState,
    pgSignedIn ? pgPlayerId : null,
  );
  const lastSuccessfulSyncAtMs = gameState.playGamesSync?.lastSuccessfulSyncAtMs ?? null;
  const resolvedPlayerName = pgDisplayName || t('profile.playGamesDefaultPlayer');

  const formatLastSyncTime = (ts: number): string => {
    try {
      return new Date(ts).toLocaleTimeString(i18n.language, {
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  };

  const handlePlayGamesHeaderPress = () => {
    if (pgBusy) {
      return;
    }
    if (pgSignedIn) {
      void pgCheckSignInStatus().then(() => playGamesSyncCoordinator.handleAuthOrResume('resume'));
      return;
    }
    if (!pgAvailable || pgStatus === 'unavailable') {
      Alert.alert(
        t('profile.playGamesUnavailableAlertTitle'),
        t('profile.playGamesUnavailableAlertBody'),
      );
      return;
    }
    void pgSignIn().then(() => playGamesSyncCoordinator.handleAuthOrResume('auth'));
  };

  const handleConfirmBindSave = () => {
    if (pgBindingInProgress || !pgSignedIn) {
      return;
    }
    Alert.alert(
      t('profile.playGamesBindTitle'),
      t('profile.playGamesBindMessage', { name: resolvedPlayerName }),
      [
        {
          text: t('profile.playGamesBindDecline'),
          style: 'cancel',
          onPress: () => playGamesSyncCoordinator.declineBindForSession(),
        },
        {
          text: t('profile.playGamesBindAccept'),
          onPress: () => {
            void playGamesSyncCoordinator.confirmBindCurrentAccount().then((res) => {
              if (!res.ok) {
                Alert.alert(t('profile.playGamesTitle'), t('profile.playGamesBindFailed'));
              }
            });
          },
        },
      ],
    );
  };

  const handleOpenPlayGamesAchievements = () => {
    if (pgOpeningUi) {
      return;
    }
    void playGamesSyncCoordinator.openNativeAchievementsUI().then((res) => {
      if (!res.ok) {
        Alert.alert(t('profile.playGamesTitle'), t('profile.playGamesOpenAchievementsError'));
      }
    });
  };

  const connectPillLabel = pgBusy
    ? t('profile.playGamesConnecting')
    : pgSignedIn
      ? resolvedPlayerName
      : pgStatus === 'unavailable'
        ? t('profile.playGamesOfflineBadge')
        : t('profile.connect');

  const playGamesSubtitle = (() => {
    if (pgBusy) {
      return t('profile.playGamesChecking');
    }
    if (pgSignedIn) {
      if (pgOwnershipStatus === 'unbound') {
        return t('profile.playGamesUnboundStatus');
      }
      if (pgOwnershipStatus === 'owner_mismatch') {
        return t('profile.playGamesMismatchTitle');
      }
      if (pgSyncState === 'syncing') {
        return t('profile.playGamesSyncing');
      }
      if (pgSyncState === 'error_transient') {
        return t('profile.playGamesTransientError');
      }
      if (pgSyncState === 'error_permanent') {
        return t('profile.playGamesPermanentError');
      }
      if (pgPendingCount > 0) {
        return t('profile.playGamesPendingCount', { count: pgPendingCount });
      }
      if (lastSuccessfulSyncAtMs) {
        const formatted = formatLastSyncTime(lastSuccessfulSyncAtMs);
        if (formatted) {
          return t('profile.playGamesSyncedAt', { time: formatted });
        }
      }
      return t('profile.playGamesSignedInAs', {
        name: resolvedPlayerName,
        count: localUnlockedCount,
      });
    }
    if (pgStatus === 'unavailable' || !pgAvailable) {
      return t('profile.playGamesUnavailable', { count: localUnlockedCount });
    }
    if (pgStatus === 'error') {
      return pgErrorCode === 'network_error'
        ? t('profile.playGamesNetworkError')
        : t('profile.playGamesError');
    }
    if (pgErrorCode === 'cancelled') {
      return t('profile.playGamesCancelled');
    }
    return t('profile.playGamesSignedOut', { count: localUnlockedCount });
  })();

  const breakdown = useMemo(() => getFortuneBreakdown(gameState), [gameState]);
  const rankProgress = useMemo(
    () => getEmpireRankProgress(gameState, breakdown.totalFortune),
    [gameState, breakdown.totalFortune],
  );
  const { playerRank } = useMemo(
    () => getForbsLeaderboard(gameState, breakdown.totalFortune),
    [gameState, breakdown.totalFortune],
  );
  const stockSummary = useMemo(() => getStockPortfolioSummary(gameState), [gameState]);
  const residenceSummary = useMemo(
    () => getResidenceVaultSummary(gameState.residence),
    [gameState.residence],
  );

  const totalDec = toDecimal(breakdown.totalFortune);

  const categories = [
    { key: 'balance', label: t('profile.categories.balance'), value: breakdown.balance, color: colors.fortune.balance },
    { key: 'businesses', label: t('profile.categories.businesses'), value: breakdown.businesses, color: colors.fortune.businesses },
    { key: 'stocks', label: t('profile.categories.stocks'), value: breakdown.stocks, color: colors.fortune.stocks },
    { key: 'realEstate', label: t('profile.categories.realEstate'), value: breakdown.realEstate, color: colors.fortune.realEstate },
    { key: 'transport', label: t('profile.categories.transport'), value: breakdown.transport, color: colors.fortune.transport },
    { key: 'collections', label: t('profile.categories.collections'), value: breakdown.collections, color: colors.fortune.collections },
    { key: 'crypto', label: t('profile.categories.crypto'), value: breakdown.crypto, color: colors.fortune.crypto },
    { key: 'residence', label: t('profile.categories.residence'), value: breakdown.residence, color: colors.fortune.residence },
  ] as const;

  const handleOpenPrivacyPreferences = async () => {
    if (privacyOpening) {
      return;
    }
    setPrivacyOpening(true);
    try {
      const result = await showAdPrivacyOptionsForm();
      void refreshAdsIfNeeded();
      const messageKey =
        result.outcome === 'updated'
          ? 'profile.privacyOptionsUpdated'
          : result.outcome === 'not_required'
            ? 'profile.privacyOptionsNotRequired'
            : result.outcome === 'unavailable'
              ? 'profile.privacyOptionsUnavailable'
              : 'profile.privacyOptionsError';
      Alert.alert(t('profile.privacyOptionsTitle'), t(messageKey));
    } finally {
      setPrivacyOpening(false);
    }
  };

  const handleOpenPrivacyPolicy = async () => {
    const url = LEGAL_CONFIG.PRIVACY_POLICY_URL;
    try {
      await WebBrowser.openBrowserAsync(url);
    } catch {
      try {
        const supported = await Linking.canOpenURL(url);
        if (supported) {
          await Linking.openURL(url);
          return;
        }
      } catch {
        // Fall through to localized alert below.
      }
      Alert.alert(
        t('profile.privacyPolicyTitle'),
        t('profile.privacyPolicyOpenError', { url }),
      );
    }
  };

  const confirmReset = () => {
    Alert.alert(t('profile.resetConfirmTitle'), t('profile.resetConfirmMessage'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('profile.resetConfirmAction'),
        style: 'destructive',
        onPress: () => {
          void resetProgress();
        },
      },
    ]);
  };

  return (
    <ScreenContainer>
      {/* Header: Profile + Connect */}
      <View style={styles.headerRow}>
        <Text style={styles.screenTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
          {t('profile.title')}
        </Text>
        <Pressable
          onPress={handlePlayGamesHeaderPress}
          disabled={pgBusy}
          accessibilityRole="button"
          accessibilityLabel={connectPillLabel}
          style={({ pressed }) => [
            styles.connectPill,
            pgSignedIn && styles.connectPillConnected,
            pressed && styles.pressed,
          ]}
        >
          <UserCircle2
            size={17}
            color={pgSignedIn ? colors.successAccent : colors.textMuted}
          />
          <Text
            style={[
              styles.connectText,
              pgSignedIn && styles.connectTextConnected,
            ]}
            numberOfLines={1}
          >
            {connectPillLabel}
          </Text>
        </Pressable>
      </View>

      {/* Total Fortune & Segmented Allocation Bar */}
      <View style={styles.fortuneBlock}>
        <Text
          style={styles.fortuneHero}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.68}
        >
          {formatMoney(breakdown.totalFortune, i18n.language, { compact: true })}
        </Text>
        <Text style={styles.fortuneSub}>{t('profile.fortune')}</Text>

        <View style={styles.segmentedBar}>
          {totalDec.greaterThan(0) ? (
            categories.map((cat) => {
              const dec = toDecimal(cat.value);
              if (dec.lessThanOrEqualTo(0)) return null;
              const pct = Math.max(2, Math.round(dec.dividedBy(totalDec).times(100).toNumber()));
              return (
                <View
                  key={cat.key}
                  style={{ flex: pct, backgroundColor: cat.color, height: '100%' }}
                />
              );
            })
          ) : (
            <View style={{ flex: 1, backgroundColor: colors.fortune.balance, height: '100%' }} />
          )}
        </View>
      </View>

      {/* 2-Column Obsidian Asset Breakdown Grid */}
      <View style={styles.breakdownGrid}>
        {categories.map((cat) => (
          <View key={cat.key} style={styles.breakdownCard}>
            <View style={[styles.colorStripe, { backgroundColor: cat.color }]} />
            <View style={styles.breakdownMeta}>
              <Text style={styles.breakdownLabel} numberOfLines={1}>
                {cat.label}
              </Text>
              <Text
                style={styles.breakdownValue}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                {formatMoney(cat.value, i18n.language, { compact: true })}
              </Text>
            </View>
          </View>
        ))}
      </View>

      {/* Empire Rank Card */}
      <View style={styles.rankCard}>
        <View style={styles.rankHeaderRow}>
          <View style={styles.hubIconBox}>
            <Crown size={18} color={colors.textSecondary} />
          </View>
          <View style={styles.forbsTextWrap}>
            <Text style={styles.forbsTitle}>
              {t('ranks.cardTitle', { rank: t(rankProgress.currentRank.nameKey) })}
            </Text>
            <Text style={styles.rankSlotsSub}>
              {t('ranks.slotsCounter', {
                used: rankProgress.usedBusinessSlots,
                max: rankProgress.maxBusinessSlots,
              })}
            </Text>
          </View>
        </View>
        <View style={styles.rankTrack}>
          <View
            style={[
              styles.rankFill,
              {
                width: `${Math.round(rankProgress.progressToNextRatio * 100)}%`,
                backgroundColor: colors.primary,
              },
            ]}
          />
        </View>
        <Text style={styles.rankNote}>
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

      {/* Daily Contracts & Achievements Hub */}
      <Pressable
        onPress={() => router.push('/contracts')}
        style={({ pressed }) => [styles.forbsCard, pressed && styles.pressed]}
      >
        <View style={styles.forbsLeft}>
          <View style={styles.hubIconBox}>
            <CalendarCheck2 size={18} color={colors.textSecondary} />
          </View>
          <View style={styles.forbsTextWrap}>
            <Text style={styles.forbsTitle} numberOfLines={1}>
              {t('profile.dailyContractsTitle')}
            </Text>
            <Text style={styles.hubSub} numberOfLines={1}>
              {t('profile.dailyContractsSummary', {
                done:
                  gameState.dailyContracts?.contracts.filter((c) => c.claimed).length ?? 0,
                total: gameState.dailyContracts?.contracts.length ?? 3,
                streak: gameState.dailyContracts?.streakDays ?? 0,
              })}
            </Text>
          </View>
        </View>
        {getDailyContractsActionableCount(gameState) > 0 ? (
          <View style={styles.actionDot} />
        ) : null}
        <ChevronRight size={17} color={colors.textMuted} />
      </Pressable>

      <Pressable
        onPress={() => router.push('/achievements')}
        style={({ pressed }) => [styles.forbsCard, pressed && styles.pressed]}
      >
        <View style={styles.forbsLeft}>
          <View style={styles.hubIconBox}>
            <Award size={18} color={colors.textSecondary} />
          </View>
          <View style={styles.forbsTextWrap}>
            <Text style={styles.forbsTitle} numberOfLines={1}>
              {t('profile.achievementsTitle')}
            </Text>
            <Text style={styles.hubSub} numberOfLines={1}>
              {t('profile.achievementsSummary', {
                done: gameState.achievements?.unlocked.length ?? 0,
                total: ACHIEVEMENTS_CATALOG.length,
              })}
            </Text>
          </View>
        </View>
        <ChevronRight size={17} color={colors.textMuted} />
      </Pressable>

      {/* Forbs List Entry Card */}
      <Pressable
        onPress={() => router.push('/forbs')}
        style={({ pressed }) => [styles.forbsCard, pressed && styles.pressed]}
      >
        <View style={styles.forbsLeft}>
          <View style={styles.hubIconBox}>
            <Trophy size={18} color={colors.textSecondary} />
          </View>
          <View style={styles.forbsTextWrap}>
            <Text style={styles.forbsTitle} numberOfLines={1}>
              {t('profile.forbsTitle')}
            </Text>
            <Text style={styles.hubSub} numberOfLines={1}>
              {t('profile.forbsRank', { rank: playerRank })}
            </Text>
          </View>
        </View>
        <ChevronRight size={17} color={colors.textMuted} />
      </Pressable>

      {/* Residence Vault Entry Card */}
      <Pressable
        onPress={() => router.push('/residence')}
        style={({ pressed }) => [styles.forbsCard, pressed && styles.pressed]}
      >
        <View style={styles.forbsLeft}>
          <View style={styles.hubIconBox}>
            <Landmark size={18} color={colors.textSecondary} />
          </View>
          <View style={styles.forbsTextWrap}>
            <Text style={styles.forbsTitle} numberOfLines={1}>
              {t('profile.residenceTitle')}
            </Text>
            <Text style={styles.hubSub} numberOfLines={1}>
              {gameState.residence.estateId
                ? t('profile.residenceSummary', {
                    level: gameState.residence.securityLevel,
                    used: residenceSummary.usedSlots,
                    max: residenceSummary.maxSlots,
                  })
                : t('profile.residenceEmpty')}
            </Text>
          </View>
        </View>
        <ChevronRight size={17} color={colors.textMuted} />
      </Pressable>

      {/* Statistics Ledger Card */}
      <View style={styles.statsCard}>
        <Text style={styles.statsTitle}>{t('profile.statsTitle')}</Text>
        <View style={styles.statRow}>
          <Text style={styles.statLabel}>{t('profile.statBusinesses')}</Text>
          <Text style={styles.statVal}>{gameState.businesses.length}</Text>
        </View>
        <View style={styles.statRow}>
          <Text style={styles.statLabel}>{t('profile.statProperties')}</Text>
          <Text style={styles.statVal}>
            {gameState.ownedProperties.length} / {REAL_ESTATE_CATALOG.length}
          </Text>
        </View>
        <View style={styles.statRow}>
          <Text style={styles.statLabel}>{t('profile.statControlled')}</Text>
          <Text style={styles.statVal}>
            {stockSummary.controlledCompaniesCount} / {STOCK_CATALOG.length}
          </Text>
        </View>
        <View style={styles.statRow}>
          <Text style={styles.statLabel}>{t('profile.statItems')}</Text>
          <Text style={styles.statVal}>{gameState.ownedItems.length}</Text>
        </View>
        <View style={styles.statRow}>
          <Text style={styles.statLabel}>{t('profile.statCollections')}</Text>
          <Text style={styles.statVal}>{gameState.ownedCollectionIds.length}</Text>
        </View>
        <View style={styles.statRow}>
          <Text style={styles.statLabel}>{t('profile.statTaps')}</Text>
          <Text style={styles.statVal}>{gameState.profile.totalTaps}</Text>
        </View>
        <View
          style={[
            styles.statRow,
            !toDecimal(gameState.profile.coopDividendBridge?.totalBridgedToSolo ?? '0.00').gt(0) &&
              styles.statRowLast,
          ]}
        >
          <Text style={styles.statLabel}>{t('profile.statLifetime')}</Text>
          <Text style={[styles.statVal, financialStyles.positiveText]}>
            {formatMoney(gameState.profile.totalEarnedLifetime, i18n.language, { compact: true })}
          </Text>
        </View>
        {toDecimal(gameState.profile.coopDividendBridge?.totalBridgedToSolo ?? '0.00').gt(0) ? (
          <View style={[styles.statRow, styles.statRowLast]}>
            <Text style={styles.statLabel}>{t('profile.statCoopDividends')}</Text>
            <Text style={[styles.statVal, financialStyles.positiveText]}>
              {`+${formatMoney(
                gameState.profile.coopDividendBridge?.totalBridgedToSolo ?? '0.00',
                i18n.language,
                { compact: true },
              )}`}
            </Text>
          </View>
        ) : null}
      </View>

      {/* Settings & Audio */}
      <View style={styles.settingsCard}>
        <Text style={styles.settingsTitle}>{t('profile.settingsTitle')}</Text>

        <View style={styles.settingRow}>
          <View style={styles.settingLabelGroup}>
            <Globe size={17} color={colors.textSecondary} />
            <Text style={styles.settingLabel}>{t('profile.language')}</Text>
          </View>
          <View style={styles.langToggle}>
            <Pressable
              onPress={() => void updatePreferences({ language: 'en' })}
              style={[styles.langBtn, preferences.language === 'en' && styles.langBtnActive]}
            >
              <Text
                style={[
                  styles.langBtnText,
                  preferences.language === 'en' && styles.langBtnTextActive,
                ]}
              >
                {t('profile.languageEn')}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => void updatePreferences({ language: 'es' })}
              style={[styles.langBtn, preferences.language === 'es' && styles.langBtnActive]}
            >
              <Text
                style={[
                  styles.langBtnText,
                  preferences.language === 'es' && styles.langBtnTextActive,
                ]}
              >
                {t('profile.languageEs')}
              </Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.settingRow}>
          <View style={styles.settingLabelGroup}>
            {preferences.audioEnabled ? (
              <Volume2 size={17} color={colors.textSecondary} />
            ) : (
              <VolumeX size={17} color={colors.textMuted} />
            )}
            <Text style={styles.settingLabel}>{t('profile.masterAudio')}</Text>
          </View>
          <Switch
            value={preferences.audioEnabled}
            onValueChange={(value) => void updatePreferences({ audioEnabled: value })}
            trackColor={{ false: colors.surfaceInteractive, true: colors.primary }}
            thumbColor={colors.textPrimary}
          />
        </View>

        <VolumeControlRow
          label={t('profile.masterVolume')}
          value={preferences.masterVolume}
          disabled={!preferences.audioEnabled}
          accentColor={colors.primary}
          onChange={(next) => void updatePreferences({ masterVolume: next })}
        />

        <View style={styles.settingRow}>
          <View style={styles.settingLabelGroup}>
            <Music size={17} color={colors.textSecondary} />
            <Text style={styles.settingLabel}>{t('profile.music')}</Text>
          </View>
          <Switch
            value={preferences.musicEnabled}
            disabled={!preferences.audioEnabled}
            onValueChange={(value) => void updatePreferences({ musicEnabled: value })}
            trackColor={{ false: colors.surfaceInteractive, true: colors.primary }}
            thumbColor={colors.textPrimary}
          />
        </View>

        <VolumeControlRow
          label={t('profile.musicVolume')}
          value={preferences.musicVolume}
          disabled={!preferences.audioEnabled || !preferences.musicEnabled}
          accentColor={colors.primary}
          onChange={(next) => void updatePreferences({ musicVolume: next })}
        />

        <View style={styles.settingRow}>
          <View style={styles.settingLabelGroup}>
            <Volume2 size={17} color={colors.textSecondary} />
            <Text style={styles.settingLabel}>{t('profile.sfx')}</Text>
          </View>
          <Switch
            value={preferences.sfxEnabled}
            disabled={!preferences.audioEnabled}
            onValueChange={(value) => void updatePreferences({ sfxEnabled: value })}
            trackColor={{ false: colors.surfaceInteractive, true: colors.primary }}
            thumbColor={colors.textPrimary}
          />
        </View>

        <VolumeControlRow
          label={t('profile.sfxVolume')}
          value={preferences.sfxVolume}
          disabled={!preferences.audioEnabled || !preferences.sfxEnabled}
          accentColor={colors.primary}
          onChange={(next) => {
            void updatePreferences({ sfxVolume: next }).then(() => {
              soundService.playSfx('ui_confirm');
            });
          }}
        />

        <View style={styles.settingRow}>
          <View style={styles.settingLabelGroup}>
            <Sparkles size={17} color={colors.textSecondary} />
            <Text style={styles.settingLabel}>{t('profile.introSound')}</Text>
          </View>
          <Switch
            value={preferences.introSoundEnabled}
            disabled={!preferences.audioEnabled}
            onValueChange={(value) => void updatePreferences({ introSoundEnabled: value })}
            trackColor={{ false: colors.surfaceInteractive, true: colors.primary }}
            thumbColor={colors.textPrimary}
          />
        </View>

        <View style={styles.settingRow}>
          <View style={styles.settingLabelGroup}>
            <Smartphone size={17} color={colors.textSecondary} />
            <Text style={styles.settingLabel}>{t('profile.haptics')}</Text>
          </View>
          <Switch
            value={preferences.hapticsEnabled}
            onValueChange={(value) => void updatePreferences({ hapticsEnabled: value })}
            trackColor={{ false: colors.surfaceInteractive, true: colors.primary }}
            thumbColor={colors.textPrimary}
          />
        </View>

        <Pressable
          onPress={() => {
            void updatePreferences({ tutorialCompleted: false });
          }}
          style={({ pressed }) => [styles.actionRowBtn, pressed && styles.pressed]}
        >
          <View style={styles.settingLabelGroup}>
            <BookOpen size={17} color={colors.textSecondary} />
            <Text style={styles.settingLabel}>{t('profile.replayTutorialBtn')}</Text>
          </View>
          <ChevronRight size={17} color={colors.textMuted} />
        </Pressable>

        <Pressable
          onPress={() => {
            openFeedbackModal('profile');
          }}
          style={({ pressed }) => [styles.actionRowBtn, pressed && styles.pressed]}
        >
          <View style={styles.settingLabelGroup}>
            <MessageSquare size={17} color={colors.textSecondary} />
            <Text style={styles.settingLabel}>{t('profile.feedbackBtn')}</Text>
          </View>
          <ChevronRight size={17} color={colors.textMuted} />
        </Pressable>

        <Pressable
          onPress={() => {
            void handleOpenPrivacyPreferences();
          }}
          disabled={privacyOpening}
          style={({ pressed }) => [styles.actionRowBtn, pressed && styles.pressed]}
        >
          <View style={styles.settingLabelGroup}>
            <Shield size={17} color={colors.textSecondary} />
            <Text style={styles.settingLabel}>{t('profile.privacyOptionsBtn')}</Text>
          </View>
          <ChevronRight size={17} color={colors.textMuted} />
        </Pressable>

        <Pressable
          onPress={() => {
            void handleOpenPrivacyPolicy();
          }}
          accessibilityRole="link"
          style={({ pressed }) => [styles.actionRowBtn, pressed && styles.pressed]}
        >
          <View style={styles.settingLabelGroup}>
            <FileText size={17} color={colors.textSecondary} />
            <Text style={styles.settingLabel}>{t('profile.privacyPolicyBtn')}</Text>
          </View>
          <ExternalLink size={16} color={colors.textMuted} />
        </Pressable>

        <View style={styles.playGamesBox}>
          <View style={styles.playGamesTopRow}>
            <View style={styles.settingLabelGroup}>
              <Gamepad2
                size={17}
                color={pgSignedIn ? colors.successAccent : colors.textMuted}
              />
              <View style={styles.playGamesTextWrap}>
                <Text style={styles.settingLabel}>{t('profile.playGamesTitle')}</Text>
                <Text style={styles.playGamesSub} numberOfLines={2}>
                  {playGamesSubtitle}
                </Text>
              </View>
            </View>
            {pgAvailable && !pgSignedIn ? (
              <Pressable
                onPress={() => {
                  void pgSignIn().then(() => playGamesSyncCoordinator.handleAuthOrResume('auth'));
                }}
                disabled={pgBusy}
                accessibilityRole="button"
                accessibilityLabel={t('profile.playGamesSignInBtn')}
                style={({ pressed }) => [
                  styles.playGamesSignInBtn,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.playGamesSignInBtnText} numberOfLines={1}>
                  {pgBusy ? t('profile.playGamesConnecting') : t('profile.playGamesSignInBtn')}
                </Text>
              </Pressable>
            ) : null}
            {pgSignedIn && pgOwnershipStatus === 'unbound' ? (
              <Pressable
                onPress={handleConfirmBindSave}
                disabled={pgBindingInProgress}
                accessibilityRole="button"
                accessibilityLabel={t('profile.playGamesLinkSaveBtn')}
                style={({ pressed }) => [
                  styles.playGamesSignInBtn,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.playGamesSignInBtnText} numberOfLines={1}>
                  {t('profile.playGamesLinkSaveBtn')}
                </Text>
              </Pressable>
            ) : null}
          </View>
          {pgSignedIn && pgOwnershipStatus === 'owner_match' ? (
            <View style={styles.playGamesActionsRow}>
              <Pressable
                onPress={handleOpenPlayGamesAchievements}
                disabled={pgOpeningUi}
                accessibilityRole="button"
                accessibilityLabel={t('profile.playGamesOpenAchievementsBtn')}
                style={({ pressed }) => [
                  styles.playGamesSecondaryBtn,
                  pressed && styles.pressed,
                ]}
              >
                <Trophy size={14} color={colors.textPrimary} />
                <Text style={styles.playGamesSecondaryBtnText} numberOfLines={1}>
                  {t('profile.playGamesOpenAchievementsBtn')}
                </Text>
              </Pressable>
              {pgPendingCount > 0 ||
              pgSyncState === 'error_transient' ||
              pgSyncState === 'error_permanent' ? (
                <Pressable
                  onPress={() => {
                    void playGamesSyncCoordinator.runSyncNow('manual');
                  }}
                  disabled={pgSyncState === 'syncing'}
                  accessibilityRole="button"
                  accessibilityLabel={
                    pgSyncState === 'error_transient' || pgSyncState === 'error_permanent'
                      ? t('profile.playGamesRetryBtn')
                      : t('profile.playGamesSyncNowBtn')
                  }
                  style={({ pressed }) => [
                    styles.playGamesSignInBtn,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.playGamesSignInBtnText} numberOfLines={1}>
                    {pgSyncState === 'error_transient' || pgSyncState === 'error_permanent'
                      ? t('profile.playGamesRetryBtn')
                      : t('profile.playGamesSyncNowBtn')}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
          {pgSignedIn && pgOwnershipStatus === 'owner_mismatch' ? (
            <View style={styles.playGamesSwitchBanner}>
              <Text style={styles.playGamesSwitchText}>
                {t('profile.playGamesMismatchBody')}
              </Text>
            </View>
          ) : pgAccountSwitched ? (
            <View style={styles.playGamesSwitchBanner}>
              <Text style={styles.playGamesSwitchText}>
                {t('profile.playGamesAccountSwitched')}
              </Text>
              <Pressable
                onPress={pgDismissAccountSwitch}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={t('profile.playGamesDismiss')}
              >
                <Text style={styles.playGamesSwitchDismiss}>
                  {t('profile.playGamesDismiss')}
                </Text>
              </Pressable>
            </View>
          ) : null}
        </View>

        <Pressable
          onPress={confirmReset}
          style={({ pressed }) => [styles.resetBtn, pressed && styles.pressed]}
        >
          <RotateCcw size={16} color={colors.dangerAccent} />
          <Text style={styles.resetBtnText}>{t('profile.resetBtn')}</Text>
        </Pressable>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  screenTitle: {
    ...typography.h1,
    color: colors.textPrimary,
    flexShrink: 1,
    minWidth: 0,
  },
  connectPill: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    maxWidth: 180,
    gap: spacing.xs,
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 7,
  },
  connectPillConnected: {
    backgroundColor: colors.successSubtle,
    borderColor: colors.successBorder,
  },
  connectText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontFamily: fontFamilies.semibold,
    flexShrink: 1,
  },
  connectTextConnected: {
    color: colors.successAccent,
  },
  fortuneBlock: {
    gap: 4,
  },
  fortuneHero: {
    ...typography.display,
    color: colors.textPrimary,
    ...financialStyles.tabularValue,
  },
  fortuneSub: {
    ...typography.secondary,
    color: colors.textSecondary,
    marginBottom: spacing.xs,
  },
  segmentedBar: {
    height: 9,
    borderRadius: radii.full,
    overflow: 'hidden',
    flexDirection: 'row',
    backgroundColor: colors.surfaceElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderSubtle,
  },
  breakdownGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  breakdownCard: {
    flexBasis: '47%',
    flexGrow: 1,
    minWidth: 0,
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderSubtle,
    borderRadius: radii.lg,
    padding: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  colorStripe: {
    width: 4,
    height: 30,
    borderRadius: radii.full,
  },
  breakdownMeta: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  breakdownLabel: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  breakdownValue: {
    ...typography.bodyMedium,
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
    ...financialStyles.tabularValue,
  },
  rankCard: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.xl,
    padding: spacing.lg,
    gap: spacing.xs,
  },
  rankHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  hubIconBox: {
    width: 36,
    height: 36,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankSlotsSub: {
    ...typography.caption,
    color: colors.textMuted,
    ...financialStyles.tabularValue,
  },
  rankTrack: {
    height: 5,
    borderRadius: radii.full,
    backgroundColor: colors.surfaceInteractive,
    overflow: 'hidden',
    marginTop: 4,
  },
  rankFill: {
    height: '100%',
    borderRadius: radii.full,
  },
  rankNote: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: 2,
  },
  forbsCard: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.xl,
    paddingHorizontal: spacing.lg,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  forbsLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  forbsTextWrap: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  forbsTitle: {
    ...typography.cardTitle,
    color: colors.textPrimary,
  },
  hubSub: {
    ...typography.caption,
    color: colors.textMuted,
  },
  actionDot: {
    width: 8,
    height: 8,
    borderRadius: radii.full,
    backgroundColor: colors.primaryGlow,
  },
  playGamesBox: {
    backgroundColor: colors.surfaceElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderSubtle,
    borderRadius: radii.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: spacing.xs,
  },
  playGamesTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  playGamesTextWrap: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  playGamesSub: {
    ...typography.caption,
    color: colors.textMuted,
  },
  playGamesSignInBtn: {
    flexShrink: 0,
    backgroundColor: colors.primarySubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.primaryBorder,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
  },
  playGamesSignInBtnText: {
    ...typography.caption,
    color: colors.primaryAccent,
    fontFamily: fontFamilies.semibold,
  },
  playGamesActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginTop: 2,
  },
  playGamesSecondaryBtn: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
  },
  playGamesSecondaryBtnText: {
    ...typography.caption,
    color: colors.textPrimary,
    fontFamily: fontFamilies.semibold,
    flexShrink: 1,
  },
  playGamesSwitchBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    backgroundColor: colors.warningSubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.warningBorder,
    borderRadius: radii.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
  },
  playGamesSwitchText: {
    ...typography.caption,
    color: colors.warning,
    flex: 1,
    minWidth: 0,
  },
  playGamesSwitchDismiss: {
    ...typography.caption,
    color: colors.textPrimary,
    fontFamily: fontFamilies.semibold,
  },
  statsCard: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.xl,
    padding: spacing.lg,
  },
  statsTitle: {
    ...typography.h2,
    color: colors.textPrimary,
    marginBottom: spacing.sm,
  },
  statRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: 9,
    borderBottomWidth: borderWidths.hairline,
    borderBottomColor: colors.borderSubtle,
  },
  statRowLast: {
    borderBottomWidth: 0,
    paddingBottom: 0,
  },
  statLabel: {
    ...typography.secondary,
    color: colors.textSecondary,
    flex: 1,
    minWidth: 0,
  },
  statVal: {
    ...typography.bodyMedium,
    color: colors.textPrimary,
    flexShrink: 0,
    fontFamily: fontFamilies.semibold,
    ...financialStyles.tabularValue,
  },
  settingsCard: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.xl,
    padding: spacing.lg,
    gap: spacing.md,
  },
  settingsTitle: {
    ...typography.h2,
    color: colors.textPrimary,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    minHeight: 44,
  },
  settingLabelGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    minWidth: 0,
    gap: spacing.sm,
  },
  settingLabel: {
    ...typography.body,
    color: colors.textPrimary,
    flexShrink: 1,
  },
  volumeBlock: {
    gap: spacing.xs,
    paddingBottom: spacing.xs,
  },
  volumeBlockDisabled: {
    opacity: opacities.disabled,
  },
  volumeHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  volumeLabel: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  volumeValue: {
    ...typography.caption,
    color: colors.textPrimary,
    fontFamily: fontFamilies.semibold,
    ...financialStyles.tabularValue,
  },
  volumeControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  stepBtn: {
    minWidth: 36,
    minHeight: 36,
    borderRadius: radii.sm,
    backgroundColor: colors.surfaceElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  volumeSegments: {
    flex: 1,
    flexDirection: 'row',
    gap: spacing.xs,
  },
  volumeSegment: {
    flex: 1,
    height: 10,
    borderRadius: radii.xs,
    backgroundColor: colors.surfaceElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
  },
  langToggle: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.md,
    padding: 3,
    gap: 4,
  },
  langBtn: {
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radii.sm,
  },
  langBtnActive: {
    backgroundColor: colors.primary,
  },
  langBtnText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontFamily: fontFamilies.semibold,
  },
  langBtnTextActive: {
    color: colors.textOnPrimary,
  },
  actionRowBtn: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surfaceElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderSubtle,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
  },
  resetBtn: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: colors.dangerSubtle,
    borderColor: colors.dangerBorder,
    borderWidth: borderWidths.hairline,
    borderRadius: radii.md,
    paddingVertical: 12,
    marginTop: spacing.xs,
  },
  resetBtnText: {
    ...typography.bodyMedium,
    color: colors.dangerAccent,
    fontFamily: fontFamilies.semibold,
  },
  pressed: {
    opacity: opacities.pressed,
  },
});
