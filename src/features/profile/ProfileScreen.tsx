import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import {
  BookOpen,
  ChevronRight,
  Crown,
  Globe,
  Landmark,
  MessageSquare,
  RotateCcw,
  Smartphone,
  Trophy,
  UserCircle2,
  Volume2,
} from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Alert,
  Modal,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';

import { ScreenContainer } from '@/components/ScreenContainer';
import { REAL_ESTATE_CATALOG, STOCK_CATALOG } from '@/config/markets';
import {
  getEmpireRankProgress,
  getForbsLeaderboard,
  getFortuneBreakdown,
  getResidenceVaultSummary,
  getStockPortfolioSummary,
  toDecimal,
} from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { colors, radii, spacing, typography } from '@/theme';
import { formatMoney } from '@/utils/format';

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
    { key: 'balance', label: t('profile.categories.balance'), value: breakdown.balance, color: colors.fortune.balance, bg: '#EFF6FF' },
    { key: 'businesses', label: t('profile.categories.businesses'), value: breakdown.businesses, color: colors.fortune.businesses, bg: '#FFF1F2' },
    { key: 'stocks', label: t('profile.categories.stocks'), value: breakdown.stocks, color: colors.fortune.stocks, bg: '#FFFBEB' },
    { key: 'realEstate', label: t('profile.categories.realEstate'), value: breakdown.realEstate, color: colors.fortune.realEstate, bg: '#FAF5FF' },
    { key: 'transport', label: t('profile.categories.transport'), value: breakdown.transport, color: colors.fortune.transport, bg: '#F0FDF4' },
    { key: 'collections', label: t('profile.categories.collections'), value: breakdown.collections, color: colors.fortune.collections, bg: '#F5F3FF' },
    { key: 'crypto', label: t('profile.categories.crypto'), value: breakdown.crypto, color: colors.fortune.crypto, bg: '#F0FDFA' },
    { key: 'residence', label: t('profile.categories.residence'), value: breakdown.residence, color: colors.fortune.residence, bg: '#EFF6FF' },
  ] as const;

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
      {/* Header: Profile + Connect (Phase 2 Google Sign-In) */}
      <View style={styles.headerRow}>
        <Text style={styles.screenTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
          {t('profile.title')}
        </Text>
        <View style={styles.connectPill}>
          <UserCircle2 size={18} color={colors.textMuted} />
          <Text style={styles.connectText} numberOfLines={1}>
            {t('profile.connect')}
          </Text>
        </View>
      </View>

      {/* Total Fortune & Segmented Bar */}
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

      {/* 2-Column Pastel Breakdown Grid (Screenshot 9) */}
      <View style={styles.breakdownGrid}>
        {categories.map((cat) => (
          <View key={cat.key} style={[styles.breakdownCard, { backgroundColor: cat.bg }]}>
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
          <Crown size={20} color={rankProgress.currentRank.accentColor} />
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
                backgroundColor: rankProgress.currentRank.accentColor,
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

      {/* Forbs List Entry Card */}
      <Pressable
        onPress={() => router.push('/forbs')}
        style={({ pressed }) => [styles.forbsCard, pressed && styles.pressed]}
      >
        <View style={styles.forbsLeft}>
          <Trophy size={22} color={colors.emeraldDark} />
          <View style={styles.forbsTextWrap}>
            <Text style={styles.forbsTitle} numberOfLines={1}>
              {t('profile.forbsTitle')}
            </Text>
            <Text style={styles.forbsRank} numberOfLines={2}>
              {t('profile.forbsRank', { rank: playerRank })}
            </Text>
          </View>
        </View>
        <ChevronRight size={20} color={colors.textSecondary} />
      </Pressable>

      {/* Residence Vault Entry Card */}
      <Pressable
        onPress={() => router.push('/residence')}
        style={({ pressed }) => [styles.forbsCard, pressed && styles.pressed]}
      >
        <View style={styles.forbsLeft}>
          <Landmark size={22} color={colors.primary} />
          <View style={styles.forbsTextWrap}>
            <Text style={styles.forbsTitle} numberOfLines={1}>
              {t('profile.residenceTitle')}
            </Text>
            <Text style={styles.forbsRank} numberOfLines={2}>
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
        <ChevronRight size={20} color={colors.textSecondary} />
      </Pressable>

      {/* Statistics Card */}
      <LinearGradient colors={[...colors.heroGradient]} style={styles.statsCard}>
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
        <View style={styles.statRow}>
          <Text style={styles.statLabel}>{t('profile.statLifetime')}</Text>
          <Text style={styles.statVal}>
            {formatMoney(gameState.profile.totalEarnedLifetime, i18n.language, { compact: true })}
          </Text>
        </View>
      </LinearGradient>

      {/* Settings & Audio */}
      <View style={styles.settingsCard}>
        <Text style={styles.settingsTitle}>{t('profile.settingsTitle')}</Text>

        <View style={styles.settingRow}>
          <View style={styles.settingLabelGroup}>
            <Globe size={18} color={colors.primary} />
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
            <Volume2 size={18} color={colors.emeraldDark} />
            <Text style={styles.settingLabel}>{t('profile.sfx')}</Text>
          </View>
          <Switch
            value={preferences.sfxEnabled}
            onValueChange={(value) => void updatePreferences({ sfxEnabled: value })}
            trackColor={{ false: colors.borderAccent, true: colors.emerald }}
            thumbColor="#FFFFFF"
          />
        </View>

        <View style={styles.settingRow}>
          <View style={styles.settingLabelGroup}>
            <Smartphone size={18} color={colors.gold} />
            <Text style={styles.settingLabel}>{t('profile.haptics')}</Text>
          </View>
          <Switch
            value={preferences.hapticsEnabled}
            onValueChange={(value) => void updatePreferences({ hapticsEnabled: value })}
            trackColor={{ false: colors.borderAccent, true: colors.emerald }}
            thumbColor="#FFFFFF"
          />
        </View>

        <Pressable
          onPress={() => {
            void updatePreferences({ tutorialCompleted: false });
          }}
          style={({ pressed }) => [styles.actionRowBtn, pressed && styles.pressed]}
        >
          <View style={styles.settingLabelGroup}>
            <BookOpen size={18} color={colors.primary} />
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
            <MessageSquare size={18} color={colors.emeraldDark} />
            <Text style={styles.settingLabel}>{t('profile.feedbackBtn')}</Text>
          </View>
          <ChevronRight size={18} color={colors.textMuted} />
        </Pressable>

        <Pressable
          onPress={confirmReset}
          style={({ pressed }) => [styles.resetBtn, pressed && styles.pressed]}
        >
          <RotateCcw size={16} color={colors.danger} />
          <Text style={styles.resetBtnText}>{t('profile.resetBtn')}</Text>
        </Pressable>
      </View>

      <Modal
        visible={feedbackOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setFeedbackOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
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
                style={[styles.feedbackCancelBtn, styles.pressed]}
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
          </View>
        </View>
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
    borderRadius: radii.full,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
  },
  connectText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  fortuneBlock: {
    gap: 4,
  },
  fortuneHero: {
    ...typography.display,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  fortuneSub: {
    ...typography.body,
    color: colors.textSecondary,
    marginBottom: spacing.xs,
  },
  segmentedBar: {
    height: 10,
    borderRadius: radii.full,
    overflow: 'hidden',
    flexDirection: 'row',
    backgroundColor: colors.surfaceElevated,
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
    borderRadius: radii.lg,
    padding: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  colorStripe: {
    width: 10,
    height: 32,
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
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  rankCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: spacing.lg,
    gap: spacing.xs,
  },
  rankHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  rankSlotsSub: {
    ...typography.caption,
    color: colors.primary,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  rankTrack: {
    height: 7,
    borderRadius: radii.full,
    backgroundColor: colors.border,
    overflow: 'hidden',
    marginTop: 2,
  },
  rankFill: {
    height: '100%',
    borderRadius: radii.full,
  },
  rankNote: {
    ...typography.caption,
    color: colors.textPrimary,
    fontWeight: '600',
  },
  rankHint: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  forbsCard: {
    backgroundColor: colors.surface,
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
    ...typography.h2,
    color: colors.textPrimary,
  },
  forbsRank: {
    ...typography.caption,
    color: colors.emeraldDark,
    fontWeight: '700',
  },
  statsCard: {
    borderRadius: radii.xl,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  statsTitle: {
    ...typography.h2,
    color: '#FFFFFF',
    marginBottom: spacing.xs,
  },
  statRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  statLabel: {
    ...typography.body,
    color: colors.textOnDarkMuted,
    flex: 1,
    minWidth: 0,
  },
  statVal: {
    ...typography.body,
    color: '#FFFFFF',
    flexShrink: 0,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  settingsCard: {
    backgroundColor: colors.surface,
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
  langToggle: {
    flexDirection: 'row',
    backgroundColor: colors.background,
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
    fontWeight: '700',
  },
  langBtnTextActive: {
    color: '#FFFFFF',
  },
  actionRowBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.background,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
  },
  resetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: colors.dangerSoft,
    borderColor: colors.danger,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingVertical: 12,
    marginTop: spacing.xs,
  },
  resetBtnText: {
    ...typography.body,
    color: colors.danger,
    fontWeight: '700',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.56)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
  },
  modalCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: colors.background,
    borderRadius: radii.xl,
    padding: spacing.xl,
    gap: spacing.md,
  },
  feedbackSubtitle: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  feedbackCatRow: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  feedbackCatPill: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 8,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
  },
  feedbackCatPillActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  feedbackCatText: {
    ...typography.caption,
    color: colors.textPrimary,
    fontWeight: '700',
  },
  feedbackCatTextActive: {
    color: '#FFFFFF',
  },
  feedbackInput: {
    minHeight: 96,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    padding: spacing.md,
    ...typography.body,
    color: colors.textPrimary,
    backgroundColor: colors.surface,
    textAlignVertical: 'top',
  },
  feedbackThankYou: {
    ...typography.caption,
    color: colors.emeraldDark,
    fontWeight: '700',
    textAlign: 'center',
  },
  feedbackBtns: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  feedbackCancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    alignItems: 'center',
  },
  feedbackCancelText: {
    ...typography.body,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  feedbackSendBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: radii.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
  },
  disabledSendBtn: {
    opacity: 0.45,
  },
  feedbackSendText: {
    ...typography.body,
    color: '#FFFFFF',
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.85,
  },
});
