import { Building2, Coins, PlayCircle, Sparkles, TrendingUp } from '@/components/icons';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useGameStore } from '@/stores/useGameStore';
import { borderWidths, colors, fontFamilies, radii, shadows, spacing, typography } from '@/theme';

const STEPS = [
  { key: 'step1', Icon: Coins, color: colors.successAccent },
  { key: 'step2', Icon: Building2, color: colors.information },
  { key: 'step3', Icon: PlayCircle, color: colors.primaryAccent },
  { key: 'step4', Icon: TrendingUp, color: colors.prestige },
] as const;

export function OnboardingTutorialModal() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const isHydrated = useGameStore((s) => s.isHydrated);
  const tutorialCompleted = useGameStore((s) => s.preferences.tutorialCompleted);
  const completeTutorial = useGameStore((s) => s.completeTutorial);
  const [stepIdx, setStepIdx] = useState(0);
  const scrollRef = useRef<ComponentRef<typeof ScrollView> | null>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [stepIdx]);

  if (!isHydrated || tutorialCompleted) {
    return null;
  }

  const step = STEPS[stepIdx] ?? STEPS[0]!;
  const Icon = step.Icon;
  const isLast = stepIdx >= STEPS.length - 1;

  const handleClose = (skipped: boolean) => {
    setStepIdx(0);
    void completeTutorial(skipped);
  };

  // Fixed responsive card height so progress dots and navigation buttons remain
  // anchored at the exact same vertical coordinates across all 4 steps.
  const maxAvailableHeight = Math.max(320, windowHeight - insets.top - insets.bottom - spacing.xxl * 2);
  const cardHeight = Math.min(Math.max(380, Math.round(windowHeight * 0.52)), maxAvailableHeight);

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={() => handleClose(true)}
    >
      <View
        style={[
          styles.backdrop,
          {
            paddingTop: Math.max(spacing.xl, insets.top + spacing.md),
            paddingBottom: Math.max(spacing.xl, insets.bottom + spacing.md),
          },
        ]}
      >
        <View style={[styles.card, { height: cardHeight }]}>
          {/* 1. Upper Content Zone (internally scrollable on small screens / large fonts) */}
          <ScrollView
            ref={scrollRef}
            style={styles.contentScroll}
            bounces={false}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.contentScrollInner}
          >
            <View style={styles.badge}>
              <Sparkles size={14} color={colors.primaryAccent} />
              <Text style={styles.badgeText}>
                {t('tutorial.stepCounter', { current: stepIdx + 1, total: STEPS.length })}
              </Text>
            </View>

            <View
              style={[
                styles.iconCircle,
                { backgroundColor: `${step.color}1F`, borderColor: `${step.color}40` },
              ]}
            >
              <Icon size={32} color={step.color} />
            </View>

            <Text style={styles.title}>{t(`tutorial.steps.${step.key}.title`)}</Text>
            <Text style={styles.desc}>{t(`tutorial.steps.${step.key}.desc`)}</Text>
          </ScrollView>

          {/* 2. Fixed Progress Indicator Zone */}
          <View style={styles.progressZone}>
            <View style={styles.dotsRow}>
              {STEPS.map((item, idx) => (
                <View
                  key={item.key}
                  style={[styles.dot, idx === stepIdx && styles.dotActive]}
                />
              ))}
            </View>
          </View>

          {/* 3. Fixed Navigation Controls Zone */}
          <View style={styles.footerZone}>
            <View style={styles.btnRow}>
              <Pressable
                onPress={() => handleClose(true)}
                style={({ pressed }) => [styles.skipBtn, pressed && styles.pressed]}
              >
                <Text
                  style={styles.skipBtnText}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.78}
                >
                  {t('tutorial.skipBtn')}
                </Text>
              </Pressable>

              <Pressable
                onPress={() => {
                  if (isLast) {
                    handleClose(false);
                  } else {
                    setStepIdx((prev) => Math.min(STEPS.length - 1, prev + 1));
                  }
                }}
                style={({ pressed }) => [styles.nextBtn, pressed && styles.pressed]}
              >
                <Text
                  style={styles.nextBtnText}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.78}
                >
                  {isLast ? t('tutorial.finishBtn') : t('tutorial.nextBtn')}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.scrim,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.xl,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    maxHeight: '88%',
    backgroundColor: colors.surfaceElevated,
    borderRadius: radii.xl,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderStrong,
    overflow: 'hidden',
    ...shadows.elevated,
  },
  contentScroll: {
    flex: 1,
  },
  contentScrollInner: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.xl,
    paddingBottom: spacing.md,
    gap: spacing.md,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primarySubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.primaryBorder,
    borderRadius: radii.full,
    paddingHorizontal: spacing.md,
    paddingVertical: 5,
  },
  badgeText: {
    ...typography.caption,
    color: colors.primaryAccent,
    fontFamily: fontFamilies.bold,
  },
  iconCircle: {
    width: 68,
    height: 68,
    borderRadius: radii.full,
    borderWidth: borderWidths.hairline,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.xs,
  },
  title: {
    ...typography.h1,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  desc: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 22,
  },
  progressZone: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.sm,
  },
  dotsRow: {
    flexDirection: 'row',
    gap: 6,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: radii.full,
    backgroundColor: colors.surfaceInteractive,
  },
  dotActive: {
    width: 20,
    backgroundColor: colors.primaryAccent,
  },
  footerZone: {
    borderTopWidth: borderWidths.hairline,
    borderTopColor: colors.borderSubtle,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.lg,
  },
  btnRow: {
    width: '100%',
    flexDirection: 'row',
    gap: spacing.sm,
  },
  skipBtn: {
    flex: 1,
    minHeight: 48,
    paddingVertical: 13,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.lg,
    backgroundColor: colors.surfaceInteractive,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipBtnText: {
    ...typography.body,
    color: colors.textSecondary,
    fontFamily: fontFamilies.semibold,
  },
  nextBtn: {
    flex: 2,
    minHeight: 48,
    paddingVertical: 13,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.lg,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nextBtnText: {
    ...typography.body,
    color: colors.textOnPrimary,
    fontFamily: fontFamilies.bold,
  },
  pressed: {
    opacity: 0.85,
  },
});
