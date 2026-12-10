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
} from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Alert,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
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
  toDecimal,
} from '@/engine';
import { showAdPrivacyOptionsForm } from '@/services/adConsent';
import { refreshAdsIfNeeded } from '@/services/ads';
import { soundService } from '@/services/sound';
import { useGameStore } from '@/stores/useGameStore';
import {
  borderWidths,
  colors,
  financialStyles,
  fontFamilies,
  opacities,
  radii,
  shadows,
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
  const submitFeedback = useGameStore((s) => s.submitFeedback);
  const resetProgress = useGameStore((s) => s.resetProgress);

  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [feedbackCategory, setFeedbackCategory] = useState<'bug' | 'idea' | 'balance'>('idea');
  const [feedbackText, setFeedbackText] = useState('');
  const [feedbackSent, setFeedbackSent] = useState(false);
  const [privacyOpening, setPrivacyOpening] = useState(false);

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
        <View style={styles.connectPill}>
          <UserCircle2 size={17} color={colors.textMuted} />
          <Text style={styles.connectText} numberOfLines={1}>
            {t('profile.connect')}
          </Text>
        </View>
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
          <View style={styles.prestigeIconBox}>
            <Crown size={18} color={colors.prestige} />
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
        <Text style={styles.rankHint}>
          {rankProgress.preservedLegacySlots
            ? t('ranks.legacySlotsNote', { max: rankProgress.maxBusinessSlots })
            : t('ranks.irreversibleNote')}
        </Text>
      </View>

      {/* Daily Contracts & Achievements Hub */}
      <Pressable
        onPress={() => router.push('/contracts')}
        style={({ pressed }) => [styles.forbsCard, pressed && styles.pressed]}
      >
        <View style={styles.forbsLeft}>
          <View style={styles.primaryIconBox}>
            <CalendarCheck2 size={18} color={colors.primaryAccent} />
          </View>
          <View style={styles.forbsTextWrap}>
            <Text style={styles.forbsTitle} numberOfLines={1}>
              {t('profile.dailyContractsTitle')}
            </Text>
            <Text style={styles.residenceSummaryText} numberOfLines={2}>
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
        <ChevronRight size={18} color={colors.textMuted} />
      </Pressable>

      <Pressable
        onPress={() => router.push('/achievements')}
        style={({ pressed }) => [styles.forbsCard, pressed && styles.pressed]}
      >
        <View style={styles.forbsLeft}>
          <View style={styles.prestigeIconBox}>
            <Award size={18} color={colors.prestige} />
          </View>
          <View style={styles.forbsTextWrap}>
            <Text style={styles.forbsTitle} numberOfLines={1}>
              {t('profile.achievementsTitle')}
            </Text>
            <Text style={styles.forbsRank} numberOfLines={2}>
              {t('profile.achievementsSummary', {
                done: gameState.achievements?.unlocked.length ?? 0,
                total: ACHIEVEMENTS_CATALOG.length,
              })}
            </Text>
          </View>
        </View>
        <ChevronRight size={18} color={colors.textMuted} />
      </Pressable>

      {/* Forbs List Entry Card */}
      <Pressable
        onPress={() => router.push('/forbs')}
        style={({ pressed }) => [styles.forbsCard, pressed && styles.pressed]}
      >
        <View style={styles.forbsLeft}>
          <View style={styles.prestigeIconBox}>
            <Trophy size={18} color={colors.prestige} />
          </View>
          <View style={styles.forbsTextWrap}>
            <Text style={styles.forbsTitle} numberOfLines={1}>
              {t('profile.forbsTitle')}
            </Text>
            <Text style={styles.forbsRank} numberOfLines={2}>
              {t('profile.forbsRank', { rank: playerRank })}
            </Text>
          </View>
        </View>
        <ChevronRight size={18} color={colors.textMuted} />
      </Pressable>

      {/* Residence Vault Entry Card */}
      <Pressable
        onPress={() => router.push('/residence')}
        style={({ pressed }) => [styles.forbsCard, pressed && styles.pressed]}
      >
        <View style={styles.forbsLeft}>
          <View style={styles.primaryIconBox}>
            <Landmark size={18} color={colors.primaryAccent} />
          </View>
          <View style={styles.forbsTextWrap}>
            <Text style={styles.forbsTitle} numberOfLines={1}>
              {t('profile.residenceTitle')}
            </Text>
            <Text style={styles.residenceSummaryText} numberOfLines={2}>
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
        <ChevronRight size={18} color={colors.textMuted} />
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
        <View style={[styles.statRow, styles.statRowLast]}>
          <Text style={styles.statLabel}>{t('profile.statLifetime')}</Text>
          <Text style={[styles.statVal, financialStyles.positiveText]}>
            {formatMoney(gameState.profile.totalEarnedLifetime, i18n.language, { compact: true })}
          </Text>
        </View>
      </View>

      {/* Settings & Audio */}
      <View style={styles.settingsCard}>
        <Text style={styles.settingsTitle}>{t('profile.settingsTitle')}</Text>

        <View style={styles.settingRow}>
          <View style={styles.settingLabelGroup}>
            <Globe size={18} color={colors.primaryAccent} />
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
              <Volume2 size={18} color={colors.primaryAccent} />
            ) : (
              <VolumeX size={18} color={colors.textMuted} />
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
          accentColor={colors.primaryGlow}
          onChange={(next) => void updatePreferences({ masterVolume: next })}
        />

        <View style={styles.settingRow}>
          <View style={styles.settingLabelGroup}>
            <Music size={18} color={colors.information} />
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
          accentColor={colors.information}
          onChange={(next) => void updatePreferences({ musicVolume: next })}
        />

        <View style={styles.settingRow}>
          <View style={styles.settingLabelGroup}>
            <Volume2 size={18} color={colors.successAccent} />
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
          accentColor={colors.successAccent}
          onChange={(next) => {
            void updatePreferences({ sfxVolume: next }).then(() => {
              soundService.playSfx('ui_confirm');
            });
          }}
        />

        <View style={styles.settingRow}>
          <View style={styles.settingLabelGroup}>
            <Sparkles size={18} color={colors.primaryAccent} />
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
            <Smartphone size={18} color={colors.prestige} />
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
            <BookOpen size={18} color={colors.primaryAccent} />
            <Text style={styles.settingLabel}>{t('profile.replayTutorialBtn')}</Text>
          </View>
          <ChevronRight size={18} color={colors.textMuted} />
        </Pressable>

        <Pressable
          onPress={() => {
            setFeedbackSent(false);
            setFeedbackOpen(true);
          }}
          style={({ pressed }) => [styles.actionRowBtn, pressed && styles.pressed]}
        >
          <View style={styles.settingLabelGroup}>
            <MessageSquare size={18} color={colors.successAccent} />
            <Text style={styles.settingLabel}>{t('profile.feedbackBtn')}</Text>
          </View>
          <ChevronRight size={18} color={colors.textMuted} />
        </Pressable>

        <Pressable
          onPress={() => {
            void handleOpenPrivacyPreferences();
          }}
          disabled={privacyOpening}
          style={({ pressed }) => [styles.actionRowBtn, pressed && styles.pressed]}
        >
          <View style={styles.settingLabelGroup}>
            <Shield size={18} color={colors.primaryAccent} />
            <Text style={styles.settingLabel}>{t('profile.privacyOptionsBtn')}</Text>
          </View>
          <ChevronRight size={18} color={colors.textMuted} />
        </Pressable>

        <Pressable
          onPress={() => {
            void handleOpenPrivacyPolicy();
          }}
          accessibilityRole="link"
          style={({ pressed }) => [styles.actionRowBtn, pressed && styles.pressed]}
        >
          <View style={styles.settingLabelGroup}>
            <FileText size={18} color={colors.information} />
            <Text style={styles.settingLabel}>{t('profile.privacyPolicyBtn')}</Text>
          </View>
          <ExternalLink size={16} color={colors.textMuted} />
        </Pressable>

        <View style={styles.playGamesBox}>
          <View style={styles.settingLabelGroup}>
            <Gamepad2 size={18} color={colors.successAccent} />
            <View style={styles.playGamesTextWrap}>
              <Text style={styles.settingLabel}>{t('profile.playGamesTitle')}</Text>
              <Text style={styles.playGamesSub}>
                {t('profile.playGamesPending', {
                  count: gameState.achievements?.unlocked.length ?? 0,
                })}
              </Text>
            </View>
          </View>
        </View>

        <Pressable
          onPress={confirmReset}
          style={({ pressed }) => [styles.resetBtn, pressed && styles.pressed]}
        >
          <RotateCcw size={16} color={colors.dangerAccent} />
          <Text style={styles.resetBtnText}>{t('profile.resetBtn')}</Text>
        </Pressable>
      </View>

      <Modal
        visible={feedbackOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setFeedbackOpen(false)}
      >
        <KeyboardAvoidingView
          style={styles.modalBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={[styles.modalCard, shadows.modal]}>
            <ScrollView
              bounces={false}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.modalScrollContent}
            >
              <Text style={styles.settingsTitle}>{t('feedback.title')}</Text>
              <Text style={styles.feedbackSubtitle}>{t('feedback.subtitle')}</Text>

              <View style={styles.feedbackCatRow}>
                {(['bug', 'idea', 'balance'] as const).map((cat) => {
                  const selected = feedbackCategory === cat;
                  return (
                    <Pressable
                      key={cat}
                      onPress={() => setFeedbackCategory(cat)}
                      style={[styles.feedbackCatPill, selected && styles.feedbackCatPillActive]}
                    >
                      <Text
                        style={[
                          styles.feedbackCatText,
                          selected && styles.feedbackCatTextActive,
                        ]}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.78}
                      >
                        {t(`feedback.categories.${cat}`)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <TextInput
                value={feedbackText}
                onChangeText={setFeedbackText}
                placeholder={t('feedback.placeholder')}
                placeholderTextColor={colors.textMuted}
                multiline
                numberOfLines={4}
                style={styles.feedbackInput}
              />

              {feedbackSent ? (
                <Text style={styles.feedbackThankYou}>{t('feedback.sentToast')}</Text>
              ) : null}

              <View style={styles.feedbackBtns}>
                <Pressable
                  onPress={() => setFeedbackOpen(false)}
                  style={({ pressed }) => [styles.feedbackCancelBtn, pressed && styles.pressed]}
                >
                  <Text style={styles.feedbackCancelText}>{t('common.cancel')}</Text>
                </Pressable>
                <Pressable
                  disabled={feedbackText.trim().length < 3}
                  onPress={() => {
                    submitFeedback(feedbackCategory, feedbackText);
                    setFeedbackText('');
                    setFeedbackSent(true);
                    setTimeout(() => setFeedbackOpen(false), 900);
                  }}
                  style={[
                    styles.feedbackSendBtn,
                    feedbackText.trim().length < 3 && styles.disabledSendBtn,
                  ]}
                >
                  <Text style={styles.feedbackSendText}>{t('feedback.submitBtn')}</Text>
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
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
    gap: spacing.xs,
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 7,
  },
  connectText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontFamily: fontFamilies.semibold,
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
    borderColor: colors.prestigeBorder,
    borderRadius: radii.xl,
    padding: spacing.lg,
    gap: spacing.xs,
  },
  rankHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  prestigeIconBox: {
    width: 38,
    height: 38,
    borderRadius: radii.md,
    backgroundColor: colors.prestigeSubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.prestigeBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryIconBox: {
    width: 38,
    height: 38,
    borderRadius: radii.md,
    backgroundColor: colors.primarySubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankSlotsSub: {
    ...typography.caption,
    color: colors.primaryAccent,
    fontFamily: fontFamilies.semibold,
    ...financialStyles.tabularValue,
  },
  rankTrack: {
    height: 7,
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
    color: colors.textPrimary,
    fontFamily: fontFamilies.semibold,
  },
  rankHint: {
    ...typography.caption,
    color: colors.textMuted,
  },
  forbsCard: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.xl,
    padding: spacing.lg,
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
  },
  forbsTitle: {
    ...typography.cardTitle,
    color: colors.textPrimary,
  },
  forbsRank: {
    ...typography.caption,
    color: colors.prestige,
    fontFamily: fontFamilies.semibold,
  },
  residenceSummaryText: {
    ...typography.caption,
    color: colors.primaryAccent,
    fontFamily: fontFamilies.semibold,
  },
  actionDot: {
    width: 9,
    height: 9,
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
    width: 36,
    height: 34,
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
  modalBackdrop: {
    flex: 1,
    backgroundColor: colors.scrim,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
  },
  modalCard: {
    width: '100%',
    maxWidth: 380,
    maxHeight: '88%',
    backgroundColor: colors.glassElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderStrong,
    borderRadius: radii.xxl,
    overflow: 'hidden',
  },
  modalScrollContent: {
    padding: spacing.xl,
    gap: spacing.md,
  },
  feedbackSubtitle: {
    ...typography.secondary,
    color: colors.textSecondary,
  },
  feedbackCatRow: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  feedbackCatPill: {
    flex: 1,
    minHeight: 40,
    minWidth: 0,
    justifyContent: 'center',
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    alignItems: 'center',
  },
  feedbackCatPillActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primaryBorder,
  },
  feedbackCatText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontFamily: fontFamilies.semibold,
  },
  feedbackCatTextActive: {
    color: colors.textOnPrimary,
  },
  feedbackInput: {
    minHeight: 96,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderStrong,
    borderRadius: radii.md,
    padding: spacing.md,
    ...typography.body,
    color: colors.textPrimary,
    backgroundColor: colors.surface,
    textAlignVertical: 'top',
  },
  feedbackThankYou: {
    ...typography.caption,
    color: colors.successAccent,
    fontFamily: fontFamilies.semibold,
    textAlign: 'center',
  },
  feedbackBtns: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  feedbackCancelBtn: {
    flex: 1,
    minHeight: 46,
    justifyContent: 'center',
    borderRadius: radii.md,
    backgroundColor: colors.surfaceElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    alignItems: 'center',
  },
  feedbackCancelText: {
    ...typography.bodyMedium,
    color: colors.textSecondary,
    fontFamily: fontFamilies.semibold,
  },
  feedbackSendBtn: {
    flex: 1,
    minHeight: 46,
    justifyContent: 'center',
    borderRadius: radii.md,
    backgroundColor: colors.primary,
    borderWidth: borderWidths.hairline,
    borderColor: colors.primaryBorder,
    alignItems: 'center',
  },
  disabledSendBtn: {
    opacity: opacities.disabled,
  },
  feedbackSendText: {
    ...typography.bodyMedium,
    color: colors.textOnPrimary,
    fontFamily: fontFamilies.semibold,
  },
  pressed: {
    opacity: opacities.pressed,
  },
});
