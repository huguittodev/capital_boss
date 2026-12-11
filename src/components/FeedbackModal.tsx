import { CheckCircle2, MessageSquare, Star, X } from '@/components/icons';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  AppState,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { FEEDBACK_CONFIG } from '@/config/feedback';
import {
  shouldAutoPromptFeedback,
  type FeedbackSource,
  type FeedbackSubmitErrorCode,
} from '@/services/feedback';
import { useGameStore } from '@/stores/useGameStore';
import {
  borderWidths,
  colors,
  fontFamilies,
  opacities,
  radii,
  shadows,
  spacing,
  typography,
} from '@/theme';

const STAR_VALUES = [1, 2, 3, 4, 5] as const;

function FeedbackModalDialog({
  source,
  onClose,
  onSnooze,
  onDismissForever,
}: {
  readonly source: FeedbackSource;
  readonly onClose: () => void;
  readonly onSnooze: () => Promise<void>;
  readonly onDismissForever: () => Promise<void>;
}) {
  const { t } = useTranslation();
  const submitPlayerFeedback = useGameStore((s) => s.submitPlayerFeedback);

  const [rating, setRating] = useState<number>(0);
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorCode, setErrorCode] = useState<FeedbackSubmitErrorCode | null>(null);

  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
    };
  }, []);

  const isAutoPrompt = source === 'auto_prompt';
  const canSubmit = rating >= FEEDBACK_CONFIG.MIN_RATING && !submitting && !submitted;

  const handleClose = () => {
    if (submitting) {
      return;
    }
    if (isAutoPrompt && !submitted) {
      void onSnooze();
    } else {
      onClose();
    }
  };

  const handleSubmit = async () => {
    if (!canSubmit) {
      return;
    }
    setSubmitting(true);
    setErrorCode(null);
    try {
      const res = await submitPlayerFeedback(rating, message, source);
      if (res.ok) {
        setSubmitted(true);
        closeTimerRef.current = setTimeout(() => {
          onClose();
        }, 1200);
      } else {
        setErrorCode(res.errorCode);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={handleClose}>
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <View style={[styles.card, shadows.modal]}>
          <ScrollView
            bounces={false}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.scrollContent}
          >
            {/* Header */}
            <View style={styles.headerRow}>
              <View style={styles.iconBadge}>
                <MessageSquare size={18} color={colors.primaryAccent} />
              </View>
              <View style={styles.headerCopy}>
                <Text style={styles.title}>{t('feedback.title')}</Text>
                <Text style={styles.subtitle}>{t('feedback.subtitle')}</Text>
              </View>
              <Pressable
                onPress={handleClose}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel={t('common.cancel')}
                style={({ pressed }) => [styles.closeBtn, pressed && styles.pressed]}
              >
                <X size={18} color={colors.textSecondary} />
              </Pressable>
            </View>

            {submitted ? (
              <View style={styles.successBox}>
                <CheckCircle2 size={36} color={colors.successAccent} />
                <Text style={styles.successTitle}>{t('feedback.thankYouTitle')}</Text>
                <Text style={styles.successSub}>{t('feedback.sentToast')}</Text>
              </View>
            ) : (
              <>
                {/* 1-to-5 Fun Star Rating */}
                <View style={styles.ratingSection}>
                  <Text style={styles.sectionLabel}>{t('feedback.ratingQuestion')}</Text>
                  <View style={styles.starsRow}>
                    {STAR_VALUES.map((starValue) => {
                      const active = starValue <= rating;
                      return (
                        <Pressable
                          key={starValue}
                          onPress={() => {
                            setRating(starValue);
                            setErrorCode(null);
                          }}
                          accessibilityRole="button"
                          accessibilityLabel={t('feedback.starAria', { count: starValue })}
                          style={({ pressed }) => [
                            styles.starBtn,
                            active && styles.starBtnActive,
                            pressed && styles.pressed,
                          ]}
                        >
                          <Star
                            size={26}
                            color={active ? colors.prestige : colors.textMuted}
                            fill={active ? colors.prestige : 'none'}
                            strokeWidth={1.8}
                          />
                        </Pressable>
                      );
                    })}
                  </View>
                  <Text style={[styles.ratingHint, rating > 0 && styles.ratingHintActive]}>
                    {rating > 0
                      ? t(`feedback.ratingLabels.${rating}`)
                      : t('feedback.ratingPromptHint')}
                  </Text>
                </View>

                {/* Single Clean Input for Feature Ideas & Bug Reports */}
                <View style={styles.inputSection}>
                  <View style={styles.inputHeaderRow}>
                    <Text style={styles.sectionLabel}>{t('feedback.inputLabel')}</Text>
                    <Text style={styles.charCount}>
                      {message.length}/{FEEDBACK_CONFIG.MAX_MESSAGE_LENGTH}
                    </Text>
                  </View>
                  <TextInput
                    value={message}
                    onChangeText={(text) => {
                      setMessage(text.slice(0, FEEDBACK_CONFIG.MAX_MESSAGE_LENGTH));
                      if (errorCode) {
                        setErrorCode(null);
                      }
                    }}
                    placeholder={t('feedback.placeholder')}
                    placeholderTextColor={colors.textMuted}
                    multiline
                    numberOfLines={4}
                    maxLength={FEEDBACK_CONFIG.MAX_MESSAGE_LENGTH}
                    editable={!submitting}
                    style={styles.textInput}
                  />
                </View>

                {errorCode ? (
                  <Text style={styles.errorText}>{t(`feedback.errors.${errorCode}`)}</Text>
                ) : null}

                {/* Primary & Secondary Actions */}
                <View style={styles.actionsStack}>
                  <Pressable
                    onPress={() => {
                      void handleSubmit();
                    }}
                    disabled={!canSubmit}
                    style={({ pressed }) => [
                      styles.submitBtn,
                      !canSubmit && styles.submitBtnDisabled,
                      pressed && canSubmit && styles.pressed,
                    ]}
                  >
                    {submitting ? (
                      <ActivityIndicator size="small" color={colors.textOnPrimary} />
                    ) : (
                      <Text style={styles.submitBtnText}>{t('feedback.submitBtn')}</Text>
                    )}
                  </Pressable>

                  <View style={styles.secondaryRow}>
                    <Pressable
                      onPress={handleClose}
                      disabled={submitting}
                      style={({ pressed }) => [styles.laterBtn, pressed && styles.pressed]}
                    >
                      <Text style={styles.laterBtnText}>
                        {isAutoPrompt ? t('feedback.laterBtn') : t('common.cancel')}
                      </Text>
                    </Pressable>

                    {isAutoPrompt ? (
                      <Pressable
                        onPress={() => {
                          void onDismissForever();
                        }}
                        disabled={submitting}
                        style={({ pressed }) => [
                          styles.dismissForeverBtn,
                          pressed && styles.pressed,
                        ]}
                      >
                        <Text style={styles.dismissForeverText} numberOfLines={1}>
                          {t('feedback.dontAskAgainBtn')}
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                </View>
              </>
            )}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function FeedbackModal() {
  const isHydrated = useGameStore((s) => s.isHydrated);
  const preferences = useGameStore((s) => s.preferences);
  const businessesCount = useGameStore((s) => s.gameState.businesses.length);
  const hasBlockingModal = useGameStore(
    (s) =>
      s.pendingOfflineModal !== null ||
      s.gameState.pendingCrisis !== null ||
      s.adWatchingPlacement !== null,
  );
  const feedbackModalOpen = useGameStore((s) => s.feedbackModalOpen);
  const feedbackModalSource = useGameStore((s) => s.feedbackModalSource);
  const openFeedbackModal = useGameStore((s) => s.openFeedbackModal);
  const closeFeedbackModal = useGameStore((s) => s.closeFeedbackModal);
  const snoozeFeedbackPrompt = useGameStore((s) => s.snoozeFeedbackPrompt);
  const dismissFeedbackForever = useGameStore((s) => s.dismissFeedbackForever);
  const recordFeedbackActivePlay = useGameStore((s) => s.recordFeedbackActivePlay);

  const appActiveRef = useRef(AppState.currentState === 'active');

  // Track foreground AppState so playtime accumulation only counts active gameplay.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      appActiveRef.current = nextState === 'active';
    });
    return () => sub.remove();
  }, []);

  // Accumulate active play time until the 5-minute milestone is reached (never touches audio prefs).
  const needsPlaytimeTracking =
    isHydrated &&
    preferences.tutorialCompleted &&
    !preferences.feedbackSubmitted &&
    !preferences.feedbackDismissedForever &&
    preferences.feedbackActivePlayMs < FEEDBACK_CONFIG.MIN_ACTIVE_PLAY_MS;

  useEffect(() => {
    if (!needsPlaytimeTracking) {
      return;
    }
    const timer = setInterval(() => {
      if (appActiveRef.current) {
        void recordFeedbackActivePlay(FEEDBACK_CONFIG.PLAYTIME_PERSIST_INTERVAL_MS);
      }
    }, FEEDBACK_CONFIG.PLAYTIME_PERSIST_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [needsPlaytimeTracking, recordFeedbackActivePlay]);

  // Smart key-moment auto-prompt trigger (calm delay, never interrupts ads/tutorials/crises).
  useEffect(() => {
    const eligibleNow = shouldAutoPromptFeedback({
      isHydrated,
      tutorialCompleted: preferences.tutorialCompleted,
      feedbackSubmitted: preferences.feedbackSubmitted,
      feedbackDismissedForever: preferences.feedbackDismissedForever,
      feedbackNextPromptAtMs: preferences.feedbackNextPromptAtMs,
      activePlayMs: preferences.feedbackActivePlayMs,
      businessesCount,
      hasBlockingModal: hasBlockingModal || feedbackModalOpen,
      nowMs: Date.now(),
    });
    if (!eligibleNow) {
      return;
    }
    const calmTimer = setTimeout(() => {
      const store = useGameStore.getState();
      const stillEligible = shouldAutoPromptFeedback({
        isHydrated: store.isHydrated,
        tutorialCompleted: store.preferences.tutorialCompleted,
        feedbackSubmitted: store.preferences.feedbackSubmitted,
        feedbackDismissedForever: store.preferences.feedbackDismissedForever,
        feedbackNextPromptAtMs: store.preferences.feedbackNextPromptAtMs,
        activePlayMs: store.preferences.feedbackActivePlayMs,
        businessesCount: store.gameState.businesses.length,
        hasBlockingModal:
          store.pendingOfflineModal !== null ||
          store.gameState.pendingCrisis !== null ||
          store.adWatchingPlacement !== null ||
          store.feedbackModalOpen,
        nowMs: Date.now(),
      });
      if (stillEligible && appActiveRef.current) {
        openFeedbackModal('auto_prompt');
      }
    }, FEEDBACK_CONFIG.CALM_TRIGGER_DELAY_MS);
    return () => clearTimeout(calmTimer);
  }, [
    businessesCount,
    feedbackModalOpen,
    hasBlockingModal,
    isHydrated,
    openFeedbackModal,
    preferences.feedbackActivePlayMs,
    preferences.feedbackDismissedForever,
    preferences.feedbackNextPromptAtMs,
    preferences.feedbackSubmitted,
    preferences.tutorialCompleted,
  ]);

  if (!feedbackModalOpen) {
    return null;
  }

  return (
    <FeedbackModalDialog
      source={feedbackModalSource}
      onClose={closeFeedbackModal}
      onSnooze={snoozeFeedbackPrompt}
      onDismissForever={dismissFeedbackForever}
    />
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.scrim,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    maxHeight: '88%',
    backgroundColor: colors.glassElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderStrong,
    borderRadius: radii.xxl,
    overflow: 'hidden',
  },
  scrollContent: {
    padding: spacing.xl,
    gap: spacing.lg,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  iconBadge: {
    width: 38,
    height: 38,
    borderRadius: radii.md,
    backgroundColor: colors.primarySubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  headerCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  title: {
    ...typography.h3,
    color: colors.textPrimary,
  },
  subtitle: {
    ...typography.caption,
    color: colors.textSecondary,
    lineHeight: 17,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: radii.full,
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  ratingSection: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.lg,
    padding: spacing.md,
    gap: spacing.sm,
    alignItems: 'center',
  },
  sectionLabel: {
    ...typography.caption,
    color: colors.textSecondary,
    fontFamily: fontFamilies.semibold,
  },
  starsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  starBtn: {
    width: 44,
    height: 44,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  starBtnActive: {
    backgroundColor: 'rgba(245, 158, 11, 0.14)',
    borderColor: 'rgba(245, 158, 11, 0.45)',
  },
  ratingHint: {
    ...typography.caption,
    color: colors.textMuted,
  },
  ratingHintActive: {
    color: colors.prestige,
    fontFamily: fontFamilies.semibold,
  },
  inputSection: {
    gap: spacing.xs,
  },
  inputHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  charCount: {
    ...typography.micro,
    color: colors.textMuted,
    fontVariant: ['tabular-nums'],
  },
  textInput: {
    minHeight: 102,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderStrong,
    borderRadius: radii.lg,
    padding: spacing.md,
    ...typography.body,
    color: colors.textPrimary,
    backgroundColor: colors.surface,
    textAlignVertical: 'top',
  },
  errorText: {
    ...typography.caption,
    color: colors.dangerAccent,
    textAlign: 'center',
  },
  actionsStack: {
    gap: spacing.sm,
  },
  submitBtn: {
    width: '100%',
    minHeight: 48,
    borderRadius: radii.md,
    backgroundColor: colors.primary,
    borderWidth: borderWidths.hairline,
    borderColor: colors.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  submitBtnDisabled: {
    opacity: opacities.disabled,
  },
  submitBtnText: {
    ...typography.bodyMedium,
    color: colors.textOnPrimary,
    fontFamily: fontFamilies.bold,
  },
  secondaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  laterBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  laterBtnText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontFamily: fontFamilies.semibold,
  },
  dismissForeverBtn: {
    minHeight: 42,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dismissForeverText: {
    ...typography.caption,
    color: colors.textMuted,
  },
  successBox: {
    paddingVertical: spacing.xl,
    alignItems: 'center',
    gap: spacing.sm,
  },
  successTitle: {
    ...typography.h3,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  successSub: {
    ...typography.secondary,
    color: colors.successAccent,
    textAlign: 'center',
  },
  pressed: {
    opacity: opacities.pressed,
  },
});
